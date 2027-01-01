import { VERSION } from '../app/version'
import { FORMAT, type Api, type Problem } from './types'

/** The server answered, and refused. */
export class Refused extends Error {
  readonly problem: Problem
  constructor(problem: Problem) {
    super(problem.text)
    this.problem = problem
  }
}

/** Nobody knows whether the server received it: no connection, or no answer in time. */
export class Lost extends Error {
  constructor(cause?: unknown) {
    super('No answer from the server', { cause })
  }
}

type Address = keyof Api
type Names<Path extends string> =
  Path extends `${string}:${infer Name}/${infer Rest}` ? Name | Names<`/${Rest}`> : Path extends `${string}:${infer Name}` ? Name : never

/** What goes with a request: the identifiers of its address, its body, and the token of a link. */
export type Order<K extends Address> =
  & ([Names<K>] extends [never] ? { at?: undefined } : { at: Record<Names<K>, string> })
  & (Api[K]['takes'] extends null ? { body?: undefined } : { body: Api[K]['takes'] })
  & { query?: Record<string, string>; token?: string; signal?: AbortSignal }

/** Without an order when the address says everything. */
type Orders<K extends Address> = Record<never, never> extends Order<K> ? [order?: Order<K>] : [order: Order<K>]

export interface Client {
  ask<K extends Address>(what: K, ...order: Orders<K>): Promise<Api[K]['gives']>
}

/** How long an answer is awaited, in milliseconds. Bytes take longer than words. */
const PATIENCE = { words: 20_000, bytes: 120_000 }

/** Attempts at something on which the server fails while it answers everything else. */
export const ATTEMPTS = 5
/** Before the second one, in milliseconds. It doubles each time. */
const PAUSE = 2000
export const pauseAfter = (attempts: number) => new Promise<void>((resolve) => setTimeout(resolve, PAUSE * 2 ** (attempts - 1)))

const UNREADABLE: Problem = { code: 'failed', text: "Le serveur n'a pas répondu comme prévu. Rien n'a été changé." }

/** The address where the server is asked, with its identifiers in place. */
export const addressOf = (what: string, at: Record<string, string> = {}): string =>
  what.replace(/^\w+ /, '').replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(at[name]!))

export function createClient(fetch: (address: string, init: RequestInit) => Promise<Response>): Client {
  return {
    async ask(what, ...[given]) {
      const { at, body, query, token, signal } = (given ?? {}) as { at?: Record<string, string>; body?: unknown; query?: Record<string, string>; token?: string; signal?: AbortSignal }
      const isBytes = body instanceof Blob || /\/(copy|surroundings|files\/:file)$/.test(what)
      const patience = AbortSignal.timeout(isBytes ? PATIENCE.bytes : PATIENCE.words)
      const address = addressOf(what, at) + (query ? `?${new URLSearchParams(query)}` : '')
      const headers = { [FORMAT.header]: String(VERSION), ...(body !== undefined && !isBytes && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) }
      try {
        const answer = await fetch(address, {
          method: what.slice(0, what.indexOf(' ')), headers, signal: signal ? AbortSignal.any([signal, patience]) : patience,
          // The page of a hotel or a train that asks to sign in is not an answer.
          redirect: 'error', cache: 'no-store',
          ...(body !== undefined && { body: isBytes ? (body as Blob) : JSON.stringify(body) }),
        })
        if (!answer.ok) throw new Refused(await answer.json().then((problem: Problem) => (problem?.code ? problem : UNREADABLE), () => UNREADABLE))
        if (answer.status === 204) return null as never
        return await (isBytes && !(body instanceof Blob) ? answer.blob() : answer.json())
      } catch (error) {
        if (error instanceof Refused || signal?.aborted) throw error
        throw new Lost(error)
      }
    },
  }
}

/** The reason in French, for the screen. */
export const reasonOf = (error: unknown): string =>
  (error instanceof Refused ? error.problem.text : error instanceof Lost ? 'Pas de connexion. Réessayez quand elle sera revenue.' : "Une erreur est survenue. Rien n'a été changé.")

export const isRefused = (error: unknown, code: Problem['code']): error is Refused => error instanceof Refused && error.problem.code === code

/** No answer, or a server that fails: it says nothing of what was asked. */
export const isAway = (error: unknown): boolean => !(error instanceof Refused) || error.problem.code === 'failed'
