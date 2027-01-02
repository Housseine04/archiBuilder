import { HEADERS } from './headers.ts'

export interface SiteFile {
  type: string
  /** The body is stored compressed with Brotli, which every browser that the app runs in can read. */
  isPacked?: boolean
  /** Changes with the content, so that a browser asks only once for what it already has. The body is stored under this name. */
  tag: string
}

/** Where the bodies are: the static files of the Worker, which only the program reaches. */
export interface Stored {
  fetch(address: string): Promise<Response>
}

const missing = () => new Response('Page introuvable', { status: 404, headers: { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })

/** Answers with the files of the built app. They are kept beside the program: see pack.ts. */
export function siteOf(files: ReadonlyMap<string, SiteFile>) {
  return {
    async fetch(request: Request, stored: Stored): Promise<Response> {
      const url = new URL(request.url)
      // Only a developer's own computer is reached without encryption.
      if (url.protocol === 'http:' && url.hostname !== 'localhost') {
        url.protocol = 'https:'
        return new Response(null, { status: 308, headers: { ...HEADERS, Location: url.href } })
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { ...HEADERS, Allow: 'GET, HEAD' } })
      const path = url.pathname
      const file = files.get(path === '/' ? '/index.html' : path)
      // It may be there a moment later: for some seconds after an upload, the old version still answers too.
      if (!file) return missing()
      const headers = {
        ...HEADERS,
        'Content-Type': file.type,
        ETag: `"${file.tag}"`,
        ...(file.isPacked && { 'Content-Encoding': 'br' }),
        // The names of these files change with their content.
        'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      }
      const known = request.headers.get('If-None-Match')?.split(',').map((tag) => tag.trim().replace(/^W\//, ''))
      if (known?.includes(`"${file.tag}"`)) return new Response(null, { status: 304, headers })
      // Without `manual`, Cloudflare would compress once more what is already compressed.
      const init: ResponseInit & { encodeBody?: 'manual' } = { headers, ...(file.isPacked && { encodeBody: 'manual' }) }
      if (request.method === 'HEAD') return new Response(null, init)
      const kept = await stored.fetch(new URL(`/${file.tag}`, url).href).catch(() => null)
      return kept?.ok ? new Response(kept.body, init) : missing()
    },
  }
}
