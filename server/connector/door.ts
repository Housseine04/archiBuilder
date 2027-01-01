import { LARGEST_READING } from '../limits'
import { textOf } from '../http'
import { Refusal } from '../refusal'
import { isSpoken, type Answer } from './protocol'

export const MCP = '/mcp'
/** What the architect gives to Claude. `origin` is the address of the app. */
export const addressOf = (origin: string) => `${origin}${MCP}`

/** Claude asks from the computers of Anthropic, which send no origin. A page of another site does. */
const ORIGINS = ['https://claude.ai', 'https://claude.com']

const empty = (status: number, headers: Record<string, string> = {}) => new Response(null, { status, headers })

/** One request of Claude whose token was accepted. `answer` gives null when the architect ended the connection: Claude then asks to be let in again. */
export async function claudeAnswer(request: Request, answer: (text: string) => Promise<Answer | null>): Promise<Response> {
  const own = new URL(request.url).origin
  const origin = request.headers.get('Origin')
  if (origin !== null && origin !== own && !ORIGINS.includes(origin)) return empty(403)
  // Nothing is ever sent without being asked, and there is no session to end.
  if (request.method !== 'POST') return empty(405, { Allow: 'POST' })
  if (!isSpoken(request.headers.get('MCP-Protocol-Version'))) return new Response('Unsupported protocol version', { status: 400 })
  try {
    const given = await answer(await textOf(request, LARGEST_READING))
    if (!given) return empty(401, { 'WWW-Authenticate': `Bearer error="invalid_token", resource_metadata="${own}/.well-known/oauth-protected-resource${MCP}"` })
    return new Response(given.body, { status: given.status, headers: given.body === null ? {} : { 'Content-Type': 'application/json' } })
  } catch (error) {
    if (error instanceof Refusal && error.problem.code === 'too-large') return empty(413)
    // What went wrong is never told in detail, nor written anywhere.
    return empty(500)
  }
}
