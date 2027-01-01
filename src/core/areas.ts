import { elementName, quoted, squareMetres } from './french'
import type { Open, Outcome } from './open'
import { besideOf } from './room-names'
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
      `${elementName(project, room)}${besideOf(project, room)} fait ${squareMetres(printedArea.value)} sur la feuille et ${squareMetres(calculated)} au calcul`)
    return [{
      question: {
        id,
        kind: 'area',
        importance: 3,
        text: `À l'étage ${quoted(storey.name)}, des surfaces écrites ne correspondent pas aux surfaces calculées : ${details.join(' ; ')}. Garder les surfaces calculées ?`,
        candidates: rooms.flatMap(({ room, printedArea, calculated }) => {
          const name = `${room.name ?? 'Pièce'}${besideOf(project, room)}`
          return [
            { value: printedArea.value, origin: printedArea.origin, label: `${name} : ${squareMetres(printedArea.value)} sur la feuille` },
            { value: calculated, origin: { kind: 'calculated' as const }, label: `${name} : ${squareMetres(calculated)} calculés` },
          ]
        }),
        difference: clean(Math.max(...rooms.map(({ printedArea, calculated }) => Math.abs(printedArea.value - calculated)))),
        concerns: rooms.map(({ room }) => ({ in: 'elements', id: room.id })),
      },
      options: () => [],
      answer: (value): Outcome => (value === 'keep'
        ? { writes: [], settle: rooms.map(({ key }) => PREFIX + key) }
        : { refused: 'Une surface est toujours calculée : corrigez les murs, ou gardez la surface calculée.' }),
    } satisfies Open]
  })
}

export const isAreaQuestion = (id: Id) => id.startsWith(PREFIX)

/** The core does not calculate the areas, so the question carries them in its id: storey#room=printed/calculated#… */
export function areaQuestion(project: Project, id: Id): Open | undefined {
  const areas = new Map(id.slice(PREFIX.length).split('#').slice(1).map((key) => {
    const [room = '', , calculated] = key.split(/[=/]/)
    return [room, Number(calculated)]
  }))
  return areaQuestions(project, areas).find(({ question }) => question.id === id)
}
