import type { Command, Id, Project } from '../../core/types'
import { find } from '../../core/values'
import { createIds } from '../change'
import type { Tool } from '../tool'
import { contourOf } from './ghost'
import { keepPart, partOf, removePart, shifted, thePart } from './parts'
import { landScene, partsAt } from './scene'
import { LAND_TOOLS } from './tools'
import { giveFigure } from './tools/figures'
import { nextUnder } from './tools/select'
import { PLOT, type LandBench, type LandBoard, type LandBoardState, type LandChoices, type LandToolId } from './types'

const NOTHING = "Choisissez d'abord une partie du terrain."
const NOT_EMPTY = "Supprimez d'abord les hauteurs et ce qui est creusé : sans limite, il n'y a plus de terrain."

/** The board on which the land around a building is drawn. It changes nothing of the building. */
export function createLandBoard(first: Project, run: (label: string, commands: Command[]) => string | null): LandBoard {
  let project = first
  let storey: Id | null = null
  let toolId: LandToolId = 'select'
  let choices: LandChoices = offered(first)
  let selected: Id | null = null
  /** Why the last gesture did nothing. */
  let refusal: string | null = null
  /** Worked out once after each change. */
  let state: LandBoardState | null = null
  let doing = 0
  const listeners = new Set<() => void>()
  const idOf = createIds()

  const scene = () => landScene(project, storey)
  const bench: LandBench = {
    scene,
    choices: () => choices,
    selected: () => partOf(project, selected) ?? null,
    select(id) {
      selected = partOf(project, id)?.id ?? null
    },
    id(kind) {
      for (;;) {
        const id = idOf(project, kind)
        if (!partOf(project, id)) return id
      }
    },
    run(label, commands) {
      if (commands.length === 0) return true
      refusal = run(label, commands)
      return refusal === null
    },
    put(label, part) {
      if (!bench.run(label, keepPart(project, part))) return false
      // The project that holds it may only come back later.
      selected = part.id
      return true
    },
    refuse(reason) {
      refusal = reason
    },
  }
  let tool: Tool = LAND_TOOLS[toolId](bench)

  /** One thing that happens to the board. Those who listen hear of it once, when it is over. */
  function act<T>(does: () => T): T {
    doing++
    state = null
    try {
      return does()
    } finally {
      doing--
      state = null
      if (doing === 0) for (const listener of [...listeners]) listener()
    }
  }

  const fresh = (does: () => void) => act(() => {
    refusal = null
    does()
  })

  function takeTool(next: LandToolId) {
    toolId = next
    tool = LAND_TOOLS[next](bench)
  }

  function look(): LandBoardState {
    const { overlay, entries, hint, isDrawing, refusal: unfit } = tool.view()
    const problem = refusal ?? unfit
    const chosen = bench.selected()
    return {
      storey, tool: toolId, choices, selected: chosen?.id ?? null, isDrawing, entries,
      overlay: [...(chosen ? contourOf(scene(), chosen, 'selected') : []), ...overlay],
      hint: { text: problem ?? hint, isRefusal: problem !== undefined },
    }
  }

  return {
    state: () => (state ??= look()),
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setStorey: (id) => fresh(() => {
      storey = id !== null && find(project.storeys, id) ? id : null
      takeTool(toolId)
    }),
    setTool: (next) => fresh(() => {
      if (next !== 'select') selected = null
      takeTool(next)
    }),
    choose: (change) => fresh(() => { choices = { ...choices, ...change } }),
    select: (id) => fresh(() => bench.select(id)),

    hover: (touch) => act(() => tool.hover(touch)),
    down: (touch) => fresh(() => tool.down(touch)),
    move: (touch) => act(() => tool.move(touch)),
    up: (touch) => act(() => tool.up(touch)),
    abandon: () => act(() => tool.abandon()),
    tap: (touch) => act(() => {
      if (tool.view().isDrawing) return
      refusal = null
      const [top] = partsAt(scene(), touch)
      bench.select(selected !== null && top?.id === selected ? nextUnder(bench, touch) : top?.id ?? null)
    }),

    type: (field, value) => act(() => {
      refusal = null
      // The figure may be gone since the architect began to type it.
      if (!tool.view().entries.some((entry) => entry.field === field)) return null
      return (value === null ? giveFigure(bench, field, null) : tool.type(field, value)) ?? refusal
    }),
    finish: () => fresh(() => tool.finish()),
    back: () => act(() => {
      const wasRefused = refusal !== null
      refusal = null
      if (!tool.back() && !(wasRefused && toolId === 'select') && toolId !== 'select') takeTool('select')
    }),

    remove: () => act(() => {
      const part = bench.selected()
      const { ground } = project.settings
      refusal = !part ? NOTHING : part.id === PLOT && ground && ground.marks.length + ground.digs.length > 0 ? NOT_EMPTY : null
      if (refusal === null) bench.run(`Supprimer ${thePart(part!)}`, removePart(project, part!))
      return refusal
    }),
    nudge: (by) => act(() => {
      const part = bench.selected()
      refusal = part ? null : NOTHING
      if (part && part.id !== PLOT) bench.put(`Déplacer ${thePart(part)}`, shifted(part, by))
      return refusal
    }),
    update(next) {
      if (next === project) return
      act(() => {
        project = next
        if (storey !== null && !find(project.storeys, storey)) storey = null
        bench.select(selected)
        tool.changed()
      })
    },
  }
}

/** The heights go on as they were given last. */
const offered = ({ settings: { ground } }: Project): LandChoices => ({ above: ground?.marks.at(-1)?.height.above ?? 'zero', hold: null })
