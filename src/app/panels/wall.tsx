import type { Wall } from '../../core/types'
import { useDesk } from '../context'
import { Choice } from '../parts/choice'
import { useRefusal } from '../parts/refusal'
import { Switch } from '../parts/switch'
import { common, setAll, type Some } from './common'
import { turnRound } from './element-commands'
import { FinishPicker } from './finish'
import { useRun } from './run'

const LINES = [{ value: 'left', name: 'Face gauche' }, { value: 'centre', name: 'Milieu' }, { value: 'right', name: 'Face droite' }] as const

export function WallFinish({ walls }: { walls: Some<Wall> }) {
  const external = common(walls, (wall) => wall.external)
  if (!external) return null
  return external.value
    ? <FinishPicker label="Finition de façade" elements={walls} field={['finish']} purpose="facade" own={walls.length > 1 ? 'Ces murs' : 'Ce mur'} none="Celle des couches" isOpen />
    : <FinishPicker label="Finition des faces" elements={walls} field={['finish']} purpose="inside" own={walls.length > 1 ? 'Ces murs' : 'Ce mur'} none="Celle des couches" />
}

/** Where a wall stands about its line, and which of its faces is outdoors. */
export function WallPlace({ walls }: { walls: Some<Wall> }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const line = common(walls, (wall) => wall.line)
  const external = common(walls, (wall) => wall.external)
  return (
    <>
      <Switch label="Mur extérieur" isOn={external?.value ?? null} onChange={(isOn) => tell(run(isOn ? 'Mur extérieur' : 'Mur intérieur', setAll('elements', walls, ['external'], isOn)))} />
      <h4>Le tracé suit</h4>
      <Choice label="Le tracé suit" options={LINES} value={line?.value ?? null} onChange={(next) => tell(run('Côté du tracé', setAll('elements', walls, ['line'], next)))} />
      <button type="button" className="link" onClick={() => tell(run('Mur retourné', walls.flatMap((wall) => turnRound(project, wall))))}>Retourner les couches, sans déplacer le mur</button>
      {refusal}
    </>
  )
}
