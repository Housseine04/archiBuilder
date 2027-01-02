/// <reference lib="webworker" />
import { keepMaps, mapsFor } from '../../around/relief'
import { differences } from '../../core/outputs'
import type { Id, OutputId, Project } from '../../core/types'
import { loadForFiles } from '../../draw'
import { createLandscaper } from '../../ground/land'
import type { Land } from '../../ground/types'
import { textureOf } from '../../library'
import { createShaper, type Shape } from '../../shapes'
import { createCroquis } from './croquis'
import { createDrawings } from './drawings'
import { storeyMap } from './map'
import type { About, Asks, FromWorker, ToWorker } from './messages'
import { keepSame } from './same'

/** Volumes, drawings and textures are calculated here, away from the page that shows them. */
const page = self as unknown as DedicatedWorkerGlobalScope
const starting = createShaper()
const landscaping = createLandscaper()
let project: Project | null = null

const reply = (message: FromWorker, transfer: Transferable[] = []) => page.postMessage(message, transfer)
const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

async function layLand(project: Project, changed?: readonly OutputId[]): Promise<void> {
  const land = (await landscaping)(project, changed, mapsFor(project)?.relief)
  if (land !== undefined) reply({ kind: 'land', land }, land ? buffersIn(land) : [])
}

async function handle(message: ToWorker): Promise<void> {
  if (message.kind === 'heights') {
    const before = project && mapsFor(project)?.relief
    keepMaps(message.heights)
    if (!project) return
    // Sections and façades show the ground: with another relief, those that were made are out of date.
    if (mapsFor(project)?.relief !== before) drawings.forget([...Object.keys(project.sections).map((id) => `section:${id}` as const), ...Object.keys(project.elevations).map((id) => `elevation:${id}` as const)])
    return layLand(project, [])
  }
  if (message.kind === 'project') {
    const shaper = await starting
    const before = project
    project = keepSame(before, message.project)
    const changed = before && differences(before, project)
    drawings.forget(changed)
    const shapes = copied(shaper.update(project, changed ?? undefined))
    reply({ kind: 'shapes', shapes }, buffersOf(shapes))
    await layLand(project, changed ?? undefined)
    // What an export needs is there before the connection can be lost.
    if (!message.isLooking) void loadForFiles(project.settings.style).catch(() => undefined)
    return
  }
  try {
    const answer = await ANSWERS[message.about](message.what as never)
    const transfer = message.about === 'texture' ? texels(answer as Asks['texture']['answer']) : []
    reply({ kind: 'answer', number: message.number, answer }, transfer)
  } catch (error) {
    reply({ kind: 'failed', number: message.number, reason: reasonOf(error) })
  }
}

let shown: ReadonlyMap<Id, Shape> = new Map()
void starting.then((shaper) => { shown = shaper.all() }, () => undefined)
const drawings = createDrawings(() => shown)
const croquis = createCroquis(() => current(), () => shown)

const current = (): Project => {
  if (!project) throw new Error('No project yet')
  return project
}

const ANSWERS: { [K in About]: (what: Asks[K]['ask']) => Asks[K]['answer'] | Promise<Asks[K]['answer']> } = {
  texture: ({ finish, pixels }) => textureOf(finish, pixels),
  sheet: ({ id }) => drawings.sheet(current(), id),
  map: ({ storey }) => storeyMap(current(), storey),
  pdf: async (what) => drawings.pdf(current(), what, what.croquis ? await croquis.pages(what.croquis) : []),
  croquis: croquis.sheet,
}

/** The volumes stay here for the sections and façades, so the page gets copies. */
function copied(shapes: ReadonlyMap<Id, Shape | null>): Map<Id, Shape | null> {
  return new Map([...shapes].map(([id, shape]) => [id, shape && {
    ...shape, pieces: shape.pieces.map((piece) => ({ ...piece, positions: piece.positions.slice(), indices: piece.indices.slice() })),
  }]))
}

const buffersOf = (shapes: ReadonlyMap<Id, Shape | null>) =>
  [...shapes.values()].flatMap((shape) => shape?.pieces.flatMap(({ positions, indices }) => [positions.buffer as ArrayBuffer, indices.buffer as ArrayBuffer]) ?? [])

const buffersIn = ({ earth, beyond, walls }: Land) =>
  [earth, beyond, ...walls].flatMap((volume) => (volume ? [volume.positions.buffer as ArrayBuffer, volume.indices.buffer as ArrayBuffer] : []))

const texels = ({ colour, normal }: Asks['texture']['answer']) => [colour.buffer as ArrayBuffer, ...(normal ? [normal.buffer as ArrayBuffer] : [])]

// One message after the other: a drawing is never made from a building that is being changed.
let last: Promise<void> = Promise.resolve()
const files = Promise.all([starting, landscaping])
// A browser that refuses WebAssembly will not take the file better the next time.
files.catch((error: unknown) => reply('WebAssembly' in self ? { kind: 'missing' } : { kind: 'failed', number: null, reason: reasonOf(error) }))
page.addEventListener('message', ({ data }: MessageEvent<ToWorker>) => {
  last = last.then(() => handle(data)).catch((error: unknown) => files.then(() => reply({ kind: 'failed', number: null, reason: reasonOf(error) }), () => undefined))
})
