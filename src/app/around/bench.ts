import { footprintOf, middleOf, orderOf } from '../../around/building'
import { carriedNote, carriedTo, leftNote, placeAt } from '../../around/commands'
import { reliefCredit } from '../../around/credits'
import type { Globe } from '../../around/frame'
import { createSurvey, type Survey } from '../../around/survey'
import type { AroundModel, Extract, LandShape } from '../../around/types'
import type { Command, Project } from '../../core/types'
import { known } from '../../core/values'
import type { Polygon } from '../../plan/polygon'
import { createStore, type Store } from '../store'
import type { MapHeights } from '../worker/messages'
import type { Extracts } from './extracts'

/** What is needed of the desk of the app. */
export interface AroundDesk {
  state: Store<{ project: Project; land: LandShape | null }>
  run(label: string, commands: Command[]): string | null
  setHeights(heights: MapHeights | null): void
}

export interface BenchState {
  /** What the maps gave. Null without surroundings, or while the file is read. */
  extract: Extract | null
  /** What the building covers on the ground. */
  footprint: Polygon[]
  /** Null while something must be answered first: the north, or the height of level 0.00. */
  model: AroundModel | null
  isWorking: boolean
  trouble: string | null
  /** What the architect has to know of the changes that the maps collected last could not keep, until it is read. */
  note: string | null
}

/** A place on the earth, with its address when one was searched. */
export interface Place {
  at: Globe
  label: string | null
}

export interface CollectOptions {
  /** With simpler volumes in Brussels, when the real ones cannot be read. */
  isSimple?: boolean
  progress?: (share: number) => void
  signal?: AbortSignal
}

/** The surroundings of the open project: their file and their model follow every change, undone or not. */
export interface AroundBench {
  desk: AroundDesk
  state: Store<BenchState>
  chart: Survey['chart']
  /** Whether the real 3D buildings of Brussels can be asked: our server only passes them on to who is signed in. */
  hasRealVolumes(): boolean
  /**
   * Asks the maps and puts the building there, as one step to undo. Fails with a reason in French.
   * Gives what the architect has to know of the changes that the new maps could not keep, or null.
   */
  collect(place: Place, options?: CollectOptions): Promise<string | null>
  /** The architect has read the note. */
  acknowledge(): void
  /** Reads the file again when it could not be read. */
  retry(): void
  dispose(): void
}

const two = (value: number) => String(value).padStart(2, '0')
const today = () => {
  const now = new Date()
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

const NOTHING = { key: '' }

/** `relay` gives the path of our server that passes the 3D buildings of Brussels on, or null while nobody is signed in. */
export function createAroundBench(desk: AroundDesk, extracts: Extracts, relay: () => string | null, survey: Survey = createSurvey()): AroundBench {
  const state = createStore<BenchState>({ extract: null, footprint: [], model: null, isWorking: false, trouble: null, note: null })
  const project = () => desk.state.get().project
  let isOld = false
  let isBusy = false
  /** What the last model was made from. The land is compared apart: it is large, and the same one as long as it does not change. */
  let made: { key: string; land?: LandShape | null | undefined } = NOTHING

  async function update() {
    const { around } = project().settings
    if (!around) {
      made = NOTHING
      return state.set({ extract: null, model: null, trouble: null })
    }
    const { land } = desk.state.get()
    const order = orderOf(project(), land)
    const footprint = order?.footprint ?? footprintOf(project())
    const now = { key: JSON.stringify({ around, footprint, ...order, land: undefined }), land: order?.land && land }
    if (now.key === made.key && now.land === made.land) return
    state.set({ footprint, trouble: null })
    if (state.get().extract?.id !== around.extract) {
      state.set({ extract: null, model: null })
      const file = await extracts.read(around.extract)
      if (!file) throw new Error("Les cartes de ce lieu ne sont plus gardées. Choisissez-le à nouveau : la position du bâtiment et vos corrections restent.")
      state.set({ extract: await survey.open(file) })
    }
    const model = order && await survey.model(order)
    made = now
    state.set({ model })
  }

  /** One calculation at a time, and always a last one for the last change. */
  async function follow() {
    isOld = true
    if (project().settings.around) state.set({ isWorking: true })
    if (isBusy) return
    isBusy = true
    while (isOld) {
      isOld = false
      await update().catch((error: unknown) => {
        made = NOTHING
        state.set({ model: null, trouble: error instanceof Error ? error.message : String(error) })
      })
    }
    isBusy = false
    if (state.get().isWorking) state.set({ isWorking: false })
  }

  const forgetOthers = () => void extracts.keepOnly(project().settings.around?.extract ?? null).catch(() => undefined)
  let last = desk.state.get()
  const unfollow = desk.state.subscribe(() => {
    const now = desk.state.get()
    if (now.project === last.project && now.land === last.land) return
    last = now
    void follow()
  })
  let told: Extract | null = null
  state.subscribe(() => {
    const { extract } = state.get()
    if (extract === told) return
    told = extract
    desk.setHeights(extract && { id: extract.id, relief: extract.relief, credit: reliefCredit(extract) })
  })
  forgetOthers()
  void follow()

  return {
    desk, state,
    chart: survey.chart,
    hasRealVolumes: () => relay() !== null,
    async collect({ at, label }, { isSimple, ...options } = {}) {
      const path = isSimple ? null : relay()
      const { extract, file } = await survey.collect({ id: crypto.randomUUID(), centre: at, today: today(), relay: path && new URL(path, location.href).href }, options)
      await extracts.keep(extract.id, file, options.signal)
      const { settings } = project()
      // The place of the project is the middle of its maps, also when their file is gone.
      const maps = state.get().extract
      const centre = maps?.centre ?? settings.location
      const before = settings.around && centre ? { around: settings.around, centre, maps: maps ?? undefined } : undefined
      state.set({ extract })
      const reason = desk.run('Alentours', placeAt(extract, label, middleOf(footprintOf(project())), known(settings.north), before))
      if (reason) throw new Error(reason)
      const kept = before && carriedTo(extract, before)
      const note = kept ? carriedNote(kept) : before ? leftNote(before.around) : null
      state.set({ note })
      return note
    },
    acknowledge: () => state.set({ note: null }),
    retry() { if (state.get().trouble) void follow() },
    dispose() {
      unfollow()
      // Until now, an undo could bring the others back.
      forgetOthers()
      survey.dispose()
    },
  }
}
