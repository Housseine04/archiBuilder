import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server'
import type {
  AuthenticationResponseJSON, AuthenticatorTransport, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON,
} from '@simplewebauthn/server'
import { CHALLENGE } from '../limits'

/** The address that the browser shows: a passkey made there works there only. */
export interface Place {
  host: string
  origin: string
}

export interface Passkey {
  credential: string
  key: ArrayBuffer
  counter: number
  /** How the browser can reach it, separated by commas. */
  ways: string
}

const NAME = 'archiBuilder'

const waysOf = (ways: string) => (ways === '' ? [] : ways.split(',')) as AuthenticatorTransport[]

export const registrationOptions = (host: string, user: Uint8Array<ArrayBuffer>, challenge: Uint8Array<ArrayBuffer>, known: readonly Passkey[]): Promise<PublicKeyCredentialCreationOptionsJSON> =>
  generateRegistrationOptions({
    rpName: NAME,
    rpID: host,
    userName: NAME,
    userDisplayName: NAME,
    userID: user,
    challenge,
    timeout: CHALLENGE,
    attestationType: 'none',
    excludeCredentials: known.map(({ credential, ways }) => ({ id: credential, transports: waysOf(ways) })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  })

export const signInOptions = (host: string, challenge: Uint8Array<ArrayBuffer>): Promise<PublicKeyCredentialRequestOptionsJSON> =>
  generateAuthenticationOptions({ rpID: host, challenge, timeout: CHALLENGE, userVerification: 'required' })

/** The passkey that was made, or null when the answer of the browser is not right. Its content comes from outside: whatever it holds, nothing else can happen. */
export async function madePasskey(response: unknown, { host, origin }: Place, isOurs: (challenge: string) => Promise<boolean>): Promise<Passkey | null> {
  const made = await verifyRegistrationResponse({
    response: response as RegistrationResponseJSON,
    expectedChallenge: isOurs,
    expectedOrigin: origin,
    expectedRPID: host,
    requireUserVerification: true,
  }).catch(() => null)
  if (!made?.verified) return null
  const { id, publicKey, counter, transports } = made.registrationInfo.credential
  return { credential: id, key: publicKey.slice().buffer, counter, ways: (transports ?? []).filter((way) => /^[a-z-]+$/.test(way)).join(',') }
}

/** The new counter of the passkey, or null when the answer of the browser is not right. */
export async function usedPasskey(response: unknown, { host, origin }: Place, passkey: Passkey, isOurs: (challenge: string) => Promise<boolean>): Promise<number | null> {
  const { credential, key, counter, ways } = passkey
  const used = await verifyAuthenticationResponse({
    response: response as AuthenticationResponseJSON,
    expectedChallenge: isOurs,
    expectedOrigin: origin,
    expectedRPID: host,
    credential: { id: credential, publicKey: new Uint8Array(key), counter, transports: waysOf(ways) },
    requireUserVerification: true,
  }).catch(() => null)
  return used?.verified ? used.authenticationInfo.newCounter : null
}

/** The challenge that the browser says it answered. Only to be trusted after the checks above. */
export function challengeIn(response: unknown): string {
  const text = (response as AuthenticationResponseJSON).response.clientDataJSON
  const { challenge } = JSON.parse(atob(text.replaceAll('-', '+').replaceAll('_', '/'))) as { challenge: string }
  return challenge
}
