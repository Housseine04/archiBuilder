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

export default defineConfig({
  // Works at any address, also in a folder of a site.
  base: './',
  plugins: [react(), contentPolicy(), offline({ '': 'index.html' })],
  build: { target: 'es2023', sourcemap: false },
  worker: { format: 'es' },
  test: {
    include: ['tests/**/*.test.ts'],
    // The library that lets Claude in asks for the runtime of Cloudflare.
    alias: { 'cloudflare:workers': join(import.meta.dirname, 'tests/cloudflare.ts') },
    server: { deps: { inline: ['@cloudflare/workers-oauth-provider'] } },
  },
})
