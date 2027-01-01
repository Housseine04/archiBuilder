import { useMemo } from 'react'
import { metres, squareMetres } from '../../core/french'
import type { Command, Project } from '../../core/types'
import { known } from '../../core/values'
import type { RoomShape } from '../../plan'
import { written } from '../number'
import { Choice } from '../parts/choice'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { given } from '../sharing'
import { areaAfter, stepIn } from './area-effect'
import type { Run } from './detail'
import './details.css'

interface ChoicesProps {
  project: Project
  run: Run
}

const withStairs = (isCounted: boolean): Command[] => [{ do: 'settings', field: ['stairsInRooms'], to: isCounted }]
const countStairs = (run: Run, isCounted: boolean) => run(isCounted ? 'Escaliers comptés dans les surfaces' : 'Escaliers retirés des surfaces', withStairs(isCounted))
const giveStep = (run: Run, value: number) => run(`Différence entre deux pièces : ${written(value, 'm')} m`, [{ do: 'settings', field: ['roomStep'], to: given(value) }])

/** What the area of a room waits for, asked where that area is read, and only then. */
export function AreaChoices({ project, run, room }: ChoicesProps & { room: RoomShape }) {
  return (
    <>
      {room.undecided?.includes('stairsInRooms') && <StairsChoice project={project} run={run} room={room} />}
      {room.undecided?.includes('roomStep') && <StepChoice project={project} run={run} room={room} />}
    </>
  )
}

function StairsChoice({ project, run, room: { id } }: ChoicesProps & { room: RoomShape }) {
  const { tell, refusal } = useRefusal()
  const areas = useMemo(() => [true, false].map((isCounted) => areaAfter(project, id, withStairs(isCounted))), [project, id])
  return (
    <section className="asked">
      <p className="incomplete">La place d'un escalier compte-t-elle dans la surface de la pièce ?</p>
      <div className="role-tiles is-pair" role="group" aria-label="Place des escaliers">
        {[true, false].map((isCounted, i) => (
          <button key={String(isCounted)} type="button" onClick={() => tell(countStairs(run, isCounted))}>
            <svg viewBox="0 0 96 60" aria-hidden="true">
              <path className="is-counted" d={isCounted ? 'M6 6h84v48H6z' : 'M6 6h84v48H62V24H34v30H6z'} />
              <path d="M6 6h84v48H6zM34 54V24h28v30M34 30h28M34 36h28M34 42h28M34 48h28" />
            </svg>
            <span>{isCounted ? 'Oui, elle compte' : 'Non, elle est retirée'}{areas[i] !== null && <small>{squareMetres(areas[i]!)}</small>}</span>
          </button>
        ))}
      </div>
      {refusal}
      <p className="note is-quiet">Cette réponse vaut pour tout le projet.</p>
    </section>
  )
}

function StepChoice({ project, run, room }: ChoicesProps & { room: RoomShape }) {
  const step = useMemo(() => stepIn(project, room), [project, room])
  return (
    <section className="asked">
      <p className="incomplete">À partir de quelle différence de hauteur deux sols voisins sont-ils deux pièces ?</p>
      <svg className="sketch" viewBox="0 0 340 96" role="img" aria-label="Deux sols voisins à des hauteurs différentes">
        <path className="sketch-steps" d="M20 74h150V44h150v34H20z" />
        <path className="sketch-tread" d="M20 74h150V44h150" />
        <path className="sketch-slope" d="M170 10v30" />
        <g className="dimension"><path d="M186 44v30M182.5 47.5l7-7M182.5 77.5l7-7" /></g>
        {step !== undefined && <text className="sketch-figure is-after" x={196} y={66}>{written(step, 'm')}</text>}
      </svg>
      {step !== undefined && <p className="note is-quiet">Ici, les deux sols sont à {metres(step)} l'un de l'autre. Une réponse de {metres(step)} ou moins en fait deux pièces, une plus grande une seule.</p>}
      <NumberField label="Deux pièces à partir de" value={null} unit="m" isPlain onChange={(value) => giveStep(run, value)} />
      <p className="note is-quiet">Cette réponse vaut pour tout le projet.</p>
    </section>
  )
}

/** The same two rules among the settings of a project, to be changed later. */
export function AreaRules({ project, run }: ChoicesProps) {
  const { tell, refusal } = useRefusal()
  const { stairsInRooms, roomStep } = project.settings
  const step = known(roomStep) ?? null
  return (
    <>
      <h4>Place des escaliers dans les surfaces</h4>
      <Choice
        label="Place des escaliers dans les surfaces" value={stairsInRooms === undefined ? null : stairsInRooms ? 'in' : 'out'}
        options={[{ value: 'in', name: 'Elle compte' }, { value: 'out', name: 'Elle est retirée' }]} onChange={(next) => tell(countStairs(run, next === 'in'))}
      />
      {refusal}
      <NumberField
        label="Deux pièces à partir d'une différence de sol de" value={step} unit="m" isPlain={step === null} onChange={(value) => giveStep(run, value)}
        onClear={() => run('Différence entre deux pièces : à préciser', [{ do: 'settings', field: ['roomStep'], to: { status: 'unknown' } }])}
      />
    </>
  )
}
