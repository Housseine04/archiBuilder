import { describe, expect, test } from 'vitest'
import { elevationDrawing, planDrawing } from '../src/draw'
import { facadesRenamed, startProject } from '../src/edit/start'
import type { StartAnswers } from '../src/edit/types'
import { analyse, apply, emptyProject, type Id, type Project, type Value } from '../src/project'
import { after } from './core-sample'

const unknown: Value = { status: 'unknown' }
const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })

/** Everything that the form can leave for later. */
const later: StartAnswers = {
  name: 'Maison des Tilleuls',
  titleBlock: null, sheetFormat: null, scales: { plan: null, section: null, elevation: null }, planCut: null, areaRule: null,
  north: unknown, location: null, storeys: [], assemblies: [], finishes: [],
}
const start = (answers: Partial<StartAnswers> = {}) => {
  const project = startProject('tilleuls', { ...later, ...answers })
  if (typeof project === 'string') throw new Error(project)
  return project
}
const storeys = (...list: Array<[order: number, name: string, height: number | null]>): StartAnswers['storeys'] =>
  list.map(([order, name, height]) => ({ order, name, height: height === null ? unknown : given(height) }))

const elevationOf = (project: Project, id: Id) => project.levels[id]?.elevation
const texts = (project: Project) => analyse(project).questions.map(({ text }) => text)

/** A partition of the ground floor that goes up to the roof. */
function withWall(project: Project): Project {
  const wall = { id: 'w', type: 'wall', storey: 'storey0', path: { points: [[0, 0], [4, 0]] }, assembly: 'partition', line: 'centre', external: false, base: { level: 'level0' }, top: { level: 'roof' } }
  const drawn = apply(project, [{ do: 'add', to: 'elements', entry: wall }], 'architect')
  if (!drawn.ok) throw new Error(drawn.reason)
  return drawn.project
}

describe('the name alone', () => {
  const project = start()

  test('gives a project that is empty and valid, with nothing invented', () => {
    // The four façades are directions to look in, not parts of the building.
    expect({ ...project, elevations: {} }).toEqual(emptyProject('tilleuls', 'Maison des Tilleuls'))
    expect(Object.keys(project.elevations)).toHaveLength(4)
    expect(analyse(project)).toMatchObject({ questions: [], warnings: [] })
  })

  test('the drawings say what they wait for', () => {
    expect(planDrawing(project, 'storey0')).toMatchObject({ missing: expect.arrayContaining(["Choisissez l'échelle des plans."]) })
    expect(elevationDrawing(project, 'facade-bottom', new Map())).toMatchObject({ missing: ["Choisissez l'échelle des façades."] })
  })
})

describe('levels', () => {
  test('are added up from the ground floor, upwards and downwards', () => {
    const project = start({ storeys: storeys([-2, 'R-2', 2.4], [-1, 'R-1', 2.6], [0, 'RDC', 3.2], [1, 'R+1', 2.9], [2, 'R+2', 2.75]) })
    // 0 − 2,60 = −2,60, then − 2,40 = −5,00. And 3,20, then + 2,90 = 6,10, then + 2,75 = 8,85.
    expect(Object.values(project.storeys).map(({ name, level }) => [name, elevationOf(project, level)])).toEqual([
      ['R-2', given(-5)], ['R-1', given(-2.6)], ['RDC', given(0)], ['R+1', given(3.2)], ['R+2', given(6.1)],
    ])
    expect(project.levels.roof).toEqual({ id: 'roof', name: 'Toiture', elevation: given(8.85) })
    expect(analyse(project)).toMatchObject({ questions: [], warnings: [] })
  })

  test('a height left for later becomes a question, and hides only what depends on it', () => {
    const project = start({ storeys: storeys([0, 'RDC', 3.2], [1, 'R+1', null], [2, 'R+2', null]) })
    expect(elevationOf(project, 'level0')).toEqual(given(0))
    expect(elevationOf(project, 'level1')).toEqual(given(3.2))
    expect(elevationOf(project, 'level2')).toEqual(unknown)
    expect(elevationOf(project, 'roof')).toEqual(unknown)
    expect(Object.keys(project.storeys)).toEqual(['storey0', 'storey1', 'storey2'])
    expect(texts(project)).toEqual(['À quelle hauteur se trouve le niveau « R+2 », en mètres par rapport au niveau 0,00 ?'])
  })

  test('no height at all: only the ground floor has a place', () => {
    const project = start({ storeys: storeys([-1, 'Cave', null], [0, 'RDC', null], [1, 'Étage', null]) })
    expect(Object.values(project.levels).filter(({ elevation }) => elevation.status !== 'unknown').map(({ name }) => name)).toEqual(['RDC'])
    expect(texts(project)).toHaveLength(2)
  })

  test('the height of the last storey is asked as soon as a wall goes up to the roof', () => {
    const project = start({ storeys: storeys([0, 'RDC', null]), assemblies: [{ use: 'partition', name: 'Cloison', thickness: given(0.1) }] })
    expect(texts(project)).toEqual([])
    expect(texts(withWall(project))).toEqual(['À quelle hauteur se trouve le niveau « Toiture », en mètres par rapport au niveau 0,00 ?'])
  })

  test('answering the question completes the project', () => {
    const project = start({ storeys: storeys([0, 'RDC', null], [1, 'Étage', null]) })
    const [question] = analyse(project).questions
    const answered = apply(project, [{ do: 'answer', question: question!.id, value: 2.95 }], 'architect')
    expect(answered.ok && elevationOf(answered.project, 'level1')).toEqual(given(2.95))
  })

  test('a building that is only below the ground ends at level 0,00', () => {
    const project = start({ storeys: storeys([-1, 'Abri', 2.5]) })
    expect([elevationOf(project, 'level-1'), elevationOf(project, 'roof')]).toEqual([given(-2.5), given(0)])
  })
})

describe('compositions and finishes', () => {
  test('a thickness left for later is asked as soon as a wall has the composition', () => {
    const project = start({
      storeys: storeys([0, 'RDC', 2.9]),
      assemblies: [{ use: 'external-wall', name: 'Mur extérieur', thickness: given(0.42) }, { use: 'partition', name: 'Cloison', thickness: unknown }],
    })
    expect(Object.keys(project.assemblies)).toEqual(['external-wall', 'partition'])
    expect(project.assemblies['external-wall']!.layers).toEqual([{ name: 'Mur extérieur', role: 'structure', thickness: given(0.42) }])
    expect(texts(project)).toEqual([])
    expect(texts(withWall(project))).toEqual(["Quelle est l'épaisseur de la couche « Cloison » dans la composition « Cloison », en mètres ?"])
  })

  test('two compositions may serve the same use', () => {
    const project = start({ assemblies: [{ use: 'partition', name: 'Cloison légère', thickness: unknown }, { use: 'partition', name: 'Cloison technique', thickness: given(0.15) }] })
    expect(Object.values(project.assemblies).map(({ name }) => name)).toEqual(['Cloison légère', 'Cloison technique'])
  })

  test('finishes are taken as they are', () => {
    const lime = { id: 'lime', name: 'Chaux', pattern: 'render', colour: '#e8e0d0' } as const
    expect(start({ finishes: [lime] }).finishes).toEqual({ lime })
  })
})

test('every choice of the form is kept', () => {
  const choices = {
    titleBlock: { project: 'Maison des Tilleuls', client: '', author: 'Atelier inventé' },
    sheetFormat: 'A2', scales: { plan: 50, section: null, elevation: 100 }, planCut: 1.1, areaRule: 'finished-faces',
    north: given(75), location: { latitude: 45.75, longitude: 4.85, name: 'Lyon' },
  } as const
  expect(start(choices).settings).toMatchObject(choices)
})

describe('façades', () => {
  const names = (north: Value) => Object.values(start({ north }).elevations).map(({ towards, name }) => [towards, name])

  test('are named by the north, as a walker would', () => {
    // North is up on the plan: looking up (90°), one sees the south façade.
    expect(names(given(90))).toEqual([[90, 'Façade sud'], [180, 'Façade est'], [270, 'Façade nord'], [0, 'Façade ouest']])
    expect(names(given(82))).toEqual(names(given(90)))
    // North is to the top right of the plan, so south is to the bottom left and east to the bottom right: its lower side faces between the two.
    expect(names(given(45)).map(([, name]) => name)).toEqual(['Façade sud-est', 'Façade nord-est', 'Façade nord-ouest', 'Façade sud-ouest'])
    expect(names(given(-90)).map(([, name]) => name)).toEqual(['Façade nord', 'Façade ouest', 'Façade sud', 'Façade est'])
  })

  test('are named by the plan as long as the north is not known', () => {
    expect(names(unknown).map(([, name]) => name)).toEqual(['Façade vue du bas du plan', 'Façade vue de la droite du plan', 'Façade vue du haut du plan', 'Façade vue de la gauche du plan'])
  })

  test('take the name of their side once the north is given, except one that the architect named or turned himself', () => {
    const before = after(start({ north: unknown }), [
      { do: 'set', in: 'elevations', id: 'facade-top', field: ['name'], to: 'Façade du jardin' },
      { do: 'set', in: 'elevations', id: 'facade-left', field: ['towards'], to: 30 },
    ])
    const project = after(before, [{ do: 'settings', field: ['north'], to: given(90) }, ...facadesRenamed(before, given(90))])
    expect(Object.values(project.elevations).map(({ name }) => name)).toEqual(['Façade sud', 'Façade est', 'Façade du jardin', 'Façade vue de la gauche du plan'])
    expect(facadesRenamed(project, given(90))).toEqual([])
  })
})
