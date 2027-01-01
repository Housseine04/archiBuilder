import type { Surroundings } from '../../core/types'
import { useDesk } from '../context'
import { ViewCredits } from './credits'
import { useAround } from './own'

/** Brings the surroundings in the 3D view as soon as a project that has them opens, and their credits over it. */
export function AroundOver() {
  const around = useDesk(({ project }) => project.settings.around)
  return around && <Shown around={around} />
}

const Shown = ({ around }: { around: Surroundings }) => <ViewCredits bench={useAround()} around={around} />
