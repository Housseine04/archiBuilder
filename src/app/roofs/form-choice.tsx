import { useMemo, useRef } from 'react'
import { buildRoof } from '../../roofs/build'
import type { RoofForm, SideForm } from '../../roofs/types'
import { useRefusal } from '../parts/refusal'
import { changesOf } from './changes'
import { builtFaces, slabFaces } from './faces'
import { formOf, FORMS, remembered, turned, withForm, type FormName, type Given } from './form'
import { treeOf } from './hidden'
import { PICTURE, viewOf } from './view'
import { Shapes } from './volume'
import { useRoof } from './work'

/** The form of the roof, chosen among small pictures. */
export function FormChoice() {
  const { roof, run, choose } = useRoof()
  const { tell, refusal } = useRefusal()
  const form = formOf(roof)
  const before = useRef<Given>({ slopes: {} })
  before.current = remembered(before.current, roof)
  const other = turned(roof)
  const canTurn = form !== 'flat' && form !== 'hips' && form !== 'mixed' && changesOf(roof, other).length > 0

  function take(next: FormName, name: string) {
    // The sides of a mixed roof are chosen one by one.
    if (next === 'mixed') choose(0)
    else if (next !== form) tell(run(`Forme du toit : ${name.toLowerCase()}`, changesOf(roof, withForm(roof, next, before.current))))
  }
  return (
    <section>
      <div className="roof-forms" role="group" aria-label="Forme du toit">
        {FORMS.map(({ value, name }) => {
          const isHere = value === 'mixed' || value === form || formOf(withForm(roof, value, before.current)) === value
          return <button key={value} type="button" aria-pressed={value === form} disabled={!isHere} onClick={() => take(value, name)}><FormPicture form={value} /><span>{name}</span></button>
        })}
      </div>
      {refusal}
      {canTurn && <button type="button" className="link" onClick={() => tell(run('Toit tourné', changesOf(roof, other)))}>{form === 'one' ? 'Mettre la pente sur le côté suivant' : 'Tourner le faîtage'}</button>}
    </section>
  )
}

/** The roof of the small pictures: nothing of it is ever given to a building. */
const SAMPLE = { length: 10, width: 6.4, slope: 42, steep: 68, above: 1.7, gable: 1.5, overhang: 0.35, depth: 0.25, azimuth: 304 }

type Side = Partial<SideForm>
const SIDES: Record<Exclude<FormName, 'flat'>, (sloped: Side, gable: Side) => Side[]> = {
  one: (sloped, gable) => [{ ...sloped, slope: SAMPLE.slope / 2 }, gable, gable, gable],
  two: (sloped, gable) => [sloped, gable, sloped, gable],
  hips: (sloped) => [sloped, sloped, sloped, sloped],
  'half-hips': (sloped) => [sloped, { ...sloped, gable: SAMPLE.gable }, sloped, { ...sloped, gable: SAMPLE.gable }],
  mansard: (sloped) => Array<Side>(4).fill({ ...sloped, slope: SAMPLE.steep, upper: { from: SAMPLE.above, slope: SAMPLE.slope / 2 } }),
  mixed: (sloped, gable) => [{ ...sloped, slope: SAMPLE.slope / 1.6 }, { ...sloped, gable: SAMPLE.gable / 2 }, { ...sloped, slope: SAMPLE.steep }, gable],
}

function sampleFaces(form: FormName) {
  const { length, width, slope, overhang, depth } = SAMPLE
  const ring = { points: [[0, 0], [length, 0], [length, width], [0, width]] as Array<[number, number]>, sides: [0, 1, 2, 3] }
  if (form === 'flat') return slabFaces([ring], 0, depth)
  const own = SIDES[form]({ slope }, { slope: null })
  const sides = new Map(own.map((side, i) => [i, { slope: null, gable: 0, upper: null, ...side, overhang }]))
  const roof: RoofForm = { rings: [ring], sides, top: 0, flatAbove: null, eaves: 'plumb', layers: [depth], windows: [], dormers: [] }
  const built = buildRoof(roof)
  return built.ok ? builtFaces(built.made) : []
}

function FormPicture({ form }: { form: FormName }) {
  const drawn = useMemo(() => {
    const faces = sampleFaces(form)
    return viewOf(treeOf(faces), faces, SAMPLE.azimuth)
  }, [form])
  return <svg className="roof-volume is-small" viewBox={`40 20 ${PICTURE.width - 80} ${PICTURE.height - 40}`} aria-hidden="true"><Shapes drawn={drawn} /></svg>
}
