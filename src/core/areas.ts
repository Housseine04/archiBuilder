import { elementName, quoted, squareMetres } from './french'
import type { Open, Outcome } from './questions'
import type { Id, Project, Room } from './types'
import { byId, clean, find } from './values'

const PREFIX = 'area:'

const isFar = (project: Project, printed: number, calculated: number) =>
  Math.abs(printed - calculated) > project.settings.tolerance.area * calculated + 1e-6

/** One question per storey whose printed areas differ too much from the calculated ones. Each room is answered for itself. */
export function areaQuestions(project: Project, areas: Map<Id, number | null>): Open[] {
  return Object.values(project.storeys).flatMap((storey) => {
    const rooms = Object.values(project.elements)
      .filter((element): element is Room => element.type === 'room' && element.storey === storey.id)
      .sort(byId)
      .flatMap((room) => {
        const area = areas.get(room.id)
        const { printedArea } = room
        if (!printedArea || typeof area !== 'number') return []
        const calculated = Math.round(area * 1000) / 1000
        if (!isFar(project, printedArea.value, calculated)) return []
        const key = `${room.id}=${printedArea.value}/${calculated}`
        return Object.hasOwn(project.settled, PREFIX + key) ? [] : [{ room, printedArea, calculated, key }]
      })
    if (rooms.length === 0) return []
    const id = `${PREFIX}${storey.id}#${rooms.map(({ key }) => key).join('#')}`
    const details = rooms.map(({ room, printedArea, calculated }) =>
      `${elementName(project, room)} fait ${squareMetres(printedArea.value)} sur la feuille et ${squareMetres(calculated)} au calcul`)
    return [{
      question: {
        id,
        kind: 'area',
        importance: 3,
        text: `À l'étage ${quoted(storey.name)}, des surfaces écrites ne correspondent pas aux surfaces calculées : ${details.join(' ; ')}. Garder les surfaces calculées ?`,
        candidates: rooms.flatMap(({ room, printedArea, calculated }) => [
          { value: printedArea.value, origin: printedArea.origin, label: `${room.name ?? 'Pièce'} : ${squareMetres(printedArea.value)} sur la feuille` },
          { value: calculated, origin: { kind: 'calculated' }, label: `${room.name ?? 'Pièce'} : ${squareMetres(calculated)} calculés` },
        ]),
        difference: clean(Math.max(...rooms.map(({ printedArea, calculated }) => Math.abs(printedArea.value - calculated)))),
        concerns: rooms.map(({ room }) => ({ in: 'elements', id: room.id })),
      },
      answer: (value) => answerArea(project, id, value),
    } satisfies Open]
  })
}

export const isAreaQuestion = (id: Id) => id.startsWith(PREFIX)

/** The core does not calculate the areas, so the question carries them in its id: storey#room=printed/calculated#… */
export function answerArea(project: Project, id: Id, value: number | 'keep'): Outcome {
  const [storey, ...keys] = id.slice(PREFIX.length).split('#')
  const isAsked = keys.length > 0 && keys.every((key) => {
    const [room = '', printed, calculated] = key.split(/[=/]/)
    const element = find(project.elements, room)
    return element?.type === 'room' && element.storey === storey && element.printedArea?.value === Number(printed)
      && isFar(project, Number(printed), Number(calculated))
  })
  if (!isAsked) return { refused: "Cette question n'existe plus." }
  if (value !== 'keep') return { refused: 'Une surface est toujours calculée : corrigez les murs, ou gardez la surface calculée.' }
  return { writes: [], settle: keys.map((key) => PREFIX + key) }
}
