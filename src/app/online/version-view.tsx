import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Project } from '../../core/types'
import { useWorkshop, WorkshopContext, type Workshop } from '../context'
import { createSelection } from '../selection'
import { createStage } from '../stage'
import { createStillDesk } from './desk'
import { GuestProject, WHOLE } from './guest-project'

interface VersionViewProps {
  /** As it was kept. Its name is the one of the version. */
  project: Project
  onClose(): void
  /** In the corner of the bar. */
  children: ReactNode
}

/** A version in front of the whole screen, to look around in it. The project behind does not change. */
export function VersionView({ project, onClose, children }: VersionViewProps) {
  const { stage: behind, online, line } = useWorkshop()
  const [whole] = useState(() => ({ ...WHOLE, people: behind.state.get().display.people }))
  const [workshop, setWorkshop] = useState<Workshop | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  useEffect(() => {
    const desk = createStillDesk(project, [], 'Une version se regarde, elle ne se change pas.')
    const stage = createStage(desk, createSelection(desk))
    stage.show(whole)
    setWorkshop({ desk, stage, leave: onClose } as unknown as Workshop)
    return () => {
      stage.dispose()
      desk.dispose()
    }
  }, [])
  /** Escape leaves the visit, then the version, and not the panel behind it as well. */
  function onKeyDown(event: KeyboardEvent) {
    const isEscape = event.key === 'Escape'
    // What undoes a step of the project behind does nothing here.
    if (isEscape || event.metaKey || event.ctrlKey) event.stopPropagation()
    if (!isEscape) return
    if (workshop?.stage.state.get().mode === 'visit') workshop.stage.leave()
    else onClose()
  }

  return createPortal(
    <dialog ref={dialog} className="version-view" aria-label={project.name} onCancel={(event) => event.preventDefault()} onKeyDown={onKeyDown}>
      {workshop && (
        <WorkshopContext value={workshop}>
          <GuestProject whole={whole} readSurroundings={() => online.files.read(line!.id, { id: project.settings.around!.extract })}>{children}</GuestProject>
        </WorkshopContext>
      )}
    </dialog>,
    document.body,
  )
}
