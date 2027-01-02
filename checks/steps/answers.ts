import { MAP_HOSTS } from '../../src/around/disclose.ts'
import { must, Skipped, type ServerStep } from '../step.ts'

/** One year, in seconds. */
const YEAR = 31_536_000
/** What a page may be allowed to use: nothing of another site but the maps that the architect asks for, and no script written in the page. */
const OWN = new Set(["'self'", "'none'", "'wasm-unsafe-eval'", 'blob:', 'data:'])
const MAPS = new Set<string>(MAP_HOSTS)

const TYPES: Record<string, string> = {
  css: 'text/css', html: 'text/html', js: 'text/javascript', png: 'image/png', svg: 'image/svg+xml', wasm: 'application/wasm', webmanifest: 'application/manifest+json', woff2: 'font/woff2',
}
/** A file that Vite named after its content, as written in a page, a script or a style. */
const NAMED = /[\w.-]+-[\w-]{8}\.(?:js|css|wasm|png|svg|woff2)\b/g
/** Far more than the app has. */
const MOST_FILES = 200

function protects(headers: Headers, what: string) {
  const says = (name: string) => headers.get(name) ?? ''
  const policy = says('content-security-policy').split(';').map((part) => part.trim().split(/\s+/))
  must(policy.some(([name, ...from]) => name === 'default-src' && from.join() === "'none'"), `${what}: what the page may load is not limited`)
  const other = policy.flatMap(([name, ...from]) => from.filter((source) => !OWN.has(source) && !(name === 'connect-src' && MAPS.has(source))).map((source) => `${name} ${source}`))
  must(other.length === 0, `${what}: the page may use something else than its own site: ${other.join(', ')}`)
  must(policy.some(([name, ...from]) => name === 'frame-ancestors' && from.join() === "'none'"), `${what}: another site may show the app inside its own page`)
  must(Number(/max-age=(\d+)/.exec(says('strict-transport-security'))?.[1] ?? 0) >= YEAR, `${what}: the browser does not remember to stay on the encrypted address`)
  must(says('x-content-type-options') === 'nosniff', `${what}: x-content-type-options is « ${says('x-content-type-options')} »`)
  must(says('referrer-policy') === 'no-referrer', `${what}: the address is told to the sites that one goes to`)
  must(says('x-robots-tag').includes('noindex'), `${what}: a search engine may list the app`)
}

async function load(address: URL, path: string): Promise<{ text: string; headers: Headers }> {
  const response = await fetch(new URL(path, address))
  const bytes = Buffer.from(await response.arrayBuffer())
  must(response.status === 200, `${path} does not load: the server answers ${response.status}`)
  must(bytes.length > 0, `${path} is empty`)
  const type = response.headers.get('content-type') ?? ''
  const wanted = TYPES[path.split('.').at(-1)!] ?? 'text/'
  must(type.startsWith(wanted), `${path} arrives as « ${type} » instead of « ${wanted} »`)
  return { text: bytes.toString(), headers: response.headers }
}

export const answers: ServerStep[] = [
  {
    name: 'the page is delivered, and protected', on: 'server', limit: 20,
    async run(address) {
      const response = await fetch(address)
      must(response.status === 200, `the server answers ${response.status} instead of the app`)
      must(response.headers.get('content-type') === 'text/html; charset=utf-8', `the page arrives as « ${response.headers.get('content-type')} »`)
      must(response.headers.get('cache-control') === 'no-cache', 'a new version would not reach a browser that has the old one')
      protects(response.headers, 'the page')
      must(/<html lang="fr">/.test(await response.text()), 'the page does not say that it is in French')
      // Added by the host and not by the app: some browsers, but not Safari, then tell it about lost connections.
      const reports = /"url":"https:\/\/([^/"]+)/.exec(response.headers.get('report-to') ?? '')?.[1]
      return reports && `the host adds a header that asks browsers to report lost connections to ${reports}`
    },
  },
  {
    name: 'the address without encryption leads to the encrypted one', on: 'server', limit: 20,
    async run(address) {
      if (address.protocol === 'http:') throw new Skipped('this copy is served without encryption')
      const plain = new URL('/quelque-part?a=1', address)
      plain.protocol = 'http:'
      const response = await fetch(plain, { redirect: 'manual' }).catch(() => { throw new Skipped('this machine cannot ask without encryption') })
      plain.protocol = 'https:'
      must([301, 308].includes(response.status), `without encryption the server answers ${response.status}`)
      must(response.headers.get('location') === plain.href, `without encryption one is sent to ${response.headers.get('location')}`)
    },
  },
  {
    name: 'every file of the app loads', on: 'server', limit: 60,
    async run(address) {
      const known = new Set(['/index.html'])
      // One after the other: this is a check, not a load. The set grows while it is read.
      for (const path of known) {
        const { text, headers } = await load(address, path)
        const isNamed = path.startsWith('/assets/')
        if (isNamed) must(/max-age=31536000.*immutable/.test(headers.get('cache-control') ?? ''), `${path} is asked again at each visit`)
        if (isNamed || path === '/index.html') protects(headers, path)
        if (path.endsWith('.html')) for (const [, file] of text.matchAll(/(?:src|href)="([^"#]+)"/g)) known.add(new URL(file!, new URL(path, address)).pathname)
        if (path.endsWith('.webmanifest')) for (const { src } of (JSON.parse(text) as { icons: Array<{ src: string }> }).icons) known.add(new URL(src, new URL(path, address)).pathname)
        if (/\.(js|css|html)$/.test(path)) for (const [file] of text.matchAll(NAMED)) known.add(`/assets/${file}`)
        must(known.size < MOST_FILES, `the app has more than ${MOST_FILES} files`)
      }
      const tag = (await load(address, '/index.html')).headers.get('etag')
      const again = await fetch(new URL('/index.html', address), { headers: tag ? { 'If-None-Match': tag } : {} })
      must(again.status === 304, 'a browser that has the page receives it again')
      return `${known.size} files`
    },
  },
  {
    name: 'a file is reached at its own address only', on: 'server', limit: 20,
    async run(address) {
      // The files are stored beside the program under the name of their content, which is also their tag.
      const tag = (await load(address, '/boot.js')).headers.get('etag')?.replaceAll('"', '')
      must(tag !== undefined && tag !== '', 'boot.js has no tag')
      const response = await fetch(new URL(`/${tag}`, address))
      must(response.status === 404, `under the name of its content, a stored file answers ${response.status}`)
      protects(response.headers, 'the answer for a stored file')
    },
  },
  {
    name: 'an address that does not exist is answered in French', on: 'server', limit: 20,
    async run(address) {
      const response = await fetch(new URL('/cette-page-n-existe-pas', address))
      const text = await response.text()
      must(response.status === 404, `the server answers ${response.status} instead of 404`)
      must(text.includes('introuvable'), `the page says « ${text.slice(0, 80)} »`)
      must(/charset=utf-8/i.test(response.headers.get('content-type') ?? ''), 'its accents may be wrong')
      protects(response.headers, 'the page that does not exist')
    },
  },
]
