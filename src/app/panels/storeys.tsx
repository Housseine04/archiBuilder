import { useState } from 'react'
import { storeysOf } from '../../core/storeys'
import type { Id } from '../../core/types'
import { known } from '../../core/values'
import { useDesk, useSelection, useStage, useWorkshop } from '../context'
import { levelText } from '../number'
import { Icon } from '../parts/icons'
import { Slider } from '../parts/slider'
import { AddStorey } from './add-storey'
import { usePanel } from './pages'
import { StoreyPage } from './storey'
import { type NewStorey } from './storey-commands'
import { isCutAway } from './view-commands'

/** The most room that can be put between two storeys, in metres. */
const MOST_APART = 5

export function StoreysPanel() {
  const { selection, stage } = useWorkshop()
  const project = useDesk((state) => state.project)
  const { storey, apart, cut } = useStage((state) => state.display)
  const drawn = useSelection((state) => state.storey)
  const { open, hasPicture, hasPlan } = usePanel()
  const floors = storeysOf(project).reverse()
  // Without a storey there is nothing else to do here.
  const [adding, setAdding] = useState<NewStorey['side'] | null>(floors.length === 0 ? 'above' : null)
  function goTo(id: Id) {
    if (hasPlan) selection.goTo(id)
    if (!hasPicture) return
    const floor = known(project.levels[project.storeys[id]!.level]?.elevation)
    stage.show({ storey: id, ...(isCutAway(cut, floor) && { cut: null }) })
  }
  return (
    <>
      {floors.length > 0 && (
        <ul className="rows">
          {hasPicture && <li><button type="button" aria-pressed={storey === null} onClick={() => stage.show({ storey: null })}>Tout le bâtiment</button></li>}
          {floors.map(({ id, name, level }) => {
            const elevation = known(project.levels[level]?.elevation)
            return (
              <li key={id}>
                <button type="button" aria-pressed={id === (hasPicture ? storey : drawn)} onClick={() => goTo(id)}>
                  {name}<span className="figure">{elevation === undefined ? '?' : levelText(elevation)}</span>
                </button>
                <button type="button" className="icon-button" aria-label={`Modifier l'étage ${name}`} onClick={() => open({ title: (now) => now.storeys[id]?.name ?? null, view: <StoreyPage id={id} /> })}><Icon name="edit" /></button>
              </li>
            )
          })}
        </ul>
      )}
      <div className="button-pair">
        <button type="button" className="button" onClick={() => setAdding('above')}>{floors.length === 0 ? 'Ajouter un étage' : 'Ajouter au-dessus'}</button>
        {floors.length > 0 && <button type="button" className="button" onClick={() => setAdding('below')}>Ajouter au-dessous</button>}
      </div>
      {hasPicture && floors.length > 1 && <Slider label="Écarter les étages" value={apart} min={0} max={MOST_APART} step={0.1} text={`${apart.toFixed(1).replace('.', ',')} m`} onChange={(next) => stage.show({ apart: next })} />}
      {adding && <AddStorey side={adding} onClose={() => setAdding(null)} />}
    </>
  )
}
