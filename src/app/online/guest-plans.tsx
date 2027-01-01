import { useState } from 'react'
import type { Project } from '../../core/types'
import { useDesk } from '../context'
import { SheetView } from '../plans/sheet-view'
import { pictureOf, useSheets, type DrawingId, type Group } from '../plans/sheets'

/** The drawings that the link allows, one at a time, chosen from a row of names. */
export function GuestPlans({ groups }: { groups: Group[] }) {
  const project = useDesk((state) => state.project)
  const all = groups.flatMap(({ ids }) => ids)
  const [chosen, setChosen] = useState<DrawingId | null>(null)
  const open = chosen !== null && all.includes(chosen) ? chosen : all[0]!
  const sheets = useSheets(groups, open)
  const known = sheets.get(open)
  const picture = known && pictureOf(known)
  return (
    <div className="guest-plans">
      <nav className="guest-drawings" aria-label="Dessins">
        {all.map((id) => (
          <button key={id} type="button" aria-current={id === open} onClick={(event) => { setChosen(id); event.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest' }) }}>{nameOf(project, id)}</button>
        ))}
      </nav>
      <div className="guest-sheet">
        {picture && <SheetView {...picture} />}
        {known && !picture && <p className="loading">Ce dessin est encore à compléter.</p>}
        {!known && <p className="loading" role="status">Dessin en cours</p>}
      </div>
    </div>
  )
}

/** Known before the drawing is made. */
function nameOf({ storeys, sections, elevations }: Project, drawing: DrawingId): string {
  if (drawing === 'roof-plan') return 'Plan de toiture'
  const [kind, id] = drawing.split(':') as ['plan' | 'section' | 'elevation', string]
  if (kind === 'plan') return `Plan ${storeys[id]?.name ?? ''}`
  return (kind === 'section' ? sections : elevations)[id]?.name ?? ''
}
