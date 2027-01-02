import { startAuthentication, startRegistration } from '@simplewebauthn/browser'
import { VERSION } from '../app/version'
import { createClient } from './api'
import type { Signals } from './connection'
import { openCopies } from './database'
import { createOnline, type Online } from './online'
import { FORMAT } from './types'

const signals: Signals = {
  isOnline: () => navigator.onLine,
  isHidden: () => document.hidden,
  onChange(listener) {
    const places = [[window, 'online'], [window, 'offline'], [document, 'visibilitychange']] as const
    for (const [place, name] of places) place.addEventListener(name, listener)
    return () => { for (const [place, name] of places) place.removeEventListener(name, listener) }
  },
}

/** With the real network, storage and passkeys of this device. */
export const startOnline = (): Online => createOnline({
  client: createClient((address, init) => fetch(address, init)),
  passkeys: { create: startRegistration, get: startAuthentication },
  copies: openCopies(),
  signals,
  alone: (work) => (navigator.locks ? navigator.locks.request('archibuilder-library', work) : work()),
  socket: (project, since) => new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/projects/${encodeURIComponent(project)}/live?since=${since}&${FORMAT.query}=${VERSION}`),
})
