import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { POLICY, written } from './hosting/headers.ts'
import { packed } from './hosting/packed.ts'
import { offline } from './src/online/offline/build.ts'

const ALONE = 'tests/gesture-speed.test.ts'

function contentPolicy(): Plugin {
  return {
    name: 'content-policy',
    transformIndexHtml: (_, { server }) => {
      // While developing, the server writes scripts and styles in the page and talks to it.
      const policy = server ? { ...POLICY, 'script-src': "'self' 'unsafe-inline' 'wasm-unsafe-eval'", 'style-src': "'self' 'unsafe-inline'", 'connect-src': `${POLICY['connect-src']} ws:` } : POLICY
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: written(policy) }, injectTo: 'head-prepend' }]
    },
  }
}

/** What opens the page again when a file is missing: alone in its file, always under the same name, and before everything else. */
function boot(): Plugin {
  const NAME = 'boot.js'
  return {
    name: 'boot',
    apply: 'build',
    buildStart() {
      this.emitFile({ type: 'chunk', id: join(import.meta.dirname, 'src/app/boot.ts'), fileName: NAME })
    },
    generateBundle(_, bundle) {
      const made = bundle[NAME]
      if (made?.type !== 'chunk' || made.imports.length > 0 || made.exports.length > 0) throw new Error(`${NAME} must stand alone`)
    },
    transformIndexHtml: () => [{ tag: 'script', attrs: { src: `./${NAME}` }, injectTo: 'head-prepend' }],
  }
}

/** What the PDF library brings to print web pages and pictures of its own. The sheets are drawn with lines and need none of it. */
function unused(): Plugin {
  const NAMES = new Set(['html2canvas', 'canvg', 'dompurify'])
  const EMPTY = '\0unused'
  return {
    name: 'unused',
    apply: 'build',
    enforce: 'pre',
    resolveId: (id) => (NAMES.has(id) ? EMPTY : null),
    load: (id) => (id === EMPTY ? 'export default undefined' : null),
  }
}

/**
 * What a first visit loads before its first screen, and the most that this may weigh as it is sent, in kB. The page of the architect needs React
 * (60 kB) and the core (95 kB), which draws and checks each project of the list: it cannot go under 150. The page of a client has neither the
 * screens of the app nor what changes a project.
 */
const FIRST = [
  { name: 'The first page', from: 'src/app/start.tsx', most: 230 },
  { name: 'The page of a client link', from: 'src/app/online/guest.tsx', most: 185 },
]

/** Says what each first screen waits for, and stops the build above its limit. */
function firstLoads(): Plugin {
  return {
    name: 'first-loads',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const chunks = Object.values(bundle).filter((file) => file.type === 'chunk')
        const weights = new Map<string, number>()
        const sent = (name: string) => {
          const file = bundle[name]!
          if (!weights.has(name)) weights.set(name, packed(Buffer.from(file.type === 'chunk' ? file.code : file.source)).length)
          return weights.get(name)!
        }
        for (const { name, from, most } of FIRST) {
          const own = chunks.filter(({ facadeModuleId: id, fileName }) => fileName === 'boot.js' || id?.endsWith('/index.html') || id === join(import.meta.dirname, from))
          if (own.length < 3) this.error(`${from} is no longer loaded on its own: what ${name.toLowerCase()} loads cannot be said.`)
          const needed = new Set(['index.html'])
          const add = (chunk: (typeof chunks)[number]) => {
            if (needed.has(chunk.fileName)) return
            needed.add(chunk.fileName)
            for (const style of chunk.viteMetadata?.importedCss ?? []) needed.add(style)
            for (const file of chunk.imports) add(bundle[file] as typeof chunk)
          }
          own.forEach(add)
          const sizes = [...needed].map((file) => [file, sent(file)] as const).sort(([, a], [, b]) => b - a)
          const all = Math.round(sizes.reduce((sum, [, size]) => sum + size, 0) / 1000)
          if (all > most) this.error(`${name} is ${all} kB as it is sent, and ${most} at most. Load later what its first screen does not show, or raise the limit and say why. It loads: ${sizes.map(([file, size]) => `${file} ${Math.round(size / 1000)}`).join(', ')}.`)
          this.info(`${name}: ${all} kB as it is sent, of ${most} at most.`)
        }
      },
    },
  }
}

export default defineConfig({
  // Works at any address, also in a folder of a site.
  base: './',
  plugins: [unused(), react(), boot(), contentPolicy(), offline({ '': 'index.html' }), firstLoads()],
  build: { target: 'es2023', sourcemap: false },
  worker: { format: 'es', plugins: () => [unused()] },
  test: {
    // The library that lets Claude in asks for the runtime of Cloudflare.
    alias: { 'cloudflare:workers': join(import.meta.dirname, 'tests/cloudflare.ts') },
    server: { deps: { inline: ['@cloudflare/workers-oauth-provider'] } },
    // What measures the time of one gesture runs once the other files are done, so that none of them slows it.
    projects: [
      { extends: true, test: { name: 'tests', include: ['tests/**/*.test.ts'], exclude: [ALONE] } },
      { extends: true, test: { name: 'alone', include: [ALONE], sequence: { groupOrder: 1 } } },
    ],
  },
})
