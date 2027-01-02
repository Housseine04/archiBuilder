import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { extname, join, relative, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
import { build } from 'vite'
import { packed } from './packed.ts'

/**
 * Puts the built app and the program that serves it in .site, ready for `wrangler deploy`: the program in index.ts, and the files of the app
 * beside it in `files`, as the static files of the Worker. The free plan takes 3 MB, compressed, for the program alone.
 */

const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.pfb': 'application/octet-stream',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
}

/** In KiB, compressed. Cloudflare refuses a program above 3000, as wrangler counts it. */
const MOST_PROGRAM = 2900

const root = join(import.meta.dirname, '..')
const [from, to] = [join(root, 'dist'), join(root, '.site')]
const kept = join(to, 'files')
rmSync(to, { recursive: true, force: true })
mkdirSync(kept, { recursive: true })

const files = readdirSync(from, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name))
  .sort()
let sent = 0
const lines = files.map((file) => {
  const type = TYPES[extname(file)]
  if (!type) throw new Error(`No type is known for ${file}`)
  const plain = readFileSync(file)
  const small = packed(plain)
  const isPacked = small.length < plain.length * 0.95
  const tag = createHash('sha256').update(plain).digest('hex').slice(0, 32)
  writeFileSync(join(kept, tag), isPacked ? small : plain)
  sent += isPacked ? small.length : plain.length
  return `  [${JSON.stringify(`/${relative(from, file).split(sep).join('/')}`)}, { type: ${JSON.stringify(type)}, tag: '${tag}'${isPacked ? ', isPacked: true' : ''} }],`
})
const program = join(to, 'index.ts')
writeFileSync(program, `import { siteOf } from '../hosting/site.ts'
import { appOf } from '../server'

export { AccountObject, ClaudeObject, FilesObject, ProjectObject } from '../server'
export default appOf(siteOf(new Map([
${lines.join('\n')}
])))
`)

/** The program in one file, as wrangler makes it before the upload. Wrangler leaves out more of the comments: it counts about a tenth less. */
async function programSize(): Promise<number> {
  const conditions = ['workerd', 'worker', 'browser']
  const made = await build({
    configFile: false,
    root,
    logLevel: 'warn',
    resolve: { conditions },
    ssr: { noExternal: true, target: 'webworker', resolve: { conditions } },
    build: { ssr: program, write: false, minify: false, rolldownOptions: { external: ['cloudflare:workers', /^node:/] } },
  })
  const parts = [made].flat().flatMap((one) => ('output' in one ? one.output : [])).map((file) => Buffer.from(file.type === 'chunk' ? file.code : file.source))
  return gzipSync(Buffer.concat(parts)).length
}

const kib = (bytes: number) => `${Math.round(bytes / 1024)} KiB`
const size = await programSize()
console.log(`The program: about ${kib(size)} compressed, of ${MOST_PROGRAM} at most. Beside it, the ${files.length} files of the app: ${kib(sent)} as they are sent.`)
if (size > MOST_PROGRAM * 1024) {
  console.error(`The program is too large for the free plan of Cloudflare: about ${kib(size)} compressed, and ${MOST_PROGRAM} at most. See what the server imports.`)
  process.exit(1)
}
