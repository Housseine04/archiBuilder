import { COLLECTIONS } from '../core/links'
import type { Project } from '../core/types'
import type { News, Opened, Placed } from './types'

/** What the server says after a change, put into what this device has. What did not change stays the same object. */
export function withNews(opened: Opened, news: News): Opened {
  const { version, views, versions, canUndo, canRedo } = news
  return {
    version, canUndo, canRedo,
    project: news.project ?? withChanges(opened.project, news.changes),
    views: views ?? opened.views,
    versions: versions ?? opened.versions,
    steps: [...opened.steps.filter((step) => !news.steps.some(({ id }) => id === step.id)), ...news.steps].sort((a, b) => a.at - b.at),
  }
}

function withChanges(project: Project, changes: readonly Placed[]): Project {
  const next: Record<string, unknown> = { ...project }
  for (const change of changes) {
    if (change.in === 'name') {
      next['name'] = change.to
      continue
    }
    if (!isPart(change.in)) continue
    const before = project[change.in] as unknown as Record<string, unknown>
    // Copied once, however many of its entries change.
    if (next[change.in] === before) next[change.in] = { ...before }
    const part = next[change.in] as Record<string, unknown>
    if ('to' in change && change.to !== undefined) part[change.id] = change.to
    else delete part[change.id]
  }
  return next as unknown as Project
}

const PARTS = new Set<string>([...COLLECTIONS, 'settings', 'settled'])
/** A newer server may speak of something that this version does not know. */
const isPart = (name: string): name is Exclude<Placed['in'], 'name'> => PARTS.has(name)
