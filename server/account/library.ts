import type { Mine } from '../../src/app/mine'
import { anything, choice, filled, identifier, LIMITS, list, object, positive, variant, type Found } from '../../src/core/check'
import { style } from '../../src/core/style'
import type { Finish } from '../../src/core/types'
import type { Api } from '../../src/online/types'
import { fields, json } from '../given'
import { LARGEST_LIBRARY, sizeText } from '../limits'
import { invalid, Refusal } from '../refusal'
import type { Store } from '../store'

/** Entries at most. A removed one is remembered for as many more, so that a device that still has it does not bring it back. */
const MOST = 500

const PATTERNS: Record<Finish['pattern'], true> = { brick: true, concrete: true, render: true, wood: true, metal: true, glass: true, tiles: true, plain: true }
const label = { id: identifier, name: filled, kind: anything }
/** What a project would take of each, with the same limits. */
const entry = variant('kind', {
  finish: object({ ...label, finish: object({ pattern: choice(...Object.keys(PATTERNS)), colour: filled }) }),
  item: object({ ...label, item: object({ model: identifier }, { variant: filled, colour: filled, scale: list(positive(LIMITS.enlarged), 3, 'il en faut 3', 3) }) }),
  style: object({ ...label, style }),
})

const found = (): Found => ({ refs: [], values: [], claims: [], excesses: [] })

function entries(data: unknown): Mine[] {
  if (!Array.isArray(data)) throw invalid()
  const met = found()
  for (const [at, one] of data.entries()) {
    const problem = entry(one, [], met) ?? met.excesses[0]?.problem
    if (problem) throw new Refusal('refused', `Votre bibliothèque ne peut pas garder ${nameOf(one, at)} : ${problem}.`)
  }
  return data as Mine[]
}

/** What the architect called it, as far as it can be shown. */
function nameOf(one: unknown, at: number): string {
  const name: unknown = (one as { name?: unknown } | null)?.name
  return typeof name === 'string' && name.trim() && name.length <= LIMITS.characters ? `« ${name} »` : `l'élément ${at + 1}`
}

function ids(data: unknown): string[] {
  if (!Array.isArray(data) || data.some((id) => identifier(id, [], found()) !== undefined)) throw invalid()
  return data as string[]
}

/** What the architect keeps for every project, the same on every device. */
export function createLibrary(store: Store, now: () => number) {
  // Without `entry`, it was removed at the time `at`.
  store.all('CREATE TABLE IF NOT EXISTS library (id TEXT PRIMARY KEY, entry TEXT, at INTEGER) WITHOUT ROWID')

  return {
    /**
     * Takes what one device did and gives everything that is kept. Each device says what it changed, never what it has:
     * two of them that add something at the same time lose nothing. Sent again, it changes nothing.
     */
    change(text: string): Api['POST /api/library']['gives'] {
      const given = fields(json(text), 'had', 'put', 'removed')
      const [had, put, removed] = [entries(given.had), entries(given.put), ids(given.removed)]
      store.together(() => {
        for (const id of removed) store.all('INSERT OR REPLACE INTO library VALUES (?, NULL, ?)', id, now())
        for (const mine of put) store.all('INSERT OR REPLACE INTO library VALUES (?, ?, ?)', mine.id, JSON.stringify(mine), now())
        // What this device had before it knew the account. The account keeps its own of the same name, and what it removed stays so.
        for (const mine of had) store.all('INSERT OR IGNORE INTO library VALUES (?, ?, ?)', mine.id, JSON.stringify(mine), now())
        const [{ count, size }] = store.all<{ count: number; size: number }>('SELECT count(*) AS count, coalesce(sum(length(entry)), 0) AS size FROM library WHERE entry IS NOT NULL') as [{ count: number; size: number }]
        if (count > MOST || size > LARGEST_LIBRARY) throw new Refusal('full', `Votre bibliothèque est pleine : elle garde ${MOST} éléments et ${sizeText(LARGEST_LIBRARY)} au plus. Supprimez-en pour en garder d'autres.`)
        store.all('DELETE FROM library WHERE entry IS NULL AND id NOT IN (SELECT id FROM library WHERE entry IS NULL ORDER BY at DESC LIMIT ?)', MOST)
      })
      return { library: store.all<{ entry: string }>('SELECT entry FROM library WHERE entry IS NOT NULL ORDER BY at, id').map((row) => JSON.parse(row.entry) as Mine) }
    },
  }
}
