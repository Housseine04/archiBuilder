import type { Part } from '../part'
import { later } from '../parts/later'

export const sheets: Part = {
  screen: { id: 'sheets', name: 'Feuilles', View: later(() => import('./sheets').then((made) => made.Sheets)) },
  keeping: {
    // The files of this device are shared by its projects: nothing to copy, and what no project needs goes by itself.
    brought: async (_, to, online) => (await import('./bringing')).sendSheets(to, online),
  },
}
