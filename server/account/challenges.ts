import { CHALLENGE } from '../limits'
import { base64url, randomBytes, sealOf } from '../secrets'
import type { Store } from '../store'

/**
 * Challenges for passkeys. One that is given is not written down: it carries its end and a seal, so that
 * a stranger who asks for thousands of them fills nothing and pushes out nobody. One that was used is kept until its end.
 */
export type Purpose = 'register' | 'sign-in'

const RANDOM = 16
const END = 8
const SEAL = 32

export function createChallenges(store: Store, key: string, now: () => number) {
  store.all('CREATE TABLE IF NOT EXISTS spent (challenge TEXT PRIMARY KEY, ends INTEGER) WITHOUT ROWID')
  const sealed = (head: Uint8Array, purpose: Purpose, host: string) => sealOf(key, `${purpose} ${host} ${base64url(head)}`)
  const isSpent = (challenge: string) => store.all('SELECT 1 FROM spent WHERE challenge = ?', challenge).length > 0

  return {
    async give(purpose: Purpose, host: string): Promise<Uint8Array<ArrayBuffer>> {
      const head = new Uint8Array(RANDOM + END)
      head.set(randomBytes(RANDOM))
      new DataView(head.buffer).setBigUint64(RANDOM, BigInt(now() + CHALLENGE))
      const challenge = new Uint8Array(RANDOM + END + SEAL)
      challenge.set(head)
      challenge.set(await sealed(head, purpose, host), RANDOM + END)
      return challenge
    },

    /** Given here for this purpose and this host, not ended, and not used. */
    async isOurs(challenge: string, purpose: Purpose, host: string): Promise<boolean> {
      const bytes = bytesOf(challenge)
      if (bytes?.length !== RANDOM + END + SEAL || base64url(bytes) !== challenge) return false
      const head = bytes.slice(0, RANDOM + END)
      if (Number(new DataView(head.buffer).getBigUint64(RANDOM)) < now() || isSpent(challenge)) return false
      const seal = await sealed(head, purpose, host)
      return seal.reduce((difference, byte, i) => difference | (byte ^ bytes[RANDOM + END + i]!), 0) === 0
    },

    /** False when it was used in the meantime. To be called with what it allows, in one go. */
    spend(challenge: string): boolean {
      if (isSpent(challenge)) return false
      store.all('DELETE FROM spent WHERE ends < ?', now())
      store.all('INSERT INTO spent VALUES (?, ?)', challenge, now() + CHALLENGE)
      return true
    },
  }
}

function bytesOf(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (letter) => letter.charCodeAt(0))
  } catch {
    return null
  }
}
