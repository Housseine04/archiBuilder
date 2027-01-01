import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { isInRepository, keepCredential, readCredential, type Credential } from '../checks/credential'

const CREDENTIAL: Credential = { address: 'https://essai.example', credentialId: 'aWQ=', privateKey: 'a2V5', rpId: 'essai.example', userHandle: 'bW9p' }

test('the file that opens the account is refused inside the public repository', () => {
  expect(isInRepository('/home/moi/projet/cle.json', '/home/moi/projet')).toBe(true)
  expect(isInRepository('/home/moi/projet/private/../checks/cle.json', '/home/moi/projet')).toBe(true)
  expect(isInRepository('/home/moi/cle.json', '/home/moi/projet')).toBe(false)
  // A neighbour whose name begins in the same way.
  expect(isInRepository('/home/moi/projet-2/cle.json', '/home/moi/projet')).toBe(false)
  expect(isInRepository('checks/cle.json')).toBe(true)
})

test('the file is made once, for its owner alone, and is never written over', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'credential-'))
  try {
    const account = { file: join(folder, 'cle.json'), invitation: undefined }
    expect(await readCredential(account)).toBeNull()
    await keepCredential(account, CREDENTIAL)
    expect(await readCredential(account)).toEqual(CREDENTIAL)
    expect((await stat(account.file)).mode & 0o777).toBe(0o600)
    await expect(keepCredential(account, { ...CREDENTIAL, rpId: 'autre.example' })).rejects.toThrow()
    expect(await readFile(account.file, 'utf8')).toContain('"essai.example"')
    // Nothing is registered when its key could not be written.
    await expect(readCredential({ file: join(folder, 'absent', 'cle.json'), invitation: 'x' })).rejects.toThrow()
  } finally {
    await rm(folder, { recursive: true })
  }
})
