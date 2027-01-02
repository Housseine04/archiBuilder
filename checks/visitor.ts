import { chromium, type Browser, type BrowserContextOptions, type CDPSession, type Page } from '@playwright/test'
import { MAP_HOSTS } from '../src/around/disclose.ts'
import type { BrowserStep, DeviceName } from './step.ts'

const DEVICES: Record<DeviceName, BrowserContextOptions> = {
  ipad: { viewport: { width: 1366, height: 1024 }, hasTouch: true },
  laptop: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
}

/** Someone who opens the app for the first time on one device. */
export interface Visitor {
  device: DeviceName
  address: URL
  page: Page
  /** Pixels for one point of the screen. */
  sharpness: number
  /** For the fingers and the Pencil. */
  session: CDPSession
  /** What went to another site, and what the console said, since the app was opened. */
  outside: string[]
  complaints: string[]
  leave(): Promise<void>
}

export const launch = (): Promise<Browser> => chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })

export async function visit(browser: Browser, address: URL, device: DeviceName, { sharpness, isStranger, asksMaps }: Pick<BrowserStep, 'sharpness' | 'isStranger' | 'asksMaps'>): Promise<Visitor> {
  const context = await browser.newContext({ ...DEVICES[device], locale: 'fr-FR', deviceScaleFactor: sharpness || 1 })
  const outside: string[] = []
  const complaints: string[] = []
  const isMap = (url: string) => asksMaps === true && MAP_HOSTS.some((host) => url.startsWith(`${host}/`))
  // Also what the worker asks for.
  context.on('request', (request) => {
    const url = request.url().replace(/^blob:/, '')
    if (!url.startsWith('data:') && new URL(url).origin !== address.origin && !isMap(url)) outside.push(url)
  })
  context.on('response', (response) => { if (response.status() >= 400 && !isMap(response.url())) complaints.push(`${response.status()} for ${response.url()}`) })
  context.on('console', (message) => {
    const text = message.text()
    // These errors are provoked: see below, and the steps that cut the connection.
    const isProvoked = (sharpness === 0 && /webgl/i.test(text)) || text.includes('ERR_INTERNET_DISCONNECTED')
    if (message.type() === 'error' && !isProvoked && !isMap(message.location().url)) complaints.push(text)
  })
  context.on('weberror', (error) => complaints.push(error.error().message))
  if (sharpness === 0) await context.addInitScript(withoutPicture)
  if (!isStranger) await context.addInitScript(withExamples)
  const page = await context.newPage()
  return { device, address, page, sharpness: sharpness || 1, session: await context.newCDPSession(page), outside, complaints, leave: () => context.close() }
}

/** Runs in the page, as on a device that cannot show 3D. */
function withoutPicture() {
  const { getContext } = HTMLCanvasElement.prototype
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...more: unknown[]) {
    return kind === 'webgl2' ? null : Reflect.apply(getContext, this, [kind, ...more])
  } as typeof getContext
}

/** Runs in the page. The main address asks to sign in first: there is then no building to check before somebody has an account. */
function withExamples() {
  const ask = window.fetch.bind(window)
  window.fetch = async (what, more) => {
    const answer = await ask(what, more)
    if (new URL(what instanceof Request ? what.url : what, location.href).pathname !== '/api/me') return answer
    const me = await answer.clone().json().catch(() => null) as { isSignedIn?: boolean } | null
    return me?.isSignedIn === false ? Response.json({ ...me, hasExamples: true }) : answer
  }
}
