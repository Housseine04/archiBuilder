import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LandPanel } from '../src/app/land/panel'
import { countingFrom } from '../src/app/land/part'
import { profileOf } from '../src/app/land/profile'
import { landOf as landIn } from '../src/draw/land'
import { keepPart } from '../src/edit/land/parts'
import { groundAt } from '../src/ground'
import { signedArea } from '../src/plan/polygon'
import { analyse, apply, type Command, type Ground, type Id, type LandMark, type Project } from '../src/project'
import { above, build, given, house, plot, point, unknown } from './ground-building'
import { ground, halves, landOf } from './land-house'
import { roofed } from './roofed-house'

const change = (project: Project, commands: Command[]) => {
  const result = apply(project, commands, 'architect')
  if (!result.ok) throw new Error(result.reason)
  return result.project
}
const withLand = (land?: Ground, level?: number) => change(house, landOf(land, level))

/** What is written in the panel. */
function read(project: Project, selected: Id | null = null, onDraw?: () => void) {
  const html = renderToStaticMarkup(createElement(LandPanel, { project, questions: analyse(project).questions, run: () => null, selected, onSelect() {}, way: null, onWay() {}, onDraw }))
  return { html, text: html.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|').replaceAll('&#x27;', "'").replace(/[\u00a0\u202f]/g, ' ') }
}
const fieldsOf = (html: string) => (html.match(/<input|<select/g) ?? []).length

describe('the panel of the ground', () => {
  it('a simple building has one field, empty until the architect answers', () => {
    const { html, text } = read(withLand(), null, () => {})
    expect(fieldsOf(html)).toBe(1)
    expect(text).toContain('Sol extérieur')
    expect(text).toContain('Dessiner le terrain')
    expect(html).toContain('La hauteur du sol est inconnue.')
    // No figure is offered as the usual one.
    expect(html).not.toMatch(/<input[^>]*value="[^"]/)
    expect(html.match(/placeholder="([^"]*)"/)?.[1] ?? '').not.toMatch(/\d/)
  })

  it('asks the question of the core in place, and « Je ne sais pas » keeps it for later', () => {
    const project = withLand()
    const question = analyse(project).questions.find(({ id }) => id === 'setting:groundLevel')!
    expect(read(project).text).toContain(question.text.replace(/[\u00a0\u202f]/g, ' '))
    expect(read(project).text).toContain('Je ne sais pas')
    const later = read(change(project, [{ do: 'answer', question: question.id, value: 'later' }])).text
    expect(later).not.toContain('Je ne sais pas')
    expect(later).toContain('La question reste dans la liste.')
  })

  it('says how the building stands over its ground', () => {
    expect(read(withLand(undefined, -0.45)).text).toContain('Le niveau 0,00 est 0,45 m au-dessus du sol.')
    expect(read(withLand(undefined, 0.2)).text).toContain('Le niveau 0,00 est 0,20 m sous le sol.')
  })

  it('lists what was drawn with its heights, and marks what is still asked', () => {
    const land = plot([point('a', [-15, -15], above(-0.45)), { id: 'b', kind: 'point', at: [15, 15], height: { above: 'zero', value: unknown } }])
    const { text } = read(withLand(land))
    expect(text).toMatch(/\|a\|−0,45 m\|/)
    expect(text).toMatch(/\|Point\|\?\|/)
    // The heights of the land take the place of the single one.
    expect(text).not.toContain('Sol extérieur')
  })

  it('asks for the altitude of level 0,00 only when a height is given from the sea', () => {
    const at = (from: 'zero' | 'sea') => read(withLand(plot([{ id: 'a', kind: 'point', at: [0, 15], height: { above: from, value: given(62) } }]))).text
    expect(at('zero')).not.toContain('Altitude')
    expect(at('sea')).toContain('Altitude')
  })

  it('shows what the core finds wrong with the land', () => {
    // The point lies outside of the plot of 40 m by 40 m.
    const { text } = read(withLand(plot([point('loin', [60, 0], above(0)), point('a', [0, 15], above(0))])))
    expect(text).toContain('loin')
    expect(read(withLand(plot([point('a', [0, 15], above(0))]))).html).not.toContain('class="incomplete"')
  })
})

/** A point 0,50 m above level 0,00, which is 62,00 m above the sea when `zero` says so. */
describe('counting a height from elsewhere', () => {
  const corner = point('coin', [-15, -15], above(0.5))
  const drawn = (zero?: number, mark = corner) => withLand({ ...plot([mark]), ...(zero !== undefined && { zero: given(zero) }) })
  const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ')
  /** The land at the point, against level 0,00. Undefined while nothing places it. */
  const landAt = (project: Project) => {
    const land = landIn(project).land
    return land ? groundAt(land.terrain, [-15, -15]) : undefined
  }

  it('converts the figure when level 0,00 has an altitude, and offers to keep it, each with what it does', () => {
    const project = drawn(62)
    const { says, ways } = countingFrom(project, corner, 'sea')!
    expect(plain(says)).toBe("L'altitude du niveau 0,00 est de 62,00 m.")
    expect(ways.map(({ label, note }) => plain(`${label} | ${note}`))).toEqual([
      'Même hauteur : 62,50 m depuis la mer | Le terrain reste où il est.',
      'Garder le chiffre : 0,50 m depuis la mer | Le terrain descend de 62,00 m à cet endroit.',
    ])
    const [same, kept] = ways.map(({ mark }) => change(project, keepPart(project, mark)))
    expect(landAt(project)).toBeCloseTo(0.5)
    expect(landAt(same!)).toBeCloseTo(0.5)
    expect(landAt(kept!)).toBeCloseTo(-61.5)
  })

  it('goes back the same way', () => {
    const high = point('coin', [-15, -15], { above: 'sea', value: given(62.5) })
    const project = drawn(62, high)
    const { ways } = countingFrom(project, high, 'zero')!
    expect(ways.map(({ label, note }) => plain(`${label} | ${note}`))).toEqual([
      'Même hauteur : +0,50 m depuis le niveau 0,00 | Le terrain reste où il est.',
      'Garder le chiffre : +62,50 m depuis le niveau 0,00 | Le terrain monte de 62,00 m à cet endroit.',
    ])
    expect(landAt(change(project, keepPart(project, ways[0]!.mark)))).toBeCloseTo(0.5)
  })

  it('takes both ends of a line along, and leaves an unknown one unknown', () => {
    const kerb: LandMark = { id: 'k', kind: 'line', path: { points: [[-15, -15], [15, -15]] }, height: above(0.5), end: { above: 'zero', value: unknown } }
    const { ways } = countingFrom(drawn(62, kerb), kerb, 'sea')!
    expect(ways[0]!.mark).toMatchObject({ height: { above: 'sea', value: { value: 62.5 } }, end: { above: 'sea', value: unknown } })
    expect(plain(ways[0]!.label)).toBe('Même hauteur : 62,50 → … depuis la mer')
  })

  it('keeps the figure while the altitude is unknown, and says what that means', () => {
    const project = drawn()
    const { says, ways } = countingFrom(project, corner, 'sea')!
    expect(says).toBe("L'altitude du niveau 0,00 est inconnue : le chiffre ne peut pas être converti.")
    expect(ways.map(({ label }) => plain(label))).toEqual(['Garder le chiffre : 0,50 m depuis la mer'])
    expect(ways[0]!.note).toContain('ne place pas le terrain')
    const kept = change(project, keepPart(project, ways[0]!.mark))
    expect(kept.settings.ground!.marks[0]).toMatchObject({ height: { above: 'sea', value: { value: 0.5 } } })
    expect(landAt(kept)).toBeUndefined()
    // The panel goes on saying it under the choice, and asks for the altitude.
    expect(read(kept, 'coin').text).toContain(plain(ways[0]!.note))
    expect(read(project, 'coin').text).not.toContain('ne place pas le terrain')
    expect(read(drawn(62, ways[0]!.mark), 'coin').text).not.toContain('ne place pas le terrain')
  })

  it('has nothing to ask while no figure is given, or when level 0,00 is at the sea', () => {
    const empty: LandMark = { ...corner, height: { above: 'zero', value: unknown } }
    expect(countingFrom(drawn(62, empty), empty, 'sea')).toBeNull()
    expect(countingFrom(drawn(0), corner, 'sea')).toBeNull()
  })
})

/** West a cellar at −3,00, a ground floor at 0,00 and a roof at +5,50. The yard of 5 m by 3 m lies north of it, from y = 8 to 11. */
describe('the small section', () => {
  const project = build([...halves, ...landOf(ground(-0.3))])

  it('cuts the building along its length, with the ground on both sides', () => {
    const profile = profileOf(project, null, null)!
    expect(profile.way).toBe('long')
    // The building is 14 m long, from x = 0 to 14, and each side shows 3,08 m more: 22 % of 14.
    expect([profile.from, profile.to].map((place) => Math.round(place * 100) / 100)).toEqual([-3.08, 17.08])
    expect(profile.ends).toEqual([-0.3, -0.3])
    // The cellar floor is 0,20 m thick under −3,00. The roof is at +5,50.
    expect([profile.low, profile.high]).toEqual([-3.2, 5.5])
  })

  it('a chosen yard is cut together with the building beside it', () => {
    const { way, line, dug, building } = profileOf(project, null, 'yard')!
    expect(way).toBe('short')
    // Through the middle of the yard: x = (2 + 7) / 2.
    expect(line.map(([x]) => x)).toEqual([4.5, 4.5])
    expect(building.length).toBeGreaterThan(0)
    // Its bottom, 3 m long, at the level of the cellar.
    expect(dug).toHaveLength(1)
    const [[from, low], [to, end]] = dug[0] as [[number, number], [number, number]]
    expect([to - from, low, end].map((value) => Math.round(value * 1000) / 1000)).toEqual([3, -3, -3])
  })

  it('goes the other way when the architect asks for it', () => {
    expect(profileOf(project, 'short', null)!.line.every(([x]) => Math.abs(x - 7) < 1e-9)).toBe(true)
  })

  it('draws the sloped roof over the walls', () => {
    // 10 m by 6 m under a roof at 45°: its ridge is 3 m over the eaves at +4,00. It is 0,05 m + 0,15 m thick.
    const { high, roofs } = profileOf(roofed(), 'short', null)!
    expect(high).toBeCloseTo(7)
    // Both slopes, in two layers.
    const area = roofs.reduce((sum, { outer }) => sum + Math.abs(signedArea(outer)), 0)
    // Upright, 0,20 m take 0,20 × √2 m, over the 6 m from one eaves to the other.
    expect(area).toBeCloseTo(6 * 0.2 * Math.SQRT2, 2)
  })

  it('is not cut along the length of a wall', () => {
    // A wall of 6 m stands exactly in the middle of the house of 10 m by 8 m.
    const wall = { do: 'add', to: 'elements', entry: { id: 'middle', type: 'wall', storey: 'ground', path: { points: [[2, 4], [8, 4]] }, assembly: 'walls', line: 'centre', external: false, base: { level: 'zero' }, top: { level: 'top', offset: given(-0.2) } } } as Command
    const { line, building } = profileOf(change(house, [wall]), 'long', null)!
    // 8 % of 8 m beside the middle.
    expect(line.map(([, y]) => Math.round(y * 100) / 100)).toEqual([4.64, 4.64])
    expect(building.filter(({ from, to, low, high }) => to - from > 1.5 && high - low > 1)).toEqual([])
  })

  it('draws no ground while its height is unknown', () => {
    const profile = profileOf(withLand(), null, null)!
    expect([profile.land, ...profile.ends]).toEqual([null, null, null])
  })
})
