import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { POLICY, written } from './hosting/headers.ts'
import { offline } from './src/online/offline/build.ts'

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

export default defineConfig({
  // Works at any address, also in a folder of a site.
  base: './',
  plugins: [unused(), react(), boot(), contentPolicy(), offline({ '': 'index.html' })],
  build: { target: 'es2023', sourcemap: false },
  worker: { format: 'es', plugins: () => [unused()] },
  test: {
    include: ['tests/**/*.test.ts'],
    // The library that lets Claude in asks for the runtime of Cloudflare.
    alias: { 'cloudflare:workers': join(import.meta.dirname, 'tests/cloudflare.ts') },
    server: { deps: { inline: ['@cloudflare/workers-oauth-provider'] } },
  },
})
