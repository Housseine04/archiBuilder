import type { Collection, Id, Project } from './types'

/** A private copy of a project that one group of commands changes in place. Each collection is copied once, when it changes. */
export class Draft {
  readonly project: Project
  readonly #copied = new Set<Collection>()

  constructor(project: Project) {
    this.project = { ...project }
  }

  write(collection: Collection, id: Id, entry: { id: Id }): void {
    this.#own(collection)[id] = entry
  }

  delete(collection: Collection, id: Id): void {
    delete this.#own(collection)[id]
  }

  #own(collection: Collection): Record<Id, { id: Id }> {
    if (!this.#copied.has(collection)) {
      Object.assign(this.project, { [collection]: { ...this.project[collection] } })
      this.#copied.add(collection)
    }
    return this.project[collection]
  }
}
