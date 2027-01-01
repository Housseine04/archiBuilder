import type { Surroundings } from '../../core/types'
import './around.css'

/** The credits that the licences ask for, wherever the surroundings are seen: over the 3D view, on a plan, on a shared link. */
export function Credits({ around }: { around: Pick<Surroundings, 'credits'> }) {
  return (
    <p className="around-credit">
      {around.credits.map(({ text, link }, i) => <span key={text}>{i > 0 && ', '}<a href={link} target="_blank" rel="noreferrer">{text}</a></span>)}
    </p>
  )
}
