import { creditLine } from '../../around/credits'
import type { AroundModel } from '../../around/types'
import type { Viewer } from '../../view/types'
import type { Stage } from '../stage'
import type { AroundBench } from './bench'

/** Gives the 3D view each new model, with the credit that its images carry. */
export function showIn(stage: Pick<Stage, 'onViewer'>, { desk, state }: AroundBench): () => void {
  let viewer: Viewer | null = null
  let shown: AroundModel | null = null
  function show() {
    const { model } = state.get()
    if (!viewer || model === shown) return
    shown = model
    const { around } = desk.state.get().project.settings
    viewer.setSurroundings(model, around ? creditLine(around) : '')
  }
  const offs = [state.subscribe(show), stage.onViewer((next) => {
    viewer = next
    shown = null
    show()
  })]
  return () => { for (const off of offs) off() }
}
