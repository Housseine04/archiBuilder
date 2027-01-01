import type { Part } from '../part'
import { later } from '../parts/later'
import { OpenLinks } from './links'

const HistoryPanel = later(() => import('./history').then((made) => made.HistoryPanel))

export const sharing: Part = {
  panels: [{ id: 'history', name: 'Étapes et versions', icon: 'history', isPictureOnly: false, isInRail: false, View: HistoryPanel }],
  entries: [
    { name: 'Étapes et versions', isFor: ({ line }) => line !== null, opens: 'history' },
    { name: 'Liens pour vos clients', isFor: ({ line }) => line !== null, opens: OpenLinks },
  ],
}
