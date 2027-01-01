import { AuthorizationError, CimdFetchError, getOAuthApi, OAuthProvider, type OAuthHelpers, type OAuthProviderOptions } from '@cloudflare/workers-oauth-provider'
import type { Id } from '../../src/core/types'
import type { Entrance } from '../../src/reading/exchange'
import { DAY } from '../limits'
import type { Far } from '../online'
import { Refusal } from '../refusal'
import type { Connector } from './connector'
import { claudeAnswer } from './door'

/**
 * How the architect's own Claude comes in: OAuth 2.1, with the tokens made and checked by the library of Cloudflare.
 * It needs a KV namespace named OAUTH_KV, and the flag global_fetch_strictly_public to read who a client says that it is.
 */

export interface AccessEnv { OAUTH_KV: KVNamespace }

/** What a token stands for. */
interface Props { connection: Id; owner: number }

const MCP = '/mcp'
const AUTHORIZE = '/claude/authorize'
const TOKEN = '/claude/token'
const SCOPE = 'projects'
/** There is one architect. */
const USER = 'architect'
/** Nobody else is let in, whatever a client says of itself. Where the answer goes cannot be lied about. */
const HOSTS = ['claude.ai', 'claude.com']
const DAY_SECONDS = DAY / 1000

const notFromClaude = () => new Refusal('refused', "Cette demande ne vient pas de Claude, ou elle est trop ancienne. Recommencez l'ajout depuis Claude.")

export const addressOf = (origin: string) => `${origin}${MCP}`

export function createAccess<Env extends AccessEnv>(connectorOf: (env: Env) => Far<Connector>, site: { fetch(request: Request, env: Env): Response | Promise<Response> }) {
  const made = new Map<string, { options: OAuthProviderOptions<Env>; provider: OAuthProvider<Env> }>()

  function at(origin: string) {
    const before = made.get(origin)
    if (before) return before
    const options: OAuthProviderOptions<Env> = {
      apiRoute: MCP,
      apiHandler: {
        fetch: (request, env, context) => claudeAnswer(request, (text) => connectorOf(env).answer((context as unknown as { props: Props }).props, text)),
      },
      defaultHandler: { fetch: (request, env) => site.fetch(request, env) },
      authorizeEndpoint: AUTHORIZE,
      tokenEndpoint: TOKEN,
      scopesSupported: [SCOPE, 'offline_access'],
      requiredScopes: [SCOPE],
      resourceMetadata: { resource: addressOf(origin), authorization_servers: [origin], resource_name: 'archiBuilder' },
      clientIdMetadataDocumentEnabled: true,
      refreshTokenTTL: 90 * DAY_SECONDS,
      refreshTokenIdleTTL: 90 * DAY_SECONDS,
      onError: () => undefined,
    }
    const one = { options, provider: new OAuthProvider<Env>(options) }
    made.set(origin, one)
    return one
  }

  /** What Claude asked when it sent the architect here, checked again each time. */
  async function asked(origin: string, query: string, env: Env) {
    const helpers: OAuthHelpers = getOAuthApi(at(origin).options, env)
    try {
      const request = await helpers.parseAuthRequest(new Request(`${origin}${AUTHORIZE}?${query}`))
      const consent = await helpers.describeConsent(request)
      const isHere = new URL(origin).hostname === 'localhost'
      if (!HOSTS.includes(consent.redirectHost) && !(isHere && consent.redirectIsLoopback)) throw notFromClaude()
      return { helpers, request, consent }
    } catch (error) {
      if (error instanceof AuthorizationError || error instanceof CimdFetchError) throw notFromClaude()
      throw error
    }
  }

  return {
    /** Null for an address that has nothing to do with Claude. */
    fetch(request: Request, env: Env, context: ExecutionContext): Promise<Response> | Response | null {
      const { origin, pathname, search } = new URL(request.url)
      // The question is asked by the app itself, which knows who is signed in. What follows # stays in the browser.
      if (pathname === AUTHORIZE) return new Response(null, { status: 302, headers: { Location: `/#claude=${encodeURIComponent(search.slice(1))}`, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })
      if (pathname !== MCP && pathname !== TOKEN && !pathname.startsWith('/.well-known/oauth-')) return null
      return at(origin).provider.fetch(request, env, context)
    },

    /** Who asks to come in, for the architect to decide. */
    async entrance(origin: string, query: string, env: Env): Promise<Entrance> {
      const { consent } = await asked(origin, query, env)
      return { name: consent.clientName, host: consent.redirectHost, isLocal: consent.redirectIsLoopback }
    },

    /** Where the browser goes then. Only for an architect who is signed in and said yes. */
    async letIn(origin: string, query: string, env: Env): Promise<{ to: string }> {
      const { helpers, request, consent } = await asked(origin, query, env)
      const props: Props = await connectorOf(env).connect(consent.clientName)
      const { redirectTo } = await helpers.completeAuthorization({ request, userId: USER, metadata: { connection: props.connection }, scope: request.scope, props })
      return { to: redirectTo }
    },

    /** The connection ends at once in the object, and its tokens after it. */
    async disconnect(origin: string, connection: Id, env: Env): Promise<void> {
      await connectorOf(env).disconnect(connection)
      const helpers = getOAuthApi(at(origin).options, env)
      const { items } = await helpers.listUserGrants(USER)
      for (const { id, metadata } of items) if ((metadata as Partial<Props> | null)?.connection === connection) await helpers.revokeGrant(id, USER)
    },
  }
}
