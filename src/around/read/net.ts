/** How the maps are asked: `fetch`, or something that answers from stored files in a test. */
export type Ask = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal | undefined }) => Promise<Response>

/** A map service that does not answer as agreed. The message is French, ready to display. */
export class MapTrouble extends Error {}

/** The real volumes of Brussels could not be read. Everything else still can. */
export class NoRealVolumes extends MapTrouble {}

/** The service answers, but has nothing at this address. */
export class NothingThere extends MapTrouble {}

/** The services by what they give, for who does not know their addresses. */
const SERVICES: Record<string, string> = {
  'best.pr.fedservices.be': 'Le registre des adresses',
  'nominatim.openstreetmap.org': "La recherche d'adresses",
  'geoservices-vector.irisnet.be': 'La carte de Bruxelles',
  'stac.overturemaps.org': 'La carte du monde',
  'overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com': 'La carte du monde',
  'tiles.mapterhorn.com': 'La carte du relief',
}

function named(url: string): string {
  const { hostname } = new URL(url)
  const service = SERVICES[hostname]
  return service ? `${service} (${hostname})` : hostname
}

const trouble = (url: string, why: string) => new MapTrouble(`${named(url)} ${why}`)

async function asked(ask: Ask, url: string, headers: Record<string, string>, signal: AbortSignal | undefined, status: number): Promise<Response> {
  const answer = await ask(url, { headers, signal }).catch((error: unknown) => {
    if (signal?.aborted) throw error
    throw trouble(url, 'ne répond pas. Vérifiez la connexion et réessayez.')
  })
  if (answer.status === status) return answer
  // What follows is not read: without the status asked, it can be a whole file of hundreds of gigabytes.
  void answer.body?.cancel()
  if (answer.status === 404) throw new NothingThere(`${named(url)} ne trouve pas ces données.`)
  throw trouble(url, `a répondu par une erreur (${answer.status}). Réessayez plus tard.`)
}

export const get = (ask: Ask, url: string, signal?: AbortSignal): Promise<Response> => asked(ask, url, {}, signal, 200)

/** A part of a large file. A negative `from` counts from the end. */
export async function part(ask: Ask, url: string, from: number, size: number, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const range = from < 0 ? `bytes=${from}` : `bytes=${from}-${from + size - 1}`
  const answer = await asked(ask, url, { Range: range }, signal, 206)
  return new Uint8Array(await answer.arrayBuffer())
}

export async function unpacked(bytes: Uint8Array<ArrayBuffer>, format: 'gzip' | 'deflate-raw'): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format))).arrayBuffer())
}

export async function packed(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
}
