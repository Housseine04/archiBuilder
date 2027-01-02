import type { Command, Element, Project, Wall } from '../../core/types'
import { find, known } from '../../core/values'
import { openUnderRoofs } from '../../shapes/open-walls'
import { given } from '../sharing'
import { setAll } from './common'

/**
 * Takes walls up to the ridge of the sloped roof of their storey: it cuts them along its slopes, so nothing stays open between them.
 * There is none for walls that the roof closes already.
 */
export function upToRoof(project: Project, elements: readonly Element[]): Command[] {
  return openUnderRoofs(project, elements.filter((element): element is Wall => element.type === 'wall')).flatMap(({ wall, roof }) => {
    const level = known(find(project.levels, wall.top.level)!.elevation)
    return level === undefined ? [] : setAll('elements', [wall], ['top', 'offset'], given(toMillimetre(roof.highest - level)))
  })
}

const toMillimetre = (height: number) => Math.round(height * 1000) / 1000
