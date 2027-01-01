import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import type { OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { OAuthTokens } from '@modelcontextprotocol/sdk/shared/auth.js'

const STATE = 'what this account was doing'

interface Options {
  /** The address that the architect gives to Claude. */
  address: string
  answer(request: Request): Promise<Response>
  /** How it names itself, and where the browser brings the answer of the architect. */
  client: string
  back: string
}

/** One Claude account: the real client of the protocol, with its own tokens, from the first 401 to the last. */
export function createClaude({ address, answer, client, back }: Options) {
  let tokens: OAuthTokens | undefined
  let [verifier, sentTo] = ['', null as URL | null]
  const provider: OAuthClientProvider = {
    redirectUrl: back,
    clientMetadata: { redirect_uris: [back] },
    clientInformation: () => ({ client_id: client }),
    tokens: () => tokens,
    saveTokens(given) { tokens = given },
    invalidateCredentials() { tokens = undefined },
    state: () => STATE,
    redirectToAuthorization(url) { sentTo = url },
    saveCodeVerifier(given) { verifier = given },
    codeVerifier: () => verifier,
  }
  const fetch = (input: RequestInfo | URL, init?: RequestInit) => answer(new Request(input, init))
  const transport = () => new StreamableHTTPClientTransport(new URL(address), { authProvider: provider, fetch: fetch as typeof globalThis.fetch })

  return {
    get tokens() { return tokens },
    /** Asks to come in. Gives what the app finds in its address, once the browser of the architect went where Claude sent it. */
    async ask(): Promise<string> {
      await new Client({ name: 'claude-of-the-tests', version: '1' }).connect(transport()).then(() => { throw new Error('It was already let in') }, () => undefined)
      const moved = await answer(new Request(sentTo!, { redirect: 'manual' }))
      return decodeURIComponent(/^\/#claude=(.*)$/.exec(moved.headers.get('Location')!)![1]!)
    },
    /** The browser came back from the app. */
    async comeIn(to: string): Promise<void> {
      const { origin, pathname, searchParams } = new URL(to)
      if (`${origin}${pathname}` !== back || searchParams.get('state') !== STATE) throw new Error('This is not an answer for this account')
      await transport().finishAuth(searchParams.get('code')!)
    },
    /** One tool, in a new conversation. Fails when it is not let in. */
    async use(name: string, given: Record<string, unknown>): Promise<string> {
      const talk = new Client({ name: 'claude-of-the-tests', version: '1' })
      await talk.connect(transport())
      const { content } = await talk.callTool({ name, arguments: given }) as { content: Array<{ text?: string }> }
      return content.flatMap(({ text }) => text ?? []).join('\n')
    },
    /** What the token opens, without the client around it. */
    ping: async (token: string): Promise<Response> =>
      fetch(address, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) }),
    renew: async (token: string): Promise<Response> =>
      fetch(new URL('/claude/token', address), { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: token, client_id: client }) }),
  }
}

export type Claude = ReturnType<typeof createClaude>
