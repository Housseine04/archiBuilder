import type { Id, Project } from './types'

/** A new project. Only the limits that decide when to ask are filled: no building value, no drawing choice. */
export function emptyProject(id: Id, name: string): Project {
  return {
    format: 1,
    id,
    name,
    settings: {
      north: { status: 'unknown' },
      location: null,
      areaRule: null,
      sheetFormat: null,
      scales: { plan: null, section: null, elevation: null },
      planCut: null,
      titleBlock: null,
      tolerance: { length: 0.1, ratio: 0.02, uncertain: 0.05, area: 0.05 },
    },
    globals: {},
    levels: {},
    storeys: {},
    assemblies: {},
    finishes: {},
    elements: {},
    sheets: {},
    dimensions: {},
    sections: {},
    elevations: {},
    settled: {},
  }
}
