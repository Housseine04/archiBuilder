import type { PartKeeping } from '../part'
import type { Ask } from './gate'
import type { ReadingShelf } from './home'

/** Goes with the project: what was read stays known, and what the architect refused does not come back. */
export const keepingOf = (shelfOf: (project: string) => ReadingShelf, erased: (project: string) => Promise<void>): Required<PartKeeping> => ({
  async copied(from, to) {
    const states = await shelfOf(from).read()
    if (states.length > 0) await shelfOf(to).write(states)
  },
  async brought(from, to, { client }) {
    const ask = client.ask as Ask
    for (const { sheet, parts, reading } of await shelfOf(from).read()) {
      if (!reading) continue
      const { lines, used } = reading
      await ask('PUT /api/projects/:id/readings/:sheet', { at: { id: to, sheet }, body: { parts, read: { lines, used } } })
    }
  },
  erased,
})
