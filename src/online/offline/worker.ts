import { createSiteFiles, type Release } from './site-files'

/** The service worker: the app opens without a connection, and always with the files of one version. */

// Written by build.ts once every other file is made.
declare const RELEASE: Release

const scope = self as unknown as ServiceWorkerGlobalScope
const { registration, clients } = scope

const files = createSiteFiles(RELEASE, {
  caches: scope.caches,
  fetch: (request) => scope.fetch(request),
  base: registration.scope,
  pages: async () => (await clients.matchAll({ type: 'window', includeUncontrolled: true })).map(({ id }) => id),
  isFollowed: () => registration.installing !== null || registration.waiting !== null,
})

scope.addEventListener('install', (event) => event.waitUntil(files.install()))

// The first visit is kept as well: its page is taken in charge at once.
scope.addEventListener('activate', (event) => event.waitUntil(Promise.all([scope.clients.claim(), files.clean()])))

scope.addEventListener('fetch', (event) => {
  const answer = files.answer(event.request)
  if (answer) event.respondWith(answer)
})

scope.addEventListener('message', (event) => {
  const message: unknown = event.data
  if (message === 'take-over') event.waitUntil(scope.skipWaiting())
  if (message === 'started') event.waitUntil(files.clean((event.source as Client | null)?.id))
})
