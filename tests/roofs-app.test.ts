import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { WorkshopContext, type Workshop } from '../src/app/context'
import { BenchContext, type Bench } from '../src/app/draft/bench'
import { ChoiceBar } from '../src/app/draft/choices'
import { NavigationContext, type Navigation } from '../src/app/navigation'
import { ElementPanel } from '../src/app/panels/element'
import { PanelContext, type PanelActions } from '../src/app/panels/pages'
import { groupsOf } from '../src/app/plans/sheets'
import { createStore } from '../src/app/store'
import { createDrawings } from '../src/app/worker/drawings'
import type { Choices } from '../src/edit/types'
import { analyse, type Element, type Id, type Project } from '../src/project'
import { after, given, set } from './core-sample'
import { site } from './edit-hand'
import { pitched, roofed } from './roofed-house'

const house = roofed()
const flat = roofed([pitched({ slopes: {} })])

const written = (markup: string) => markup.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|').replaceAll('&#x27;', "'").replace(/[\u00a0\u202f]/g, ' ')
const workshopOf = (project: Project) => ({ desk: { state: createStore({ project, ...analyse(project) }), run: () => null }, stage: { incomplete: () => [] } }) as unknown as Workshop

describe('the plan of the roofs', () => {
  test('is the last of the plans, as soon as one roof has a slope', () => {
    expect(groupsOf(house)[0]).toEqual({ name: 'Plans', ids: ['plan:ground', 'plan:attic', 'roof-plan'] })
    expect(groupsOf(flat)[0]!.ids).toEqual(['plan:ground', 'plan:attic'])
  })

  test('is drawn for the list, for the sheet and for the exports', { timeout: 30_000 }, async () => {
    const drawings = createDrawings(() => new Map())
    const sheet = await drawings.sheet(house, 'roof-plan')
    expect(sheet).toMatchObject({ id: 'roof-plan', title: 'Plan de toiture', scale: 50 })
    const steeper = after(house, [set('roof', ['slopes', 0], given(50))])
    // It stays until the worker hears that it changed.
    expect(await drawings.sheet(steeper, 'roof-plan')).toBe(sheet)
    drawings.forget(['roof-plan'])
    expect(await drawings.sheet(steeper, 'roof-plan')).not.toEqual(sheet)
  })
})

describe('the panel of a roof', () => {
  const panel = (project: Project, id: Id) => written(renderToStaticMarkup(
    createElement(WorkshopContext, { value: workshopOf(project) }, createElement(NavigationContext, { value: {} as Navigation }, createElement(PanelContext, { value: {} as PanelActions }, createElement(ElementPanel, { elements: [project.elements[id] as Element] })))),
  ))

  test('has its form, its sides, its openings and its edges, and each value once', () => {
    const text = panel(house, 'roof')
    for (const name of ['Forme', 'Deux versants', 'Côtés', 'Fenêtres de toit et lucarnes', 'Sommet et bords', 'Couches', 'Surface sous les pentes']) expect(text).toContain(`|${name}|`)
    // Its composition is under « Couches », its edge under « Sommet et bords ».
    expect(text).not.toContain('|Composition|')
    expect(text).not.toContain('|Rive|')
    expect(text).toContain('|Autres réglages|')
  })

  test('is not that of a floor', () => {
    expect(panel(house, 'attic-floor')).toContain('|Composition|')
  })
})

describe('the choices of the roof tool', () => {
  const bar = (roof: Choices['roof'], draws?: true) => {
    const hand = site()
    hand.board.setTool('roof')
    if (roof) hand.board.choose({ roof })
    if (draws) hand.drag([0, 0], [10, 6])
    const bench = { board: hand.board } as unknown as Bench
    return renderToStaticMarkup(createElement(WorkshopContext, { value: workshopOf(hand.session.project) }, createElement(BenchContext, { value: bench }, createElement(ChoiceBar))))
  }
  const chosen = (markup: string) => [...markup.matchAll(/aria-pressed="true" aria-label="([^"]*)"/g)].map(([, name]) => name)

  test('wait for the composition and the level, then offer the form', () => {
    expect(written(bar(null))).not.toContain('Deux versants')
    const markup = bar({ assembly: 'floor', level: 'L1' })
    expect(chosen(markup)).toEqual(['Plat'])
    expect(written(markup)).not.toContain('|Pente|')
  })

  test('ask for the slope of a form that has one, without a number of their own', () => {
    expect(written(bar({ assembly: 'floor', level: 'L1', form: 'two' }))).toContain('|Pente|à préciser|')
    const markup = bar({ assembly: 'floor', level: 'L1', form: 'all', slope: given(38) })
    expect(chosen(markup)).toEqual(['Croupes'])
    expect(written(markup)).toContain('|Pente|38 °|')
  })

  test('say what is drawn in the roof once there is one', () => {
    const markup = bar({ assembly: 'floor', level: 'L1', form: 'two', slope: given(38), draws: 'dormer' }, true)
    expect(chosen(markup)).toEqual(['Lucarne', 'Deux versants'])
    expect(written(markup)).toContain('|Trou|Fenêtre de toit|Lucarne|')
  })
})
