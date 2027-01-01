import type { Id, Project } from '../core/types'
import { find } from '../core/values'
import { closing, copy, nudge, removal, reversal, rotation, type Act } from './acts'
import { commandsFor, createIds } from './change'
import { NO_CHOICES, offered, stillValid } from './first-choices'
import { contourOf } from './ghost'
import { holeAt, holeContour } from './holes'
import { sceneOf } from './scene'
import type { Bench, Tool } from './tool'
import { makeTool } from './tools'
import { chosenAt, nextUnder } from './tools/select'
import type { BoardState, CreateBoard, ToolId } from './types'

const NO_STOREY = "Ajoutez d'abord un étage."
/** Tools whose work goes on inside what is selected. */
const KEEPS: Partial<Record<ToolId, string>> = { slab: 'slab', roof: 'roof' }

export const createBoard: CreateBoard = (first, run) => {
  let project: Project = first
  let storey: Id | null = null
  let toolId: ToolId = 'select'
  let choices = NO_CHOICES
  let selected: readonly Id[] = []
  let hole: number | null = null
  /** Why the last gesture did nothing. */
  let refusal: string | null = null
  /** Worked out once after each change. */
  let state: BoardState | null = null
  let doing = 0
  let isChanged = false
  const listeners = new Set<() => void>()
  const idOf = createIds()

  const scene = () => sceneOf(project, storey!)
  const isThere = (id: Id) => find(project.sections, id) !== undefined || find(project.elements, id)?.storey === storey
  const isSame = (a: readonly Id[], b: readonly Id[]) => a.length === b.length && a.every((id, i) => id === b[i])

  const bench: Bench = {
    scene,
    choices: () => choices,
    choose(change) {
      choices = stillValid(project, { ...choices, ...change })
    },
    selected: () => selected,
    select(ids) {
      const next = [...new Set(ids)].filter(isThere)
      hole = null
      if (!isSame(next, selected)) selected = next
    },
    hole: () => hole,
    chooseHole(index) {
      hole = index
    },
    id: (kind) => idOf(project, kind),
    run(label, commands) {
      if (commands.length === 0) return true
      refusal = run(label, commands)
      return refusal === null
    },
    put: (label, elements) => bench.run(label, commandsFor(project, elements)),
    refuse(reason) {
      refusal = reason
    },
  }
  let tool: Tool = makeTool(toolId, bench)

  /** One thing that happens to the board. Those who listen hear of it once, when it is over. */
  function act<T>(does: () => T): T {
    doing++
    isChanged = true
    state = null
    try {
      return does()
    } finally {
      doing--
      state = null
      if (doing === 0 && isChanged) {
        isChanged = false
        for (const listener of [...listeners]) listener()
      }
    }
  }

  /** What the hand does needs a storey. */
  const onStorey = (does: () => void) => act(() => {
    if (storey !== null) does()
  })

  function worked(act: (on: ReturnType<typeof scene>) => Act): string | null {
    if (storey === null) return NO_STOREY
    tool.abandon()
    const result = act(scene())
    refusal = 'problem' in result ? result.problem : null
    if ('problem' in result || !bench.run(result.label, result.commands)) return refusal
    if (result.select) bench.select(result.select)
    return null
  }
  const step = (does: (on: ReturnType<typeof scene>) => Act) => act(() => worked(does))

  function takeTool(next: ToolId) {
    toolId = next
    hole = null
    tool = makeTool(next, bench)
  }

  function look(): BoardState {
    if (storey === null) return { storey, tool: toolId, choices, selected, hole, hovered: null, isDrawing: false, overlay: [], entries: [], hint: { text: NO_STOREY, isRefusal: false } }
    const { overlay, entries, hint, hovered = null, isDrawing, refusal: unfit } = tool.view()
    const problem = refusal ?? unfit
    return {
      storey, tool: toolId, choices, selected, hole, hovered, isDrawing, entries,
      overlay: [...(hole === null ? selected.flatMap((id) => contourOf(scene(), id, 'selected')) : holeContour(scene(), selected, hole)), ...overlay],
      hint: { text: problem ?? hint, isRefusal: problem !== undefined },
    }
  }

  return {
    state: () => (state ??= look()),
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setStorey: (id) => act(() => {
      if (id === storey) return
      storey = id !== null && find(project.storeys, id) ? id : null
      selected = []
      refusal = null
      if (storey !== null) choices = offered(scene(), choices)
      takeTool(toolId)
    }),
    setTool: (next) => act(() => {
      refusal = null
      const [only] = selected
      const isKept = next === 'select' || (only !== undefined && selected.length === 1 && find(project.elements, only)?.type === KEEPS[next])
      if (!isKept) selected = []
      takeTool(next)
    }),
    choose: (change) => act(() => {
      refusal = null
      bench.choose(change)
      if (storey !== null) tool.chosen?.()
    }),
    select: (ids) => act(() => {
      refusal = null
      bench.select(ids)
    }),

    hover: (touch) => onStorey(() => tool.hover(touch)),
    down: (touch) => onStorey(() => {
      refusal = null
      tool.down(touch)
    }),
    move: (touch) => onStorey(() => tool.move(touch)),
    up: (touch) => onStorey(() => tool.up(touch)),
    abandon: () => onStorey(() => tool.abandon()),
    tap: (touch) => onStorey(() => {
      if (tool.view().isDrawing) return
      refusal = null
      const ring = holeAt(scene(), selected, touch)
      if (ring !== null && ring !== hole) return bench.chooseHole(ring)
      const found = chosenAt(scene(), selected, touch)
      bench.select(isSame(found, selected) ? nextUnder(scene(), selected, touch) : found)
    }),

    preview: (typed) => act(() => {
      if (storey !== null) tool.preview?.(typed)
    }),
    type: (field, value, stays) => act(() => {
      if (storey === null) return NO_STOREY
      refusal = null
      // The figure may be gone since the architect began to type it.
      if (!tool.view().entries.some((entry) => entry.field === field)) return null
      return tool.type(field, value, stays) ?? refusal
    }),
    finish: () => onStorey(() => {
      refusal = null
      tool.finish()
    }),
    back: () => onStorey(() => {
      const wasRefused = refusal !== null
      refusal = null
      if (tool.back() || (wasRefused && toolId === 'select')) return
      if (toolId !== 'select') takeTool('select')
      else selected = []
    }),

    remove: () => step((on) => (hole === null ? removal(on, selected) : closing(on, selected, hole))),
    duplicate: () => step((on) => copy(on, selected, bench.id)),
    nudge: (by) => step((on) => nudge(on, selected, by)),
    turn: (degrees) => step((on) => rotation(on, selected, degrees)),
    flip: (what) => step((on) => reversal(on, selected, what)),
    update(next) {
      if (next === project) return
      act(() => {
        project = next
        if (storey !== null && !find(project.storeys, storey)) storey = null
        choices = stillValid(project, choices)
        if (!selected.every(isThere)) selected = selected.filter(isThere)
        hole = null
        if (storey === null) takeTool(toolId)
        else tool.changed()
      })
    },
  }
}

