import type { Disclosure } from '../../around/disclose'
import { typeset } from '../number'

/** Says what leaves the device and to whom, before it does. */
export function Leaves({ items, more }: { items: readonly Disclosure[]; more?: string }) {
  return (
    <div className="around-leaves">
      <p>Ce qui quitte cet appareil</p>
      <dl>
        {items.map(({ whom, gets }) => (
          <div key={whom}><dt>{whom}</dt><dd>{typeset(`${gets}.`)}</dd></div>
        ))}
      </dl>
      {more && <p>{more}</p>}
    </div>
  )
}
