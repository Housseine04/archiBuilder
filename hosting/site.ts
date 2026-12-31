import { HEADERS } from './headers.ts'

export interface SiteFile {
  body: ArrayBuffer
  type: string
  /** Changes with the content, so that a browser asks only once for what it already has. */
  tag: string
}

/** Answers with the files of the built app. They are packed in the program: see pack.ts. */
export function siteOf(files: ReadonlyMap<string, SiteFile>) {
  return {
    fetch(request: Request): Response {
      const url = new URL(request.url)
      // Only a developer's own computer is reached without encryption.
      if (url.protocol === 'http:' && url.hostname !== 'localhost') {
        url.protocol = 'https:'
        return new Response(null, { status: 308, headers: { ...HEADERS, Location: url.href } })
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { ...HEADERS, Allow: 'GET, HEAD' } })
      const path = url.pathname
      const file = files.get(path === '/' ? '/index.html' : path)
      if (!file) return new Response('Page introuvable', { status: 404, headers: { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' } })
      const headers = {
        ...HEADERS,
        'Content-Type': file.type,
        ETag: `"${file.tag}"`,
        // The names of these files change with their content.
        'Cache-Control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      }
      const known = request.headers.get('If-None-Match')?.split(',').map((tag) => tag.trim().replace(/^W\//, ''))
      if (known?.includes(`"${file.tag}"`)) return new Response(null, { status: 304, headers })
      return new Response(request.method === 'HEAD' ? null : file.body, { headers })
    },
  }
}
