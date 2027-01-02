import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, expect, test, vi } from 'vitest'
import type { Api, NewLink } from '../src/online/types'
import { emptyProject } from '../src/project'
import { createClaude } from './connector-claude'
import { letIn } from './connector-way'
import { createBrowser, MINUTE, put, signedIn } from './server-kit'

/** Every kind of visitor, at every address of the server: what is not written here as open is closed, also for an address that is added later. */

const ORIGIN = 'https://app.example.org'
const CLIENT = 'https://claude.ai/an-invented-client.json'
const BACK = 'https://claude.ai/api/mcp/auth_callback'
const SHOWS = { storeys: null, furniture: true, people: false, finishes: true, surroundings: true, rooms: true, sections: true, elevations: true, views: true }

/** The addresses as server/route.ts writes them, such as « GET projects/:/files/: ». */
const ADDRESSES = [...readFileSync(join(import.meta.dirname, '../server/route.ts'), 'utf8').matchAll(/^ {2}'((?:GET|POST|PUT|PATCH|DELETE) [^']+)':/gm)].map(([, address]) => address!)
/** Those that need no session: who is there, the ways in, and what a link shows. */
const OPEN = ['GET me', 'POST sign-in/options', 'POST sign-in', 'POST sign-in/code', 'POST register/options', 'POST register', 'GET shared', 'GET shared/surroundings']
/** Those that ask a session for its passkey again, ten minutes after it was used. */
const PROVED = ['POST devices/invitation', 'POST codes', 'POST handover', 'POST register/options', 'POST claude/entrance/yes']

beforeEach(() => {
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => Response.json({ client_id: new Request(input).url, client_name: 'Claude', redirect_uris: [BACK], token_endpoint_auth_method: 'none' }))
  return () => vi.unstubAllGlobals()
})

async function everything() {
  const { server, iPad, passkey } = await signedIn()
  const project = await put(iPad, emptyProject('a', 'Maison inventée'))
  const { token } = await iPad.ask<NewLink>(`POST /api/projects/${project}/links`, { id: crypto.randomUUID(), title: 'Visite', ends: null, shows: SHOWS })
  const claude = createClaude({ address: `${ORIGIN}/mcp`, answer: server.answer, client: CLIENT, back: BACK })
  await letIn(iPad, claude)
  /** With the project in the first place of the address, and another identifier in the others. */
  const written = (address: string) => {
    const [method, path] = address.split(' ') as [string, string]
    return `${method} /api/${path.replace(':', project).replaceAll(':', crypto.randomUUID()).replace('#', '0').replace('*', 'editions')}`
  }
  return { server, iPad, passkey, project, token, access: claude.tokens!.access_token, written }
}

test('the list of the addresses is read as it is written', () => {
  expect(ADDRESSES.length).toBeGreaterThan(45)
  for (const address of [...OPEN, ...PROVED, 'DELETE devices/:', 'GET projects/:/copy', 'PUT projects/:/files/:/pieces/#', 'GET around/*']) expect(ADDRESSES, address).toContain(address)
})

test('a stranger, a client with a link and Claude with its token open no address of the account', async () => {
  const { server, project, token, access, written } = await everything()
  const SIGNED_OUT = '{"code":"signed-out","text":"Connectez-vous pour continuer."}'
  const visitors: Record<string, Record<string, string>> = { stranger: {}, client: { Authorization: `Bearer ${token}` }, claude: { Authorization: `Bearer ${access}` }, 'client, as a cookie': { Cookie: `__Host-session=${token}` }, 'Claude, as a cookie': { Cookie: `__Host-session=${access}` } }
  for (const [who, headers] of Object.entries(visitors)) {
    for (const address of ADDRESSES.filter((one) => !OPEN.includes(one))) {
      const answer = await createBrowser(server).send(written(address), undefined, headers)
      expect([answer.status, await answer.text()], `${who}, ${address}`).toEqual([401, SIGNED_OUT])
    }
  }
  // What a link opens is the picture of one project, for its token alone.
  const shared = (headers: Record<string, string>) => createBrowser(server).send('GET /api/shared', undefined, headers)
  expect((await shared({ Authorization: `Bearer ${token}` })).status).toBe(200)
  const others: Array<Record<string, string>> = [{}, { Authorization: `Bearer ${access}` }, { Authorization: `Bearer ${project}` }, { Cookie: `__Host-session=${token}` }]
  for (const headers of others) expect((await shared(headers)).status).toBe(404)
  // And neither a link nor a cookie is a token of Claude.
  const mcp = (bearer: string) => server.answer(new Request(`${ORIGIN}/mcp`, { method: 'POST', headers: { Authorization: `Bearer ${bearer}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) }))
  expect((await mcp(access)).status).toBe(200)
  for (const bearer of [token, project, '']) expect((await mcp(bearer)).status).toBe(401)
})

test('only giving access asks for the passkey again: taking it away, and the work on the projects, never do', async () => {
  const { server, iPad, passkey, written } = await everything()
  server.wait(10 * MINUTE)
  const asks: string[] = []
  // Signing out comes last, and the project is not deleted before the rest was tried on it.
  const order = (address: string) => Number(address === 'POST sign-out') * 2 + Number(address === 'DELETE projects/:')
  for (const address of ADDRESSES.filter((one) => !OPEN.includes(one) || PROVED.includes(one)).sort((a, b) => order(a) - order(b))) {
    const answer = await iPad.send(written(address), address.startsWith('GET') || address.startsWith('DELETE') ? undefined : {})
    const said = await answer.text()
    expect(said, address).not.toContain('signed-out')
    if (said.includes('"confirm"')) asks.push(address)
  }
  expect(asks.sort()).toEqual([...PROVED].sort())
  // With the passkey, the same session goes on.
  const again = createBrowser(server)
  await again.signIn(passkey)
  expect((await again.ask<Api['POST /api/devices/invitation']['gives']>('POST /api/devices/invitation')).code).toMatch(/^[0-9A-Z-]{23}$/)
})
