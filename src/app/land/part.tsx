import { useEffect, useRef } from 'react'
import { decimal } from '../../core/french'
import type { Dig, LandHeight, LandMark, Project, Question } from '../../core/types'
import { heightOf, known, resolve } from '../../core/values'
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

function MarkFields({ mark, questions, run, onChange }: FieldsProps<LandMark> & { mark: LandMark }) {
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
  const measured = (above: LandHeight['above']) => onChange({ ...mark, height: { ...mark.height, above }, ...(end && { end: { ...end, above } }) } as LandMark)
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
      <div className="land-from"><Choice label="Hauteurs mesurées" options={FROM} value={mark.height.above} onChange={measured} /></div>
    </>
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

