import { describe, expect, test } from 'vitest'
import { createSession, emptyProject, outputs, type DrawingStyle } from '../src/core'
import { sampleVilla } from '../src/samples/villa'
import { after, refusal } from './core-sample'

/** The style of the drawings as the core keeps it. */

const empty = emptyProject('p', 'Maison inventée')
const styled = (to: unknown) => [{ do: 'settings', field: ['style'], to } as const]
/** The first pixels of a picture: every PNG begins like this. */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

describe('a style', () => {
  test('a project has none until the architect chooses one, and can leave it again', () => {
    expect(empty.settings.style).toBeUndefined()
    const all: DrawingStyle = {
      lines: 0.5, texts: 1.2, font: 'serif', cut: { look: 'solid', colour: '#1f5a47' }, dimensions: { ends: 'dot', unit: 'cm', show: 'outside' },
      hides: ['furniture', 'north'], block: { place: 'corner', logo: PNG, lines: [{ label: 'Phase', text: 'Esquisse' }, { label: 'Date', text: '' }] },
    }
    const chosen = after(empty, styled(all))
    expect(chosen.settings.style).toEqual(all)
    expect(after(chosen, styled(undefined)).settings.style).toBeUndefined()
  })

  test('one undo brings the earlier drawing back', () => {
    const session = createSession(empty)
    session.run([...styled({ lines: 2 })], { author: 'architect', label: 'Style des dessins' })
    expect(session.project.settings.style).toEqual({ lines: 2 })
    session.undo()
    expect(session.project.settings.style).toBeUndefined()
  })

  test.each([
    [{ lines: 0.2 }, 'il faut un nombre entre 0,25 et 4'],
    [{ texts: 2.5 }, 'il faut un nombre entre 0,5 et 2'],
    [{ cut: { look: 'solid', colour: 'red' } }, 'il faut une couleur comme #3d3d3d'],
    [{ block: { logo: 'https://example.com/logo.png' } }, 'il faut une image PNG'],
    [{ block: { logo: 'data:image/svg+xml;base64,PHN2Zy8+' } }, 'il faut une image PNG'],
    [{ block: { logo: `data:image/png;base64,iVBORw0KGgo${'A'.repeat(300_000)}` } }, "l'image est trop lourde, il faut moins de 300 Ko"],
    [{ block: { lines: Array.from({ length: 13 }, (_, i) => ({ label: `Ligne ${i}`, text: '' })) } }, 'il faut au plus 12 lignes'],
  ])('%j is refused in plain words', (style, reason) => {
    expect(refusal(empty, styled(style))).toContain(reason)
  })

  test.each([{ font: 'comic' }, { cut: { look: 'grey' } }, { dimensions: { unit: 'mm' } }, { hides: ['walls'] }, { block: { place: 'left' } }, { shadows: true }])(
    '%j does not exist', (style) => { expect(refusal(empty, styled(style))).not.toBe('accepted') })

  test('every drawing is made again, and nothing else', () => {
    const villa = sampleVilla()
    const [before, now] = [outputs(villa), outputs(after(villa, styled({ texts: 1.5 })))]
    const changed = [...now].filter(([id, signature]) => before.get(id) !== signature).map(([id]) => id)
    expect(changed.sort()).toEqual([...now.keys()].filter((id) => /^(plan|section|elevation):/.test(id)).sort())
    expect(changed.length).toBe(9)
  })
})
