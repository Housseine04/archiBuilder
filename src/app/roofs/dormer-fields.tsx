import type { Field, Roof, RoofDormer } from '../../core/types'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { Switch } from '../parts/switch'
import { Icon } from '../parts/icons'
import { UNKNOWN, withAt } from './changes'
import { FinishField } from './finish-field'
import { DormerRoofPicture, FrontPicture, FRONTS } from './opening-pictures'
import { DORMER_ROOFS, dormerRoofOf, slopesFor } from './openings'
import { ValueField } from './value-field'
import { useRoof } from './work'

interface DormerFieldsProps {
  own: RoofDormer
  /** The place of one of its values in the roof. */
  at(...field: Field): Field
  /** Why the roof cannot be like that, before it is. */
  check(next: Roof): string | null
}

/** What a dormer has more than a roof window: walls, its own roof, and a window in its front. */
export function DormerFields({ own, at, check }: DormerFieldsProps) {
  const { roof, change } = useRoof()
  const { tell, refusal } = useRefusal()
  const keep = (label: string, next: Roof) => tell(check(next) ?? change(label, next))
  const kind = dormerRoofOf(own)
  return (
    <>
      <FrontPicture dormer={own} shows="walls" />
      <ValueField label={FRONTS.height} fields={[at('height')]} rule="size" check={check} />
      <ValueField label={FRONTS.walls} fields={[at('walls')]} rule="size" check={check} />
      <h4>Son toit</h4>
      <div className="roof-forms is-four" role="group" aria-label="Toit de la lucarne">
        {DORMER_ROOFS.map(({ value, name }) => (
          <button key={value} type="button" aria-pressed={value === kind} onClick={() => { if (value !== kind) keep(`Lucarne : ${name.toLowerCase()}`, withAt(roof, at('slopes'), slopesFor(value, own.slopes))) }}>
            <DormerRoofPicture kind={value} /><span>{name}</span>
          </button>
        ))}
      </div>
      {refusal}
      {own.slopes.front && <ValueField label="Pente avant" fields={[at('slopes', 'front')]} rule="slope" check={check} />}
      {own.slopes.sides && <ValueField label={own.slopes.front ? 'Pente des côtés' : 'Pente des deux pans'} fields={[at('slopes', 'sides')]} rule="slope" check={check} />}
      <ValueField label="Débord de la lucarne" fields={[at('overhang')]} rule="size" check={check} none={{ name: 'aucun', action: 'Sans débord' }} />
      <Switch
        label="Fenêtre en façade" isOn={own.window !== undefined}
        onChange={(isOn) => keep(isOn ? 'Fenêtre de la lucarne' : 'Lucarne sans fenêtre', withAt(roof, at('window'), isOn ? { position: UNKNOWN, sill: UNKNOWN, width: UNKNOWN, height: UNKNOWN } : undefined))}
      />
      {own.window && <FrontWindow own={own} window={own.window} at={(...field) => at('window', ...field)} />}
    </>
  )
}

function FrontWindow({ own, window, at }: { own: RoofDormer; window: NonNullable<RoofDormer['window']>; at(...field: Field): Field }) {
  const { roof, change } = useRoof()
  const { panels, mullions = [] } = window
  return (
    <>
      <FrontPicture dormer={own} shows="window" />
      <ValueField label={FRONTS.position} fields={[at('position')]} rule="distance" />
      <ValueField label={FRONTS.sill} fields={[at('sill')]} rule="distance" />
      <ValueField label={FRONTS.opening} fields={[at('width')]} rule="size" />
      <ValueField label={FRONTS.tall} fields={[at('height')]} rule="size" />
      {mullions.length === 0 && (
        <NumberField
          label="Vantaux égaux" value={panels ?? null} unit="count" isPlain={panels === undefined}
          onChange={(next) => change(`Vantaux : ${next}`, withAt(roof, at('panels'), next))}
          onClear={() => change('Vantaux : à préciser', withAt(roof, at('panels'), undefined))}
        />
      )}
      <Bars window={window} at={at} of="mullions" />
      <Bars window={window} at={at} of="transoms" />
      <FinishField label="Finition de la fenêtre" none="Sans finition" id={window.finish} onChange={(id, name) => change(`Fenêtre de la lucarne : ${name}`, withAt(roof, at('finish'), id))} />
    </>
  )
}

const BARS = {
  mullions: { one: 'Montant', from: 'depuis la gauche', add: 'Placer un montant' },
  transoms: { one: 'Traverse', from: 'depuis le bas', add: 'Placer une traverse' },
} as const

/** The uprights or the bars across a window, each at its place. */
function Bars({ window, at, of }: { window: NonNullable<RoofDormer['window']>; at(...field: Field): Field; of: keyof typeof BARS }) {
  const { roof, change } = useRoof()
  const { tell, refusal } = useRefusal()
  const { one, from, add } = BARS[of]
  const bars = window[of] ?? []
  const keep = (label: string, next: typeof bars) => {
    // Uprights that are placed take the place of equal panels.
    const { panels: _panels, ...own } = window
    const { [of]: _bars, ...others } = of === 'mullions' ? own : window
    tell(change(label, withAt(roof, at(), next.length === 0 ? others : { ...others, [of]: next })))
  }
  return (
    <>
      {bars.map((_, i) => (
        <div key={i} className="roof-bar">
          <ValueField label={`${one} ${i + 1}, ${from}`} fields={[at(of, i)]} rule="size" />
          <button type="button" className="icon-button" aria-label={`Supprimer : ${one.toLowerCase()} ${i + 1}`} onClick={() => keep(`${one} supprimé${of === 'transoms' ? 'e' : ''}`, bars.filter((_, k) => k !== i))}><Icon name="remove" /></button>
        </div>
      ))}
      <button type="button" className="link" onClick={() => keep(add, [...bars, UNKNOWN])}>{add}</button>
      {refusal}
    </>
  )
}
