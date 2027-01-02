import { expect, test } from 'vitest'
import type { Api, Invitation, Me, NewLink } from '../src/online/types'
import { createBrowser, createServer, DAY, INVITATION, MINUTE, put, signedIn } from './server-kit'
import { createPasskey, type Options } from './server-passkey'
import { emptyProject } from '../src/project'

type Devices = Api['GET /api/devices']['gives']

test('the first registration needs the invitation, and gives ten recovery codes', async () => {
  const server = createServer()
  const iPad = createBrowser(server)
  expect(await iPad.ask('GET /api/me')).toEqual({ isSignedIn: false, isNew: true })
  expect((await iPad.register({ invitation: 'autre chose' })).text).toBe("Cette invitation n'est pas bonne, ou elle n'est plus valable.")
  expect((await iPad.register({})).code).toBe('signed-out')

  const { codes } = await iPad.register({ invitation: INVITATION })
  expect(new Set(codes).size).toBe(10)
  // 20 letters out of 32, so 20 × 5 = 100 random bits.
  for (const code of codes!) expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{5}-){3}[0-9A-HJKMNP-TV-Z]{5}$/)
  expect(await iPad.ask('GET /api/me')).toEqual({ isSignedIn: true, device: 'iPad', codesLeft: 10 })
})

test('only the test address says that it has examples, to whoever asks', async () => {
  const iPad = createBrowser(createServer({ hasExamples: true }))
  expect(await iPad.ask('GET /api/me')).toEqual({ isSignedIn: false, isNew: true, hasExamples: true })
  await iPad.register({ invitation: INVITATION })
  expect(await iPad.ask('GET /api/me')).toEqual({ isSignedIn: true, device: 'iPad', codesLeft: 10, hasExamples: true })
})

test('registration is closed without the secret, and for good after the first one', async () => {
  expect((await createBrowser(createServer({ hasInvitation: false })).register({ invitation: INVITATION })).code).toBe('refused')
  const { server } = await signedIn()
  expect((await createBrowser(server).register({ invitation: INVITATION })).code).toBe('refused')
})

test('two people with the same first invitation: only one gets in', async () => {
  const server = createServer()
  const both = await Promise.all([createBrowser(server), createBrowser(server, { address: '192.0.2.2' })].map((browser) => browser.register({ invitation: INVITATION })))
  expect(both.filter(({ codes }) => codes).length).toBe(1)
})

test('the cookie cannot be read by a page, and only its print is kept', async () => {
  const { server, iPad, passkey } = await signedIn()
  const answer = await iPad.signIn(passkey)
  expect(answer.headers.get('Set-Cookie')).toMatch(/^__Host-session=[\w-]{43}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=\d+$/)
  const stolen = createBrowser(server)
  const { sessions } = await iPad.ask<Devices>('GET /api/devices')
  stolen.cookie = sessions[0]!.id
  expect((await stolen.ask('GET /api/projects')).code).toBe('signed-out')
})

test('a passkey opens a session, and its answer is worth nothing the second time', async () => {
  const { server, passkey } = await signedIn()
  const laptop = createBrowser(server)
  const response = passkey.answer(await laptop.ask<Options>('POST /api/sign-in/options'), 'https://app.example.org')
  expect(await laptop.ask<Me>('POST /api/sign-in', { response })).toMatchObject({ isSignedIn: true })
  const thief = createBrowser(server)
  expect((await thief.ask('POST /api/sign-in', { response })).text).toBe("Cet appareil n'a pas été reconnu. Réessayez, ou utilisez un code de secours.")
  expect(thief.cookie).toBeNull()
})

test('a passkey is refused when its challenge is old, invented, meant for something else or for another address', async () => {
  const { server, passkey } = await signedIn()
  const origin = 'https://app.example.org'
  const laptop = createBrowser(server)
  const options = () => laptop.ask<Options>('POST /api/sign-in/options')
  const isIn = async (response: unknown) => (await laptop.ask<Me>('POST /api/sign-in', { response })).isSignedIn === true

  const old = await options()
  server.wait(5 * MINUTE + 1)
  expect(await isIn(passkey.answer(old, origin))).toBe(false)
  expect(await isIn(passkey.answer({ ...old, challenge: Buffer.alloc(56, 7).toString('base64url') }, origin))).toBe(false)
  expect(await isIn(passkey.answer(await options(), 'https://app.example.com'))).toBe(false)
  expect(await isIn(passkey.answer({ ...(await options()), rpId: 'example.com' }, origin))).toBe(false)
  // Without the face, the finger or the code of the device.
  expect(await isIn(passkey.answer(await options(), origin, false))).toBe(false)
  // Another passkey that says it is this one.
  expect(await isIn({ ...createPasskey().answer(await options(), origin), id: passkey.id, rawId: passkey.id })).toBe(false)
  expect(await isIn(passkey.answer(await options(), origin))).toBe(true)
})

test('a challenge to sign in does not add a device', async () => {
  const { server, iPad } = await signedIn()
  const { code } = await iPad.ask<Invitation>('POST /api/devices/invitation')
  const laptop = createBrowser(server)
  const options = await laptop.ask<Options>('POST /api/sign-in/options')
  const response = createPasskey().make({ ...options, rp: { id: 'app.example.org' } }, 'https://app.example.org')
  expect((await laptop.ask('POST /api/register', { invitation: code, name: 'Portable', response })).code).toBe('refused')
})

test('a signed-in device lets another one in, once and for fifteen minutes', async () => {
  const { server, iPad } = await signedIn()
  const invite = async () => (await iPad.ask<Invitation>('POST /api/devices/invitation')).code
  const code = await invite()
  // Copied by hand: small letters, no dashes, and O for 0.
  const typed = code.toLowerCase().replaceAll('-', ' ').replaceAll('0', 'o')
  expect(await createBrowser(server).register({ invitation: typed }, createPasskey(), 'Portable')).toEqual({ codes: null })
  expect((await createBrowser(server).register({ invitation: typed })).code).toBe('refused')
  const late = await invite()
  server.wait(15 * MINUTE)
  expect((await createBrowser(server).register({ invitation: late })).code).toBe('refused')
  const { devices } = await iPad.ask<Devices>('GET /api/devices')
  expect(devices.map(({ name }) => name)).toEqual(['iPad', 'Portable'])
})

test('after ten minutes, adding a device, new codes and a handover ask for the passkey again', async () => {
  const { server, iPad, passkey } = await signedIn()
  server.wait(10 * MINUTE)
  for (const what of ['POST /api/devices/invitation', 'POST /api/codes', 'POST /api/handover']) expect((await iPad.ask(what)).code).toBe('confirm')
  expect((await iPad.register({})).code).toBe('confirm')
  await iPad.signIn(passkey)
  expect((await iPad.ask<Invitation>('POST /api/devices/invitation')).code).toMatch(/-/)
})

test('a recovery code works once, and new codes replace the old ones', async () => {
  const { server, iPad, codes } = await signedIn()
  const other = createBrowser(server)
  expect(await other.ask<Me>('POST /api/sign-in/code', { code: codes[0] })).toEqual({ isSignedIn: true, device: 'Code de secours', codesLeft: 9 })
  // The lost iPad is replaced from this session alone.
  expect(await other.register({}, createPasskey(), 'Nouvel iPad')).toEqual({ codes: null })
  expect(await other.ask<Me>('GET /api/me')).toMatchObject({ device: 'Nouvel iPad' })

  const third = createBrowser(server)
  expect((await third.ask('POST /api/sign-in/code', { code: codes[0] })).text).toBe("Ce code n'est pas bon, ou il a déjà servi.")
  const { codes: renewed } = await iPad.ask<{ codes: string[] }>('POST /api/codes')
  expect((await third.ask('POST /api/sign-in/code', { code: codes[1] })).code).toBe('refused')
  expect(await third.ask<Me>('POST /api/sign-in/code', { code: renewed[1] })).toMatchObject({ isSignedIn: true })
})

test('the same code sent twice at once opens one session', async () => {
  const { server, codes } = await signedIn()
  const tries = await Promise.all([1, 2, 3].map(() => createBrowser(server).ask<Me>('POST /api/sign-in/code', { code: codes[0] })))
  expect(tries.filter((me) => me.isSignedIn).length).toBe(1)
})

test('ten wrong codes stop that place for ten minutes, and nobody else', async () => {
  const { server, passkey, codes } = await signedIn()
  const thief = createBrowser(server, { address: '198.51.100.7' })
  // Sent together, to see whether they are counted.
  const tries = await Promise.all(Array.from({ length: 30 }, () => thief.ask('POST /api/sign-in/code', { code: 'AAAAA-AAAAA-AAAAA-AAAAA' })))
  expect(tries.filter(({ code }) => code === 'refused').length).toBe(10)
  expect(tries.at(-1)).toEqual({ code: 'too-many', text: "Trop d'essais. Réessayez dans 10 min, ou utilisez un autre moyen de vous connecter.", wait: 600 })
  // The same place may still use a passkey, another place a code.
  expect((await thief.signIn(passkey)).status).toBe(200)
  expect(await createBrowser(server).ask<Me>('POST /api/sign-in/code', { code: codes[0] })).toMatchObject({ isSignedIn: true })
  server.wait(10 * MINUTE)
  expect((await thief.ask('POST /api/sign-in/code', { code: 'AAAAA' })).code).toBe('refused')
})

test('a right code between the wrong ones opens no way to go on trying', async () => {
  const { server, codes } = await signedIn()
  const thief = createBrowser(server, { address: '198.51.100.7' })
  const wrong = async () => (await thief.ask('POST /api/sign-in/code', { code: 'AAAAA' })).code
  for (let n = 0; n < 9; n++) expect(await wrong()).toBe('refused')
  expect(await thief.ask<Me>('POST /api/sign-in/code', { code: codes[0] })).toMatchObject({ isSignedIn: true })
  expect([await wrong(), await wrong()]).toEqual(['refused', 'too-many'])
})

test('the addresses of one IPv6 network count as one place', async () => {
  const { server } = await signedIn()
  for (let n = 0; n < 10; n++) await createBrowser(server, { address: `2001:db8:1:2:${n}::1` }).ask('POST /api/sign-in/code', { code: 'A' })
  expect((await createBrowser(server, { address: '2001:db8:1:2:ffff::9' }).ask('POST /api/sign-in/code', { code: 'A' })).code).toBe('too-many')
  expect((await createBrowser(server, { address: '2001:db8:1:3::1' }).ask('POST /api/sign-in/code', { code: 'A' })).code).toBe('refused')
})

test('a device that is removed is out at once, with its open screens', async () => {
  const { server, iPad } = await signedIn()
  const { code } = await iPad.ask<Invitation>('POST /api/devices/invitation')
  const [laptop, passkey] = [createBrowser(server), createPasskey()]
  await laptop.register({ invitation: code }, passkey, 'Portable')
  const project = await put(iPad, emptyProject('a', 'Maison inventée'))
  await laptop.send(`GET /api/projects/${project}/live?since=1`, undefined, { Upgrade: 'websocket', Origin: 'https://app.example.org' })
  await iPad.send(`GET /api/projects/${project}/live?since=1`, undefined, { Upgrade: 'websocket', Origin: 'https://app.example.org' })

  const { devices } = await iPad.ask<Devices>('GET /api/devices')
  expect((await iPad.send(`DELETE /api/devices/${devices[1]!.id}`)).status).toBe(200)
  expect((await laptop.ask('GET /api/projects')).code).toBe('signed-out')
  expect(server.screens.map(({ isClosed }) => isClosed)).toEqual(['signed-out', null])
  expect((await laptop.signIn(passkey)).status).toBe(422)
  expect((await iPad.ask(`DELETE /api/devices/${devices[0]!.id}`)).text).toBe("C'est le dernier appareil. Ajoutez-en un autre avant de le retirer.")
})

test.each(['devices', 'sessions'] as const)('an invitation that a stolen iPad made ends when it is taken out of the %s', async (where) => {
  const { server, iPad, passkey } = await signedIn()
  const laptop = createBrowser(server)
  const { code } = await iPad.ask<Invitation>('POST /api/devices/invitation')
  await laptop.register({ invitation: code }, createPasskey(), 'Portable')
  // Whoever has the iPad and its code keeps two ways back in: one lasts fifteen minutes, the other seven days and takes the whole account.
  await iPad.signIn(passkey)
  const left = [await iPad.ask<Invitation>('POST /api/devices/invitation'), await iPad.ask<Invitation>('POST /api/handover')]
  const known = await laptop.ask<Devices>('GET /api/devices')
  const id = where === 'devices' ? known.devices.find(({ name }) => name === 'iPad')!.id : known.sessions.find(({ isThis }) => !isThis)!.id
  expect(await laptop.ask(`DELETE /api/${where}/${id}`)).toBeNull()
  for (const { code } of left) expect((await createBrowser(server).register({ invitation: code })).code).toBe('refused')
  expect((await laptop.send('GET /api/projects')).status).toBe(200)
})

test('signing out and ending a session close it, and an idle one ends by itself', async () => {
  const { server, iPad, passkey } = await signedIn()
  const laptop = createBrowser(server)
  await laptop.signIn(passkey)
  const { sessions } = await iPad.ask<Devices>('GET /api/devices')
  const kept = laptop.cookie
  await iPad.send(`DELETE /api/sessions/${sessions.find(({ isThis }) => !isThis)!.id}`)
  expect((await laptop.ask('GET /api/projects')).code).toBe('signed-out')
  const before = iPad.cookie
  expect((await iPad.send('POST /api/sign-out')).headers.get('Set-Cookie')).toMatch(/Max-Age=0$/)
  for (const cookie of [kept, before]) {
    iPad.cookie = cookie
    expect((await iPad.ask('GET /api/projects')).code).toBe('signed-out')
  }
  await laptop.signIn(passkey)
  server.wait(59 * DAY)
  expect((await laptop.send('GET /api/projects')).status).toBe(200)
  server.wait(60 * DAY)
  expect((await laptop.send('GET /api/projects')).status).toBe(401)
})

test('handover: the new owner has the projects, and nothing of the old one works any more', async () => {
  const { server, iPad, passkey, codes } = await signedIn()
  const project = await put(iPad, emptyProject('a', 'Maison inventée'))
  const { token } = await iPad.ask<{ token: string }>(`POST /api/projects/${project}/links`, {
    id: crypto.randomUUID(), title: 'Visite', ends: null, shows: { storeys: null, furniture: true, people: false, finishes: true, surroundings: false, rooms: true, sections: true, elevations: true, views: true },
  })
  await iPad.send(`GET /api/projects/${project}/live?since=1`, undefined, { Upgrade: 'websocket', Origin: 'https://app.example.org' })
  const { code: device } = await iPad.ask<Invitation>('POST /api/devices/invitation')
  const { code } = await iPad.ask<Invitation>('POST /api/handover')

  const [hers, key] = [createBrowser(server), createPasskey()]
  const registered = await hers.register({ invitation: code }, key, 'iPad de la propriétaire')
  expect(registered.codes?.length).toBe(10)
  expect(await hers.ask<{ projects: { name: string }[] }>('GET /api/projects')).toMatchObject({ projects: [{ id: project, name: 'Maison inventée' }] })
  expect((await hers.ask<Devices>('GET /api/devices')).devices.map(({ name }) => name)).toEqual(['iPad de la propriétaire'])

  expect((await iPad.ask('GET /api/projects')).code).toBe('signed-out')
  expect((await iPad.signIn(passkey)).status).toBe(422)
  expect((await iPad.ask('POST /api/sign-in/code', { code: codes[3] })).code).toBe('refused')
  expect((await createBrowser(server).register({ invitation: device })).code).toBe('refused')
  expect((await createBrowser(server).register({ invitation: code })).code).toBe('refused')
  expect((await iPad.send('GET /api/shared', undefined, { Authorization: `Bearer ${token}` })).status).toBe(404)
  expect(server.screens[0]!.isClosed).toBe('signed-out')
})

test('a device that was taken out is told so, and one that signed out or waited too long is not', async () => {
  const { server, iPad, passkey } = await signedIn()
  const [lost, laptop, idle] = [createBrowser(server), createBrowser(server), createBrowser(server)]
  const key = createPasskey()
  await lost.register({ invitation: (await iPad.ask<Invitation>('POST /api/devices/invitation')).code }, key, 'iPad perdu')
  for (const browser of [laptop, idle]) await browser.signIn(passkey)
  const me = (browser: typeof iPad) => browser.ask<Me>('GET /api/me')
  const OUT = { isSignedIn: false, isNew: false }

  const { devices } = await iPad.ask<Devices>('GET /api/devices')
  await iPad.send(`DELETE /api/devices/${devices.find(({ name }) => name === 'iPad perdu')!.id}`)
  expect(await me(lost)).toEqual({ ...OUT, isRemoved: true })
  await laptop.send('POST /api/sign-out')
  expect(await me(laptop)).toEqual(OUT)
  server.wait(61 * DAY)
  expect(await me(idle)).toEqual(OUT)
  expect(await me(createBrowser(server))).toEqual(OUT)
})

test('after a handover, the devices of the former owner are told to forget', async () => {
  const { server, iPad } = await signedIn()
  await createBrowser(server).register({ invitation: (await iPad.ask<Invitation>('POST /api/handover')).code }, createPasskey(), 'iPad de la propriétaire')
  expect(await iPad.ask('GET /api/me')).toEqual({ isSignedIn: false, isNew: false, isRemoved: true })
})

test('a handover that is taken back changes nothing', async () => {
  const { server, iPad } = await signedIn()
  const { code, ends } = await iPad.ask<Invitation>('POST /api/handover')
  expect((await iPad.ask<Devices>('GET /api/devices')).handover).toBe(ends)
  await iPad.send('DELETE /api/handover')
  expect((await iPad.ask<Devices>('GET /api/devices')).handover).toBeNull()
  expect((await createBrowser(server).register({ invitation: code })).code).toBe('refused')
  expect((await iPad.send('GET /api/projects')).status).toBe(200)
})

test('a recovery code that someone found leaves a trace, and the invitation made with it can be seen and ended', async () => {
  const { server, iPad, codes } = await signedIn()
  expect(await iPad.ask<Devices>('GET /api/devices')).toMatchObject({ invitation: null, handover: null, codeUsed: null })
  const thief = createBrowser(server, { address: '198.51.100.7' })
  await thief.ask('POST /api/sign-in/code', { code: codes[0] })
  const used = server.now()
  const [device, owner] = [await thief.ask<Invitation>('POST /api/devices/invitation'), await thief.ask<Invitation>('POST /api/handover')]
  // Signed out, the thief is in no list any more: what was left behind still is.
  await thief.send('POST /api/sign-out')
  server.wait(MINUTE)
  const seen = await iPad.ask<Devices>('GET /api/devices')
  expect(seen).toMatchObject({ invitation: device.ends, handover: owner.ends, codeUsed: used })
  expect(seen.sessions).toHaveLength(1)

  // The architect ends both without the passkey: taking access away is never held back.
  server.wait(10 * MINUTE)
  expect(await iPad.ask('DELETE /api/devices/invitation')).toBeNull()
  expect((await iPad.ask<Devices>('GET /api/devices')).invitation).toBeNull()
  expect((await createBrowser(server).register({ invitation: device.code })).code).toBe('refused')
  expect((await iPad.ask<Devices>('GET /api/devices')).handover).toBe(owner.ends)
  expect(await iPad.ask('DELETE /api/handover')).toBeNull()
  expect((await createBrowser(server).register({ invitation: owner.code })).code).toBe('refused')
  expect((await createBrowser(server).ask('DELETE /api/devices/invitation')).code).toBe('signed-out')
  expect((await iPad.ask('DELETE /api/devices/invitation', undefined, { Origin: 'https://evil.example' })).code).toBe('invalid')
})

test('an invitation that ended by itself is not shown any more', async () => {
  const { server, iPad } = await signedIn()
  const { ends } = await iPad.ask<Invitation>('POST /api/devices/invitation')
  expect((await iPad.ask<Devices>('GET /api/devices')).invitation).toBe(ends)
  server.wait(15 * MINUTE)
  expect((await iPad.ask<Devices>('GET /api/devices')).invitation).toBeNull()
})

test('the account says which projects a client can still open, and a new owner starts with nothing of it', async () => {
  const { server, iPad, codes } = await signedIn()
  const [house, barn, shed] = [await put(iPad, emptyProject('a', 'Maison inventée')), await put(iPad, emptyProject('b', 'Grange inventée')), await put(iPad, emptyProject('c', 'Remise inventée'))]
  const shows = { storeys: null, furniture: true, people: false, finishes: true, surroundings: false, rooms: true, sections: true, elevations: true, views: true }
  const link = (project: string, ends: number | null = null) => iPad.ask<NewLink>(`POST /api/projects/${project}/links`, { id: crypto.randomUUID(), title: 'Visite', ends, shows })
  const open = async (browser = iPad) => (await browser.ask<Devices>('GET /api/devices')).links
  expect(await open()).toEqual([])

  const [, revoked] = [await link(house), await link(house), await link(house, server.now() + DAY), await link(barn, server.now() + DAY), await link(shed)]
  expect(new Set(await open())).toEqual(new Set([{ project: house, name: 'Maison inventée', count: 3 }, { project: barn, name: 'Grange inventée', count: 1 }, { project: shed, name: 'Remise inventée', count: 1 }]))
  // Ended, taken back, or of a project that was deleted: it opens nothing, and is not counted.
  server.wait(DAY)
  await iPad.send(`DELETE /api/projects/${house}/links/${revoked!.link.id}`)
  await iPad.send(`DELETE /api/projects/${shed}`)
  expect(await open()).toEqual([{ project: house, name: 'Maison inventée', count: 1 }])
  await iPad.send(`POST /api/projects/${shed}/back`)
  expect((await open()).map(({ name }) => name).sort()).toEqual(['Maison inventée', 'Remise inventée'])

  await iPad.ask('POST /api/sign-in/code', { code: codes[0] })
  expect((await iPad.ask<Devices>('GET /api/devices')).codeUsed).toBe(server.now())
  const hers = createBrowser(server)
  await hers.register({ invitation: (await iPad.ask<Invitation>('POST /api/handover')).code }, createPasskey(), 'iPad de la propriétaire')
  expect(await hers.ask<Devices>('GET /api/devices')).toMatchObject({ links: [], codeUsed: null, invitation: null, handover: null })
})

test('the same passkey is not known at a second address, where a recovery code opens the door', async () => {
  const { server, passkey, codes } = await signedIn()
  const there = createBrowser(server, { origin: 'https://other.example.net' })
  expect((await there.signIn(passkey)).status).toBe(422)
  await there.send('POST /api/sign-in/code', { code: codes[0] })
  const second = createPasskey()
  await there.register({}, second, 'iPad, autre adresse')
  expect((await there.signIn(second)).status).toBe(200)
})

test('another site can change nothing and listen to nothing', async () => {
  const { iPad } = await signedIn()
  const project = await put(iPad, emptyProject('a', 'Maison inventée'))
  const from = { Origin: 'https://evil.example' }
  for (const what of ['POST /api/sign-out', `DELETE /api/projects/${project}`, 'POST /api/codes', `PATCH /api/projects/${project}`]) {
    expect((await iPad.ask(what, what.startsWith('PATCH') ? {} : undefined, from)).text).toBe("Cette demande ne vient pas de l'application.")
  }
  expect((await iPad.send(`GET /api/projects/${project}/live?since=1`, undefined, { ...from, Upgrade: 'websocket' })).status).toBe(400)
  expect((await iPad.send(`GET /api/projects/${project}/live?since=1`, undefined, { Upgrade: 'websocket' })).status).toBe(400)
  expect((await iPad.send('GET /api/projects')).status).toBe(200)
})

test('without a session every address says so, and none says more', async () => {
  const { server, iPad } = await signedIn()
  const project = await put(iPad, emptyProject('a', 'Maison inventée'))
  const stranger = createBrowser(server)
  const answers = new Set<string>()
  for (const id of [project, crypto.randomUUID()]) {
    for (const what of ['GET ', 'GET /steps', 'GET /files', 'GET /links', 'GET /copy', 'DELETE ', 'POST /back', 'GET /readings', 'POST /claude', `PUT /readings/${id}`, `PUT /readings/${id}/pictures/0`, `DELETE /readings/${id}`]) {
      const [method, rest] = what.split(' ')
      answers.add(await (await stranger.send(`${method} /api/projects/${id}${rest}`)).text())
    }
  }
  for (const what of ['GET /api/claude', `DELETE /api/claude/connections/${project}`, 'POST /api/claude/entrance', 'POST /api/claude/entrance/yes']) answers.add(await (await stranger.send(what)).text())
  expect([...answers]).toEqual(['{"code":"signed-out","text":"Connectez-vous pour continuer."}'])
})

test('broken and huge bodies and strange addresses are refused in French', async () => {
  const { iPad } = await signedIn()
  const project = await put(iPad, emptyProject('a', 'Maison inventée'))
  for (const body of ['', '{', 'null', '[]', '"texte"', '{"__proto__":{}}', '{"response":null}', '{"response":{"id":5}}', '{"response":{"id":"a","response":{}}}']) {
    expect([400, 422], body).toContain((await iPad.send('POST /api/sign-in', body)).status)
  }
  expect((await iPad.send('POST /api/sign-in/code', 'x'.repeat(70_000))).status).toBe(413)
  expect(await iPad.ask(`PUT /api/projects/${crypto.randomUUID()}`, 'x'.repeat(6 * 1024 * 1024))).toEqual({ code: 'too-large', text: 'Cet envoi est trop lourd.' })
  for (const path of ['/api/', '/api/nothing', `/api/projects/${project}/files/..%2f..%2fme`, `/api/projects/${project.toUpperCase()}`, `/api/projects/${project}/`, '/api/projects/__proto__', '/api//me', '/api/projects/../../etc']) {
    expect((await iPad.send(`GET ${path}`)).status, path).toBe(404)
  }
})
