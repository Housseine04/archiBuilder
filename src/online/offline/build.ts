import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import type { Plugin } from 'vite'
import type { Release, SiteFile } from './site-files'

/** Where the service worker is served. It commands everything in its folder, and is asked again at every visit. */
const NAME = 'sw.js'
/** Nobody needs them without a connection. */
const LEFT = new Set(['robots.txt'])

const hash = (content: string | Uint8Array) => createHash('sha256').update(content).digest('base64')

/** Makes the service worker with the list of every file of this version. `pages` gives the file of each address. */
export function offline(pages: Release['pages']): Plugin {
  let publicDir = ''
  return {
    name: 'offline',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir
    },
    buildStart() {
      this.emitFile({ type: 'chunk', id: join(import.meta.dirname, 'worker.ts'), fileName: NAME })
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const worker = bundle[NAME]
        if (worker?.type !== 'chunk') throw new Error('The service worker was not made')
        if (worker.imports.length > 0) throw new Error(`The service worker must stay in one file, but it needs ${worker.imports.join(', ')}`)
        const made = Object.values(bundle).filter((file) => file !== worker).map((file): SiteFile => [file.fileName, `sha256-${hash(file.type === 'chunk' ? file.code : file.source)}`])
        const files = [...made, ...publicFiles(publicDir)].filter(([path]) => !LEFT.has(path)).sort(([a], [b]) => (a < b ? -1 : 1))
        // The worker itself counts: the same files served in another way are another version.
        const version = createHash('sha256').update(JSON.stringify([files, worker.code])).digest('hex').slice(0, 12)
        worker.code = `const RELEASE = ${JSON.stringify({ version, files, pages } satisfies Release)};\n${worker.code}`
      },
    },
  }
}

function publicFiles(folder: string): SiteFile[] {
  if (!existsSync(folder)) return []
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map(({ parentPath, name }) => join(parentPath, name))
    .map((file): SiteFile => [relative(folder, file).split(sep).join('/'), `sha256-${hash(readFileSync(file))}`])
}
