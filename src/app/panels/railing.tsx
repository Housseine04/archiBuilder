import type { Element, Railing } from '../../core/types'
import { RAILING_STYLES } from '../options'
import { Choice } from '../parts/choice'
import { useRefusal } from '../parts/refusal'
import { common, setAll, type Some } from './common'
import { FinishPicker } from './finish'
import { useRun } from './run'

export function RailingFields({ railings }: { railings: Some<Railing> }) {
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const style = common(railings, (railing) => railing.style)?.value ?? null
  return (
    <section>
      <Choice label="Style du garde-corps" options={RAILING_STYLES} value={style} onChange={(next) => tell(run(`Garde-corps : ${RAILING_STYLES.find(({ value }) => value === next)!.name.toLowerCase()}`, setAll('elements', railings, ['style'], next)))} />
      <FinishPicker label="Couleur du garde-corps" elements={railings} field={['finish']} purpose="frame" own={railings.length > 1 ? 'Ceux-ci' : 'Celui-ci'} none="Sans finition" />
      {refusal}
    </section>
  )
}

export const PillarFinish = ({ pillars }: { pillars: Some<Element> }) =>
  <FinishPicker label="Finition du poteau" elements={pillars} field={['finish']} purpose="pillar" own={pillars.length > 1 ? 'Ceux-ci' : 'Celui-ci'} none="Sans finition" />
