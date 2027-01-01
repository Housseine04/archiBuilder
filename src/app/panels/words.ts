import { list, nounOf } from '../../core/french'
import type { Element } from '../../core/types'
import { groupBy } from '../../core/values'

/** "14 murs, 9 fenêtres et 21 objets", the most numerous first, then by name. Null when there is nothing. */
export function kindsText(elements: readonly Element[]): string | null {
  const nouns = groupBy(elements.map(nounOf), ({ one }) => one)
  const counts = [...nouns.values()].sort((a, b) => b.length - a.length || a[0]!.one.localeCompare(b[0]!.one, 'fr')).map((all) => `${all.length} ${all.length > 1 ? all[0]!.many : all[0]!.one}`)
  return counts.length === 0 ? null : counts.length > 5 ? `${counts.slice(0, -1).join(', ')} et ${counts.at(-1)}` : list(counts)
}
