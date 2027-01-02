import { AuthorizationError, CimdFetchError, getOAuthApi, OAuthError, OAuthProvider, type OAuthHelpers, type OAuthProviderOptions } from '@cloudflare/workers-oauth-provider'
import type { ExecutionContext, KVNamespace } from '@cloudflare/workers-types'
import type { Id } from '../../src/core/types'
import type { Entrance } from '../../src/reading/exchange'
import type { Source } from '../account/account'
import { bytesOf, privately, refusalAnswer } from '../http'
import { DAY, LARGEST_FORM } from '../limits'
import type { Far } from '../online'
import { Refusal } from '../refusal'
import type { Connector, Entry } from './connector'
import { addressOf, claudeAnswer, MCP } from './door'

/**
 * How the architect's own Claude comes in: OAuth 2.1, with the tokens made and checked by the library of Cloudflare.
 * It needs a KV namespace named OAUTH_KV, and the flag global_fetch_strictly_public to read who a client says that it is.
 */

export interface AccessEnv { OAUTH_KV: KVNamespace }

const AUTHORIZE = '/claude/authorize'
const TOKEN = '/claude/token'
const SCOPE = 'projects'
/** There is one architect. */
const USER = 'architect'
/** Nobody else is let in, whatever a client says of itself. Where the answer goes cannot be lied about. */
const HOSTS = ['claude.ai', 'claude.com']
const DAY_SECONDS = DAY / 1000

/** What a program calls itself is read by the architect, who decides on it: a few words, and nothing that hides or turns them around. */
const isPlain = (name: string) => name.length <= 60 && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name)

const notFromClaude = () => new Refusal('refused', "Cette demande ne vient pas de Claude, ou elle est trop ancienne. Recommencez l'ajout depuis Claude.")

export function createAccess<Env extends AccessEnv>(connectorOf: (env: Env) => Far<Connector>) {
  const made = new Map<string, { options: OAuthProviderOptions<Env>; provider: OAuthProvider<Env> }>()

  function at(origin: string) {
    const before = made.get(origin)
    if (before) return before
    const options: OAuthProviderOptions<Env> = {
      apiRoute: MCP,
      apiHandler: {
        fetch: (request: Request, env: Env, context: object) => claudeAnswer(request, (text) => connectorOf(env).answer((context as { props: Entry }).props, text)),
      },
      defaultHandler: { fetch: () => new Response(null, { status: 404 }) },
      authorizeEndpoint: AUTHORIZE,
      tokenEndpoint: TOKEN,
      scopesSupported: [SCOPE, 'offline_access'],
      requiredScopes: [SCOPE],
      resourceMetadata: { resource: addressOf(origin), authorization_servers: [origin], resource_name: 'archiBuilder' },
      clientIdMetadataDocumentEnabled: true,
      // No copy of what a client says of itself: anybody could have some written, and the free plan allows 1,000 writes a day.
      clientIdMetadataDocumentFallback: false,
      refreshTokenTTL: 90 * DAY_SECONDS,
      refreshTokenIdleTTL: 90 * DAY_SECONDS,
      // Claude then asks the architect to be let in again.
      tokenExchangeCallback: async ({ props, env }) => {
        if (!await connectorOf(env).isLetIn(props as Entry)) throw new OAuthError('invalid_grant', { description: 'This connection was ended' })
      },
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
      if (!isPlain(consent.clientName)) throw notFromClaude()
      return { helpers, request, consent }
    } catch (error) {
      if (error instanceof AuthorizationError || error instanceof CimdFetchError) throw notFromClaude()
      throw error
    }
  }

  /** The tokens of connections that ended. Any that stays is refused at its next use, so a failure changes nothing. */
  async function clear(origin: string, env: Env, isEnded: (connection: Id) => boolean) {
    const helpers = getOAuthApi(at(origin).options, env)
    try {
      const { items } = await helpers.listUserGrants(USER)
      for (const { id, metadata } of items) if (isEnded((metadata as Pick<Entry, 'connection'>).connection)) await helpers.revokeGrant(id, USER)
    } catch {
      // They end by themselves after 90 days.
    }
  }

  /** The library answers, with what every answer of the server carries. */
  async function answered(request: Request, env: Env, context: ExecutionContext): Promise<Response> {
    const { origin, pathname } = new URL(request.url)
    try {
      // The library reads a form of any length, before it knows who sends it.
      const short = pathname === TOKEN && request.body ? new Request(request, { body: await bytesOf(request, LARGEST_FORM) }) : request
      return privately(await at(origin).provider.fetch(short, env, context))
    } catch (error) {
      return refusalAnswer(error)
    }
  }

  return {
    /** Null for an address that has nothing to do with Claude. */
    fetch(request: Request, env: Env, context: ExecutionContext): Promise<Response> | Response | null {
      const { pathname, search } = new URL(request.url)
      // The question is asked by the app itself, which knows who is signed in. What follows # stays in the browser.
      if (pathname === AUTHORIZE) return privately(new Response(null, { status: 302, headers: { Location: `/#claude=${encodeURIComponent(search.slice(1))}` } }))
      return pathname === MCP || pathname === TOKEN || pathname.startsWith('/.well-known/oauth-') ? answered(request, env, context) : null
    },

    /** Who asks to come in, for the architect to decide. */
    async entrance(origin: string, query: string, env: Env): Promise<Entrance> {
      const { consent } = await asked(origin, query, env)
      const site = consent.clientDomain
      return { name: consent.clientName, host: consent.redirectHost, isLocal: consent.redirectIsLoopback, ...(site !== undefined && !HOSTS.includes(site) && { site }) }
    },

    /** Where the browser goes then. Only for an architect who said yes, from there. */
    async letIn(origin: string, query: string, source: Source & { name: string }, env: Env): Promise<{ to: string }> {
      const { helpers, request, consent } = await asked(origin, query, env)
      const props = await connectorOf(env).connect(consent.clientName, source)
      const { redirectTo } = await helpers.completeAuthorization({ request, userId: USER, metadata: { connection: props.connection }, scope: request.scope, props })
      return { to: redirectTo }
    },

    /** The connection ends at once in the object, and its tokens after it. */
    async disconnect(origin: string, connection: Id, env: Env): Promise<void> {
      await connectorOf(env).disconnect(connection)
      await clear(origin, env, (one) => one === connection)
    },

    /** Another architect took over. */
    async disconnectAll(origin: string, env: Env): Promise<void> {
      await connectorOf(env).disconnectAll()
      await clear(origin, env, () => true)
    },
  }
}
