import { changed, shapeFrom } from '../../around/changes'
import { isHidden, standingOf } from '../../around/heights'
import type { Extract, HeightFrom } from '../../around/types'
import type { Surroundings } from '../../core/types'
import { FILL } from './site-paint'

const ROWS = [
  { name: 'Hauteur mesurée', of: ['measured'] }, { name: 'Hauteur donnée par vous', of: ['architect'] },
  { name: 'Hauteur estimée', of: ['storeys', 'rule'] }, { name: 'Hauteur inconnue', of: ['unknown'] }, { name: 'Masqué', of: ['hidden'] },
] as const satisfies ReadonlyArray<{ name: string; of: ReadonlyArray<HeightFrom | 'hidden'> }>

/** What the looks of the neighbours mean, with how many there are of each. */
export function Legend({ extract, around }: { extract: Extract; around: Surroundings }) {
  const { neighbours } = changed(extract, around)
  const from = neighbours.map((one) => (isHidden(around, one.id) ? 'hidden' : standingOf(one, around).from))
  const given = neighbours.filter(({ id }) => !isHidden(around, id) && shapeFrom(around, id) === 'architect').length
  const rows = ROWS.map((row) => ({ ...row, count: from.filter((one) => (row.of as readonly string[]).includes(one)).length })).filter(({ count }) => count > 0)
  return (
    <>
      <h3>Voisins</h3>
      <ul className="around-legend">
        {rows.map(({ name, of, count }) => {
          const { fill, line, dash } = FILL[of[0]]
          return (
            <li key={name}>
              <svg viewBox="0 0 24 16" aria-hidden="true"><rect x="1" y="1" width="22" height="14" fill={fill ?? 'none'} stroke={line} strokeWidth="1.2" strokeDasharray={dash?.join(' ')} /></svg>
              <span>{name}</span><span className="figure">{count}</span>
            </li>
          )
        })}
        {given > 0 && (
          <li>
            <svg viewBox="0 0 24 16" aria-hidden="true"><rect x="1" y="1" width="22" height="14" fill="none" stroke={FILL.architect.line} strokeWidth="1.2" /></svg>
            <span>Contour ou place donnés par vous</span><span className="figure">{given}</span>
          </li>
        )}
      </ul>
      {extract.hasDrawnStreets && <p className="note is-quiet">La largeur des rues est indicative hors de Bruxelles : la carte n'en donne que l'axe.</p>}
    </>
  )
}
