import { describe, expect, test } from 'vitest'
import { entranceIn } from '../src/app/reading/entrance'
import { createReadings, deviceHome, type ReadingShelf } from '../src/app/reading/home'
import { addAddress, desktopAddress } from '../src/app/reading/links'
import { marksOf, nearestMark } from '../src/app/reading/marks'
import type { Command, Opening, Project, Wall } from '../src/core/types'
import { accepted, findingsOf, readLines, rejected } from '../src/reading'
import type { SheetState } from '../src/reading/exchange'
import { after, emptyVilla, groundLines, kept, OVERVIEW, sectionLines } from './reading-villa'

/** A project that is only on this device, without Claude reaching it. */
function device(start: Project = emptyVilla()) {
  let states: SheetState[] = []
  const steps: string[] = []
  const shelf: ReadingShelf = { read: async () => states, write: async (next) => { states = structuredClone(next) } }
  const made = { project: start, steps }
  const home = deviceHome(shelf, {
    project: () => made.project,
    run(label: string, commands: Command[]) {
      made.project = after(made.project, commands, 'claude')
      steps.push(label)
      return null
    },
  }, () => 1_000)
  return { home, made, run: (commands: Command[]) => { made.project = after(made.project, commands) } }
}

const walls = (project: Project) => Object.values(project.elements).filter((element): element is Wall => element.type === 'wall')

describe('without the connector, on this device', () => {
  test('a pasted answer goes in the project in one step, and says what was not understood', async () => {
    const { home, made } = device()
    await home.prepare('plan0', [OVERVIEW])
    const taken = await home.paste('plan0', `${groundLines()}\nbalcon 1:3,4`)
    expect(taken.problems.map(({ text }) => text)).toEqual(["« balcon » n'est pas un mot prévu"])
    expect(made.steps).toEqual(['Lecture avec Claude'])
    // Six façades, six bearing walls and two partitions.
    expect(walls(made.project)).toHaveLength(14)
  })

  test('an answer that is not a reading is refused, and the project stays as it was', async () => {
    const { home, made } = device()
    await expect(home.paste('plan0', groundLines())).rejects.toThrow("Préparez d'abord les images de cette feuille.")
    await home.prepare('plan0', [OVERVIEW])
    await expect(home.paste('plan0', '  ')).rejects.toThrow('Il faut la lecture de la feuille.')
    await expect(home.paste('plan0', groundLines().replace('K7TD', 'ABCD'))).rejects.toThrow("Le code de l'image 1 n'est pas le bon.")
    await expect(home.paste('plan0', 'vu 1 K7TD')).rejects.toThrow('Cette réponse ne contient aucune ligne de lecture.')
    expect(made.steps).toEqual([])
  })

  test('the sheets are read one after the other, each in its time', async () => {
    const { home, made } = device()
    await home.prepare('plan0', [OVERVIEW])
    await home.prepare('coupe', [OVERVIEW])
    await home.paste('plan0', groundLines())
    const readings = createReadings(home, null)
    await readings.refresh()
    expect([...readings.state.get().sheets!.values()].map(({ sheet, reading }) => [sheet, reading !== null])).toEqual([['coupe', false], ['plan0', true]])
    await home.paste('coupe', sectionLines())
    expect(made.project.levels.level1!.elevation).toMatchObject({ status: 'proposed', value: 3.2 })
    expect(walls(made.project)).toHaveLength(14)
  })

  test('what the architect refused does not come back with the next sheet', async () => {
    const { home, made, run } = device()
    await home.prepare('plan0', [OVERVIEW])
    await home.paste('plan0', groundLines())
    run(rejected(made.project, findingsOf(made.project, 'plan0').filter(({ entry }) => entry === 'lu.plan0.c2')))
    await home.prepare('coupe', [OVERVIEW])
    await home.paste('coupe', sectionLines())
    expect(made.project.elements['lu.plan0.c2']).toBeUndefined()
  })

  test('a sheet that nobody named yet gives its building once the architect said what it shows', async () => {
    const shows = (to: object): Command => ({ do: 'set', in: 'sheets', id: 'plan0', field: ['shows'], to })
    const { home, made, run } = device(after(emptyVilla(), [shows({ kind: 'unknown' })]))
    await home.prepare('plan0', [OVERVIEW])
    await home.paste('plan0', groundLines())
    expect(walls(made.project)).toHaveLength(0)
    run([shows({ kind: 'plan', storey: 'storey0' })])
    await home.again()
    expect(walls(made.project)).toHaveLength(14)
  })
})

describe('over the sheet', () => {
  const reading = kept('plan0', groundLines())
  const project = device()
  const shown = async () => {
    await project.home.prepare('plan0', [OVERVIEW])
    if (walls(project.made.project).length === 0) await project.home.paste('plan0', groundLines())
    return marksOf('plan0', readLines(reading).reading.things, findingsOf(project.made.project, 'plan0'), [])
  }

  test('the tip finds the door that it touches, and not the wall around it', async () => {
    const marks = await shown()
    // The kitchen door: 3.95 m to 4.85 m from the left and 6.95 m up. Its middle is at 493 + 4.4 × 101.01 = 937 across and 1,564 - 6.95 × 101.01 = 862 down.
    const found = nearestMark(marks, [937, 862 + 4], 30)!
    const door = project.made.project.elements[found.of!.slice('elements:'.length)] as Opening
    expect(door).toMatchObject({ type: 'opening', kind: 'door', width: { value: 0.9 } })
    expect(found.state).toBe('uncertain')
  })

  test('far from everything, nothing is chosen', async () => {
    expect(nearestMark(await shown(), [2700, 1900], 30)).toBeNull()
  })

  test('what is accepted stays on the sheet, and the tip goes past it', async () => {
    await shown()
    project.run(accepted(findingsOf(project.made.project, 'plan0')))
    const marks = marksOf('plan0', readLines(reading).reading.things, findingsOf(project.made.project, 'plan0'), [])
    expect(marks.length).toBeGreaterThan(70)
    expect(new Set(marks.map(({ state }) => state))).toEqual(new Set(['done']))
    expect(nearestMark(marks, [937, 862], 30)).toBeNull()
  })
})

describe('the ways to Claude and back', () => {
  test('the window that adds the connector is filled in', () => {
    const { searchParams } = new URL(addAddress('https://app.example.org/mcp'))
    expect([searchParams.get('connectorName'), searchParams.get('connectorUrl')]).toEqual(['archiBuilder', 'https://app.example.org/mcp'])
  })

  test('the line arrives whole in the app of a computer', () => {
    const line = 'Lis mes plans du projet « Villa & Co » avec archiBuilder, code K7TDQM.'
    expect(new URL(desktopAddress(line)).searchParams.get('q')).toBe(line)
  })

  test('what Claude asks is found in the address, and nothing else is taken for it', () => {
    const query = 'client_id=https%3A%2F%2Fclaude.ai%2Fclient&state=a%2Bb'
    expect(entranceIn(`#claude=${encodeURIComponent(query)}`)).toBe(query)
    expect(entranceIn('#lien=abc')).toBeNull()
    expect(entranceIn('#claude=%')).toBeNull()
  })
})
