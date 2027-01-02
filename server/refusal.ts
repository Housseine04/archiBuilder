import { OUTDATED, type Problem } from '../src/online/types'

/** Something that is refused, with the sentence that the architect reads. Nothing was changed. */
export class Refusal extends Error {
  readonly problem: Problem

  constructor(code: Problem['code'], text: string, more: Omit<Problem, 'code' | 'text'> = {}) {
    super(code)
    this.problem = { code, text, ...more }
  }
}

export const invalid = () => new Refusal('invalid', "Cette demande n'est pas valable.")
export const missing = () => new Refusal('missing', "Ce que vous cherchez n'existe pas, ou n'existe plus.")
/** The same words and the same code for a wrong, an ended and a revoked link, and for a project that is gone. */
export const noLink = () => new Refusal('missing', "Ce lien ne fonctionne pas ou n'est plus valable. Demandez-en un nouveau à l'architecte.")
/** `text`: for what is not a project, the words that its own screen shows. */
export const outdated = (text = OUTDATED) => new Refusal('outdated', text)

export type Reply<T> = { ok: true; value: T } | { ok: false; problem: Problem }

/** Between two objects, only plain data goes through: a refusal is sent as an answer. */
export async function replyOf<T>(work: () => T | Promise<T>): Promise<Reply<T>> {
  try {
    return { ok: true, value: await work() }
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, problem: error.problem }
    throw error
  }
}

export function opened<T>(reply: Reply<T>): T {
  if (reply.ok) return reply.value
  const { code, text, ...more } = reply.problem
  throw new Refusal(code, text, more)
}
