import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { VERSION } from '../src/app/version'
import type { Storage, StoredFile, Upload } from '../src/online/types'
import { emptyProject } from '../src/project'
import { DAY, put, signedIn, type Browser } from './server-kit'

const MB = 1024 * 1024

/** A drawing of this size, whose bytes are all different from their neighbours. */
function drawing(size: number, start = '%PDF-1.7\n'): Uint8Array {
  const bytes = Uint8Array.from({ length: size }, (_, i) => (i * 31 + (i >> 8)) & 255)
  bytes.set(new TextEncoder().encode(start))
  return bytes
}

const begin = (browser: Browser, project: string, size: number, name = 'plan.pdf', id: string = crypto.randomUUID()) =>
  browser.ask<Upload & { code?: string; text?: string }>(`POST /api/projects/${project}/files`, { id, name, size })
const piece = (browser: Browser, project: string, { file, pieceSize }: Upload, bytes: Uint8Array, n: number) =>
  browser.send(`PUT /api/projects/${project}/files/${file.id}/pieces/${n}`, bytes.slice(n * pieceSize, (n + 1) * pieceSize))

async function withProject() {
  const { server, iPad } = await signedIn()
  return { server, iPad, project: await put(iPad, emptyProject('a', 'Maison inventée')) }
}
const filesOf = (browser: Browser, project: string) => browser.ask<{ files: StoredFile[]; storage: Storage }>(`GET /api/projects/${project}/files`)

test('a drawing is sent in pieces, goes on after a cut, and comes back unchanged', async () => {
  const { iPad, project } = await withProject()
  // 2.5 MB in pieces of 1 MB: two full ones and a half.
  const bytes = drawing(2.5 * MB)
  const upload = await begin(iPad, project, bytes.length)
  expect([upload.pieceSize, upload.missing]).toEqual([MB, [0, 1, 2]])
  await piece(iPad, project, upload, bytes, 2)
  await piece(iPad, project, upload, bytes, 0)
  expect((await iPad.send(`GET /api/projects/${project}/files/${upload.file.id}`)).status).toBe(404)

  const again = await begin(iPad, project, bytes.length, 'plan.pdf', upload.file.id)
  expect(again).toMatchObject({ missing: [1], file: { type: 'application/pdf', isComplete: false } })
  expect(await (await piece(iPad, project, again, bytes, 1)).json()).toMatchObject({ missing: [], file: { isComplete: true } })

  const answer = await iPad.send(`GET /api/projects/${project}/files/${upload.file.id}`)
  expect(Buffer.from(await answer.arrayBuffer()).equals(Buffer.from(bytes))).toBe(true)
  expect(answer.headers.get('Content-Type')).toBe('application/pdf')
  expect(await filesOf(iPad, project)).toMatchObject({ files: [{ name: 'plan.pdf', size: 2.5 * MB }], storage: { used: 2.5 * MB, limit: 4096 * MB } })

  await iPad.send(`DELETE /api/projects/${project}/files/${upload.file.id}`)
  expect(await filesOf(iPad, project)).toMatchObject({ files: [], storage: { used: 0 } })
})

test('a file is what it contains, whatever its name says', async () => {
  const { iPad, project } = await withProject()
  const letters = (text: string) => [...new TextEncoder().encode(text)]
  const contents: Array<[string, number[], string | null]> = [
    ['plan.png', letters('%PDF-1.4'), 'application/pdf'],
    ['scan.pdf', [...letters('scanner\r\n'), ...letters('%PDF-1.4')], 'application/pdf'],
    ['photo.heic', [0xff, 0xd8, 0xff, 0xe0], 'image/jpeg'],
    ['a', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'image/png'],
    ['a', [...letters('RIFF'), 1, 2, 3, 4, ...letters('WEBPVP8 ')], 'image/webp'],
    ['a', [0, 0, 0, 24, ...letters('ftypheic')], 'image/heic'],
    ['plan.pdf', letters('<html><script>alert(1)</script>'), null],
    ['plan.pdf', letters('<svg xmlns="http://www.w3.org/2000/svg">'), null],
    ['film.heic', [0, 0, 0, 24, ...letters('ftypisom')], null],
    ['photo.jpg', letters('MZ'), null],
  ]
  for (const [name, start, type] of contents) {
    const bytes = new Uint8Array(64)
    bytes.set(start)
    const answer = await piece(iPad, project, await begin(iPad, project, 64, name), bytes, 0)
    if (type) expect(await answer.json(), name).toMatchObject({ file: { type } })
    else expect(await answer.json(), name).toEqual({ code: 'refused', text: "Ce fichier n'est ni un PDF, ni une image JPEG, PNG, WebP ou HEIC." })
  }
  // Nothing stays of those that were refused.
  expect(await filesOf(iPad, project)).toMatchObject({ files: { length: 6 }, storage: { used: 6 * 64 } })
})

test('limits are told before anything is sent', async () => {
  const { server, iPad, project } = await withProject()
  expect(await begin(iPad, project, 100 * MB + 1)).toEqual({ code: 'too-large', text: 'Ce fichier est trop lourd : 101 Mo. Un fichier peut peser 100 Mo au plus.' })
  for (let n = 0; n < 9; n++) expect((await begin(iPad, project, 100 * MB)).missing.length).toBe(100)
  expect(await begin(iPad, project, 1)).toEqual({ code: 'full', text: "Il n'y a plus assez de place dans ce projet : ses fichiers peuvent peser 900 Mo au plus, ensemble." })
  // 900 MB in each of four projects leave 4096 − 3600 = 496 MB: four files of 100 MB, and not five.
  for (const own of await Promise.all([1, 2, 3].map(() => put(iPad, emptyProject('a', 'Autre'))))) for (let n = 0; n < 9; n++) await begin(iPad, own, 100 * MB)
  const last = await put(iPad, emptyProject('a', 'Dernier'))
  const codes: unknown[] = []
  for (let n = 0; n < 5; n++) codes.push((await begin(iPad, last, 100 * MB)).code)
  expect(codes).toEqual([undefined, undefined, undefined, undefined, 'full'])
  // A project that is gone for good gives its room back.
  await iPad.send(`DELETE /api/projects/${project}`)
  server.wait(30 * DAY)
  server.sweep()
  expect((await filesOf(iPad, last)).storage.used).toBe(3100 * MB)
})

test('pieces of the wrong length, out of the file or too long are refused', async () => {
  const { iPad, project } = await withProject()
  const bytes = drawing(1.5 * MB)
  const upload = await begin(iPad, project, bytes.length)
  const path = `PUT /api/projects/${project}/files/${upload.file.id}/pieces`
  expect((await iPad.send(`${path}/0`, bytes.slice(0, 10))).status).toBe(400)
  expect((await iPad.send(`${path}/1`, bytes.slice(0, MB))).status).toBe(400)
  expect((await iPad.send(`${path}/2`, bytes.slice(0, 10))).status).toBe(400)
  expect((await iPad.send(`${path}/0`, drawing(MB + 1))).status).toBe(413)
  for (const n of ['-1', '1.5', '99999', 'x', '']) expect((await iPad.send(`${path}/${n}`, bytes.slice(0, 10))).status).toBe(404)
  for (const size of [0, -1, 1.5, '10', null]) expect((await iPad.send(`POST /api/projects/${project}/files`, { id: crypto.randomUUID(), name: 'a', size })).status).toBe(400)
  expect((await begin(iPad, project, 5, 'plan.pdf', upload.file.id)).code).toBe('invalid')
})

test('an upload that is never finished is forgotten after a week', async () => {
  const { server, iPad, project } = await withProject()
  const [whole, half] = [await begin(iPad, project, 20), await begin(iPad, project, 2 * MB)]
  await piece(iPad, project, whole, drawing(20), 0)
  await piece(iPad, project, half, drawing(2 * MB), 0)
  server.wait(6 * DAY)
  expect(await server.online.files(project).sweep()).toBe(server.now() + DAY)
  server.wait(DAY)
  expect(await server.online.files(project).sweep()).toBeNull()
  expect((await filesOf(iPad, project)).files.map(({ size }) => size)).toEqual([20])
})

test('the complete copy opens with an ordinary unzip and holds everything', async () => {
  const { iPad, project } = await withProject()
  const change = (base: number, operation: object, id: string = crypto.randomUUID()) => iPad.ask(`POST /api/projects/${project}/changes`, { id, base, operation })
  await change(1, { do: 'save', name: 'Avant / après' })
  await change(2, { do: 'run', label: 'Nom', commands: [{ do: 'rename', name: '../Maison : « été »' }] })
  const bytes = drawing(1.2 * MB)
  for (const name of ['plan.pdf', 'PLAN.pdf', '../../etc/passwd', '..\\x\u0000y']) {
    const upload = await begin(iPad, project, bytes.length, name)
    for (const n of upload.missing) await piece(iPad, project, upload, bytes, n)
  }
  await begin(iPad, project, 50, 'jamais fini.pdf')

  const answer = await iPad.send(`GET /api/projects/${project}/copy`)
  expect(answer.headers.get('Content-Disposition')).toBe(`attachment; filename*=UTF-8''-Maison%20-%20%C2%AB%20%C3%A9t%C3%A9%20%C2%BB.zip`)
  const folder = mkdtempSync(join(tmpdir(), 'copy-'))
  try {
    const zip = join(folder, 'copy.zip')
    writeFileSync(zip, new Uint8Array(await answer.arrayBuffer()))
    // Checks every sum, then lists the names.
    const python = (code: string) => execFileSync('python3', ['-I', '-c', code, zip, folder], { encoding: 'utf8' })
    const names = JSON.parse(python('import json,sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nz.extractall(sys.argv[2])\nprint(json.dumps(z.namelist()))')) as string[]
    expect(names).toEqual([
      'LISEZ-MOI.txt', '-Maison - « été ».archibuilder', 'versions/Avant - après.archibuilder', 'historique.json', 'fichiers.json',
      'fichiers/plan.pdf', 'fichiers/PLAN (2).pdf', 'fichiers/-..-etc-passwd', 'fichiers/-x y',
    ])
    expect(readFileSync(join(folder, 'fichiers/plan.pdf')).equals(Buffer.from(bytes))).toBe(true)
    expect(readFileSync(join(folder, 'LISEZ-MOI.txt'), 'utf8')).toContain('« Ouvrir un fichier »')
    // Each file under the name that the project has for it, which the names of the architect do not say.
    const listed = JSON.parse(readFileSync(join(folder, 'fichiers.json'), 'utf8')) as Array<{ id: string; name: string; size: number; type: string }>
    expect(listed.map(({ name, size, type }) => [name, size, type])).toEqual(names.slice(5).map((name) => [name, bytes.length, 'application/pdf']))
    expect(new Set(listed.map(({ id }) => id)).size).toBe(4)
    expect(JSON.parse(readFileSync(join(folder, names[1]!), 'utf8'))).toMatchObject({ format: 'archibuilder', version: VERSION, project: { name: '../Maison : « été »' }, views: [] })
    expect(JSON.parse(readFileSync(join(folder, names[2]!), 'utf8'))).toMatchObject({ project: { name: 'Maison inventée' } })
    expect(JSON.parse(readFileSync(join(folder, 'historique.json'), 'utf8'))).toMatchObject([{ label: 'Nom', author: 'architect' }])
  } finally {
    rmSync(folder, { recursive: true })
  }
})
