import { access, constants, readFile, writeFile } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Skipped, Wrong } from './step.ts'
import type { Visitor } from './visitor.ts'

/** Lets these checks sign in to the account of the test address, as one of its devices. Whoever reads the file can do it too. */
export interface Credential {
  /** The only address where it is ever used. */
  address: string
  credentialId: string
  privateKey: string
  rpId: string
  userHandle?: string
  /** When these checks made the account: its recovery codes. */
  codes?: string[]
}

/** `--account <file>`, and for the first time `--invitation <code>`. */
export interface Account {
  file: string
  invitation: string | undefined
}

const REPOSITORY = dirname(dirname(fileURLToPath(import.meta.url)))

/** The repository is public. A file inside it ends in there one day. */
export const isInRepository = (file: string, repository = REPOSITORY) => !relative(repository, resolve(file)).startsWith('..')

/** Null when there is no file yet, in a folder where it can be made: an account whose key is lost is of no use. */
export async function readCredential({ file }: Account): Promise<Credential | null> {
  const text = await readFile(file, 'utf8').catch(async (error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    await access(dirname(resolve(file)), constants.W_OK)
    return null
  })
  return text === null ? null : JSON.parse(text)
}

/** Made once for a file that is not there yet. Nobody but its owner can read it. */
export const keepCredential = ({ file }: Account, credential: Credential) => writeFile(file, `${JSON.stringify(credential, null, 2)}\n`, { mode: 0o600, flag: 'wx' })

/** Only the test address has the two invented buildings in its list, and says so. The projects of the architect are never touched. */
export async function onlyForTests(address: URL) {
  const me = await fetch(new URL('/api/me', address)).then((answer) => (answer.ok ? answer.json() : null), () => null) as { hasExamples?: true } | null
  if (!me?.hasExamples) throw new Skipped('this is not the test address: nobody signs in here')
}

interface KeyedVisitor extends Pick<Visitor, 'session'> {
  address: URL
}

/** A browser that keeps passkeys and says yes at once, as Face ID does for its owner. */
export async function giveKeys({ session, address }: KeyedVisitor, credential: Credential | null): Promise<string> {
  await session.send('WebAuthn.enable')
  const { authenticatorId } = await session.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  })
  if (!credential) return authenticatorId
  if (credential.address !== address.origin) throw new Wrong(`the file of --account is for ${credential.address}`)
  const { credentialId, privateKey, rpId, userHandle } = credential
  // A passkey counts how often it was used, and the server refuses a number that does not grow. The seconds since 1970 always do.
  const signCount = Math.floor(Date.now() / 1000)
  await session.send('WebAuthn.addCredential', { authenticatorId, credential: { credentialId, privateKey, rpId, ...(userHandle && { userHandle }), signCount, isResidentCredential: true } })
  return authenticatorId
}

/** The passkey that was just made in this browser. */
export async function takeCredential({ session, address }: KeyedVisitor, authenticatorId: string): Promise<Credential> {
  const { credentials: [made] } = await session.send('WebAuthn.getCredentials', { authenticatorId })
  if (!made?.rpId) throw new Wrong('the browser did not make a passkey')
  return { address: address.origin, credentialId: made.credentialId, privateKey: made.privateKey, rpId: made.rpId, ...(made.userHandle && { userHandle: made.userHandle }) }
}
