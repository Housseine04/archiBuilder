import { HEADERS } from '../hosting/headers'
import type { Problem } from '../src/online/types'
import { Refusal } from './refusal'

const STATUS: Record<Problem['code'], number> = {
  'signed-out': 401, confirm: 403, missing: 404, behind: 409, refused: 422, outdated: 422, invalid: 400, 'too-large': 413, 'too-many': 429, full: 507, failed: 500,
}

/** An answer is for this browser, now: it is kept nowhere, shown in no frame, and no other site can read it. */
const PRIVATE = {
  ...HEADERS,
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox",
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
}

/** The same answer with these headers, for what was made elsewhere. */
export function privately(answer: Response): Response {
  const own = new Response(answer.body, answer)
  for (const [name, value] of Object.entries(PRIVATE)) own.headers.set(name, value)
  return own
}

export const jsonAnswer = (text: string, headers: Record<string, string> = {}, status = 200) =>
  new Response(text, { status, headers: { ...PRIVATE, 'Content-Type': 'application/json; charset=utf-8', ...headers } })

export const answer = (value: unknown, headers?: Record<string, string>) => jsonAnswer(JSON.stringify(value), headers)

/** Bytes to be saved, never shown as a page. */
export function fileAnswer(bytes: ReadableStream<Uint8Array>, name: string, type: string): Response {
  const encoded = encodeURIComponent(name.replace(/\p{Surrogate}/gu, '-')).replace(/['()*]/g, (letter) => `%${letter.charCodeAt(0).toString(16).toUpperCase()}`)
  return new Response(bytes, { headers: { ...PRIVATE, 'Content-Type': type, 'Content-Disposition': `attachment; filename*=UTF-8''${encoded}` } })
}

/** What went wrong is never told in detail, nor written anywhere. */
export function refusalAnswer(error: unknown): Response {
  const problem: Problem = error instanceof Refusal
    ? error.problem
    : { code: 'failed', text: "Le serveur n'a pas pu répondre. Rien n'a été changé. Réessayez dans un instant." }
  return jsonAnswer(JSON.stringify(problem), problem.wait ? { 'Retry-After': String(problem.wait) } : {}, STATUS[problem.code])
}

/** The body, or a refusal as soon as it is longer than it may be. What the sender announces is not enough. */
export async function bytesOf(request: Request, most: number): Promise<Uint8Array<ArrayBuffer>> {
  const tooLarge = () => new Refusal('too-large', 'Cet envoi est trop lourd.')
  if (Number(request.headers.get('Content-Length')) > most) throw tooLarge()
  const chunks: Uint8Array[] = []
  let length = 0
  const reader = (request.body as ReadableStream<Uint8Array> | null)?.getReader()
  for (let read = await reader?.read(); read?.value; read = await reader?.read()) {
    length += read.value.length
    if (length > most) {
      void reader?.cancel()
      throw tooLarge()
    }
    chunks.push(read.value)
  }
  const bytes = new Uint8Array(length)
  let at = 0
  for (const chunk of chunks) {
    bytes.set(chunk, at)
    at += chunk.length
  }
  return bytes
}

export const textOf = async (request: Request, most: number) => new TextDecoder().decode(await bytesOf(request, most))

// __Host-: only this very address can set it, and the browser sends it there alone.
const COOKIE = '__Host-session'
const YEAR = 365 * 24 * 60 * 60

export const cookieOf = (request: Request): string | null =>
  request.headers.get('Cookie')?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? null

export const cookie = (token: string | null) =>
  ({ 'Set-Cookie': `${COOKIE}=${token ?? ''}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${token === null ? 0 : YEAR}` })
