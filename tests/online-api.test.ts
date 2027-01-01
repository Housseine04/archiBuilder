import { expect, test } from 'vitest'
import { createClient, Lost, reasonOf, Refused } from '../src/online/api'

const answering = (answer: () => Response | Promise<Response>) => {
  const asked: Array<[string, RequestInit]> = []
  const client = createClient(async (address, init) => {
    asked.push([address, init])
    return answer()
  })
  return { client, asked }
}
const json = (body: unknown, status = 200) => Response.json(body, { status })

test('identifiers go in the address, the rest in the body', async () => {
  const { client, asked } = answering(() => json({}))
  await client.ask('PATCH /api/projects/:id', { at: { id: 'a/b' }, body: { name: 'Maison' } })
  const [address, init] = asked[0]!
  expect([address, init.method, init.body]).toEqual(['/api/projects/a%2Fb', 'PATCH', '{"name":"Maison"}'])
})

test('the secret of a link is never in the address', async () => {
  const { client, asked } = answering(() => json({}))
  await client.ask('GET /api/shared', { token: 'secret' })
  const [address, init] = asked[0]!
  expect(address).toBe('/api/shared')
  expect(new Headers(init.headers).get('Authorization')).toBe('Bearer secret')
})

test('a refusal keeps the words of the server', async () => {
  const { client } = answering(() => json({ code: 'refused', text: 'Le mur est trop court.' }, 422))
  const error = await client.ask('GET /api/projects').catch((error: unknown) => error)
  expect(error).toBeInstanceOf(Refused)
  expect(reasonOf(error)).toBe('Le mur est trop court.')
})

test('no connection, and the sign-in page of a hotel, are both a lost connection', async () => {
  const lost = answering(() => { throw new TypeError('Load failed') }).client
  const hotel = answering(() => new Response('<html>Wi-Fi</html>')).client
  for (const client of [lost, hotel]) await expect(client.ask('GET /api/me')).rejects.toBeInstanceOf(Lost)
})

test('a server that breaks without a word is said to have changed nothing', async () => {
  const { client } = answering(() => new Response('<html>Error</html>', { status: 502 }))
  expect(reasonOf(await client.ask('GET /api/projects').catch((error: unknown) => error))).toMatch(/Rien n'a été changé/)
})
