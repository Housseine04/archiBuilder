/** Random secrets, and the prints by which they are recognised. What is stored can never be used to sign in. */

/** Without I, L, O and U, which are mistaken for others when they are copied by hand. */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
/** 20 letters of 5 bits: 100 random bits. */
const CODE_LENGTH = 20
const GROUP = 5

const encoder = new TextEncoder()

export function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

export const randomBytes = (count: number) => crypto.getRandomValues(new Uint8Array(count))

/** 256 random bits, for a cookie or the address of a link. */
export const newToken = () => base64url(randomBytes(32))

/** A code that a person can copy, such as 7K2QD-... */
export function newCode(): string {
  // 32 letters: the 5 low bits of a random byte choose one without preference.
  const letters = [...randomBytes(CODE_LENGTH)].map((byte) => LETTERS[byte & 31]!).join('')
  return letters.match(new RegExp(`.{${GROUP}}`, 'g'))!.join('-')
}

/** The code as it was given, however it was typed. */
export const codeOf = (typed: string) => typed.toUpperCase().replace(/[^0-9A-Z]/g, '').replaceAll('O', '0').replace(/[IL]/g, '1')

/** SHA-256, in hexadecimal. Enough for random secrets, which nobody can try one after the other. */
export async function printOf(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(secret))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function sealOf(key: string, text: string): Promise<Uint8Array> {
  const secret = await crypto.subtle.importKey('raw', encoder.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', secret, encoder.encode(text)))
}
