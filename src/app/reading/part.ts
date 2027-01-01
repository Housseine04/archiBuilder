import type { Part } from '../part'
import { later } from '../parts/later'
import { keepingOf } from './keeping'
import { eraseReadings, readingShelf } from './shelf'

const ClaudePanel = later(() => import('./panel').then((made) => made.ClaudePanel))
const ReadDialog = later(() => import('./read-dialog').then((made) => made.ReadDialog))

export const reading: Part = {
  panels: [{ id: 'claude', name: 'Claude', icon: 'claude', isPictureOnly: false, isInRail: true, View: ClaudePanel }],
  entries: [
    { name: 'Lire avec Claude', isFor: () => true, opens: ReadDialog },
    { name: 'Demander à Claude', isFor: () => true, opens: 'claude' },
  ],
  keeping: keepingOf(readingShelf, eraseReadings),
}
