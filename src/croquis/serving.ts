import type { Id } from '../core/types'
import type { Subject } from './subject'

/** What a room does: it is lived in, or it serves those that are. `unknown` when neither its name nor the architect says it. */
export type Role = 'served' | 'serving' | 'unknown'

const SERVING = /\b(wc|toilettes?|sanitaires?|bains?|bain|salle d'eau|douches?|sdb|sde|entree|hall|vestibule|palier|degagement|couloir|circulation|cage|escalier|vestiaires?|dressing|cellier|buanderie|lingerie|local|technique|placard|rangements?|reserve|garage|parking|ascenseur|gaine|sas|cave|debarras|chaufferie)\b/
const SERVED = /\b(sejour|salon|chambres?|chambre|cuisine|salle a manger|manger|bureaux?|bureau|atelier|bibliotheque|terrasse|loggia|balcon|patio|jardin|studio|living|suite|salle de jeux?|jeux?|reunion|commerce|boutique|open space|accueil|veranda|mezzanine)\b/

/** The architect's word first, then the name of the room. */
export function roleOf({ project, choices }: Pick<Subject, 'project' | 'choices'>, room: Id): Role {
  const chosen = choices.serving && Object.hasOwn(choices.serving, room) ? choices.serving[room] : undefined
  if (chosen !== undefined) return chosen ? 'serving' : 'served'
  const element = project.elements[room]
  const name = (element?.type === 'room' && element.name ? element.name : '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  return SERVING.test(name) ? 'serving' : SERVED.test(name) ? 'served' : 'unknown'
}
