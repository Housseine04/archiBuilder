import { describe, expect, test } from 'vitest'
import { emptyDraft, started } from '../src/app/projects/start'
import { specimen } from '../src/app/plans/specimen'
import { presentationCommands } from '../src/app/details/presentation'
import { hasManner, hasStyle, isKept, keptFrom, keptStyle, READY, tidied, withKept, withManner, withoutStyle } from '../src/app/plans/styles'
import { apply, emptyProject, type DrawingStyle, type Project } from '../src/core'

/** What the screen « Style des dessins » does with a style. */

const office: DrawingStyle = { font: 'serif', hides: ['furniture'], dimensions: { unit: 'cm' }, block: { place: 'bottom', lines: [{ label: 'Phase', text: 'Avant-projet' }] } }

describe('the ready styles', () => {
  test('change how the drawings look, and not what they show or say', () => {
    for (const { manner } of READY) {
      const next = tidied(withManner(office, manner))!
      expect(next.hides).toEqual(['furniture'])
      expect(next.dimensions?.unit).toBe('cm')
      expect(next.block).toEqual(office.block)
      expect(READY.filter((one) => hasManner(next, one.manner))).toEqual([expect.objectContaining({ manner })])
    }
  })

  test('the core accepts each of them, and the small picture shows a room with its area', async () => {
    for (const { name, manner } of READY) {
      const to = tidied(withManner(undefined, manner))
      expect(apply(emptyProject('p', ''), [{ do: 'settings', field: ['style'], to }], 'architect').ok, name).toBe(true)
      const svg = await specimen(manner, 'room')
      // 2,30 m between the walls by 1,50 m: 3,45 m².
      expect(svg, name).toMatch(/Bureau[\s\S]*3,45 m²/)
      expect(svg, name).toContain('2,30')
    }
  })

  test('the look of the app belongs to none of them', () => {
    expect(READY.filter(({ manner }) => hasManner(undefined, manner))).toEqual([])
  })
})

test('what is chosen as the app does it is no choice, and the last one that goes takes the style with it', () => {
  expect(tidied({ lines: 1, texts: 1.2, font: 'sans', cut: { look: 'layers' }, dimensions: { ends: 'tick', unit: 'm', show: 'all' }, hides: [], block: { place: 'right', lines: [] } })).toEqual({ texts: 1.2 })
  expect(tidied({ lines: 1, hides: [] })).toBeUndefined()
  // A colour of the structure is a choice, even with the layers.
  expect(tidied({ cut: { look: 'layers', colour: '#1f5a47' } })).toEqual({ cut: { look: 'layers', colour: '#1f5a47' } })
  // People are hidden unless someone asks for them.
  expect(tidied({ people: true })).toEqual({ people: true })
  expect(tidied({ people: false })).toBeUndefined()
})

describe('a kept style', () => {
  const mine = keptFrom(office)

  test('takes the names of the lines, and not what one project writes in them', () => {
    expect(mine.style.block?.lines).toEqual([{ label: 'Phase', text: '' }])
    expect(keptStyle([{ id: 'f', name: 'Brique', kind: 'finish', finish: { pattern: 'brick', colour: '#9c4a35' } }, mine])).toBe(mine)
    expect(isKept(office, mine.style)).toBe(true)
    expect(isKept({ ...office, font: 'hand' }, mine.style)).toBe(false)
  })

  test('leaves what another project already says in its title block', () => {
    const lines = [{ label: 'Date', text: 'mars' }]
    expect(withKept({ block: { lines } }, mine.style).block).toEqual({ place: 'bottom', lines })
    expect(withKept(undefined, mine.style)).toEqual(mine.style)
  })

  test('is there in the next project, unless it is made from another one', () => {
    const draft = { ...emptyDraft(emptyProject('', '').settings), name: 'Maison du Verger' }
    const make = (earlier: Project | null, style?: DrawingStyle) => {
      const project = started('new', draft, earlier, style)
      if (typeof project === 'string') throw new Error(project)
      return project.settings.style
    }
    expect(make(null)).toBeUndefined()
    expect(make(null, mine.style)).toEqual(mine.style)
    const earlier = { ...emptyProject('old', 'Grange'), settings: { ...emptyProject('old', '').settings, style: { ...office, font: 'hand' as const } } }
    expect(make(earlier, mine.style)).toEqual({ ...mine.style, font: 'hand' })
  })
})

describe('a version to be shown', () => {
  const start = emptyProject('p', 'Maison du Verger')
  const shown = (style?: DrawingStyle): Project => {
    const project = { ...start, settings: { ...start.settings, ...(style && { style }) } }
    const result = apply(project, presentationCommands(project, true), 'architect')
    if (!result.ok) throw new Error(result.reason)
    return result.project
  }

  test('stays one whatever is chosen about the style, until the architect says otherwise', () => {
    const { style } = shown(office).settings
    expect(tidied({ ...style, font: 'hand' })).toEqual({ ...office, font: 'hand', presentation: true })
    expect(tidied(withManner(style, READY[0]!.manner))?.presentation).toBe(true)
    expect(tidied(withKept(style, keptFrom(office).style))?.presentation).toBe(true)
    expect(tidied(withoutStyle(style))).toEqual({ presentation: true })
    expect(tidied(withoutStyle(office))).toBeUndefined()
  })

  test('is no style of its own: nothing to go back from, and nothing to keep for the next projects', () => {
    const { style } = shown().settings
    expect(style).toEqual({ presentation: true })
    expect(hasStyle(style!)).toBe(false)
    expect(hasStyle(shown(office).settings.style!)).toBe(true)
    expect(keptFrom(shown(office).settings.style!)).toEqual(keptFrom(office))
    // The next project is a working version again.
    const next = started('new', { ...emptyDraft(start.settings), name: 'Grange' }, shown(office))
    expect(typeof next === 'string' ? next : next.settings.style).toEqual(keptFrom(office).style)
    const plain = started('new', { ...emptyDraft(start.settings), name: 'Grange' }, shown())
    expect(typeof plain === 'string' ? plain : plain.settings.style).toBeUndefined()
  })
})
