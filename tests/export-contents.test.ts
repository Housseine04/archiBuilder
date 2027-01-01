import { describe, expect, test } from 'vitest'
import { contentsOf } from '../src/app/export/contents'
import { groupsOf, type DrawingId } from '../src/app/plans/sheets'
import { createDrawings } from '../src/app/worker/drawings'
import type { Project } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import { readPdf, readSvg, widthUnder } from '../checks/ruler'

const SLOW = { timeout: 60_000 }
const shaper = await createShaper()
const villa = sampleVilla()
const on = (format: 'A2' | 'A4'): Project => ({ ...villa, settings: { ...villa.settings, sheetFormat: format } })

async function announced(project: Project, hasVolume = true) {
  shaper.update(project)
  const drawings = createDrawings(() => shaper.all())
  const groups = groupsOf(project)
  const made = new Map(await Promise.all(groups.flatMap(({ ids }) => ids).map(async (id) => [id, await drawings.sheet(project, id)] as const)))
  return { drawings, made, contents: contentsOf(groups, made, hasVolume ? { views: 3, croquis: 7 } : { views: 0, croquis: 0 }) }
}

describe('what one file with everything will hold is said before it is made', SLOW, () => {
  test('on A2 every drawing has its sheet', async () => {
    const { contents } = await announced(on('A2'))
    expect(contents.words).toBe('3 plans, 2 coupes, 4 façades, 3 vues 3D, 7 croquis')
    expect(contents.left).toEqual([])
  })

  test('on A4 only what fits is counted, the rest is named, and the file holds just that', async () => {
    const project = on('A4')
    const { drawings, contents } = await announced(project)
    // At 1:50 the villa is 14.90 m / 50 = 298 mm wide, more than an A4. At 1:100 two façades fit.
    expect(contents.words).toBe('2 façades, 3 vues 3D, 7 croquis')
    expect(contents.left.slice(0, 3)).toEqual(['Plan RDC : trop grand pour A4', 'Plan R+1 : trop grand pour A4', 'Plan R+2 : trop grand pour A4'])
    expect(contents.left).toHaveLength(7)
    const { pdf, left } = await drawings.pdf(project, { drawings: contents.drawings, pictures: [] })
    expect(readPdf(Buffer.from(pdf!))).toHaveLength(2)
    expect(left).toEqual([])
  })

  test('pictures of a building without any volume are empty: they are left out, and it is said', async () => {
    const { contents } = await announced(on('A2'), false)
    expect(contents.words).toBe('3 plans, 2 coupes, 4 façades')
    expect(contents.left).toEqual(["Vues 3D et croquis : Aucune partie visible n'a encore de volume."])
  })

  test('a project that cannot give one sheet says nothing that it will not do', () => {
    const made = new Map([['plan:ground' as DrawingId, { id: 'plan:ground' as DrawingId, title: 'Plan RDC', missing: ["Cet étage n'a encore rien à dessiner.", 'Choisissez un format.'] }]])
    expect(contentsOf([{ name: 'Plans', ids: ['plan:ground'] }], made, { views: 0, croquis: 0 })).toEqual({
      drawings: [], words: '', left: ["Plan RDC : Cet étage n'a encore rien à dessiner.", "Vues 3D et croquis : Aucune partie visible n'a encore de volume."],
    })
  })
})

test('a drawing that is only too large for its sheet can still be seen, whole and at its scale', SLOW, async () => {
  const { made } = await announced(on('A4'))
  const plan = made.get(groupsOf(villa)[0]!.ids[0]!)!
  if (!('tooLarge' in plan)) throw new Error('the plan fits')
  const { sheet, format } = plan.tooLarge
  expect(format).toBe('A4')
  const seen = readSvg(sheet.svg)
  expect(seen.texts.map(({ text }) => text)).toContain('Cuisine')
  // 14.90 m at 1:50 = 298 mm, on a picture that is larger than that.
  expect(widthUnder(seen, '14,90')).toBeCloseTo(298, 1)
  expect(seen.width).toBeGreaterThan(298)
})

test('the file with everything is called after the project, and one drawing after itself', SLOW, async () => {
  const { drawings } = await announced(on('A2'))
  const ids = groupsOf(villa)[0]!.ids
  const titleOf = async (drawn: DrawingId[]) => {
    const { pdf } = await drawings.pdf(on('A2'), { drawings: drawn, pictures: [] })
    return /\/Title \((.*?)\)\n/s.exec(Buffer.from(pdf!).toString('latin1'))?.[1]
  }
  expect(await titleOf(ids)).toBe("Villa d'exemple - Dossier")
  expect(await titleOf([ids[0]!])).toBe("Villa d'exemple - Plan RDC")
})
