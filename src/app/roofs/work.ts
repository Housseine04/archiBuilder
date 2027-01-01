import { createContext, use } from 'react'
import type { Command, Id, Project, Roof } from '../../core/types'
import type { RoofNow } from './built'

/** What is being looked at: a side by its index, an opening by its identifier, or the whole roof. */
export type Part = number | Id | null

/** One roof in the hands of the architect, for every part of its panel. */
export interface RoofWork {
  project: Project
  roof: Roof
  now: RoofNow
  part: Part
  choose(part: Part): void
  /** The value whose field is in use: the pictures show what it measures. */
  asked: string | null
  ask(name: string | null): void
  /** One change is one step to undo. Gives the reason in French when it is refused, or null. */
  run(label: string, commands: Command[]): string | null
  /** Keeps the roof as it will be. */
  change(label: string, next: Roof): string | null
}

export const RoofContext = createContext<RoofWork | null>(null)

export function useRoof(): RoofWork {
  const work = use(RoofContext)
  if (!work) throw new Error('Outside of the panel of a roof')
  return work
}
