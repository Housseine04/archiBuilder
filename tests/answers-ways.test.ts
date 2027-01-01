import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { Asking } from '../src/app/answers/asking'
import { cardsOf, gapText, summaryOf } from '../src/app/answers/candidates'
import { roomIn } from '../src/app/answers/constants'
import { partsOf } from '../src/app/answers/label'
import { arrange, following } from '../src/app/answers/order'
import { consequences, waysOf } from '../src/app/answers/ways'
import { apply, type Command, type Project, type Question } from '../src/core'
import { analyse } from '../src/project'
import { incompleteVilla } from '../src/samples/villa'
import { landOf, only, quiet } from './answers-sample'
import { after, given, set, unknown } from './core-sample'
import { chain, disputed, face, height, length, shown } from './disputed-building'

const said = (project: Project, question: Question, value: number) => waysOf(project, question, value).map((way) => ({ ...way.said, also: consequences(project, question, way) }))

describe('an answer in its parts', () => {
  test('the value, where it comes from, what gives way and what moves', () => {
    expect(partsOf('4,05 m, écrit sur la feuille « Plan : RDC, nord » : le mur « A » se déplace de 10 cm vers la droite')).toEqual({
      head: '4,05 m', from: 'écrit sur la feuille « Plan : RDC, nord »', instead: '', does: 'le mur « A » se déplace de 10 cm vers la droite',
    })
    expect(partsOf('4,70 m, écrit sur la feuille « Coupe », avec 2,70 m au lieu de 2,50 m : le niveau « Haut » monte de 20 cm')).toMatchObject({
      from: 'écrit sur la feuille « Coupe »', instead: 'avec 2,70 m au lieu de 2,50 m', does: 'le niveau « Haut » monte de 20 cm',
    })
    expect(partsOf('0,10 m, écrit sur la feuille « Plan » : « Cloisons » passe de 0,08 m à 0,10 m')).toMatchObject({ from: 'écrit sur la feuille « Plan »', does: '« Cloisons » passe de 0,08 m à 0,10 m' })
    expect(partsOf('Structure porteuse')).toEqual({ head: 'Structure porteuse', from: '', instead: '', does: '' })
  })

  test('two candidates stand side by side, with what the maquette shows meanwhile', () => {
    const { question } = only([set('door0', ['width'], shown(0.9, 0.83))])
    expect(cardsOf(question)).toMatchObject([
      { head: '0,83 m', from: 'écrit sur la feuille « Coupe BB »', isShown: false, sheets: ['section'] },
      { head: '0,90 m', from: 'écrit sur la feuille « Plan RDC »', isShown: true, sheets: ['plan'] },
    ])
    // 0,90 − 0,83 = 0,07 m.
    expect(gapText(question.difference!, question.unit)).toBe('7 cm')
    expect(summaryOf(question)).toBe('0,83 m ou 0,90 m')
  })

  test('two ways to build one value are one card, and to follow a row or to leave it are two', () => {
    const { question } = only([height('h', 3.2, 'L2', 'L3')])
    expect(question.candidates).toHaveLength(3)
    expect(cardsOf(question).map(({ head }) => head)).toEqual(['3,20 m', '3,05 m'])
    const row = only([length('a01', 3.3, face('a0', 'path'), face('a1', 'path')), length('a12', 3.7, face('a1', 'path'), face('a2', 'path')), chain('a', 7, ['a01', 'a12'])])
    expect(cardsOf(row.question)).toMatchObject([{ head: 'Suivre les cotes', isShown: false }, { head: 'Garder la maquette', isShown: true }])
  })
})

describe('before an answer is accepted', () => {
  test('the settings that the building then needs are announced with the other questions', () => {
    const project = after(incompleteVilla(), [set('ground', ['elevation'], unknown, 'levels')])
    const question = analyse(project).questions.find(({ id }) => id === 'missing:levels:ground')!
    const [way] = waysOf(project, question, -0.15)
    // The floor of « RDC » is then 15 cm under level 0,00, and nobody said how high the land is.
    expect(way!.raises.map(({ id }) => id)).toContain('setting:groundLevel')
    const before = new Set(analyse(project).questions.map(({ id }) => id))
    expect(way!.raises).toEqual(analyse(way!.after).questions.filter(({ id }) => !before.has(id)))
    expect(consequences(project, question, way!).at(-1)).toContain('2 nouvelles questions')
  })

  test('a length says which end can give way', () => {
    // 4,05 m are written and 3,95 m are built: one of the two walls goes 10 cm away.
    const { project, question } = only([length('r', 4.05, face('west0', 'path'), face('partition0', 'left'))])
    expect(said(project, question, 4.05)).toEqual([
      expect.objectContaining({ head: '4,05 m', does: 'le mur « partition 0 » se déplace de 10 cm vers la droite' }),
      expect.objectContaining({ does: "le mur « west 0 » se déplace de 10 cm vers la gauche, mais une dalle de l'étage « RDC » et une dalle de l'étage « R+1 » restent en place" }),
    ])
    // A value that is on no sheet has the same two ends: 4,20 − 3,95 = 0,25 m.
    expect(said(project, question, 4.2).map(({ does }) => does)).toEqual(['le mur « partition 0 » se déplace de 25 cm vers la droite', "le mur « west 0 » se déplace de 25 cm vers la gauche, mais une dalle de l'étage « RDC » et une dalle de l'étage « R+1 » restent en place"])
  })

  test('one reads what else changes, counted when there are many', () => {
    const { project, question } = only([height('h', 3.2, 'L2', 'L3')])
    // The four outside walls and the partition of the last storey go up to the roof.
    expect(said(project, question, 3.2)[0]?.also).toEqual(['Changent aussi : 5 murs.'])
  })

  test('one reads which question comes next', () => {
    // 3,05 m are written and built under R+1. If R+1 alone goes up 7 cm, the storey above is no longer as it is written.
    const { project, question } = only([height('h1', 3.12, 'L0', 'L1'), height('h2', 3.05, 'L1', 'L2')])
    const [alone, together] = said(project, question, 3.12)
    expect(alone?.also.at(-1)).toBe('Ensuite, une nouvelle question : hauteur entre « R+1 » et « R+2 ».')
    expect(together?.also.join(' ')).not.toContain('Ensuite')
  })

  test('a value that is impossible says why, in the words of the core', () => {
    const { project, question } = only([set('door0', ['width'], unknown)])
    const [way] = waysOf(project, question, -1)
    expect(way?.problem).toMatch(/largeur/i)
    expect(apply(project, [way!.command], 'architect')).toMatchObject({ ok: false })
  })

  test('the building that is shown is the one that the answer gives', () => {
    const { project, question } = only([set('window0', ['sill'], unknown)])
    const [way] = waysOf(project, question, 0.95)
    expect(after(project, [way!.command]).elements).toEqual(way!.after.elements)
    expect(analyse(way!.after).questions).toEqual([])
  })

  test('the altitude that only the ground asks for is a setting', () => {
    const project = after(quiet(), [landOf([{ id: 'gate', kind: 'point', at: [-10, 0], height: { above: 'zero', value: given(0.1) } }])])
    const question: Question = { id: 'ground:zero', kind: 'missing', importance: 2, text: '', candidates: [], concerns: [], setting: ['ground', 'zero'] }
    const [way] = waysOf(project, question, 72.5)
    expect(way!.after.settings.ground?.zero).toMatchObject({ status: 'confirmed', value: 72.5 })
  })
})

/** A question as it opens, in the panel of a tablet. */
const opened = (commands: Command[], last: number | null = null) => {
  const { project, question } = only(commands)
  return renderToStaticMarkup(createElement(Asking, {
    project, question, last, place: { key: '', title: 'RDC', name: 'Séjour', rank: [0, 0] }, left: { here: 'la dernière ici', all: '1 pour dessiner' }, room: roomIn(380, 918),
    reply: { answer: () => null, keep: () => null, later() {} }, onBeside: null, onList() {}, onShow() {}, onSheet() {},
  })).replace(/[\u00a0\u202f]/g, ' ').replaceAll('&#x27;', "'")
}

describe('a question as it opens', () => {
  test('two values are offered and none is chosen for the architect', () => {
    const html = opened([set('window0', ['sill'], shown(0.9, 1))])
    expect(html.match(/type="radio"/g)).toHaveLength(2)
    expect(html).not.toContain('checked')
    expect(html).toContain('écart 10 cm')
    expect(html).toMatch(/<button type="submit"[^>]* disabled="">Choisissez une valeur</)
    for (const text of ['Je ne sais pas', 'Une autre valeur', 'Voir « Plan RDC »', 'Voir « Coupe BB »']) expect(html).toContain(text)
  })

  test('what nobody knows is an empty entry, without any usual figure', () => {
    const html = opened([set('window0', ['sill'], unknown)])
    expect(html).toContain('<i>à taper</i> <small>m</small>')
    expect(html).not.toMatch(/\d,\d/)
    expect(html).toContain('Je ne sais pas')
  })

  test('the figure that the architect gave last can be given again', () => {
    expect(opened([set('window0', ['sill'], unknown)], 0.95)).toContain('<strong>0,95 m</strong> votre dernière réponse')
  })
})

describe('one question after the other', () => {
  test('the first answer of each leads to the end of a building full of contradictions', () => {
    let project = disputed()
    let { questions, rooms } = analyse(project)
    let { order } = arrange(project, rooms, questions)
    let next: string | null = order[0]!.id
    let steps = 0
    while (next !== null) {
      const question = order.find(({ id }) => id === next)!
      const value = question.candidates[0]?.value
      const way = value === undefined ? undefined : waysOf(project, question, value).find(({ problem }) => problem === undefined)
      const result = apply(project, [way?.command ?? { do: 'answer', question: question.id, value: 'later' }], 'architect')
      if (!result.ok) throw new Error(`${question.text} ${result.reason}`)
      project = result.project
      ;({ questions, rooms } = analyse(project))
      const before = order
      ;({ order } = arrange(project, rooms, questions))
      next = following(before, question.id, order)
      // An answer can raise a question, and never a whole new building of them.
      expect(++steps).toBeLessThan(80)
    }
    expect(order.filter(({ isLater }) => !isLater)).toEqual([])
  }, 120_000)
})
