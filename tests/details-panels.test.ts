import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { AreaChoices } from '../src/app/details/area-choices'
import type { Detail } from '../src/app/details/detail'
import { LayerRoles } from '../src/app/details/layer-roles'
import { OpeningDetails } from '../src/app/details/opening'
import { RailingStair } from '../src/app/details/railing'
import { StairDetails } from '../src/app/details/stair'
import { WallDetails } from '../src/app/details/wall'
import type { Element, Project } from '../src/core'
import { projectRooms } from '../src/plan'
import { add, given, unknown } from './core-sample'
import { house, path, railing, room, shell, stair } from './levels-house'

const run = () => null
/** A panel as its architect sees it: what is written, without the pictures. */
function panel<E extends Element>(component: ComponentType<Detail<E>>, project: Project, ...ids: string[]) {
  const elements = ids.map((id) => project.elements[id]) as never
  return renderToStaticMarkup(createElement(component, { project, run, elements } as Detail<E> & React.JSX.IntrinsicAttributes))
}
const written = (markup: string) => markup.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, ' ').replaceAll('&#x27;', "'").replace(/\s+/g, ' ').trim()
/** The names of what is folded, in their order. */
const folds = (markup: string) => [...markup.matchAll(/<summary[^>]*>(.*?)<\/summary>/gs)].map(([, name]) => written(name!))
const fields = (markup: string) => [...markup.matchAll(/<input[^>]*>/g)].map(([input]) => /value="([^"]*)"/.exec(input)?.[1] ?? '')

const opening = (id: string, own: Record<string, unknown>) => add('elements', {
  id, type: 'opening', storey: 'rdc', wall: 'wall-south', kind: 'window', position: given(1), width: given(1.8), sill: given(0.9), height: given(1.35), ...own,
})

test('a simple element has one line more, and no field', () => {
  const project = house(...shell('wall'), opening('door', { kind: 'door', sill: given(0), width: given(0.9), height: given(2.1) }), stair('stair', path([1, 2], [6, 2])))
  for (const markup of [panel(OpeningDetails, project, 'door'), panel(WallDetails, project, 'wall-south'), panel(StairDetails, project, 'stair')]) {
    expect(folds(markup)).toEqual(['Ajouter un détail'])
    expect(fields(markup)).toEqual([])
  }
})

test('what an opening has is folded under its name, and what waits is open with empty fields', () => {
  const project = house(...shell('wall'),
    opening('known', { mullions: [given(0.6)], ledge: { side: 'right', out: given(0.06), thickness: given(0.04) } }),
    opening('asked', { position: given(4), mullions: [unknown], jambs: { start: unknown, end: unknown } }))
  const known = panel(OpeningDetails, project, 'known')
  expect(folds(known)).toEqual(['Vantaux inégaux 2 vantaux', 'Appui saillant 0,06 m', 'Ajouter un détail'])
  expect(known).not.toMatch(/<details[^>]* open/)
  const asked = panel(OpeningDetails, project, 'asked')
  expect(folds(asked)).toEqual(['Vantaux inégaux à préciser', 'Tableaux biais à préciser', 'Ajouter un détail'])
  expect(asked.match(/<details[^>]* open/g)).toHaveLength(2)
  // One upright and two angles, and no figure is offered for them.
  expect(fields(asked)).toEqual(['', '', ''])
})

test('only the layers that nobody has explained are asked about', () => {
  const layer = (name: string, role: string, thickness: unknown) => ({ name, role, thickness })
  const project = house(add('assemblies', { id: 'seen', name: 'Mur relevé', layers: [layer('Bloc', 'structure', given(0.14)), layer('Couche 2', 'unknown', given(0.08)), layer('Couche 3', 'unknown', unknown)] }))
  const text = written(renderToStaticMarkup(createElement(LayerRoles, { project, run, assembly: project.assemblies['seen']! })))
  expect(text.replaceAll('\u00a0', ' ').match(/À quoi sert [^?]+\?/g)).toEqual(['À quoi sert la couche « Couche 2 », de 0,08 m ?', 'À quoi sert la couche « Couche 3 » ?'])
})

test('a railing is asked which stair it follows only where there is one', () => {
  const rail = railing('rail', path([1, 1.5], [6, 1.5]))
  expect(panel(RailingStair, house(rail), 'rail')).toBe('')
  expect(written(panel(RailingStair, house(rail, stair('stair', path([1, 1], [6, 1]))), 'rail'))).toContain('Suit un escalier')
})

test('the choices on the areas are asked only of a room that needs them', () => {
  const choices = (project: Project) => renderToStaticMarkup(createElement(AreaChoices, { project, run, room: projectRooms(project).get('sejour')! }))
  const sejour = room('sejour', 'Séjour', [3, 4.5])
  expect(choices(house(...shell('wall'), sejour))).toBe('')
  // 12 × 6 = 72 m², less a stair of 5 m by 1 m.
  const text = written(choices(house(...shell('wall'), sejour, stair('stair', path([2, 1], [7, 1])))))
  expect(text).toContain("La place d'un escalier compte-t-elle dans la surface de la pièce ?")
  expect(text).toMatch(/Oui, elle compte 72,00 m² Non, elle est retirée 67,00 m²/)
})
