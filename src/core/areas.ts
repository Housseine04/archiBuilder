import { decimal, elementName, quoted, squareMetres } from './french'
import { hash } from './hash'
import type { Open, Outcome } from './questions'
import type { Id, Project, Room } from './types'
import { byId, clean, find } from './values'

const PREFIX = 'area:'

/** One question per storey whose printed areas differ too much from the calculated ones. */
export function areaQuestions(project: Project, areas: Map<Id, number | null>): Open[] {
  return Object.values(project.storeys).flatMap((storey) => {
    const rooms = Object.values(project.elements)
      .filter((element): element is Room => element.type === 'room' && element.storey === storey.id)
      .sort(byId)
      .flatMap((room) => {
        const calculated = areas.get(room.id)
        const { printedArea } = room
        if (!printedArea || typeof calculated !== 'number') return []
        const gap = Math.abs(printedArea.value - calculated)
        return gap > project.settings.tolerance.area * calculated + 1e-6 ? [{ room, printedArea, calculated, gap }] : []
      })
    if (rooms.length === 0) return []
    const id = `${PREFIX}${storey.id}#${hash(rooms.map((r) => `${r.room.id}=${r.printedArea.value}/${decimal(r.calculated)}`).join(';'))}`
    if (Object.hasOwn(project.settled, id)) return []
    const details = rooms.map(({ room, printedArea, calculated }) =>
      `${elementName(project, room)} : ${squareMetres(printedArea.value)} sur la feuille, ${squareMetres(calculated)} calculés`)
    return [{
      question: {
        id,
        kind: 'area',
        importance: 3,
        text: `À l'étage ${quoted(storey.name)}, des surfaces écrites ne correspondent pas aux surfaces calculées. ${details.join(' ; ')}. Garder les surfaces calculées ?`,
        candidates: rooms.flatMap(({ room, printedArea, calculated }) => [
          { value: printedArea.value, origin: printedArea.origin, label: `${room.name ?? 'Pièce'} : ${squareMetres(printedArea.value)} sur la feuille` },
          { value: calculated, origin: { kind: 'calculated' }, label: `${room.name ?? 'Pièce'} : ${squareMetres(calculated)} calculés` },
        ]),
        difference: clean(Math.max(...rooms.map(({ gap }) => gap))),
        concerns: rooms.map(({ room }) => ({ in: 'elements', id: room.id })),
      },
      answer: (value) => answerArea(project, id, value),
    } satisfies Open]
  })
}

export const isAreaQuestion = (id: Id) => id.startsWith(PREFIX)

/** Works without the calculated areas, because the core does not calculate them. */
export function answerArea(project: Project, id: Id, value: number | 'keep'): Outcome {
  const storey = id.slice(PREFIX.length, id.lastIndexOf('#'))
  if (!find(project.storeys, storey)) return { refused: "Cette question n'existe plus." }
  if (value !== 'keep') return { refused: 'Une surface est toujours calculée : corrigez les murs, ou gardez la surface calculée.' }
  return { writes: [], settle: [id] }
}
