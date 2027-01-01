/**
 * The official 3D buildings of Brussels refuse the pages of other sites, so our own server passes them on, a part at a time.
 * It asks only what is named here, adds nothing that says who asks, and reads nothing of what it passes.
 * This file is for the server: it needs nothing else. It must only be called for an architect who is signed in.
 */

const HOST = 'https://urbisdownload.datastore.brussels'
const EDITIONS = `${HOST}/atomfeed/e9ec2aa4-cffd-11ee-bccc-00090ffe0001-en.xml`
/** More than the buildings of the densest square kilometre, packed: about 2 MB. */
const LARGEST = 16_000_000

const refusal = (status: number, why: string) => new Response(why, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })

/**
 * From a request to `…/editions` or `…/148170/20261205` with a range, to the request to send. A Response is a refusal to give back as it is.
 * `path` is what follows the address that the server chose for this service.
 */
export function relay(request: Request, path: string): Request | Response {
  if (request.method !== 'GET') return refusal(405, 'Lecture seule.')
  const range = request.headers.get('Range') ?? ''
  const [, first, last, tail] = /^bytes=(?:(\d{1,12})-(\d{1,12})|-(\d{1,8}))$/.exec(range) ?? []
  const size = tail === undefined ? Number(last) - Number(first) + 1 : Number(tail)
  if (!(size > 0 && size <= LARGEST)) return refusal(416, 'Une partie du fichier doit être demandée.')
  const [, square, edition] = /^\/(\d{6})\/(\d{8})$/.exec(path) ?? []
  const from = path === '/editions' ? EDITIONS
    : square && edition ? `${HOST}/UrbIS/Vector/M8/UrbIS-Buildings3D/SHP/UrbISBuildings3D_31370_SHP_${square}_${edition}.zip` : null
  // Led elsewhere, the answer is not a part of the file: `passed` refuses it.
  return from ? new Request(from, { headers: { Range: range }, redirect: 'manual' }) : refusal(404, 'Adresse inconnue.')
}

/** What the service answered, without anything of its own but the bytes. */
export function passed(answer: Response): Response {
  if (answer.status !== 206) {
    void answer.body?.cancel()
    return refusal(answer.status === 404 ? 404 : 502, 'Le service de Bruxelles ne donne pas ce fichier.')
  }
  const headers = new Headers({ 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, no-store' })
  for (const name of ['Content-Length', 'Content-Range']) {
    const value = answer.headers.get(name)
    if (value) headers.set(name, value)
  }
  return new Response(answer.body, { status: 206, headers })
}
