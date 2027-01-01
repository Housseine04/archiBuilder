import type { Id } from '../../src/core/types'
import type { Opened } from '../../src/online/types'
import type { Ask, Connection, SheetState, Taken, Work } from '../../src/reading/exchange'
import { changeLine, requestLine } from '../../src/reading/guide'
import { MOST_BYTES, MOST_PARTS } from '../../src/reading/tokens'
import type { Part } from '../../src/reading/types'
import type { Source } from '../account/account'
import { fields, json, name as nameOf } from '../given'
import type { Online } from '../online'
import { invalid, missing, Refusal } from '../refusal'
import type { Store } from '../store'
import { createKeeping, type Kept } from './keeping'
import { answerTo, type Answer } from './protocol'
import { createTools } from './tools'

/** What a token stands for. */
export interface Entry { connection: Id }

const PNG = [137, 80, 78, 71, 13, 10, 26, 10]

/**
 * The one object behind the connector of Claude. The app prepares the work here, and the architect's own Claude does it.
 * `online` leads to the account and to the projects.
 */
export function createConnector({ store, now, online }: { store: Store; now: () => number; online: Pick<Online, 'account' | 'room'> }) {
  const keeping = createKeeping(store, now)
  const tools = createTools(keeping, online, now)
  const sheetOf = (project: Id, sheet: Id): SheetState => {
    const found = keeping.sheets.find(project, sheet)
    if (!found) throw missing()
    return found
  }

  /** Those that may still come in. One whose device or session was removed, or that an earlier owner of the app let in, is forgotten. */
  async function trusted(all: readonly Kept[]): Promise<Kept[]> {
    const still: Kept[] = []
    for (const one of all) {
      const { id, owner, session, device } = one
      if (await online.account.isTrusted({ owner, session, device })) still.push(one)
      else keeping.connections.end(id)
    }
    return still
  }

  /** Asked at each request, so that whatever happens in between counts at once. */
  async function isLetIn({ connection }: Entry): Promise<boolean> {
    const [found] = await trusted(keeping.connections.all().filter(({ id }) => id === connection))
    if (found) keeping.connections.use(found)
    return found !== undefined
  }

  return {
    // ------------------------------------------------------------ for the app, signed in

    connections: async (): Promise<Connection[]> => (await trusted(keeping.connections.all())).map(({ id, name, from, since, used }) => ({ id, name, from, since, used })),
    /** Ends one at once, whatever its tokens say. */
    disconnect(id: string) { if (!keeping.connections.end(id)) throw missing() },
    disconnectAll: () => keeping.connections.endAll(),

    /** Every prepared sheet of a project, with what Claude read on it. */
    readings: (project: Id): SheetState[] => keeping.sheets.all(project),
    /** `text` holds the parts of the sheet. Their pictures follow, one by one. A sheet that was already read will be read again, unless its reading comes too. */
    prepare(project: Id, sheet: Id, text: string): SheetState {
      const { parts, read } = fields(json(text), 'parts', 'read')
      keeping.sheets.prepare(project, sheet, partsIn(parts))
      if (read !== undefined) {
        const { lines, used } = fields(read, 'lines', 'used')
        if (typeof lines !== 'string' || !Array.isArray(used) || !used.every((thing) => typeof thing === 'string')) throw invalid()
        keeping.sheets.read(project, sheet, lines)
        keeping.sheets.use(project, { [sheet]: used })
      }
      return sheetOf(project, sheet)
    },
    putPicture(project: Id, sheet: Id, n: number, bytes: ArrayBuffer): SheetState {
      if (!sheetOf(project, sheet).parts[n]) throw missing()
      if (bytes.byteLength > MOST_BYTES * 1.2) throw new Refusal('too-large', 'Cette image est trop lourde.')
      const start = new Uint8Array(bytes, 0, Math.min(PNG.length, bytes.byteLength))
      if (!PNG.every((byte, i) => start[i] === byte)) throw invalid()
      keeping.pictures.put(project, sheet, n, bytes)
      return sheetOf(project, sheet)
    },
    /** Without the connector, the architect pastes the answer of Claude. `text` holds its lines. */
    async paste(project: Id, sheet: Id, text: string): Promise<Taken> {
      const { lines } = fields(json(text), 'lines')
      if (typeof lines !== 'string') throw invalid()
      return tools.save(project, sheetOf(project, sheet), lines, false)
    },
    forgetSheet(project: Id, sheet: Id) { keeping.sheets.forget(project, sheet) },
    /** Readings that could not be used at first, because their sheet was not placed or not named yet. */
    async takeAgain(project: Id): Promise<SheetState[]> {
      await tools.take(project)
      return keeping.sheets.all(project)
    },

    /** The line that the architect gives to Claude. `text` holds an `Ask`. */
    async start(project: Id, text: string): Promise<Work> {
      const { kind, sheets } = fields(json(text), 'kind', 'sheets') as Partial<Record<keyof Extract<Ask, { sheets: unknown }>, unknown>>
      const { name } = (JSON.parse(await online.room(project).open()) as Opened).project
      if (kind === 'change') {
        const { code, ends } = keeping.errands.add(project, 'change', [])
        return { code, line: changeLine(name, code), ends }
      }
      if (kind !== 'read' || !Array.isArray(sheets) || sheets.length === 0 || !sheets.every((sheet) => typeof sheet === 'string')) throw invalid()
      if (sheets.some((sheet) => sheetOf(project, sheet).missing.length > 0)) throw new Refusal('refused', "Des images ne sont pas encore envoyées. Réessayez dans un instant.")
      const { code, ends } = keeping.errands.add(project, 'read', sheets)
      return { code, line: requestLine(name, code), ends }
    },

    /** A duplicated project was read as much as the first one. */
    copy: (from: Id, to: Id) => keeping.sheets.copy(from, to),
    /** The project is gone for good. */
    forget: (project: Id) => keeping.forget(project),

    // ------------------------------------------------------------ for Claude

    /** The architect said yes. What is given back goes into the tokens. */
    connect(client: string, { name, ...source }: Source & { name: string }): Entry {
      const connection = crypto.randomUUID()
      keeping.connections.add({ id: connection, name: nameOf(client, 60), from: name, ...source })
      return { connection }
    },
    isLetIn,
    /** One message of Claude. Null when it is not let in any more. */
    answer: async (entry: Entry, text: string): Promise<Answer | null> => (await isLetIn(entry) ? answerTo(text, (name, given) => tools.call(entry.connection, name, given)) : null),
  }
}

export type Connector = ReturnType<typeof createConnector>

function partsIn(data: unknown): Part[] {
  if (!Array.isArray(data) || data.length === 0 || data.length > MOST_PARTS) throw invalid()
  const isCount = (one: unknown) => typeof one === 'number' && Number.isFinite(one) && one >= 0 && one < 100_000
  return data.map((part) => {
    const { box, width, height, code } = fields(part, 'box', 'width', 'height', 'code') as Partial<Record<keyof Part, unknown>>
    if (!Array.isArray(box) || box.length !== 4 || ![...box, width, height].every(isCount) || !/^[A-Z0-9]{4}$/.test(String(code))) throw invalid()
    return { box: box as unknown as Part['box'], width: width as number, height: height as number, code: code as string }
  })
}
