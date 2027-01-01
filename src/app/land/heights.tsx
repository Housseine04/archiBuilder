import type { Height, Id, Project, Question } from '../../core/types'
import { find, known, resolve } from '../../core/values'
import { figureOfHeight, heightAt } from '../../edit/land/figures'
import { levelText } from '../number'
import { NumberField } from '../parts/number-field'
import { SelectField } from '../parts/select-field'
import { Asked } from './asked'
import type { Run } from './run'

interface HeightFieldsProps {
  project: Project
  label: string
  height: Height
  /** The question about it. */
  question: Id
  questions: readonly Question[]
  run: Run
  onChange(height: Height): string | null
}

/** How high the bottom of a dig is, against level 0,00. It follows a level of the building, and keeps its distance from it. */
export function HeightFields({ project, label, height, question, questions, run, onChange }: HeightFieldsProps) {
  const levels = Object.values(project.levels).sort((a, b) => (known(b.elevation) ?? Infinity) - (known(a.elevation) ?? Infinity))
  const level = find(project.levels, height.level)
  const isLevelKnown = known(level?.elevation) !== undefined
  const value = figureOfHeight(project, height) ?? null
  /** With another level, the dig stays where it is as long as its height is known. */
  const follow = (to: Id) => {
    const next = known(find(project.levels, to)?.elevation)
    const offset = height.offset && resolve(project, height.offset)
    return onChange(offset === undefined || next === undefined || value === null || !isLevelKnown ? { ...height, level: to } : heightAt(project, { level: to }, value))
  }
  return (
    <div className="land-height">
      <NumberField
        label={label} note={isLevelKnown ? 'Par rapport au niveau 0,00' : `Par rapport au niveau ${level?.name ?? ''}`} value={value} unit="m" isPlain={value === null} isSigned
        onChange={(next) => onChange(heightAt(project, height, next))} onClear={() => onChange(heightAt(project, height, null))}
      />
      <Asked id={question} questions={questions} run={run} text={isLevelKnown ? 'À quelle hauteur, en mètres par rapport au niveau 0,00 ?' : undefined} />
      <SelectField
        label="Suit le niveau" value={height.level}
        options={levels.map(({ id, name, elevation }) => ({ value: id, name: `${name} (${known(elevation) === undefined ? '?' : levelText(known(elevation)!)})` }))}
        onChange={follow}
      />
      {height.offset && level && <button type="button" className="link" onClick={() => onChange({ level: height.level })}>{`Exactement au niveau ${level.name}`}</button>}
    </div>
  )
}
