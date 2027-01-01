import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { extname, join, relative, sep } from 'node:path'
import { brotliCompressSync, constants } from 'node:zlib'

/** Puts the built app and the program that serves it in .site, ready for `wrangler deploy`. */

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

const root = join(import.meta.dirname, '..')
const [from, to] = [join(root, 'dist'), join(root, '.site')]
rmSync(to, { recursive: true, force: true })
mkdirSync(to)

const files = readdirSync(from, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name))
  .sort()
const lines = files.map((file, i) => {
  const type = TYPES[extname(file)]
  if (!type) throw new Error(`No type is known for ${file}`)
  const plain = readFileSync(file)
  // The free plan takes 3 MB, compressed: Brotli leaves more room in it than the gzip of Cloudflare.
  const small = brotliCompressSync(plain, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: plain.length } })
  const isPacked = small.length < plain.length * 0.95
  writeFileSync(join(to, `${i}.bin`), isPacked ? small : plain)
  const tag = createHash('sha256').update(plain).digest('hex').slice(0, 32)
  return `  [${JSON.stringify(`/${relative(from, file).split(sep).join('/')}`)}, { body: file${i}, type: ${JSON.stringify(type)}, tag: '${tag}'${isPacked ? ', isPacked: true' : ''} }],`
})
writeFileSync(join(to, 'index.ts'), `import { siteOf } from '../hosting/site.ts'
import { appOf } from '../server'
${files.map((_, i) => `import file${i} from './${i}.bin'`).join('\n')}

export { AccountObject, ClaudeObject, FilesObject, ProjectObject } from '../server'
export default appOf(siteOf(new Map([
${lines.join('\n')}
])))
`)
