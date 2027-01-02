import { withoutThings } from '../../src/around/file'
import type { FileType, StoredFile, Upload } from '../../src/online/types'
import { fields, json, name as nameOf, uuid, whole } from '../given'
import { LARGEST_FILE, PIECE, PROJECT_FILES, sizeText, UPLOAD_KEPT } from '../limits'
import { invalid, missing, Refusal } from '../refusal'
import type { Store } from '../store'
import { kindOf } from './kinds'
import type { Pieces } from './pieces'
import { freeName, safeName, zipOf, type Packed } from './zip'

interface Row {
  id: string
  name: string
  size: number
  type: FileType | null
  at: number
}

/** What the files of a project ask from the project itself, for a complete copy. */
interface Papers {
  papers(): Promise<{ name: string; version: string | null }[]>
  paper(version: string | null): Promise<string>
  allSteps(): Promise<string>
}

/** Where the files of another project are read from, to copy them. */
interface Source {
  list(): Promise<StoredFile[]>
  piece(file: string, n: number): Promise<ArrayBuffer>
}

/** What the complete copy says of itself to who opens it without the app. */
const NOTE = `Copie complète d'un projet archiBuilder.

Pour retrouver le projet : dans archiBuilder, « Ouvrir un fichier », puis choisissez ce fichier ZIP tel quel, sans le décompresser.
Le projet revient comme il était au moment de la copie, avec les images de ses feuilles et les cartes de ses alentours.
Ses versions et la liste de ses étapes ne reviennent pas dans l'app : elles restent dans ce fichier.

Ce que le ZIP contient :
- le projet, dans le fichier .archibuilder à côté de cette note ;
- « versions » : chaque version gardée sous un nom. Ouvert seul avec « Ouvrir un fichier », un de ces fichiers donne le projet tel qu'il était alors, sans les images de ses feuilles ni ses cartes ;
- « historique.json » : la liste des étapes ;
- « fichiers » : vos plans et vos images comme vous les avez donnés, les images que l'app en a tirées et les cartes des alentours ;
- « fichiers.json » : le nom de chaque fichier dans le projet.
`

const countOf = (size: number) => Math.ceil(size / PIECE)
const lengthOf = (size: number, n: number) => Math.min(PIECE, size - n * PIECE)

/** The drawings and pictures of one project. */
export function createFiles({ store, pieces, now, wakeAt }: { store: Store; pieces: Pieces; now: () => number; wakeAt: (time: number) => void }) {
  store.all('CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, name TEXT, size INTEGER, type TEXT, at INTEGER)')
  store.all('CREATE TABLE IF NOT EXISTS received (file TEXT, n INTEGER, PRIMARY KEY (file, n)) WITHOUT ROWID')

  const find = (id: string): Row => {
    const [row] = store.all<Row>('SELECT * FROM files WHERE id = ?', id)
    if (!row) throw missing()
    return row
  }
  const missingOf = ({ id, size }: Row) => {
    const received = new Set(store.all<{ n: number }>('SELECT n FROM received WHERE file = ?', id).map(({ n }) => n))
    return Array.from({ length: countOf(size) }, (_, n) => n).filter((n) => !received.has(n))
  }
  const stored = (row: Row): StoredFile => ({ ...row, isComplete: missingOf(row).length === 0 })
  const upload = (row: Row): Upload => ({ file: stored(row), pieceSize: PIECE, missing: missingOf(row) })
  const rows = () => store.all<Row>('SELECT * FROM files ORDER BY at')
  /** An upload counts in full from its start. */
  const used = () => store.all<{ used: number }>('SELECT coalesce(sum(size), 0) AS used FROM files')[0]!.used

  const add = ({ id, name, size, type }: Omit<Row, 'at'>) => {
    store.all('INSERT INTO files VALUES (?, ?, ?, ?, ?)', id, name, size, type, now())
    wakeAt(now() + UPLOAD_KEPT)
  }

  async function remove(id: string) {
    store.together(() => {
      store.all('DELETE FROM files WHERE id = ?', id)
      store.all('DELETE FROM received WHERE file = ?', id)
    })
    await pieces.remove(id)
  }

  async function keep(row: Row, n: number, bytes: ArrayBuffer) {
    await pieces.write(row.id, n, bytes)
    store.all('INSERT OR IGNORE INTO received VALUES (?, ?)', row.id, n)
  }

  async function* partsOf({ id, size }: Row) {
    for (let n = 0; n < countOf(size); n++) yield await pieces.read(id, n)
  }

  return {
    used,
    list: (): StoredFile[] => rows().map(stored),

    /** `text` says what will come. `room` is what is left for every project together. Sent again, it says what is still missing. */
    start(text: string, room: number): Upload {
      const { id: given, name, size: wanted } = fields(json(text), 'id', 'name', 'size')
      const [id, size] = [uuid(given), whole(wanted, 1)]
      const [before] = store.all<Row>('SELECT * FROM files WHERE id = ?', id)
      if (before) {
        if (before.size !== size) throw invalid()
        return upload(before)
      }
      if (size > LARGEST_FILE) throw new Refusal('too-large', `Ce fichier est trop lourd : ${sizeText(size)}. Un fichier peut peser ${sizeText(LARGEST_FILE)} au plus.`)
      if (used() + size > PROJECT_FILES) throw new Refusal('full', `Il n'y a plus assez de place dans ce projet : ses fichiers peuvent peser ${sizeText(PROJECT_FILES)} au plus, ensemble.`)
      if (size > room) throw new Refusal('full', "Il n'y a plus assez de place pour ce fichier. Supprimez des fichiers ou des projets dont vous n'avez plus besoin.")
      add({ id, name: nameOf(name), size, type: null })
      return upload(find(id))
    },

    async put(id: string, n: number, bytes: ArrayBuffer): Promise<Upload> {
      const row = find(id)
      if (n >= countOf(row.size) || bytes.byteLength !== lengthOf(row.size, n)) throw invalid()
      if (!missingOf(row).includes(n)) return upload(row)
      if (n === 0) {
        const type = kindOf(new Uint8Array(bytes))
        if (!type) {
          await remove(id)
          throw new Refusal('refused', "Ce fichier n'est ni un PDF, ni une image JPEG, PNG, WebP ou HEIC.")
        }
        store.all('UPDATE files SET type = ? WHERE id = ?', type, id)
      }
      await keep(row, n, bytes)
      return upload(find(id))
    },

    read(id: string): { file: StoredFile; bytes: ReadableStream<Uint8Array> } {
      const row = find(id)
      const file = stored(row)
      if (!file.isComplete) throw missing()
      return { file, bytes: streamOf(partsOf(row)) }
    },

    /**
     * The maps of the surroundings for a visitor. What the architect hid is taken out of the file itself, and a file that cannot be read is not sent.
     * Nor is any other file: whatever the project names as its maps, a drawing or a picture stays with the architect.
     */
    async readWithout(id: string, hidden: string[]): Promise<{ file: StoredFile; bytes: ReadableStream<Uint8Array> }> {
      const row = find(id)
      const file = stored(row)
      if (!file.isComplete || row.type !== 'application/vnd.archibuilder.surroundings') throw missing()
      if (hidden.length === 0) return { file, bytes: streamOf(partsOf(row)) }
      const parts: Uint8Array<ArrayBuffer>[] = []
      for await (const part of partsOf(row)) parts.push(part)
      const shown = await withoutThings(new Blob(parts), new Set(hidden)).catch(() => { throw missing() })
      const bytes = new Uint8Array(await shown.arrayBuffer())
      return { file, bytes: streamOf((async function* () { yield bytes })()) }
    },

    remove: (id: string) => remove(find(id).id),

    async piece(id: string, n: number): Promise<ArrayBuffer> {
      return (await pieces.read(id, n)).buffer
    },

    /** Goes on where it stopped when it is called again. */
    async copyFrom(source: Source) {
      for (const { isComplete, at: _, ...file } of await source.list()) {
        if (!isComplete) continue
        if (store.all('SELECT 1 FROM files WHERE id = ?', file.id).length === 0) add(file)
        const row = find(file.id)
        for (const n of missingOf(row)) await keep(row, n, await source.piece(row.id, n))
      }
    },

    /** A complete copy of the project in one file, which « Ouvrir un fichier » takes as it is: see src/app/projects/zip.ts. */
    async copy(project: Papers): Promise<{ name: string; bytes: ReadableStream<Uint8Array> }> {
      const all = await project.papers()
      const taken = new Set<string>()
      const kept = rows().filter((row) => stored(row).isComplete).map((row) => ({ row, name: freeName(`fichiers/${safeName(row.name)}`, taken) }))
      async function* packed(): AsyncGenerator<Packed> {
        yield paper('LISEZ-MOI.txt', NOTE)
        for (const { name, version } of all) yield paper(`${version === null ? '' : 'versions/'}${safeName(name)}.archibuilder`, await project.paper(version))
        yield paper('historique.json', await project.allSteps())
        // Under which name the project knows each file: the ZIP only has those that the architect gave.
        yield paper('fichiers.json', JSON.stringify(kept.map(({ row: { id, size, type }, name }) => ({ id, name, size, type }))))
        for (const { row, name } of kept) yield { name, size: row.size, parts: () => partsOf(row) }
      }
      return { name: `${safeName(all[0]!.name)}.zip`, bytes: streamOf(zipOf(packed(), new Date(now()))) }
    },

    /** Forgets the uploads that were never finished. Gives the time of the next ones, if any. */
    async sweep(): Promise<number | null> {
      const unfinished = rows().filter((row) => missingOf(row).length > 0)
      for (const row of unfinished) if (row.at + UPLOAD_KEPT <= now()) await remove(row.id)
      const left = unfinished.filter((row) => row.at + UPLOAD_KEPT > now())
      return left.length > 0 ? Math.min(...left.map(({ at }) => at)) + UPLOAD_KEPT : null
    },
  }
}

export type Files = ReturnType<typeof createFiles>

function paper(name: string, text: string): Packed {
  const bytes = new TextEncoder().encode(text).slice()
  return { name, size: bytes.length, async *parts() { yield bytes.slice() } }
}

/** Read piece by piece as it is sent, so that the memory never holds a whole file. */
function streamOf(parts: AsyncIterator<Uint8Array<ArrayBuffer>>): ReadableStream<Uint8Array> {
  return new ReadableStream({
    type: 'bytes',
    async pull(controller) {
      const { done, value } = await parts.next()
      if (done) controller.close()
      else if (value.length > 0) controller.enqueue(value)
    },
    async cancel() {
      await parts.return?.()
    },
  })
}
