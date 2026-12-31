import { useStage, useWorkshop } from '../context'
import { Switch } from '../parts/switch'

export function DisplayPanel() {
  const { stage } = useWorkshop()
  const { furniture, labels } = useStage((state) => state.display)
  return (
    <>
      <Switch label="Mobilier" isOn={furniture} onChange={(isOn) => stage.show({ furniture: isOn })} />
      <Switch label="Noms et surfaces" isOn={labels} onChange={(isOn) => stage.show({ labels: isOn })} />
    </>
  )
}
