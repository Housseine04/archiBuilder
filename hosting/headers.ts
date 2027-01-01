import { MAP_HOSTS } from '../src/around/disclose.ts'

/** Nothing leaves the site, except what the architect asks the services of maps: the browser itself refuses any other address. */
export const POLICY = {
  'default-src': "'none'",
  // The geometry library is WebAssembly.
  'script-src': "'self' 'wasm-unsafe-eval'",
  'worker-src': "'self'",
  'style-src': "'self'",
  'img-src': "'self' blob:",
  'connect-src': ["'self'", ...MAP_HOSTS].join(' '),
  'manifest-src': "'self'",
  'base-uri': "'none'",
  'form-action': "'none'",
}

export const written = (policy: Record<string, string>): string =>
  Object.entries(policy).map(([what, from]) => `${what} ${from}`).join('; ')

/** Sent with every file. Here the policy also covers the script of the worker, which the page cannot do. */
export const HEADERS = {
  'Content-Security-Policy': written({ ...POLICY, 'frame-ancestors': "'none'" }),
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}
