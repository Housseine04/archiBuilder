import { useMemo, useState } from 'react'
import type { Command, Id, Project } from '../../core/types'
import { find } from '../../core/values'
import type { RoomShape } from '../../plan'
import { Choice } from '../parts/choice'
import { Fold } from '../parts/fold'
import { roofNow } from './built'
import { changesOf } from './changes'
import { EdgeFields, EdgeSummary } from './edge-fields'
import { FormChoice } from './form-choice'
import { HeadroomFields } from './headroom-fields'
import { LayerFields, LayerSummary } from './layer-fields'
import { OpeningList } from './opening-list'
import { PlanPicture } from './plan-picture'
import { SideFields } from './side-fields'
import { chooseSlopeUnit, useSlopeUnit } from './slope-unit'
import { Volume } from './volume'
import { RoofContext, type Part, type RoofWork } from './work'
import './roofs.css'

export interface RoofPanelProps {
  project: Project
  roof: Id
  /** The shapes of the rooms, as the project gives them. */
  rooms: ReadonlyMap<Id, RoomShape>
  /** Keeps the commands in one step. Gives the reason in French when they are refused, or null. */
  run(label: string, commands: Command[]): string | null
  /** Opens a composition, where layers are added and moved. */
  onComposition?: (assembly: Id) => void
}

const UNITS = [{ value: 'deg', name: 'Degrés' }, { value: 'percent', name: 'Pour cent' }] as const

/** Everything of one roof: its form, its sides, its edge, its layers and its openings, beside pictures that follow. */
export function RoofPanel(props: RoofPanelProps) {
  const element = find(props.project.elements, props.roof)
  return element?.type === 'roof' ? <Roof key={element.id} {...props} element={element} /> : null
}

function Roof({ project, element: roof, rooms, run, onComposition }: RoofPanelProps & { element: RoofWork['roof'] }) {
  const unit = useSlopeUnit()
  const [chosen, setChosen] = useState<Part>(null)
  const [asked, ask] = useState<string | null>(null)
  const now = useMemo(() => roofNow(project, roof), [project, roof])
  // What was chosen can be gone, by an undo.
  const sides = roof.outline.points.length + roof.holes.reduce((sum, { points }) => sum + points.length, 0)
  const isThere = typeof chosen === 'number' ? chosen < sides : roof.openings?.some(({ id }) => id === chosen)
  const part = isThere ? chosen : null
  const work: RoofWork = { project, roof, now, part, choose: setChosen, asked, ask, run, change: (label, next) => {
    const commands = changesOf(roof, next)
    return commands.length === 0 ? null : run(label, commands)
  } }
  return (
    <RoofContext value={work}>
      <div className="roofs">
        <div className="roof-pictures"><Volume /></div>
        <div className="roof-fields">
          <h3>Forme</h3>
          <FormChoice />
          <h3>Côtés</h3>
          <PlanPicture />
          <SideFields />
          {Object.keys(roof.slopes).length > 0 && <div className="roof-unit"><span>Pentes en</span><Choice label="Unité des pentes" options={UNITS} value={unit} onChange={chooseSlopeUnit} /></div>}
          <h3>Fenêtres de toit et lucarnes</h3>
          <OpeningList />
          <h3>Bords et couches</h3>
          <Fold label={Object.keys(roof.slopes).length > 0 ? 'Sommet et bords' : 'Bords'} summary={<EdgeSummary />}><EdgeFields /></Fold>
          <Fold label="Couches" summary={<LayerSummary />}><LayerFields onOpen={onComposition} /></Fold>
          <HeadroomFields project={project} rooms={rooms} run={run} />
        </div>
      </div>
    </RoofContext>
  )
}
