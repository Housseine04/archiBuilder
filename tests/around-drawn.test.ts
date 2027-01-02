import { afterEach, describe, expect, test } from 'vitest'
import { keepMaps, mapsFor } from '../src/around/relief'
import { differences } from '../src/core/outputs'
import { createStudio } from '../src/croquis'
import { landAround } from '../src/croquis/land'
import { elevationDrawing, sectionDrawing, type Drawing } from '../src/draw'
import { landOf } from '../src/draw/land'
import { createDigger, createLandscaper, heightOfLand } from '../src/ground'
import { landAt } from '../src/ground/surface'
import type { Command, Point, Project } from '../src/project'
import { createShaper } from '../src/shapes'
import { around, box, given, town } from './around-town'
import { hipped } from './croquis-homes'
import { drawn, segmentsOf, textsOf } from './draw-reading'

const choose = (field: string, to: unknown): Command => ({ do: 'settings', field: [field], to }) as Command
/** A plot of 40 by 30 m around the house of the orchard. Nobody gave it a height. */
const plot = (own: object = {}) => ({ outline: { points: box(-14, -10, 40, 30) }, digs: [], marks: [], ...own })
/** North is up the sheet, level 0,00 is at 30 m, and the maps rise by 1 m every 20 m to the north: the ground is at y / 20. */
const placed = (...more: Command[]): Project => hipped(
  choose('north', given(90)), choose('around', around()), choose('ground', plot()), choose('sheetFormat', 'A2'),
  { do: 'add', to: 'elevations', entry: { id: 'east', name: 'Façade est', towards: 180 } } as Command, ...more,
)
const CREDIT = 'Mapterhorn et ses sources'
const FROM_MAP = `Sol tracé d'après la carte (${CREDIT}) : ses hauteurs ne sont pas données.`
const maps = () => keepMaps({ ...town(), credit: CREDIT })

const shaper = await createShaper()
const dig = await createDigger()
const shapesOf = (project: Project) => {
  shaper.update(project)
  return shaper.all()
}
const section = (project: Project) => drawn(sectionDrawing(project, 'AA', shapesOf(project)))
const facade = (project: Project) => drawn(elevationDrawing(project, 'east', shapesOf(project)))
/** The slopes of the lines of the ground that are not level, in metres for one metre. The roof slopes too, far above it. */
const slopes = (drawing: Drawing) => segmentsOf(drawing, 'cut').filter((ends) => ends.every(([, height]) => Math.abs(height) < 1.5))
  .map(([a, b]) => (b[1] - a[1]) / (b[0] - a[0])).filter((slope) => Number.isFinite(slope) && Math.abs(slope) > 1e-3)
/** Away from the house and its cellar. */
const PLACES: Point[] = [[20, 15], [-10, -8], [22, -6], [-8, 16]]

afterEach(() => keepMaps(null))

describe('one ground in the 3D picture and on paper', () => {
  test('the drawings take the relief of the maps where the 3D takes it', async () => {
    maps()
    const project = placed()
    const shown = (await createLandscaper())(project, undefined, mapsFor(project)!.relief)!
    const { land, notes } = landOf(project)
    for (const at of PLACES) {
      expect(heightOfLand(shown, at)).toBeCloseTo(at[1] / 20, 2)
      expect(landAt(land!.terrain.surface, at)).toBeCloseTo(heightOfLand(shown, at), 6)
    }
    expect(shown.notes).toEqual(["Sol montré d'après la carte : ses hauteurs ne sont pas données."])
    expect(notes).toEqual([FROM_MAP])
  })

  test('a section and a façade draw this slope and print where it comes from, with its credit', () => {
    maps()
    const [cut, seen] = [section(placed()), facade(placed())]
    // Coupe AA runs from south to north: the ground rises by 5 cm for each metre, whichever way it is seen.
    for (const drawing of [cut, seen]) {
      expect(slopes(drawing).length).toBeGreaterThan(0)
      for (const slope of slopes(drawing)) expect(Math.abs(slope)).toBeCloseTo(0.05, 3)
    }
    for (const drawing of [cut, seen]) {
      expect(drawing.notes).toContain(FROM_MAP)
      expect(drawing.printed?.map(({ text }) => text)).toContain(FROM_MAP)
      expect(textsOf(drawing.marks)).not.toContain('Sol tracé au')
    }
  })

  test('the croquis stand on the same ground, and say so', () => {
    maps()
    const project = placed()
    const land = landAround(project, dig, -5)
    for (const at of PLACES) expect(land.heightAt(at)).toBeCloseTo(at[1] / 20, 2)
    expect(land.notes).toEqual([FROM_MAP])
  })

  test('without the maps, every drawing says that the ground is not known', async () => {
    const project = placed()
    expect((await createLandscaper())(project)!.notes).toEqual(['Sol montré au niveau 0,00 : ses hauteurs manquent.', "Le terrain n'est pas dessiné : aucune hauteur n'en est donnée."])
    for (const drawing of [section(project), facade(project)]) {
      expect(textsOf(drawing.marks)).toEqual(expect.arrayContaining(['Sol tracé au', 'niveau 0,00']))
      expect(drawing.notes).toContain("Le terrain n'est pas dessiné : aucune hauteur n'en est donnée.")
      expect(slopes(drawing)).toEqual([])
    }
    expect(landAround(project, dig, -5).notes[0]).toBe('Hauteur du sol non donnée : il est tracé au niveau 0,00.')
  })

  test('the maps of another place, or a level 0,00 whose altitude is not given, leave it unknown too', () => {
    keepMaps({ ...town({ id: 'elsewhere' }), credit: CREDIT })
    expect(landOf(placed()).land).toBeNull()
    maps()
    const { land, notes } = landOf(placed(choose('around', around({ zero: { status: 'unknown' } }))))
    expect(land).toBeNull()
    expect(notes).toEqual(['À quelle altitude se trouve le niveau 0,00, en mètres au-dessus de la mer ?'])
  })

  test('a height that the architect gave is never mixed with the maps', () => {
    maps()
    const level = landOf(placed(choose('groundLevel', given(-0.2))))
    expect(level.land!.level).toBeCloseTo(-0.2, 6)
    expect(level.notes).toEqual([])
    const mark = { id: 'p', kind: 'flat', outline: { points: box(-14, -10, 40, 30) }, height: { above: 'zero', value: given(1) } }
    const marked = landOf(placed(choose('ground', plot({ marks: [mark] }))))
    expect(marked.land!.level).toBeCloseTo(1, 6)
    expect(marked.notes).toEqual([])
  })
})

describe('when the surroundings change', () => {
  test('the drawings of the ground are out of date, and are made with the new one', () => {
    maps()
    const project = placed()
    // The building stands 20 m further south on the maps: its ground is 1 m lower.
    const moved = placed(choose('around', around({ at: [0, -20] })))
    expect(differences(project, moved)).toEqual(expect.arrayContaining(['section:AA', 'elevation:east', 'ground']))
    const [before, after] = [landOf(project).land!, landOf(moved).land!]
    for (const at of PLACES) expect(landAt(after.terrain.surface, at)).toBeCloseTo(landAt(before.terrain.surface, at)! - 1, 2)
  })

  test('a croquis that was drawn before the maps were read is drawn again', async () => {
    const project = placed()
    const studio = createStudio(() => shapesOf(project), dig)
    const bare = await studio.sheet(project, 'section')
    expect(bare.svg).toBe((await studio.sheet(project, 'section')).svg)
    maps()
    const mapped = await studio.sheet(project, 'section')
    expect(mapped.svg).not.toBe(bare.svg)
    expect(mapped.svg.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).toContain(CREDIT)
  })
})
