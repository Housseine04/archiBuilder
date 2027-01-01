import { useMemo, useState } from 'react'
import { zeroOf } from '../../core/ground'
import type { Id, Project, Question } from '../../core/types'
import { known } from '../../core/values'
import { landOf } from '../../draw/land'
import { PLOT, type LandPart } from '../../edit/land'
import { giveGroundLevel, giveZero, partName, partsOf } from '../../edit/land/parts'
import { levelText, typeset } from '../number'
import { Choice } from '../parts/choice'
import { NumberField } from '../parts/number-field'
import { Asked } from './asked'
import { LandSign } from './icons'
import { PartFields, summaryOf } from './part'
import { profileOf, type Way } from './profile'
import type { Run } from './run'
import { LandSection } from './section'
import './land.css'

interface LandPanelProps {
  project: Project
  /** All the questions of the project: the panel takes those of the land. */
  questions: readonly Question[]
  run: Run
  selected: Id | null
  onSelect(id: Id | null): void
  /** Which way the small section is cut, or null for the one that shows the most. */
  way: Way | null
  onWay(way: Way): void
  /** Opens the plan on which the land is drawn. Absent beside that plan. */
  onDraw?: (() => void) | undefined
}

const WAYS: ReadonlyArray<{ value: Way; name: string }> = [{ value: 'long', name: 'En longueur' }, { value: 'short', name: 'En largeur' }]

/** The ground outside. One height is enough for a simple building. The land itself comes after, when the architect wants more. */
export function LandPanel({ project, questions, run, selected, onSelect, way, onWay, onDraw }: LandPanelProps) {
  const { ground } = project.settings
  const profile = useMemo(() => profileOf(project, way, selected), [project, way, selected])
  const problems = useProblems(project, questions)
  const parts = partsOf(project)
  return (
    <div className="land">
      {profile && <LandSection profile={profile} />}
      {profile && ground && <Choice label="Sens de la coupe" options={WAYS} value={profile.way} onChange={onWay} />}
      <GroundLevel project={project} questions={questions} run={run} />
      {problems.map((problem) => <p key={problem} className="incomplete">{typeset(problem)}</p>)}
      {!ground && onDraw && (
        <div className="land-more">
          <p className="note is-quiet">{typeset("Le sol n'est pas plat, ou quelque chose y est creusé : cour anglaise, rampe ?")}</p>
          <button type="button" className="button" onClick={onDraw}>Dessiner le terrain</button>
        </div>
      )}
      {ground && (
        <>
          <h3>Terrain</h3>
          {onDraw && <button type="button" className="button land-draw" onClick={onDraw}>Dessiner sur le plan</button>}
          <Parts project={project} parts={parts} questions={questions} run={run} selected={selected} onSelect={onSelect} />
          <Zero project={project} questions={questions} run={run} />
        </>
      )}
    </div>
  )
}

/** What the core says of the land that is not a question: these are asked beside their own field. */
function useProblems(project: Project, questions: readonly Question[]): string[] {
  return useMemo(() => {
    const asked = new Set(questions.map(({ text }) => text))
    return landOf(project).notes.filter((note) => !asked.has(note) && !note.endsWith('?'))
  }, [project, questions])
}

interface FieldProps {
  project: Project
  questions: readonly Question[]
  run: Run
}

/** The one field that a simple building needs. */
function GroundLevel({ project, questions, run }: FieldProps) {
  const { ground, groundLevel } = project.settings
  const value = known(groundLevel) ?? null
  const isReplaced = (ground?.marks.length ?? 0) > 0
  if (isReplaced && value === null) return null
  return (
    <>
      <NumberField
        label="Sol extérieur" note={isReplaced ? 'Ne compte plus : le terrain a ses propres hauteurs' : 'Par rapport au niveau 0,00'} value={value} unit="m" isPlain={value === null}
        onChange={(next) => run('Sol extérieur', giveGroundLevel(next))} onClear={() => run('Sol extérieur', giveGroundLevel(null))}
      />
      <Asked id="setting:groundLevel" questions={questions} run={run} />
      {value !== null && value !== 0 && !isReplaced && <p className="note is-quiet">{value < 0 ? `Le niveau 0,00 est ${written(-value)} au-dessus du sol.` : `Le niveau 0,00 est ${written(value)} sous le sol.`}</p>}
    </>
  )
}

const written = (height: number) => `${levelText(height).slice(1)}\u00a0m`

interface PartsProps extends FieldProps {
  parts: readonly LandPart[]
  selected: Id | null
  onSelect(id: Id | null): void
}

/** Every part of the land, and the values of the one that is chosen under its name. */
function Parts({ project, parts, questions, run, selected, onSelect }: PartsProps) {
  const [showsAll, setShowsAll] = useState(false)
  const isLong = parts.length > FEW && !showsAll
  const shown = isLong ? parts.filter(({ id }, i) => i < FEW || id === selected || isAsked(questions, id)) : parts
  return (
    <>
      <ul className="land-parts">
        {shown.map((part) => (
          <li key={part.id} className={part.id === selected ? 'is-open' : ''}>
            <button type="button" aria-expanded={part.id === selected} onClick={() => onSelect(part.id === selected ? null : part.id)}>
              <LandSign name={part.kind} />
              <span>{partName(part)}</span>
              <span className="figure">{summaryOf(project, part)}{isAsked(questions, part.id) && <b aria-label="à compléter">?</b>}</span>
            </button>
            {part.id === selected && <PartFields project={project} part={part} questions={questions} run={run} />}
          </li>
        ))}
      </ul>
      {isLong && shown.length < parts.length && <button type="button" className="link" onClick={() => setShowsAll(true)}>{`Voir les ${parts.length} parties`}</button>}
    </>
  )
}

/** A longer list shows its first parts, and those that are still asked. */
const FEW = 12

const isAsked = (questions: readonly Question[], id: Id) => id !== PLOT && questions.some((question) => question.id.startsWith(`ground:${id}:`))

/** Level 0,00 above the sea, as soon as a height of the land is given from there. */
function Zero({ project, questions, run }: FieldProps) {
  const isNeeded = project.settings.ground?.marks.some((mark) => mark.height.above === 'sea' || (mark.kind === 'line' && mark.end?.above === 'sea'))
  if (!isNeeded) return null
  const value = known(zeroOf(project.settings)) ?? null
  return (
    <>
      <h3>Niveau 0,00 du projet</h3>
      <NumberField
        label="Altitude" note="Au-dessus de la mer" value={value} unit="m" isPlain={value === null}
        onChange={(next) => run('Altitude du niveau 0,00', giveZero(project, next))} onClear={() => run('Altitude du niveau 0,00', giveZero(project, null))}
      />
      <Asked id="ground:zero" questions={questions} run={run} />
    </>
  )
}
