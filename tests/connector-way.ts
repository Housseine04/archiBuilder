import { expect } from 'vitest'
import type { Opened } from '../src/online/types'
import type { ClaudeAccount, SheetState, Taken, Work } from '../src/reading/exchange'
import type { Claude } from './connector-claude'
import { after, emptyVilla, groundLines, OVERVIEW, SIZE } from './reading-villa'
import { put, type Browser } from './server-kit'

/** An invented project online, with one sheet whose pictures the app prepared. */
export async function withSheet(iPad: Browser) {
  const sheet = crypto.randomUUID()
  const id = await put(iPad, after(emptyVilla(), [{ do: 'add', to: 'sheets', entry: { id: sheet, name: 'Plan à lire', shows: { kind: 'plan', storey: 'storey0' }, size: SIZE } }]))
  const readings = `/api/projects/${id}/readings`
  expect(await iPad.ask<SheetState>(`PUT ${readings}/${sheet}`, { parts: [OVERVIEW] })).toMatchObject({ missing: [0], reading: null })
  expect(await iPad.ask<SheetState>(`PUT ${readings}/${sheet}/pictures/0`, Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]))).toMatchObject({ missing: [] })
  return { id, sheet, readings }
}

/** The architect, signed in, says yes to what Claude asks. */
export async function letIn(iPad: Browser, claude: Claude): Promise<void> {
  const query = await claude.ask()
  expect(await iPad.ask('POST /api/claude/entrance', { query })).toMatchObject({ name: 'Claude' })
  await claude.comeIn((await iPad.ask<{ to: string }>('POST /api/claude/entrance/yes', { query })).to)
}

/** From an empty project to a connection that is ended, as the architect and her Claude go through it. */
export async function wholeWay(iPad: Browser, claude: Claude): Promise<void> {
  const { id, sheet, readings } = await withSheet(iPad)
  const open = () => iPad.ask<Opened>(`GET /api/projects/${id}`)
  const start = (ask: object) => iPad.ask<Work>(`POST /api/projects/${id}/claude`, ask)
  await letIn(iPad, claude)

  const read = await start({ kind: 'read', sheets: [sheet] })
  expect(await claude.use('get_work', { code: read.code })).toContain('feuille 1 « Plan à lire », plan RDC : image 1')
  expect(await claude.use('look_at_picture', { code: read.code, feuille: 1, image: 1 })).toBe('feuille 1, image 1 sur 1')
  await claude.use('save_reading', { code: read.code, feuille: 1, lignes: groundLines() })
  const wasRead = await open()
  // Six façades, six bearing walls and two partitions.
  expect(Object.values(wasRead.project.elements).filter(({ type }) => type === 'wall')).toHaveLength(14)
  expect((await iPad.ask<SheetState[]>(`GET ${readings}`)).map(({ reading }) => reading?.sheet)).toEqual([sheet])

  const change = await start({ kind: 'change' })
  const door = `lu.${sheet}.opening1`
  const demande = "La porte d'entrée à 1,10 m"
  await claude.use('change_project', { code: change.code, demande, changes: [{ do: 'set', in: 'elements', id: door, field: ['width'], to: 1.1 }] })
  const wasChanged = await open()
  expect(wasChanged.project.elements[door]).toMatchObject({ width: { status: 'proposed', value: 1.1, origin: { kind: 'request', text: demande } } })
  expect(wasChanged.steps.map(({ author, label }) => [author, label])).toEqual([['claude', 'Lecture avec Claude'], ['claude', demande]])

  // The architect takes it back in the app.
  await iPad.ask(`POST /api/projects/${id}/changes`, { id: crypto.randomUUID(), base: wasChanged.version, operation: { do: 'undo' } })
  expect((await open()).project).toEqual(wasRead.project)

  // Without the connector, the same lines can be pasted: one more is not understood.
  await iPad.ask(`PUT ${readings}/${sheet}`, { parts: [OVERVIEW] })
  expect((await iPad.ask<Taken>(`POST ${readings}/${sheet}`, { lines: `${groundLines()}\nbalcon 1:3,4` })).problems.map(({ text }) => text)).toEqual(["« balcon » n'est pas un mot prévu"])
  expect(await iPad.ask(`POST ${readings}`)).toMatchObject([{ sheet }])
  await iPad.ask(`DELETE ${readings}/${sheet}`)
  expect(await iPad.ask(`GET ${readings}`)).toEqual([])

  const { access_token: access, refresh_token: refresh } = claude.tokens!
  expect((await claude.ping(access)).status).toBe(200)
  const [connection] = (await iPad.ask<ClaudeAccount>('GET /api/claude')).connections
  expect(connection).toMatchObject({ name: 'Claude', used: expect.any(Number) })
  expect(await iPad.ask(`DELETE /api/claude/connections/${connection!.id}`)).toBeNull()
  expect((await claude.ping(access)).status).toBe(401)
  expect(await (await claude.renew(refresh!)).json()).toMatchObject({ error: 'invalid_grant' })
  await expect(claude.use('get_work', { code: change.code })).rejects.toThrow()
  expect((await iPad.ask<ClaudeAccount>('GET /api/claude')).connections).toEqual([])
}
