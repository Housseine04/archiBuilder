import { expect, test } from 'vitest'
import { createClaude } from './connector-claude'
import { wholeWay } from './connector-way'
import { createBrowser } from './server-kit'
import { createPasskey } from './server-passkey'

/**
 * The way of Claude through the same server, really running on this computer. Like server-real.test.ts, only for a copy that nobody uses.
 * Claude names itself at an address that cannot be read from there: a client is written by hand in the storage of the tokens first.
 *   wrangler kv key put --local --persist-to <folder> --binding OAUTH_KV client:invented '{"clientId":"invented","clientName":"Claude",
 *     "redirectUris":["http://localhost:9999/back"],"grantTypes":["authorization_code","refresh_token"],"responseTypes":["code"],"tokenEndpointAuthMethod":"none"}'
 *   SERVER=http://localhost:8787 INVITATION=... CLIENT=invented npx vitest run tests/connector-real.test.ts
 */
const { SERVER, INVITATION, CLIENT } = process.env

test.skipIf(!SERVER || !CLIENT)('a real server: Claude is let in, reads, changes, and is refused once it is disconnected', { timeout: 50_000 }, async () => {
  const answer = (request: Request) => fetch(request)
  const iPad = createBrowser({ answer }, { origin: SERVER! })
  const registered = await iPad.register({ invitation: INVITATION! }, createPasskey())
  expect(registered.codes, registered.text).toHaveLength(10)
  await wholeWay(iPad, createClaude({ address: `${SERVER}/mcp`, answer, client: CLIENT!, back: 'http://localhost:9999/back' }))
})
