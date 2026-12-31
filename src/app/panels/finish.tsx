import { useEffect, useRef, useState } from 'react'
import type { Finish, Wall } from '../../core/types'
import { find } from '../../core/values'
import { finishLibrary } from '../../library/finishes'
import { useDesk, useWorkshop } from '../context'
import { dress, sideOf, wallsFor, type Reach } from '../facade'
import { Choice } from '../parts/choice'
import { useRefusal } from '../parts/refusal'
import { Swatch } from '../parts/swatch'

/** What is laid on a floor or painted on an inside wall is not offered outdoors. */
const OUTDOORS = finishLibrary.filter(({ pattern, id }) => !['plain', 'tiles', 'glass'].includes(pattern) && !['oak', 'parquet-dark'].includes(id))
const PATTERNS: Record<Finish['pattern'], string> = {
  brick: 'Brique', concrete: 'Béton', render: 'Enduit', wood: 'Bois', metal: 'Métal', glass: 'Verre', tiles: 'Dalles', plain: 'Peinture',
}

export function FinishPicker({ wall }: { wall: Wall }) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const [reach, setReach] = useState<Reach>('wall')
  const colour = useRef<HTMLInputElement>(null)
  const { tell, refusal } = useRefusal()
  const current = wall.finish === undefined ? undefined : find(project.finishes, wall.finish)
  const side = find(project.elevations, sideOf(project, wall) ?? '')

  const give = (finish: Omit<Finish, 'id'>) => {
    const { name, pattern, colour } = finish
    tell(desk.run(`Finition : ${name}`, dress(project, wallsFor(project, wall, reach), { name, pattern, colour })))
  }

  // The browser says « change » once, when the colour is chosen. React would answer to every colour passed on the way.
  const chosen = useRef(give)
  chosen.current = (finish) => give(finish)
  const pattern = current?.pattern ?? 'plain'
  useEffect(() => {
    const input = colour.current
    if (!input) return
    const change = () => chosen.current({ name: `${PATTERNS[pattern]} ${input.value}`, pattern, colour: input.value })
    input.addEventListener('change', change)
    return () => input.removeEventListener('change', change)
  }, [pattern, current?.colour])

  return (
    <section>
      <h3>Finition de façade</h3>
      <Choice<Reach>
        label="Où l'appliquer" value={reach} onChange={setReach}
        options={[{ value: 'wall', name: 'Ce mur' }, { value: 'storey', name: 'Étage' }, ...(side ? [{ value: 'side' as const, name: side.name }] : []), { value: 'all', name: 'Tout' }]}
      />
      <ul className="swatches">
        {OUTDOORS.map((finish) => (
          <li key={finish.id}>
            <button type="button" aria-pressed={current?.pattern === finish.pattern && current.colour === finish.colour} onClick={() => give(finish)}>
              <Swatch finish={finish} />
              <span>{finish.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <label className="field"><span>Autre couleur{current ? `, en ${PATTERNS[pattern].toLowerCase()}` : ''}</span><input ref={colour} key={current?.colour} type="color" defaultValue={current?.colour ?? '#ffffff'} /></label>
      {refusal}
    </section>
  )
}
