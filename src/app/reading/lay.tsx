import { useMemo } from 'react'
import type { Sheet } from '../../core/types'
import { useDesk, useWorkshop } from '../context'
import { typeset } from '../number'
import { useRefusal } from '../parts/refusal'
import { useStore } from '../store'
import { layingFor } from './laying'
import { useClaude } from './own'

/** Offers a sheet the scale and the place that its reading gives. Nothing once it has them. */
export function LayByReading({ sheet }: { sheet: Sheet }) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const reading = useStore(useClaude().readings.state, ({ sheets }) => sheets?.get(sheet.id)?.reading)
  const laying = useMemo(() => (reading ? layingFor(project, reading) : null), [project, reading])
  const { tell, refusal } = useRefusal()
  return laying && (
    <div className="claude-laying">
      <p className="note">{typeset(laying.text)}</p>
      <button type="button" className="button" onClick={() => tell(desk.run(`${sheet.name} calée d'après sa lecture`, [{ do: 'set', in: 'sheets', id: sheet.id, field: ['placed'], to: laying.to }]))}>{laying.action}</button>
      {refusal}
    </div>
  )
}
