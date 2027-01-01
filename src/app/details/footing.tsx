import { useState } from 'react'
import { squareMetres } from '../../core/french'
import { flatten } from '../../core/path'
import type { Footing, Path, Point } from '../../core/types'
import { common, setAll } from '../panels/common'
import { Fold } from '../parts/fold'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { Switch } from '../parts/switch'
import type { Detail } from './detail'
import { Extras } from './extras'
import { addHole, holeProblem, netArea, placeOf, rectangleIn, removeHole, type Rectangle } from './holes'
import { Across, figureText, Upwards } from './marks'
import { RemoveOne } from './removal'
import { frameOf, SKETCH, type Frame } from './sketch'
import { FOOTING_TILES } from './tiles'
import './details.css'

const HEIGHT = 190
/** The dashes of an edge that was not seen whole go on past it as far as this, in the units of the picture. */
const PAST = 9

/** A footing in plan, its holes, and whether one knows where it ends. */
export function FootingDetails({ project, elements: footings, run }: Detail<Footing>) {
  const [form, setForm] = useState<Partial<Rectangle> | null>(null)
  const { tell, refusal } = useRefusal()
  const [footing] = footings
  const isOne = footings.length === 1
  const { holes = [] } = footing
  const isPartial = common(footings, ({ extent }) => extent === 'unknown')?.value ?? null
  const mark = (isOn: boolean) => run(isOn ? 'Contour à compléter' : 'Contour complet', setAll('elements', footings, ['extent'], isOn ? 'unknown' : null))
  const isSimple = holes.length === 0 && !isPartial && !form
  return (
    <section>
      {isOne && !isSimple && <FootingPicture footing={footing} draft={isWhole(form) ? rectangleIn(footing.outline, form) : null} />}
      {isOne && holes.length > 0 && (
        <Fold label="Vides" summary={holes.length}>
          {holes.map((hole, i) => {
            const { minX, minY, maxX, maxY } = placeOf(hole)
            return (
              <div key={i} className="with-removal field">
                <span>Vide {i + 1} <small>{figureText(maxX - minX)} × {figureText(maxY - minY)} m</small></span>
                <RemoveOne label={`Enlever le vide ${i + 1}`} onRemove={() => run('Vide de la fondation enlevé', removeHole(footing, i))} />
              </div>
            )
          })}
          <p className="note is-quiet">Surface sans les vides : {squareMetres(netArea(footing))}</p>
        </Fold>
      )}
      {isOne && form && <HoleForm form={form} onChange={setForm} onCancel={() => setForm(null)} onAdd={(rectangle) => {
        const reason = holeProblem(footing, rectangle) ?? run('Vide dans la fondation', addHole(footing, rectangleIn(footing.outline, rectangle)))
        if (!reason) setForm(null)
        return reason
      }} />}
      {isPartial !== false && <Switch label="Contour vu en partie seulement" isOn={isPartial} onChange={(isOn) => tell(mark(isOn))} />}
      {isPartial && <p className="note is-quiet">Jusqu'où elle va reste une question. Complétez son contour sur le plan, puis éteignez ce réglage.</p>}
      {refusal}
      <Extras extras={[
        ...(isOne && !form ? [{ name: holes.length > 0 ? 'Autre vide' : 'Vide', picture: FOOTING_TILES.hole, onAdd: () => setForm({}) }] : []),
        ...(isPartial === false ? [{ name: 'Contour vu en partie', picture: FOOTING_TILES.partial, onAdd: () => mark(true) }] : []),
      ]} />
    </section>
  )
}

const isWhole = (form: Partial<Rectangle> | null): form is Rectangle =>
  form !== null && [form.left, form.low, form.width, form.depth].every((one) => one !== undefined)

const FIELDS: ReadonlyArray<[keyof Rectangle, string]> = [
  ['width', 'Largeur, de gauche à droite'], ['depth', 'Profondeur, de bas en haut'], ['left', 'Depuis le bord gauche'], ['low', 'Depuis le bord du bas'],
]

interface HoleFormProps {
  form: Partial<Rectangle>
  onChange(form: Partial<Rectangle>): void
  onCancel(): void
  onAdd(rectangle: Rectangle): string | null
}

/** A rectangular hole by its figures, as the plan shows it. */
function HoleForm({ form, onChange, onCancel, onAdd }: HoleFormProps) {
  const { tell, refusal } = useRefusal()
  return (
    <Fold label="Nouveau vide rectangulaire" isOpen>
      {FIELDS.map(([field, label]) => (
        <NumberField key={field} label={label} value={form[field] ?? null} unit="m" isPlain onChange={(value) => { onChange({ ...form, [field]: value }); return null }} />
      ))}
      {refusal}
      <div className="button-pair is-folded">
        <button type="button" className="button" onClick={onCancel}>Annuler</button>
        <button type="button" className="button is-main" disabled={!isWhole(form)} onClick={() => isWhole(form) && tell(onAdd(form))}>Ajouter</button>
      </div>
    </Fold>
  )
}

function FootingPicture({ footing: { outline, holes = [], extent }, draft }: { footing: Footing; draft: Path | null }) {
  const { minX, maxX, minY, maxY } = placeOf(outline)
  const frame = frameOf({ left: minX, right: maxX, low: minY, high: maxY }, { width: SKETCH.width, height: HEIGHT, side: 54, above: 14, below: 36 })
  const { x, y } = frame
  const isPartial = extent === 'unknown'
  const drawn = (path: Path) => lineOf(flatten(path, true), frame)
  return (
    <svg className="sketch" viewBox={`0 0 ${SKETCH.width} ${HEIGHT}`} role="img" aria-label="La fondation en plan">
      <path className={`sketch-footing${isPartial ? ' is-open' : ''}`} d={[outline, ...holes].map(drawn).join('')} />
      {isPartial && flatten(outline, true).map(([px, py], i, all) => {
        const [qx, qy] = all[(i + 1) % all.length]!
        const long = Math.hypot(qx - px, qy - py)
        const [ux, uy] = [((qx - px) / long) * PAST, ((qy - py) / long) * PAST]
        return <path key={i} className="sketch-beyond" d={`M${x(px) - ux} ${y(py) + uy}L${x(qx) + ux} ${y(qy) - uy}`} />
      })}
      {draft && <path className="sketch-new" d={drawn(draft)} />}
      <Across from={x(minX)} to={x(maxX)} at={y(minY) + 26} text={isPartial ? '?' : figureText(maxX - minX)} isOpen={isPartial} />
      <Upwards from={y(minY)} to={y(maxY)} at={x(minX) - 16} text={isPartial ? '?' : figureText(maxY - minY)} isOpen={isPartial} side="left" />
    </svg>
  )
}

const lineOf = (points: readonly Point[], { x, y }: Frame) => `M${points.map(([px, py]) => `${x(px)} ${y(py)}`).join('L')}Z`
