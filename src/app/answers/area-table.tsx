import type { Question } from '../../core/types'
import { typeset } from '../number'

/** What the sheet says of each room and what its walls give. The core lists both, room after room. */
export function AreaTable({ candidates }: { candidates: Question['candidates'] }) {
  const rows = candidates.flatMap((printed, i) => (i % 2 === 0 ? [{ name: printed.label.slice(0, printed.label.lastIndexOf(' : ')), printed: printed.value, calculated: candidates[i + 1]!.value }] : []))
  return (
    <table className="answers-areas">
      <thead><tr><th scope="col">Pièce</th><th scope="col">Feuille</th><th scope="col">Calcul</th></tr></thead>
      <tbody>
        {rows.map(({ name, printed, calculated }) => (
          <tr key={name}><th scope="row">{typeset(name)}</th><td>{squares(printed)}</td><td>{squares(calculated)}</td></tr>
        ))}
      </tbody>
    </table>
  )
}

const squares = (value: number) => `${value.toFixed(2).replace('.', ',')}\u00a0m²`
