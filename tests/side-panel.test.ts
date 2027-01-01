import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { WorkshopContext, type Workshop } from '../src/app/context'
import { NavigationContext, type Navigation } from '../src/app/navigation'
import { Rail, SidePanel, type PanelId } from '../src/app/panels/side'
import { createSelection } from '../src/app/selection'
import { createStore } from '../src/app/store'
import { analyse, type Id, type Project } from '../src/project'
import { add, after, given, set, unknown } from './core-sample'
import { at, box, choose, house, limit, path, railing, room, shell, slab, stair } from './levels-house'

/** The panels as the architect reads them, without a browser: a fold shows its name, and what is in it once it is open. */
function workshop(project: Project, chosen: Id[]): Workshop {
  const state = createStore({ project, ...analyse(project) })
  const desk = { state, run: () => null, undo() {} }
  const shelf = { state: createStore({ library: [] }) }
  const selection = createSelection(desk as never)
  selection.select(chosen)
  return { shelf, desk, selection, stage: { incomplete: () => [] } } as unknown as Workshop
}

const nothing = () => undefined
function written(markup: string): string {
  return markup.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, ' ').replaceAll('&#x27;', "'").replace(/\s+/g, ' ').trim()
}
function panel(id: PanelId, project: Project, ...chosen: Id[]): string {
  const side = createElement(SidePanel, { id, isForAssembly: false, landPart: null, hasPicture: false, hasPlan: true, onClose: nothing, onExport: nothing, onShow: nothing, onDraw: nothing, onDrawLand: nothing })
  return renderToStaticMarkup(createElement(WorkshopContext, { value: workshop(project, chosen) }, createElement(NavigationContext, { value: {} as Navigation }, side)))
}
const rail = (project: Project) =>
  renderToStaticMarkup(createElement(WorkshopContext, { value: workshop(project, []) }, createElement(Rail, { open: null, hasPicture: true, both: null, onOpen: nothing })))
const folds = (markup: string) => [...markup.matchAll(/<summary[^>]*>(.*?)<\/summary>/gs)].map(([, name]) => written(name!))

const opening = (id: Id, own: Record<string, unknown> = {}) => add('elements', {
  id, type: 'opening', storey: 'rdc', wall: 'wall-south', kind: 'window', position: given(1), width: given(1.8), sill: given(0.9), height: given(1.35), ...own,
})

describe('one element', () => {
  test('that is simple keeps a short panel: what it can have more waits behind one name', () => {
    const project = house(...shell('wall'), opening('window'))
    const markup = panel('values', project, 'window')
    expect(folds(markup)).toEqual(['Ajouter un détail', 'Couleur du cadre Sans finition', 'Autres réglages'])
    expect(written(markup)).toContain('Vantaux')
  })

  test('how many equal panels a window has is asked with an empty field, never filled in', () => {
    const project = house(...shell('wall'), opening('window'), opening('two', { position: given(4), panels: 2 }))
    const field = (...chosen: Id[]) => panel('values', project, ...chosen).match(/<input[^>]*aria-label="Vantaux"[^>]*>/)?.[0]
    expect(field('window')).toMatch(/placeholder="\?".*value=""/)
    expect(field('two')).toContain('value="2"')
    expect(field('window', 'two')).toMatch(/placeholder="divers".*value=""/)
  })

  test('has each value once: what is folded under a name is no loose field', () => {
    const project = house(...shell('wall'),
      opening('window', { mullions: [given(0.6)], transoms: [given(1)], ledge: { side: 'right', out: given(0.06), thickness: given(0.04) }, jambs: { start: given(60) } }),
      add('elements', { id: 'footing', type: 'footing', storey: 'rdc', outline: box(0, 0, 3, 1), top: at('zero', -0.5), depth: given(0.4) }),
      stair('stair', path([1, 2], [9, 2]), { landings: [{ at: given(3), length: given(1) }] }))
    const window = panel('values', project, 'window')
    expect(folds(window)).toEqual(['Vantaux inégaux 2 vantaux', 'Traverses 1', 'Appui saillant 0,06 m', 'Tableaux biais 60° · 90°', 'Ajouter un détail', 'Couleur du cadre Sans finition', 'Autres réglages'])
    // Two uprights placed one by one: how many equal panels there are is no question any more.
    expect(written(window)).not.toContain('Vantaux 1')
    // The width, the height and the sill, and nothing of what is folded.
    expect(window.match(/<input/g)).toHaveLength(3)
    expect(folds(panel('values', project, 'stair'))).toContain('Paliers dans les volées 1')
    expect(folds(panel('values', project, 'footing'))).toContain('Ajouter un détail')
  })

  test('whose bottom follows a level has no sill to give', () => {
    const project = house(...shell('wall', [0, 12], { top: at('high', 3) }), opening('free'), opening('tied', { position: given(4), sill: unknown, sillAt: at('high') }))
    expect(written(panel('values', project, 'free'))).toContain('Allège')
    expect(written(panel('values', project, 'tied'))).not.toContain('Allège')
    expect(folds(panel('values', project, 'tied'))).toContain('Bas sur un niveau Étage')
  })

  test('that is a railing says which stair it follows, and a floor what covers its edge', () => {
    const project = house(...shell('wall'), slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero')), stair('stair', path([1, 2], [6, 2])), railing('rail', path([1, 2.5], [6, 2.5])))
    expect(written(panel('values', project, 'rail'))).toContain('Suit un escalier')
    expect(folds(panel('values', project, 'ground'))).toContain('Rive Celle des couches')
  })

  test('that is a limit says what it separates', () => {
    const project = house(...shell('wall'), slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero')), limit('line', [5, 0], [5, 6]), room('sejour', 'Séjour', [2, 3]), room('cuisine', 'Cuisine', [9, 3]))
    // 5 × 6 = 30 m² on its left, 7 × 6 = 42 m² on its right.
    expect(written(panel('values', project, 'line'))).toMatch(/Longueur 6,00.m.*Séjour 30,00.m².*Cuisine 42,00.m²/)
  })
})

describe('a room', () => {
  const upstairs = [slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero')), room('hall', 'Entrée', [3, 3])]

  test('that is a void has a name and no area, no furniture and no floor', () => {
    const project = house(...shell('wall'), ...upstairs)
    const before = written(panel('values', project, 'hall'))
    // 12 × 6 = 72 m².
    expect(before).toMatch(/Surface 72,00.m²/)
    expect(before).toContain('Meubler la pièce')
    const after_ = written(panel('values', after(project, [set('hall', ['use'], 'void')]), 'hall'))
    for (const word of ['Surface ', 'Meubler', 'Sol ']) expect(after_, word).not.toContain(word)
    expect(after_).toContain('Il a un nom et un contour, et aucune surface.')
  })

  test('with a stair in it asks there how the stair counts, and not once it is said', () => {
    const project = house(...shell('wall'), ...upstairs, stair('stair', path([1, 2], [6, 2])))
    const question = "La place d'un escalier compte-t-elle dans la surface de la pièce ?"
    expect(written(panel('values', project, 'hall'))).toContain(question)
    // The stair is 5 m long and 1 m wide: 72 − 5 = 67 m².
    const answered = written(panel('values', after(project, [choose('stairsInRooms', false)]), 'hall'))
    expect(answered).not.toContain(question)
    expect(answered).toMatch(/Surface 67,00.m²/)
  })
})

describe('the questions', () => {
  /** With sheets that wait for nothing. */
  const sheets = [choose('sheetFormat', 'A3'), choose('scales', { plan: 50, section: 50, elevation: 50 }), choose('titleBlock', { project: 'Maison', client: 'Client', author: 'Architecte' })]
  const project = house(...sheets, ...shell('wall'), opening('window', { sill: unknown }), opening('other', { position: given(5), height: unknown }))

  test('stand in their panel by place, with one way to begin', () => {
    const text = written(panel('questions', project))
    expect(text).toContain('Répondre une à une')
    expect(text).toMatch(/allège/i)
  })

  test('ask between which faces the areas are measured, even when nothing else is asked', () => {
    const plain = house(...sheets, ...shell('wall'), slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero')), room('hall', 'Entrée', [3, 3]))
    expect(written(panel('questions', plain))).toBe('Questions Aucune question.')
    const text = written(panel('questions', after(plain, [choose('areaRule', null)])))
    expect(text).toContain('Mesure des surfaces à choisir')
  })

  test('that were put off no longer call, and are still in the list', () => {
    expect(rail(project)).toContain('aria-label="Questions, 2 à répondre"')
    const [first] = analyse(project).questions
    const later = after(project, [{ do: 'answer', question: first!.id, value: 'later' }])
    expect(rail(later)).toContain('aria-label="Questions, 1 à répondre"')
    expect(written(panel('questions', later))).toContain('Plus tard 1')
  })
})
