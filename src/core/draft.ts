import type { Collection, Element, Id, Opening, Project, Replaced } from './types'

/** A private copy of a project that one group of commands changes in place. Each collection is copied once, when it changes. */
export class Draft {
  readonly project: Project
  readonly #copied = new Set<Collection>()
  /** The openings of each wall. Kept up to date, because looking for them in the whole project at each command would be slow. */
  #openings: Map<Id, Set<Id>> | undefined

  constructor(project: Project) {
    this.project = { ...project }
  }

  write(collection: Collection, id: Id, entry: { id: Id }): void {
    if (collection === 'elements') this.#follow(id, entry as Element)
    this.#own(collection)[id] = entry
  }

  delete(collection: Collection, id: Id): void {
    if (collection === 'elements') this.#follow(id, undefined)
    delete this.#own(collection)[id]
  }

  /** Undefined takes the record away. */
  record(key: string, replaced: Replaced | undefined): void {
    const { [key]: _, ...others } = this.project.replaced ?? {}
    const next = replaced === undefined ? others : { ...others, [key]: replaced }
    if (Object.keys(next).length > 0) this.project.replaced = next
    else delete this.project.replaced
  }

  openingsOf(wall: Id): Opening[] {
    if (!this.#openings) {
      this.#openings = new Map()
      for (const element of Object.values(this.project.elements)) this.#hang(element)
    }
    return [...(this.#openings.get(wall) ?? [])].map((id) => this.project.elements[id] as Opening)
  }

  #hang(element: Element | undefined): void {
    if (element?.type !== 'opening') return
    const openings = this.#openings?.get(element.wall) ?? new Set()
    this.#openings?.set(element.wall, openings.add(element.id))
  }

  #follow(id: Id, next: Element | undefined): void {
    if (!this.#openings) return
    const before = this.project.elements[id]
    if (before?.type === 'opening') this.#openings.get(before.wall)?.delete(id)
    this.#hang(next)
  }

  #own(collection: Collection): Record<Id, { id: Id }> {
    if (!this.#copied.has(collection)) {
      Object.assign(this.project, { [collection]: { ...this.project[collection] } })
      this.#copied.add(collection)
    }
    return this.project[collection]
  }
}
