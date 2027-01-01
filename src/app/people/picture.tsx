import { useMemo } from 'react'
import { modelOf, type PersonChoice } from '../../library'
import { ModelPicture } from '../draft/model-picture'

/** The pictures of furniture are seen from above, which makes people squat. Leaning them back shows them from the height of the eyes. */
const LEAN = { around: 28, back: 24 }

function leaning(positions: Float32Array): Float32Array {
  const [cos, sin, c, s] = [LEAN.around, LEAN.back].flatMap((angle) => [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)]) as [number, number, number, number]
  const leant = new Float32Array(positions.length)
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = [positions[i]!, positions[i + 1]!, positions[i + 2]!]
    const far = x * sin + y * cos
    const moved = far * c + z * s - far
    leant.set([x + moved * sin, y + moved * cos, z * c - far * s], i)
  }
  return leant
}

/** A small picture of a person in its clothes. */
export function PersonPicture({ model, variant, colour }: PersonChoice) {
  const person = useMemo(() => {
    const own = modelOf(model)
    const pieces = own?.build(variant).map((piece) => ({ ...piece, positions: leaning(piece.positions), ...(piece.tint && colour !== undefined && { colour }) }))
    return own && pieces && { ...own, build: () => pieces }
  }, [model, variant, colour])
  return person && <span className="people-picture"><ModelPicture model={person} /></span>
}
