/** Stands in for the runtime of Cloudflare, as far as the library that lets Claude in looks at it. */
export class WorkerEntrypoint {}

Object.assign(globalThis, { Cloudflare: { compatibilityFlags: { global_fetch_strictly_public: true } } })
