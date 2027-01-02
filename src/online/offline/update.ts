import { createStore, type Store } from '../../app/store'

export interface Update {
  /** A newer version is on this device. The page keeps its own until it is loaded again. */
  state: Store<{ isReady: boolean }>
  /** Looks for a newer version now, without waiting for the app to come back in front. */
  look(): void
  /** Loads the newer version, once everything that was changed is kept. */
  take(): Promise<void>
}

/** What is needed of the browser. */
export interface Browser {
  container: Pick<ServiceWorkerContainer, 'register' | 'controller'> & Pick<EventTarget, 'addEventListener'>
  page: Pick<Document, 'hidden' | 'addEventListener'>
  reload(): void
  /** In milliseconds since 1970. */
  now(): number
}

/** An iPad keeps an app open for days: a newer version is looked for when it comes back in front, but not more often than this. */
const PAUSE = 30 * 60 * 1000
/** After this time, a version that does not take over never will. Loading the page again is then the best that can be done. */
const PATIENCE = 4000

/** Keeps the app on the device and tells when a newer version is there. `settle` waits until every change is kept. */
export function followUpdates(address: string, settle: () => Promise<unknown>, { container, page, reload, now }: Browser): Update {
  const state = createStore({ isReady: false })
  let registration: ServiceWorkerRegistration | null = null
  let looked = now()
  let isTaking = false
  /** The first version that takes a page in charge is the one that the page runs. */
  let isOwn = container.controller === null

  const ready = () => { if (!state.get().isReady) state.set({ isReady: true }) }

  function watch(worker: ServiceWorker | null) {
    worker?.addEventListener('statechange', () => { if (worker.state === 'installed' && container.controller) ready() })
  }

  container.addEventListener('controllerchange', () => {
    if (isTaking) return reload()
    if (!isOwn) ready()
    isOwn = false
  })

  function look() {
    looked = now()
    void registration?.update().catch(() => undefined)
  }

  page.addEventListener('visibilitychange', () => { if (!page.hidden && now() - looked >= PAUSE) look() })

  container.controller?.postMessage('started')
  void container.register(address, { updateViaCache: 'none' }).then((found) => {
    registration = found
    if (found.waiting && container.controller) ready()
    watch(found.installing)
    found.addEventListener('updatefound', () => watch(found.installing))
  }, () => undefined)

  return {
    state,
    look,
    async take() {
      if (isTaking) return
      await settle()
      isTaking = true
      // Another page may have let it take over already.
      if (!registration?.waiting) return reload()
      registration.waiting.postMessage('take-over')
      setTimeout(reload, PATIENCE)
    },
  }
}

/** With the real browser, or null where the app cannot be kept: while developing, or in some private windows. */
export function startUpdates(settle: () => Promise<unknown>): Update | null {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return null
  return followUpdates(new URL('sw.js', document.baseURI).href, settle, {
    container: navigator.serviceWorker, page: document, reload: () => location.reload(), now: Date.now,
  })
}
