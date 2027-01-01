import { useStage, useWorkshop } from '../context'
import { Switch } from '../parts/switch'

export function DisplayPanel() {
  const { stage } = useWorkshop()
  const { furniture, people, labels } = useStage((state) => state.display)
  return (
    <>
      <Switch label="Mobilier" isOn={furniture} onChange={(isOn) => stage.show({ furniture: isOn })} />
      <Switch label="Personnes" isOn={people} onChange={(isOn) => stage.show({ people: isOn })} />
      <Switch label="Noms et surfaces" isOn={labels} onChange={(isOn) => stage.show({ labels: isOn })} />
    </>
  )
}
