import { useState } from 'react'
import { find } from '../../core/values'
import { useDesk } from '../context'
import { Dialog } from '../parts/dialog'
import { Icon } from '../parts/icons'
import type { DrawingId } from '../plans/sheets'
import { AddElevation } from './add-elevation'
import { AddSection } from './add-section'
import { ElevationFields } from './elevation'
import { SectionFields } from './section'

const split = (drawing: DrawingId) => [drawing.slice(0, drawing.indexOf(':')), drawing.slice(drawing.indexOf(':') + 1)] as const

/** Under the list of drawings: a new section or façade, placed at once. */
export function AddDrawing({ onAdded }: { onAdded(drawing: DrawingId): void }) {
  const [asked, setAsked] = useState<'section' | DrawingId | null>(null)
  const added = (drawing: DrawingId) => {
    setAsked(drawing)
    onAdded(drawing)
  }
  return (
    <div className="add-drawing">
      <button type="button" className="link" onClick={() => setAsked('section')}>Ajouter une coupe</button>
      <AddElevation onAdded={(id) => added(`elevation:${id}`)} />
      {asked === 'section' && (
        <Dialog title="Ajouter une coupe" onClose={() => setAsked(null)}>
          <p>Elle passe d'abord au milieu du bâtiment. Vous la placez ensuite sur le plan.</p>
          <AddSection onAdded={(id) => added(`section:${id}`)} />
          <div className="dialog-buttons"><button type="button" className="button" onClick={() => setAsked(null)}>Annuler</button></div>
        </Dialog>
      )}
      {asked !== null && asked !== 'section' && <DrawingDialog drawing={asked} onClose={() => setAsked(null)} />}
    </div>
  )
}

/** Beside the name of a section or of a façade: how it is called, where it stands, and its removal. Nothing for a plan. */
export function EditDrawing({ drawing }: { drawing: DrawingId }) {
  const [isOpen, setIsOpen] = useState(false)
  if (drawing === 'roof-plan' || split(drawing)[0] === 'plan') return null
  return (
    <>
      <button type="button" className="icon-button" aria-label="Modifier ce dessin" onClick={() => setIsOpen(true)}><Icon name="edit" /></button>
      {isOpen && <DrawingDialog drawing={drawing} onClose={() => setIsOpen(false)} />}
    </>
  )
}

function DrawingDialog({ drawing, onClose }: { drawing: DrawingId; onClose(): void }) {
  const [kind, id] = split(drawing)
  const name = useDesk(({ project }) => (kind === 'section' ? find(project.sections, id) : find(project.elevations, id))?.name)
  // Once it is removed there is nothing left to say of it.
  if (name === undefined) return null
  return (
    <Dialog title={name} onClose={onClose}>
      {kind === 'section' ? <SectionFields id={id} /> : <ElevationFields id={id} />}
      <div className="dialog-buttons"><button type="button" className="button is-main" onClick={onClose}>Terminé</button></div>
    </Dialog>
  )
}
