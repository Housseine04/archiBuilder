import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'

/** A passkey as an iPad would keep it: it answers a challenge for one host, after the face was recognised. */

const url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url')
const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest()

/** The little of CBOR that a registration needs. */
function cbor(data: number | string | Uint8Array | Map<unknown, unknown>): Buffer {
  const head = (kind: number, size: number) => (size < 24 ? Buffer.from([kind << 5 | size]) : size < 256 ? Buffer.from([kind << 5 | 24, size]) : Buffer.from([kind << 5 | 25, size >> 8, size & 255]))
  if (typeof data === 'number') return data >= 0 ? head(0, data) : head(1, -1 - data)
  if (typeof data === 'string') return Buffer.concat([head(3, Buffer.byteLength(data)), Buffer.from(data)])
  if (data instanceof Map) return Buffer.concat([head(5, data.size), ...[...data].flatMap(([key, value]) => [cbor(key as string), cbor(value as string)])])
  return Buffer.concat([head(2, data.length), data])
}

const [PRESENT, VERIFIED, NEW_KEY] = [1, 4, 64]

export interface Options {
  challenge: string
  rpId?: string
  rp?: { id?: string }
}

export function createPasskey() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const { x, y } = publicKey.export({ format: 'jwk' })
  const id = randomBytes(32)
  const key = cbor(new Map<number, number | Buffer>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(x!, 'base64url')], [-3, Buffer.from(y!, 'base64url')]]))

  // The counter of an Apple passkey stays at 0: it cannot tell that an answer is sent a second time.
  const seen = (host: string, flags: number) => Buffer.concat([sha256(host), Buffer.from([flags]), Buffer.alloc(4)])
  const client = (type: string, challenge: string, origin: string) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }))
  const shared = { id: url(id), rawId: url(id), type: 'public-key', clientExtensionResults: {} }

  return {
    id: shared.id,
    make({ challenge, rp }: Options, origin: string, isVerified = true) {
      const data = Buffer.concat([seen(rp!.id!, PRESENT | NEW_KEY | (isVerified ? VERIFIED : 0)), Buffer.alloc(16), Buffer.from([0, id.length]), id, key])
      const attestation = cbor(new Map<string, unknown>([['fmt', 'none'], ['attStmt', new Map()], ['authData', data]]))
      return { ...shared, response: { clientDataJSON: url(client('webauthn.create', challenge, origin)), attestationObject: url(attestation), transports: ['internal'] } }
    },
    answer({ challenge, rpId }: Options, origin: string, isVerified = true) {
      const data = seen(rpId!, PRESENT | (isVerified ? VERIFIED : 0))
      const asked = client('webauthn.get', challenge, origin)
      const signature = sign('sha256', Buffer.concat([data, sha256(asked)]), privateKey)
      return { ...shared, response: { clientDataJSON: url(asked), authenticatorData: url(data), signature: url(signature) } }
    },
  }
}

export type Passkey = ReturnType<typeof createPasskey>
