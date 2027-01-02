import { beforeEach, expect, test, vi } from 'vitest'
import { emptyProject } from '../src/project'
import type { Device, Invitation, SignedIn } from '../src/online/types'
import type { ClaudeAccount, Work } from '../src/reading/exchange'
import { createClaude } from './connector-claude'
import { letIn, wholeWay, withSheet } from './connector-way'
import { createBrowser, DAY, MINUTE, put, signedIn, type Browser, type Server } from './server-kit'
import { createPasskey } from './server-passkey'

/** The way in, with the real library for the tokens and the real client of the protocol. */

const ORIGIN = 'https://app.example.org'
const BACK = 'https://claude.ai/api/mcp/auth_callback'

/** What programs say of themselves, each at its own address. The one of Claude is invented too. */
const PROGRAMS: Record<string, { name: string; back: string }> = {
  'https://claude.ai/an-invented-client.json': { name: 'Claude', back: BACK },
  'https://elsewhere.example/client.json': { name: 'Claude', back: 'https://elsewhere.example/back' },
  'https://elsewhere.example/answers-to-claude.json': { name: 'Claude', back: BACK },
  'https://elsewhere.example/long-name.json': { name: `Claude » ? ${'Votre session a expiré. '.repeat(20)}`, back: BACK },
  'https://elsewhere.example/turned-name.json': { name: 'Claude\u202e edualC', back: BACK },
  'https://elsewhere.example/two-lines.json': { name: 'Claude\nAutorisez.', back: BACK },
}
const [CLAUDE, ELSEWHERE, NAMESAKE, ...DISGUISED] = Object.keys(PROGRAMS) as [string, string, string, ...string[]]

beforeEach(() => {
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const address = new Request(input).url
    const { name, back } = PROGRAMS[address]!
    return Response.json({ client_id: address, client_name: name, redirect_uris: [back], token_endpoint_auth_method: 'none' })
  })
  return () => vi.unstubAllGlobals()
})

const claudeOf = (server: Server, client = CLAUDE) => createClaude({ address: `${ORIGIN}/mcp`, answer: server.answer, client, back: PROGRAMS[client]!.back })
const kept = async (server: Server, what: string) => (await server.tokens.list({ prefix: what })).keys.length
const connections = async (browser: Browser) => (await browser.ask<ClaudeAccount>('GET /api/claude')).connections

/** A second device of the architect, added from the first one. */
async function withLaptop() {
  const { server, iPad, ...more } = await signedIn()
  const [laptop, key] = [createBrowser(server), createPasskey()]
  await laptop.register({ invitation: (await iPad.ask<Invitation>('POST /api/devices/invitation')).code }, key, 'Portable')
  const { devices, sessions } = await iPad.ask<{ devices: Device[]; sessions: SignedIn[] }>('GET /api/devices')
  return { server, iPad, ...more, laptop, key, device: devices.find(({ name }) => name === 'Portable')!.id, session: sessions.find(({ isThis }) => !isThis)!.id }
}

test('the whole way: let in, read, change, taken back by the architect, and out', async () => {
  const { server, iPad } = await signedIn()
  await wholeWay(iPad, claudeOf(server))
  expect([await kept(server, 'grant:'), await kept(server, 'token:')]).toEqual([0, 0])
})

test('only the architect says yes, and only to Claude', async () => {
  const { server, iPad } = await signedIn()
  const query = await claudeOf(server).ask()
  const stranger = createBrowser(server)
  for (const what of ['POST /api/claude/entrance', 'POST /api/claude/entrance/yes']) expect(await stranger.ask(what, { query })).toMatchObject({ code: 'signed-out' })
  // A page of another site cannot say yes in her name.
  expect(await iPad.ask('POST /api/claude/entrance/yes', { query }, { Origin: 'https://evil.example' })).toMatchObject({ code: 'invalid' })

  // A program that calls itself Claude, and whose answer goes elsewhere.
  const other = await claudeOf(server, ELSEWHERE).ask()
  for (const wrong of [other, query.replace(encodeURIComponent(BACK), encodeURIComponent('https://elsewhere.example/back')), 'rien', '']) {
    expect(await iPad.ask('POST /api/claude/entrance/yes', { query: wrong }), wrong).toMatchObject({ code: 'refused', text: expect.stringContaining('ne vient pas de Claude') })
  }
  expect((await iPad.ask<ClaudeAccount>('GET /api/claude')).connections).toEqual([])
  expect(await kept(server, '')).toBe(0)
})

test('a program of another address that calls itself Claude is shown with that address, and a name made to mislead is refused', async () => {
  const { server, iPad } = await signedIn()
  expect(await iPad.ask('POST /api/claude/entrance', { query: await claudeOf(server).ask() })).toEqual({ name: 'Claude', host: 'claude.ai', isLocal: false })
  // Anybody can publish a program under any name, and say that its answer goes to Claude.
  expect(await iPad.ask('POST /api/claude/entrance', { query: await claudeOf(server, NAMESAKE).ask() })).toEqual({ name: 'Claude', host: 'claude.ai', isLocal: false, site: 'elsewhere.example' })
  expect(DISGUISED).toHaveLength(3)
  for (const client of DISGUISED) {
    const query = await claudeOf(server, client).ask()
    for (const what of ['POST /api/claude/entrance', 'POST /api/claude/entrance/yes']) {
      expect(await iPad.ask(what, { query }), client).toMatchObject({ code: 'refused', text: expect.stringContaining('ne vient pas de Claude') })
    }
  }
  expect(await connections(iPad)).toEqual([])
  expect(await kept(server, '')).toBe(0)
})

test('letting Claude in asks for the passkey again after ten minutes, as adding a device does', async () => {
  const { server, iPad, passkey } = await signedIn()
  const claude = claudeOf(server)
  const query = await claude.ask()
  server.wait(10 * MINUTE)
  // Whoever finds the iPad open learns who asks, and no more.
  expect(await iPad.ask('POST /api/claude/entrance', { query })).toMatchObject({ name: 'Claude' })
  expect(await iPad.ask('POST /api/claude/entrance/yes', { query })).toMatchObject({ code: 'confirm' })
  expect(await connections(iPad)).toEqual([])
  expect(await kept(server, '')).toBe(0)
  await iPad.signIn(passkey)
  await letIn(iPad, claude)
  expect((await claude.ping(claude.tokens!.access_token)).status).toBe(200)
})

test.each([
  ['a device that is removed', 'devices', 'device'],
  ['a session that is ended from another device', 'sessions', 'session'],
] as const)('%s takes the Claude that it let in with it, and no other', async (_, where, which) => {
  const { server, iPad, laptop, key, ...ids } = await withLaptop()
  const [hers, rogue] = [claudeOf(server), claudeOf(server)]
  await letIn(iPad, hers)
  server.wait(MINUTE)
  await letIn(laptop, rogue)
  expect((await connections(iPad)).map(({ from }) => from)).toEqual(['iPad', 'Portable'])

  expect(await iPad.ask(`DELETE /api/${where}/${ids[which]}`)).toBeNull()
  const { access_token: access, refresh_token: refresh } = rogue.tokens!
  expect((await rogue.ping(access)).status).toBe(401)
  expect(await (await rogue.renew(refresh!)).json()).toMatchObject({ error: 'invalid_grant' })
  expect((await hers.ping(hers.tokens!.access_token)).status).toBe(200)
  expect((await connections(iPad)).map(({ from }) => from)).toEqual(['iPad'])
})

test('a device that is removed takes Claude with it even when it has signed out since', async () => {
  const { server, iPad, laptop, device } = await withLaptop()
  const claude = claudeOf(server)
  await letIn(laptop, claude)
  // Signing out is for this screen only: the architect goes on with Claude on the iPad.
  await laptop.send('POST /api/sign-out')
  expect((await claude.ping(claude.tokens!.access_token)).status).toBe(200)
  await iPad.send(`DELETE /api/devices/${device}`)
  expect((await claude.ping(claude.tokens!.access_token)).status).toBe(401)
})

test('a recovery code that someone found lets no Claude in, unless a device is added, which the architect sees and removes', async () => {
  const { server, iPad, codes } = await signedIn()
  const [thief, claude] = [createBrowser(server), claudeOf(server)]
  await thief.ask('POST /api/sign-in/code', { code: codes[0] })
  expect(await thief.ask('POST /api/claude/entrance/yes', { query: await claude.ask() })).toEqual({
    code: 'confirm', text: "Un code de secours ne suffit pas pour relier Claude. Ajoutez d'abord cet appareil, ou connectez-vous avec un appareil déjà ajouté.",
  })
  expect(await connections(iPad)).toEqual([])
  expect(await kept(server, '')).toBe(0)

  await thief.register({}, createPasskey(), 'Inconnu')
  await letIn(thief, claude)
  expect((await connections(iPad)).map(({ from }) => from)).toEqual(['Inconnu'])
  // Signing out and new codes change nothing, but the device is in the list.
  await thief.send('POST /api/sign-out')
  const { devices } = await iPad.ask<{ devices: Device[] }>('GET /api/devices')
  await iPad.send(`DELETE /api/devices/${devices.find(({ name }) => name === 'Inconnu')!.id}`)
  expect((await claude.ping(claude.tokens!.access_token)).status).toBe(401)
  expect(await connections(iPad)).toEqual([])
})

test('a device that is removed while it says yes lets nobody in', async () => {
  const { server, iPad, laptop, device } = await withLaptop()
  const claude = claudeOf(server)
  const query = await claude.ask()
  const [yes] = await Promise.all([laptop.ask<{ to?: string }>('POST /api/claude/entrance/yes', { query }), iPad.send(`DELETE /api/devices/${device}`)])
  // Whichever came first.
  if (yes.to) await claude.comeIn(yes.to).catch(() => undefined)
  expect(claude.tokens && (await claude.ping(claude.tokens.access_token)).status).not.toBe(200)
  expect(await connections(iPad)).toEqual([])
})

test('two accounts come in, and only the one that is ended goes out', async () => {
  const { server, iPad } = await signedIn()
  const [first, second] = [claudeOf(server), claudeOf(server)]
  await letIn(iPad, first)
  server.wait(MINUTE)
  await letIn(iPad, second)
  const { address, connections } = await iPad.ask<ClaudeAccount>('GET /api/claude')
  expect([address, connections.length]).toEqual([`${ORIGIN}/mcp`, 2])
  await iPad.send(`DELETE /api/claude/connections/${connections[0]!.id}`)
  expect((await first.ping(first.tokens!.access_token)).status).toBe(401)
  expect((await second.ping(second.tokens!.access_token)).status).toBe(200)
  expect((await second.renew(second.tokens!.refresh_token!)).status).toBe(200)
  expect(await iPad.ask(`DELETE /api/claude/connections/${connections[0]!.id}`)).toMatchObject({ code: 'missing' })
})

test.each([
  ['with its tokens', false],
  ['even when its tokens could not be removed', true],
])('at a handover the Claude of the earlier owner goes out, %s', async (_, isFailing) => {
  const { server, iPad } = await signedIn()
  const project = await put(iPad, emptyProject('a', 'Maison inventée'))
  const old = claudeOf(server)
  await letIn(iPad, old)
  const { code } = await iPad.ask<Work>(`POST /api/projects/${project}/claude`, { kind: 'change' })
  expect(await old.use('get_work', { code })).toContain('Maison inventée')
  if (isFailing) server.online.access.disconnectAll = async () => { throw new Error('The storage of the tokens does not answer') }

  const invitation = await iPad.ask<Invitation>('POST /api/handover')
  const hers = createBrowser(server)
  expect((await hers.register({ invitation: invitation.code })).codes).toHaveLength(10)
  expect((await old.ping(old.tokens!.access_token)).status).toBe(401)
  expect(await (await old.renew(old.tokens!.refresh_token!)).json()).toMatchObject({ error: 'invalid_grant' })
  expect((await hers.ask<ClaudeAccount>('GET /api/claude')).connections).toEqual([])
  expect(await kept(server, '')).toBe(0)

  const own = claudeOf(server)
  await letIn(hers, own)
  const again = await hers.ask<Work>(`POST /api/projects/${project}/claude`, { kind: 'change' })
  expect(await own.use('get_work', { code: again.code })).toContain('Maison inventée')
  expect((await old.ping(old.tokens!.access_token)).status).toBe(401)
})

test('a deleted project is closed to Claude, and after thirty days nothing of it is kept', async () => {
  const { server, iPad } = await signedIn()
  const { id, sheet, readings } = await withSheet(iPad)
  const claude = claudeOf(server)
  await letIn(iPad, claude)
  const { code } = await iPad.ask<Work>(`POST /api/projects/${id}/claude`, { kind: 'read', sheets: [sheet] })
  await iPad.send(`DELETE /api/projects/${id}`)
  for (const [tool, given] of [['get_work', {}], ['look_at_picture', { feuille: 1, image: 1 }], ['save_reading', { feuille: 1, lignes: '' }]] as const) {
    expect(await claude.use(tool, { code, ...given })).toBe("Ce projet a été supprimé. L'architecte peut le reprendre dans archiBuilder.")
  }
  expect((await iPad.send(`GET ${readings}`)).status).toBe(404)
  await iPad.send(`POST /api/projects/${id}/back`)
  expect(await claude.use('get_work', { code })).toContain('« Plan à lire »')

  await iPad.send(`DELETE /api/projects/${id}`)
  server.wait(30 * DAY)
  server.sweep()
  expect(server.claude.readings(id)).toEqual([])
})

test('every answer to Claude, right or wrong, carries what keeps the rest of the service closed', async () => {
  const { server } = await signedIn()
  const ask = (path: string, init?: RequestInit) => server.answer(new Request(`${ORIGIN}${path}`, init))
  const form = (body: string) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body })
  const answers = [
    [200, await ask('/.well-known/oauth-authorization-server')], [200, await ask('/.well-known/oauth-protected-resource/mcp')], [404, await ask('/.well-known/oauth-nothing')],
    [401, await ask('/mcp', { method: 'POST', body: '{}' })], [405, await ask('/claude/token')], [401, await ask('/claude/token', form('grant_type=refresh_token'))],
    [302, await ask('/claude/authorize?client_id=x')],
  ] as const
  for (const [status, answer] of answers) {
    expect(answer.status).toBe(status)
    expect(Object.fromEntries(answer.headers)).toMatchObject({
      'x-content-type-options': 'nosniff', 'strict-transport-security': expect.stringContaining('max-age='), 'cache-control': 'no-store',
      'content-security-policy': expect.stringContaining("default-src 'none'"), 'cross-origin-resource-policy': 'same-origin',
    })
  }
  // Without it, Claude does not know where to ask for its tokens.
  expect(answers[3][1].headers.get('WWW-Authenticate')).toContain(`resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`)
})

test('a stranger cannot make the server read a long form for the tokens', async () => {
  const { server } = await signedIn()
  const fields = Array.from({ length: 50_000 }, (_, i) => `f${i}=`).join('&')
  const ask = (body: BodyInit) => server.answer(new Request(`${ORIGIN}/claude/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, duplex: 'half' } as RequestInit))
  expect((await ask(fields)).status).toBe(413)
  // Sent piece by piece, without saying how long it is.
  expect((await ask(new Blob([fields]).stream())).status).toBe(413)
})
