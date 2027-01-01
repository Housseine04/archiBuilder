import type { Id, Project } from '../core/types'

const NUMBERS: Record<string, number> = { premier: 1, première: 1, deuxième: 2, second: 2, seconde: 2, troisième: 3, quatrième: 4, cinquième: 5, sixième: 6 }

/** Which storey a title names: 0 for the ground floor, negative below it. */
export function orderIn(title: string): number | null {
  const text = title.toLowerCase()
  const [, sign, digits] = /\br\s*([+−–-])\s*(\d+)/.exec(text) ?? []
  if (digits !== undefined) return sign === '+' ? Number(digits) : -Number(digits)
  if (/\brdc\b|\brez\b|rez-de-chauss/.test(text)) return 0
  const below = /sous-?\s?sol\s*(\d+)?/.exec(text)
  if (below) return -Number(below[1] ?? 1)
  const [, before, after] = /(\d+)\s*(?:er|e|ème|eme|è)\s*étage|étage\s*(\d+)/.exec(text) ?? []
  if (before ?? after) return Number(before ?? after)
  const word = /(\p{L}+)\s+étage/u.exec(text)?.[1]
  return word !== undefined && Object.hasOwn(NUMBERS, word) ? NUMBERS[word]! : null
}

/** "Coupe AA", "A-A'" and "A" are the same line. */
export const lettersOf = (name: string) => [...new Set(name.toUpperCase().replace(/COUPE|[^A-Z0-9]/g, ''))].join('')

const WINDS = ['nord-est', 'nord-ouest', 'sud-est', 'sud-ouest', 'nord', 'sud', 'est', 'ouest']

/** The façade that a title names, by its wind or by its own name. */
export function facadeIn({ elevations }: Project, title: string): Id | null {
  const windOf = (name: string) => WINDS.find((wind) => new RegExp(`(?<!\\p{L})${wind}(?!\\p{L})`, 'iu').test(name))
  const wind = windOf(title)
  const plain = (name: string) => name.toLowerCase().replace(/fa[çc]ade|[^\p{L}\d]/gu, '')
  return Object.values(elevations).find(({ name }) => (wind ? windOf(name) === wind : plain(name) !== '' && plain(name) === plain(title)))?.id ?? null
}
