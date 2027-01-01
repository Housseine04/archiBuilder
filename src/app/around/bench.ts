import { middleOf, footprintOf } from '../../around/building'
import { placeAt } from '../../around/commands'
import type { Globe } from '../../around/frame'
import { createSurvey, type Survey } from '../../around/survey'
import type { AroundModel, Extract } from '../../around/types'
import type { Command, Id, Project } from '../../core/types'
import { known } from '../../core/values'
import type { Polygon } from '../../plan/polygon'
import { createStore, type Store } from '../store'

/** Where the files of the surroundings of one project are kept. */
export interface Extracts {
  read(id: Id): Promise<Blob | undefined>
  keep(id: Id, file: Blob): Promise<void>
  /** Forgets all of them but this one. */
  keepOnly(id: Id | null): Promise<void>
}

/** What is needed of the desk of the app. */
export interface AroundDesk {
  state: Store<{ project: Project }>
  run(label: string, commands: Command[]): string | null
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
  /** Asks the maps and puts the building there, as one step to undo. Fails with a reason in French. */
  collect(centre: Globe, options?: CollectOptions): Promise<void>
  dispose(): void
}

const two = (value: number) => String(value).padStart(2, '0')
const today = () => {
  const now = new Date()
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

/** `relay` is the path of our server that passes the 3D buildings of Brussels on. Null when nobody is signed in. */
export function createAroundBench(desk: AroundDesk, extracts: Extracts, relay: string | null, survey: Survey = createSurvey()): AroundBench {
  const state = createStore<BenchState>({ extract: null, footprint: [], model: null, isWorking: false, trouble: null })
  const project = () => desk.state.get().project
  let isOld = false
  let isBusy = false
  /** What the last model was made from. */
  let made = ''

  async function update() {
    const { settings, storeys } = project()
    const { around } = settings
    if (!around) {
      made = ''
      return state.set({ extract: null, model: null, trouble: null })
    }
    const north = known(settings.north)
    const footprint = footprintOf(project())
    const order = { around, north: north ?? 0, footprint, hasBasement: Object.values(storeys).some((storey) => storey.order < 0) }
    const key = JSON.stringify([order, north ?? null])
    if (key === made) return
    state.set({ footprint, trouble: null })
    if (state.get().extract?.id !== around.extract) {
      state.set({ extract: null, model: null })
      const file = await extracts.read(around.extract)
      if (!file) throw new Error("Le fichier des alentours n'est pas sur cet appareil. Connectez-vous, ou choisissez à nouveau le lieu.")
      state.set({ extract: await survey.open(file) })
    }
    const model = north === undefined ? null : await survey.model(order)
    made = key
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
        made = ''
        state.set({ model: null, trouble: error instanceof Error ? error.message : String(error) })
      })
    }
    isBusy = false
    if (state.get().isWorking) state.set({ isWorking: false })
  }

  const forgetOthers = () => void extracts.keepOnly(project().settings.around?.extract ?? null).catch(() => undefined)
  let last = project()
  const unfollow = desk.state.subscribe(() => {
    if (project() === last) return
    last = project()
    void follow()
  })
  forgetOthers()
  void follow()

  return {
    desk, state,
    chart: survey.chart,
    async collect(centre, { isSimple, ...options } = {}) {
      const { extract, file } = await survey.collect({ id: crypto.randomUUID(), centre, today: today(), relay: relay && !isSimple ? new URL(relay, location.href).href : null }, options)
      await extracts.keep(extract.id, file)
      const { settings } = project()
      const { extract: old } = state.get()
      const before = settings.around && old ? { around: settings.around, centre: old.centre } : undefined
      state.set({ extract })
      const reason = desk.run('Alentours', placeAt(extract, middleOf(footprintOf(project())), known(settings.north), before))
      if (reason) throw new Error(reason)
    },
    dispose() {
      unfollow()
      // Until now, an undo could bring the others back.
      forgetOthers()
      survey.dispose()
    },
  }
}
