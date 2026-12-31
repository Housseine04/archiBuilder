import { known } from '../../core/values'
import { useDesk, useStage, useWorkshop } from '../context'
import { levelText } from '../number'
import { Slider } from '../parts/slider'

/** The most room that can be put between two storeys, in metres. */
const MOST_APART = 5

export function StoreysPanel() {
  const { stage } = useWorkshop()
  const { storeys, levels } = useDesk((state) => state.project)
  const { storey, apart } = useStage((state) => state.display)
  const floors = Object.values(storeys).sort((a, b) => b.order - a.order)
  return (
    <>
      <ul className="rows">
        <li><button type="button" aria-pressed={storey === null} onClick={() => stage.show({ storey: null })}>Tout le bâtiment</button></li>
        {floors.map(({ id, name, level }) => {
          const elevation = known(levels[level]?.elevation)
          return (
            <li key={id}>
              <button type="button" aria-pressed={storey === id} onClick={() => stage.show({ storey: id })}>
                {name}<span className="figure">{elevation === undefined ? '?' : levelText(elevation)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <Slider label="Écarter les étages" value={apart} min={0} max={MOST_APART} step={0.1} text={`${apart.toFixed(1).replace('.', ',')} m`} onChange={(next) => stage.show({ apart: next })} />
    </>
  )
}
