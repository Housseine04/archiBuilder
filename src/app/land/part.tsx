import { Fragment, useEffect, useRef, useState } from 'react'
import { decimal, metres } from '../../core/french'
import { zeroOf } from '../../core/ground'
import type { Dig, LandHeight, LandMark, Project, Question } from '../../core/types'
import { heightOf, known, resolve } from '../../core/values'
import { countedFrom } from '../../edit/land/figures'
import { isDig, keepPart, removePart, thePart, valueOf } from '../../edit/land/parts'
import type { LandPart } from '../../edit/land'
import { pathLength } from '../../plan'
import { levelText, typeset } from '../number'
import { Choice } from '../parts/choice'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { Switch } from '../parts/switch'
import { TextField } from '../parts/text-field'
import { Asked } from './asked'
import { HeightFields } from './heights'
import type { Run } from './run'
import { RampSide, WellSides } from './sides'

interface PartFieldsProps {
  project: Project
  part: LandPart
  questions: readonly Question[]
  run: Run
}

const FROM: ReadonlyArray<{ value: LandHeight['above']; name: string }> = [{ value: 'zero', name: 'Depuis le niveau 0,00' }, { value: 'sea', name: 'Depuis la mer' }]

/** The values of one part of the land. */
export function PartFields({ project, part, questions, run }: PartFieldsProps) {
  const { tell, refusal } = useRefusal()
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // As much of it as there is room for, and its name in any case.
    for (const shown of [top.current, top.current?.previousElementSibling]) shown?.scrollIntoView({ block: 'nearest' })
  }, [part.id])
  const keep = (next: LandPart) => run(`Modifier ${thePart(part)}`, keepPart(project, next))
  const rest = { project, questions, run }
  const removing = part.kind === 'plot' ? 'Supprimer tout le terrain' : `Supprimer ${thePart(part)}`
  return (
    <div ref={top} className="land-part">
      {(part.kind === 'point' || part.kind === 'line' || part.kind === 'flat') && <MarkFields mark={part} onChange={keep} {...rest} />}
      {part.kind === 'well' && (
        <>
          <HeightFields label="Hauteur du fond" height={part.bottom} question={`ground:${part.id}:bottom`} onChange={(bottom) => keep({ ...part, bottom })} {...rest} />
          <WellSides well={part} onChange={(sides) => keep({ ...part, sides })} {...rest} />
        </>
      )}
      {part.kind === 'ramp' && <RampFields ramp={part} onChange={keep} {...rest} />}
      {part.kind === 'plot'
        ? <p className="note is-quiet">{typeset('La limite se corrige sur le plan, angle par angle. Le terrain ne se dessine pas au-delà.')}</p>
        : <TextField label="Nom" value={part.name ?? ''} onChange={(name) => keep(named(part, name))} />}
      {refusal}
      <button type="button" className="link is-removing" onClick={() => tell(run(removing, removePart(project, part)))}>{removing}</button>
    </div>
  )
}

function named<T extends LandMark | Dig>(part: T, name: string): T {
  const { name: _, ...others } = part
  return (name === '' ? others : { ...part, name }) as T
}

interface FieldsProps<T> {
  project: Project
  questions: readonly Question[]
  run: Run
  onChange(part: T): string | null
}

function MarkFields({ project, mark, questions, run, onChange }: FieldsProps<LandMark> & { mark: LandMark }) {
  const end = mark.kind === 'line' ? mark.end : undefined
  const field = (label: string, name: 'height' | 'end', height: LandHeight) => {
    const value = known(height.value) ?? null
    const give = (next: number | null) => onChange({ ...mark, [name]: { ...height, value: valueOf(next) } } as LandMark)
    return (
      <>
        <NumberField label={label} value={value} unit="m" isPlain={value === null} isSigned onChange={give} onClear={() => give(null)} />
        <Asked id={`ground:${mark.id}:${name}`} questions={questions} run={run} />
      </>
    )
  }
  return (
    <>
      {field(end ? 'Hauteur au départ' : 'Hauteur', 'height', mark.height)}
      {end && field("Hauteur à l'autre bout", 'end', end)}
      {mark.kind === 'line' && (
        <Switch label="Une autre hauteur à l'autre bout" isOn={end !== undefined} onChange={(isOn) => {
          const { end: _, ...level } = mark
          onChange(isOn ? { ...level, end: { above: mark.height.above, value: { status: 'unknown' } } } : level)
        }} />
      )}
      <CountedFrom project={project} mark={mark} onChange={onChange} />
    </>
  )
}

const COUNTED: Record<LandHeight['above'], string> = { zero: 'depuis le niveau 0,00', sea: 'depuis la mer' }

interface Counting {
  says: string
  ways: Array<{ label: string; note: string; mark: LandMark }>
}

/**
 * What counting the heights of a mark from elsewhere does to the land, to be read before it is done. Null when there is nothing to choose:
 * no figure was given, or level 0,00 is at the height of the sea.
 */
export function countingFrom(project: Project, mark: LandMark, above: LandHeight['above']): Counting | null {
  const zero = known(zeroOf(project.settings))
  const kept = countedFrom(mark, above)
  if (summaryOf(project, mark) === '' || zero === 0) return null
  const keeping = (note: string) => ({ label: `Garder le chiffre : ${summaryOf(project, kept)} ${COUNTED[above]}`, note, mark: kept })
  if (zero === undefined) {
    return {
      says: "L'altitude du niveau 0,00 est inconnue : le chiffre ne peut pas être converti.",
      ways: [keeping(above === 'sea' ? WAITING : 'Le terrain suivra ce chiffre, compté depuis le niveau 0,00.')],
    }
  }
  const same = countedFrom(mark, above, zero)
  return {
    says: `L'altitude du niveau 0,00 est de ${metres(zero)}.`,
    ways: [
      { label: `Même hauteur : ${summaryOf(project, same)} ${COUNTED[above]}`, note: 'Le terrain reste où il est.', mark: same },
      keeping(`Le terrain ${(above === 'sea') === (zero > 0) ? 'descend' : 'monte'} de ${metres(Math.abs(zero))} à cet endroit.`),
    ],
  }
}

const WAITING = "Tant que l'altitude du niveau 0,00 manque, cette hauteur ne place pas le terrain. Elle se donne plus bas, sous « Niveau 0,00 du projet »."

/** From where the heights of a mark are counted. Another choice says what it does to the land before anything changes. */
function CountedFrom({ project, mark, onChange }: { project: Project; mark: LandMark; onChange(mark: LandMark): string | null }) {
  const [asked, ask] = useState<LandHeight['above'] | null>(null)
  const { tell, refusal } = useRefusal()
  const from = mark.height.above
  const counting = asked !== null && asked !== from ? countingFrom(project, mark, asked) : null
  const keep = (next: LandMark) => {
    ask(null)
    tell(onChange(next))
  }
  const isWaiting = from === 'sea' && known(zeroOf(project.settings)) === undefined && summaryOf(project, mark) !== ''
  return (
    <div className="land-from">
      <Choice label="Hauteurs mesurées" options={FROM} value={from} onChange={(above) => {
        tell(null)
        if (above === from || countingFrom(project, mark, above)) ask(above)
        else keep(countedFrom(mark, above))
      }} />
      {counting && (
        <div className="land-counting" role="group" aria-label={`Compter les hauteurs ${COUNTED[asked!]}`}>
          <p>{typeset(counting.says)}</p>
          {counting.ways.map((way) => (
            <Fragment key={way.label}>
              <button type="button" className="button" onClick={() => keep(way.mark)}>{typeset(way.label)}</button>
              <p className="note is-quiet">{typeset(way.note)}</p>
            </Fragment>
          ))}
          <button type="button" className="link" onClick={() => ask(null)}>Ne rien changer</button>
        </div>
      )}
      {refusal}
      {isWaiting && !counting && <p className="note is-quiet">{typeset(WAITING)}</p>}
    </div>
  )
}

function RampFields({ project, ramp, questions, run, onChange }: FieldsProps<Dig> & { ramp: Extract<Dig, { kind: 'ramp' }> }) {
  const width = resolve(project, ramp.width) ?? null
  const [from, to, length] = [heightOf(project, ramp.from), heightOf(project, ramp.to), pathLength(ramp.path)]
  const rest = { project, questions, run }
  return (
    <>
      <NumberField label="Largeur" value={width} unit="m" isPlain={width === null} onChange={(next) => onChange({ ...ramp, width: valueOf(next) })} onClear={() => onChange({ ...ramp, width: valueOf(null) })} />
      <Asked id={`ground:${ramp.id}:width`} questions={questions} run={run} />
      <HeightFields label="Hauteur au départ" height={ramp.from} question={`ground:${ramp.id}:from`} onChange={(next) => onChange({ ...ramp, from: next })} {...rest} />
      <HeightFields label="Hauteur à l'arrivée" height={ramp.to} question={`ground:${ramp.id}:to`} onChange={(next) => onChange({ ...ramp, to: next })} {...rest} />
      <p className="note is-quiet">{`Longueur : ${decimal(length)}\u00a0m${from === undefined || to === undefined ? '' : `. Pente : ${percent(Math.abs(to - from) / length)}\u202f%`}`}</p>
      <RampSide ramp={ramp} side="left" onChange={(left) => onChange({ ...ramp, left })} {...rest} />
      <RampSide ramp={ramp} side="right" onChange={(right) => onChange({ ...ramp, right })} {...rest} />
    </>
  )
}

const percent = (slope: number) => String(Math.round(slope * 1000) / 10).replace('.', ',')

/** What is written beside the name of a part in a list. */
export function summaryOf(project: Project, part: LandPart): string {
  if (part.kind === 'plot') return ''
  const above = isDig(part) ? 'zero' : part.height.above
  const heights = part.kind === 'well' ? [heightOf(project, part.bottom)]
    : part.kind === 'ramp' ? [heightOf(project, part.from), heightOf(project, part.to)]
      : [known(part.height.value), ...(part.kind === 'line' && part.end ? [known(part.end.value)] : [])]
  const texts = heights.map((height) => (height === undefined ? '…' : above === 'zero' ? levelText(height) : decimal(height)))
  return heights.every((height) => height === undefined) ? '' : `${texts.join(' → ')}${heights.at(-1) === undefined ? '' : '\u00a0m'}`
}

