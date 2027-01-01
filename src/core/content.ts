import { isObject } from './check'
import { sizesOf } from './opening'
import type { Element, Height, Id, Opening, Param, Project } from './types'
import { find, heightOf, layersOf, resolve } from './values'

/** What says where a shape comes from. It changes nothing of what is drawn. */
const SOURCES = new Set(['seen', 'sources'])
/** What a field says when it is absent. */
const IMPLIED: Record<string, unknown> = { corners: 'steps', eaves: 'plumb' }

/**
 * All that decides how something looks: numbers instead of values, heights instead of levels, and what its layers and its finishes
 * are made of. Every field counts, so that a new one is never forgotten.
 */
export function contentOf(project: Project, data: unknown, key = ''): unknown {
  if (Array.isArray(data)) return data.map((one) => contentOf(project, one))
  if (typeof data === 'string') return behind(project, data, key)
  if (!isObject(data)) return data
  if ('status' in data || 'global' in data) return resolve(project, data as Param) ?? null
  if ('level' in data) return heightOf(project, data as unknown as Height) ?? null
  return Object.entries(data).flatMap(([name, one]) =>
    (SOURCES.has(name) || one === undefined || one === IMPLIED[name] ? [] : [[name, contentOf(project, one, name)]]))
}

/** What an identifier stands for. Any other text is itself. */
function behind(project: Project, text: string, key: string): unknown {
  switch (key) {
    case 'finish': case 'edge': return finishOf(project, text)
    case 'assembly': return layersOf(project, find(project.assemblies, text))
      .map(({ role, thickness, material }) => [role, thickness, finishOf(project, material)])
    case 'stair': {
      const stair = find(project.elements, text)
      return stair && elementContent(project, stair)
    }
    default: return text
  }
}

/** Its name and its storey are left to those who print them. */
export function elementContent(project: Project, { id: _id, name: _name, storey: _storey, ...own }: Element): unknown {
  return contentOf(project, own)
}

export const openingContent = (project: Project, opening: Opening): unknown =>
  [opening.id, elementContent(project, opening), sizesOf(project, opening)]

export const finishOf = (project: Project, id: Id | undefined) => {
  const found = id === undefined ? undefined : find(project.finishes, id)
  return found && [found.pattern, found.colour]
}
