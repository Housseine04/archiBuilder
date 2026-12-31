import { known } from '../../core/values'
import { sunPosition } from '../../view/sun'
import { useDesk, useStage, useWorkshop } from '../context'
import { read } from '../number'
import { NumberField } from '../parts/number-field'
import { Slider } from '../parts/slider'
import { Switch } from '../parts/switch'
import { given } from '../sharing'

const two = (value: number) => String(value).padStart(2, '0')
const dayOf = (date: Date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
/** "heure d'été d'Europe centrale": the building may be elsewhere than this device. */
const clockOf = (date: Date) => new Intl.DateTimeFormat('fr', { timeZoneName: 'long' }).formatToParts(date).find(({ type }) => type === 'timeZoneName')!.value
/** Days that architects compare, in the year shown. */
const DAYS = [{ name: '21 mars', at: '03-21' }, { name: '21 juin', at: '06-21' }, { name: '21 déc.', at: '12-21' }]

export function SunPanel() {
  const { desk, stage } = useWorkshop()
  const { north, location } = useDesk((state) => state.project.settings)
  const { sun } = useStage((state) => state.display)
  const towards = known(north)

  if (towards === undefined || !location) {
    const missing = [...(towards === undefined ? ['la direction du nord'] : []), ...(location ? [] : ['le lieu'])].join(' et ')
    return (
      <>
        <p className="note">Il manque {missing} pour placer le soleil. La lumière est neutre.</p>
        {towards === undefined && <NumberField label="Nord (90° = haut du plan)" value={null} unit="deg" isPlain onChange={(value) => desk.run('Direction du nord', [{ do: 'settings', field: ['north'], to: given(value) }])} />}
        {!location && <Place />}
      </>
    )
  }

  const show = (date: Date) => stage.show({ sun: { date } })
  const at = (day: string, minutes: number) => {
    const [year, month, date] = day.split('-').map(Number) as [number, number, number]
    return new Date(year, month - 1, date, 0, minutes)
  }
  const isNight = (date: Date) => sunPosition(date, location.latitude, location.longitude).altitude < 0
  /** Now, or noon of today when it is dark. */
  const first = () => {
    const now = new Date()
    return isNight(now) ? at(dayOf(now), 720) : at(dayOf(now), 5 * Math.round((now.getHours() * 60 + now.getMinutes()) / 5))
  }
  const date = sun?.date
  const minutes = date ? date.getHours() * 60 + date.getMinutes() : 0
  return (
    <>
      <Switch label="Soleil réel" isOn={sun !== null} onChange={(isOn) => (isOn ? show(first()) : stage.show({ sun: null }))} />
      {!date && <p className="note">Lumière neutre.</p>}
      {date && (
        <>
          <label className="field"><span>Date</span><input type="date" value={dayOf(date)} onChange={(event) => { if (event.target.value) show(at(event.target.value, minutes)) }} /></label>
          <div className="choice" role="group" aria-label="Jours à comparer">
            {DAYS.map((day) => (
              <button key={day.at} type="button" aria-pressed={dayOf(date).endsWith(day.at)} onClick={() => show(at(`${date.getFullYear()}-${day.at}`, minutes))}>{day.name}</button>
            ))}
          </div>
          <Slider label="Heure" value={minutes} min={0} max={1435} step={5} text={`${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`} onChange={(next) => show(at(dayOf(date), next))} />
          <p className="note is-quiet">Heure de cet appareil : {clockOf(date)}</p>
          {isNight(date) && <p className="note">Le soleil est couché.</p>}
        </>
      )}
      <p className="note is-quiet">{location.name ?? `${location.latitude}, ${location.longitude}`}</p>
    </>
  )
}

/** The place in coordinates, given together. */
function Place() {
  const { desk } = useWorkshop()
  return (
    <form
      className="stack" onSubmit={(event) => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        const [latitude, longitude] = ['latitude', 'longitude'].map((name) => read(String(data.get(name))) ?? Number.NaN)
        const error = desk.run('Lieu du projet', [{ do: 'settings', field: ['location'], to: { latitude, longitude } }])
        const field = event.currentTarget.elements.namedItem('latitude') as HTMLInputElement
        field.setCustomValidity(error ?? '')
        if (error) field.reportValidity()
      }}
    >
      {[['latitude', 'Latitude'], ['longitude', 'Longitude']].map(([name, label]) => (
        <label key={name} className="field"><span>{label}</span><input name={name} type="text" inputMode="text" required onChange={(event) => event.target.form?.querySelector('input')?.setCustomValidity('')} /></label>
      ))}
      <button type="submit" className="button">Placer</button>
    </form>
  )
}
