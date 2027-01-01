import { isObject } from '../../core/check'
import type { Command, Project, Settings } from '../../core/types'
import { known } from '../../core/values'
import { DOUBT, read, tooLarge, typeset } from '../number'
import { Choice } from '../parts/choice'
import { Dial } from '../parts/dial'
import { NumberField } from '../parts/number-field'
import { given } from '../sharing'

/** What everything shows that is not decided yet. */
export const LATER = 'Plus tard'

/** What the architect decides once for a project. Null and empty mean « plus tard »: nothing is filled in for him. */
export interface SettingsDraft {
  sheetFormat: Settings['sheetFormat']
  scales: Settings['scales']
  planCut: number | null
  areaRule: Settings['areaRule']
  block: { project: string; client: string; author: string }
  north: number | null
  place: { latitude: string; longitude: string; name: string }
}

export const draftOf = ({ sheetFormat, scales, planCut, areaRule, titleBlock, north, location }: Settings): SettingsDraft => ({
  sheetFormat, scales, planCut, areaRule,
  block: titleBlock ?? { project: '', client: '', author: '' },
  north: known(north) ?? null,
  place: placeOf(location),
})

const placeOf = (location: Settings['location']): SettingsDraft['place'] =>
  ({ latitude: location ? degrees(location.latitude) : '', longitude: location ? degrees(location.longitude) : '', name: location?.name ?? '' })

/** A tenth of a metre: a map gives more figures than anybody reads. */
const degrees = (value: number) => String(Math.round(value * 1e6) / 1e6).replace('.', ',')

/** What was changed in the form since it opened, and what the project says now everywhere else: another tab can change it meanwhile. */
export function merged<T>(opened: T, mine: T, now: T): T {
  if (!isObject(opened) || !isObject(mine) || !isObject(now)) return mine === opened ? now : mine
  return Object.fromEntries(Object.keys(mine).map((field) => [field, merged<unknown>(opened[field], mine[field], now[field])])) as T
}

/** The settings as the project keeps them, or the reason in French why they are refused. */
export function settingsOf(draft: SettingsDraft, before: Pick<Settings, 'north' | 'location'>): Omit<Settings, 'tolerance'> | string {
  const { block, place, north, ...drawing } = draft
  // The fields show fewer figures than a map gives.
  const location = JSON.stringify(place) === JSON.stringify(placeOf(before.location)) ? before.location : locationOf(place)
  if (typeof location === 'string') return location
  const isSame = known(before.north) === (north ?? undefined)
  return {
    ...drawing, location,
    titleBlock: Object.values(block).some((text) => text.trim()) ? { project: block.project.trim(), client: block.client.trim(), author: block.author.trim() } : null,
    // A direction read on a sheet keeps its origin as long as it is not changed.
    north: isSame ? before.north : north === null ? { status: 'unknown' } : given(north),
  }
}

function locationOf({ latitude, longitude, name }: SettingsDraft['place']): Settings['location'] | string {
  if (!latitude.trim() && !longitude.trim()) return null
  const [north, east] = [read(latitude), read(longitude)]
  if (north === null || east === null) return 'Le lieu demande une latitude et une longitude, par exemple 48,8534 et 2,3488.'
  if (Math.abs(north) > 90 || Math.abs(east) > 180) return 'La latitude va de −90 à 90 et la longitude de −180 à 180.'
  return { latitude: north, longitude: east, ...(name.trim() && { name: name.trim() }) }
}

/** One command for each setting that changed. */
export const changesOf = (before: Settings, after: Omit<Settings, 'tolerance'>): Command[] =>
  (Object.keys(after) as Array<keyof typeof after>).flatMap((field) => (JSON.stringify(before[field]) === JSON.stringify(after[field]) ? [] : [{ do: 'settings', field: [field], to: after[field] }]))

/** In a form, Enter keeps what was typed in a field. Only the button sends everything. */
export function keepEnter(event: React.KeyboardEvent) {
  if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault()
}

interface FieldsProps {
  value: SettingsDraft
  onChange(change: Partial<SettingsDraft>): void
}

const FORMATS = (['A4', 'A3', 'A2', 'A1', 'A0'] as const).map((value) => ({ value, name: value }))
const SCALES = [20, 50, 100, 200, 250, 500]
const KINDS = [['plan', 'Plans'], ['section', 'Coupes'], ['elevation', 'Façades']] as const
const BLOCK = [['project', 'Projet'], ['client', 'Client'], ['author', 'Auteur']] as const
export const AREA_RULES = [{ value: 'finished-faces', name: 'Aux faces finies' }, { value: 'structure-faces', name: 'Au gros œuvre' }] as const
const PLACE = [['latitude', 'Latitude'], ['longitude', 'Longitude'], ['name', 'Nom du lieu']] as const

function LaterChoice<T extends string>({ label, options, value, onChange }: { label: string; options: ReadonlyArray<{ value: T; name: string }>; value: T | null; onChange(value: T | null): void }) {
  return <Choice<T | 'later'> label={label} options={[{ value: 'later', name: LATER }, ...options]} value={value ?? 'later'} onChange={(next) => onChange(next === 'later' ? null : next)} />
}

/** Format, scales, height of the cut and title block of every sheet. */
export function SheetFields({ value, onChange }: FieldsProps) {
  const { sheetFormat, scales, planCut, block } = value
  return (
    <>
      <h3>Format</h3>
      <LaterChoice label="Format des feuilles" options={FORMATS} value={sheetFormat} onChange={(format) => onChange({ sheetFormat: format })} />
      <h3>Échelles</h3>
      {KINDS.map(([kind, name]) => {
        const scale = scales[kind]
        return (
          <label key={kind} className="field">
            <span>{name}</span>
            <select aria-label={`Échelle des ${name.toLowerCase()}`} value={scale ?? ''} onChange={(event) => onChange({ scales: { ...scales, [kind]: Number(event.target.value) || null } })}>
              <option value="">{LATER}</option>
              {[...new Set([...SCALES, ...(scale === null ? [] : [scale])])].sort((a, b) => a - b).map((one) => <option key={one} value={one}>1:{one}</option>)}
            </select>
          </label>
        )
      })}
      <NumberField label="Hauteur de coupe des plans" note="Au-dessus du sol de l'étage" value={planCut} unit="m" doubtful={DOUBT.size} isPlain empty={LATER} onClear={() => (onChange({ planCut: null }), null)} onChange={(next) => (next > 0 ? (onChange({ planCut: next }), null) : 'Il faut une valeur supérieure à zéro.')} />
      <h3>Cartouche</h3>
      {BLOCK.map(([name, label]) => (
        <label key={name} className="field"><span>{label}</span><input type="text" autoComplete="off" value={block[name]} onChange={(event) => onChange({ block: { ...block, [name]: event.target.value } })} /></label>
      ))}
    </>
  )
}

export function AreaField({ value, onChange }: FieldsProps) {
  return (
    <>
      <h3>Surfaces des pièces, mesurées</h3>
      <LaterChoice label="Où les surfaces sont mesurées" options={AREA_RULES} value={value.areaRule} onChange={(areaRule) => onChange({ areaRule })} />
    </>
  )
}

export function NorthField({ value: { north }, onChange, project }: FieldsProps & { project?: Project }) {
  return (
    <>
      <h3>Nord</h3>
      <div className="north">
        <Dial label="Direction du nord" look="north" value={north} project={project} onChange={(next) => onChange({ north: next })} />
        <NumberField
          label="Angle du nord" note="90° : en haut du plan" value={north} unit="deg" isPlain empty={LATER}
          onClear={() => (onChange({ north: null }), null)} onChange={(next) => tooLarge(next, 'deg') ?? (onChange({ north: next }), null)}
        />
      </div>
      <p className="note is-quiet">Touchez le cercle du côté du nord.</p>
    </>
  )
}

/** Maps give both figures together: « 48.8534, 2.3488 », or « 48,8534 2,3488 ». */
export function pairOf(text: string): [string, string] | null {
  const [latitude, longitude, ...others] = text.trim().split(text.includes('.') ? /\s*[,;\s]\s*/ : /\s*;\s*|\s+/)
  return latitude && longitude && others.length === 0 && read(latitude) !== null && read(longitude) !== null ? [latitude, longitude] : null
}

/** With surroundings, the place is theirs: the two can never differ. */
export function MapPlace({ location }: Pick<Settings, 'location'>) {
  const { latitude, longitude, name } = placeOf(location)
  return (
    <>
      <h3>Lieu</h3>
      <p className="note">{name || `${latitude} ; ${longitude}`}</p>
      <p className="note is-quiet">{typeset('Il se change dans « Alentours ».')}</p>
    </>
  )
}

/** Typed as coordinates, so that no address leaves the device. */
export function PlaceFields({ value: { place }, onChange }: FieldsProps) {
  function type(name: keyof SettingsDraft['place'], text: string) {
    const pair = name === 'latitude' ? pairOf(text) : null
    onChange({ place: { ...place, ...(pair ? { latitude: pair[0], longitude: pair[1] } : { [name]: text }) } })
  }
  return (
    <>
      <h3>Lieu</h3>
      {PLACE.map(([name, label]) => (
        <label key={name} className="field"><span>{label}</span><input type="text" autoComplete="off" value={place[name]} onChange={(event) => type(name, event.target.value)} /></label>
      ))}
    </>
  )
}
