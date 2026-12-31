import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/** Nothing leaves the site: the browser itself refuses any other address. */
const POLICY = {
  'default-src': "'none'",
  // The geometry library is WebAssembly.
  'script-src': "'self' 'wasm-unsafe-eval'",
  'worker-src': "'self'",
  'style-src': "'self'",
  'img-src': "'self' blob:",
  'connect-src': "'self'",
  'manifest-src': "'self'",
  'base-uri': "'none'",
  'form-action': "'none'",
}

/** What only the answer of the server can say. It also covers the script of the worker, which the page cannot. */
const HEADERS = `/*
  Content-Security-Policy: ${rules({ ...POLICY, 'frame-ancestors': "'none'" })}
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  X-Robots-Tag: noindex, nofollow
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`

function rules(policy: Record<string, string>): string {
  return Object.entries(policy).map(([what, from]) => `${what} ${from}`).join('; ')
}

function contentPolicy(): Plugin {
  return {
    name: 'content-policy',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: HEADERS })
    },
    transformIndexHtml: (_, { server }) => {
      // While developing, the server writes scripts and styles in the page and talks to it.
      const policy = server ? { ...POLICY, 'script-src': "'self' 'unsafe-inline' 'wasm-unsafe-eval'", 'style-src': "'self' 'unsafe-inline'", 'connect-src': "'self' ws:" } : POLICY
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: rules(policy) }, injectTo: 'head-prepend' }]
    },
  }
}

export default defineConfig({
  // Works at any address, also in a folder of a site.
  base: './',
  plugins: [react(), contentPolicy()],
  build: { target: 'es2023', sourcemap: false },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'] },
})
