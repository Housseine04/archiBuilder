import type { Room } from '../../core/types'

/** What a room is for. An open plan is for several things. */
export type Purpose =
  | 'living' | 'dining' | 'kitchen' | 'sleeping' | 'working' | 'bathing' | 'toilet' | 'entrance' | 'landing' | 'dressing' | 'storing' | 'reading' | 'meeting' | 'outside'

/** The words of a name that change what goes in the room. */
export interface Calling {
  purposes: readonly Purpose[]
  isForParents: boolean
  isForChild: boolean
  /** A shower is named, and no bathtub. */
  hasShowerOnly: boolean
}

/** A name that says only one thing, even when it contains the word of another room: « arrière-cuisine », « salle de bains de la chambre ». */
const ALONE: ReadonlyArray<readonly [RegExp, Purpose]> = [
  [/\b(cellier|reserve|buanderie|lingerie|debarras|rangements?|arriere[- ]cuisine)\b/, 'storing'],
  [/\b(salles? de bains?|bains?|sdb|salle d'eau|sde|salle de douche|douches?|sanitaires?)\b/, 'bathing'],
  [/\b(wc|w\.c\.?|w\.-c\.|toilettes?)(?![\w])/, 'toilet'],
  [/\b(dressing|vestiaire|garde[- ]robe)\b/, 'dressing'],
  [/\b(terrasse|balcon|loggia|patio|jardin|veranda|solarium)\b/, 'outside'],
]

/** In the order in which they are laid out: what needs a wall of its own first. */
const TOGETHER: ReadonlyArray<readonly [RegExp, Purpose]> = [
  [/\b(cuisines?|kitchenette|studio)\b/, 'kitchen'],
  [/\b(chambres?|ch\.? ?\d*|suite|dortoir|studio)\b/, 'sleeping'],
  [/\b(sejours?|salon|salle de sejour|living|piece (de|a) vi(e|vre)|famille|jeux|tele(vision)?|attente)\b/, 'living'],
  [/\b(salle a manger|s\.?a\.?m\.?|coin repas|repas|studio)\b/, 'dining'],
  [/\b(reunions?|conference)\b/, 'meeting'],
  [/\b(bureaux?|atelier|etude)\b/, 'working'],
  [/\b(bibliotheque|lecture)\b/, 'reading'],
  [/\b(hall de nuit|palier|degagement|couloir|mezzanine)\b/, 'landing'],
  [/\b(entree|hall|vestibule|accueil)\b/, 'entrance'],
]

const plain = (name: string) => name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('’', "'")

export function callingOf({ name = '', use }: Pick<Room, 'name' | 'use'>): Calling {
  const text = plain(name)
  const alone = use === 'terrace' ? 'outside' : ALONE.find(([words]) => words.test(text))?.[1]
  const all = TOGETHER.flatMap(([words, purpose]) => (words.test(text) ? [purpose] : []))
  // « Hall de nuit » is a landing, and not an entrance as well.
  const together = all.includes('landing') ? all.filter((one) => one !== 'entrance') : all
  return {
    purposes: alone ? [alone] : together,
    isForParents: /\b(parent(s|ale)?|maitres?|master|suite|principale)\b/.test(text),
    isForChild: /\b(enfants?|bebe|fille|garcon|ado)\b/.test(text),
    hasShowerOnly: /\b(salle d'eau|sde|douches?)\b/.test(text),
  }
}
