import { useState, useSyncExternalStore } from 'react'
import { isPerson, type PersonChoice } from '../../library'
import { useDesk, useShelf, useStage, useWorkshop } from '../context'
import { tableOf } from '../draft/bench'
import { useNavigation } from '../navigation'
import { usePanel } from '../panels/pages'
import { Switch } from '../parts/switch'
import { useRefusal } from '../parts/refusal'
import { tidied } from '../plans/styles'
import { PeopleChooser } from './chooser'
import { enliven, outsideOf } from './enliven'

const NOBODY = "Personne à ajouter. Il faut une entrée, un séjour, une salle à manger ou une terrasse, avec de la place libre, où il n'y a encore personne."

/** Where people are shown, who is there, and who comes next. */
export function PeoplePanel() {
  const { desk, stage } = useWorkshop()
  const { goTo } = useNavigation()
  const { hasPlan } = usePanel()
  const project = useDesk((state) => state.project)
  const land = useDesk((state) => state.land)
  const isInPicture = useStage((state) => state.display.people)
  const kept = useShelf((state) => state.library).flatMap((one) => (one.kind === 'item' && isPerson(one.item.model) ? [{ id: one.id, name: one.name, choice: one.item }] : []))
  const { tell, refusal } = useRefusal()
  const [isPopulated, setIsPopulated] = useState(false)
  const { board } = tableOf(desk)
  const { tool, choices: { item } } = useSyncExternalStore(board.subscribe, board.state)
  const choice = item && isPerson(item.model) ? item : null
  const { style } = project.settings

  function animate() {
    const scene = enliven(project, outsideOf(land))
    const reason = scene ? desk.run(scene.label, scene.commands) : NOBODY
    tell(reason)
    setIsPopulated(reason === null)
    if (reason === null) stage.show({ people: true })
  }

  /** The plan is where someone gets a place. */
  function choose(next: PersonChoice) {
    board.choose({ item: { ...next, rotation: choice?.rotation ?? 0 } })
    if (hasPlan) board.setTool('item')
  }

  return (
    <>
      <Switch label="Dans la maquette" isOn={isInPicture} onChange={(people) => stage.show({ people })} />
      <Switch label="Sur les plans, coupes et façades" isOn={style?.people ?? false} onChange={(people) => tell(desk.run('Personnes sur les dessins', [{ do: 'settings', field: ['style'], to: tidied({ ...style, people }) }]))} />
      <section className="people-scene">
        <button type="button" className="button is-wide" onClick={animate}>Animer la scène</button>
        {refusal || <p className="note is-quiet" role="status">{isPopulated ? 'Quelques personnes sont en place. Annuler les retire toutes.' : "Place quelques personnes devant l'entrée, dans le séjour, à table et sur la terrasse."}</p>}
      </section>
      <PeopleChooser choice={choice} kept={kept} onChoose={choose}>
        {hasPlan && tool === 'item'
          ? <p className="note is-quiet">Touchez le plan pour poser cette personne. Près d'une chaise ou d'un canapé, une personne assise y prend place.</p>
          : (
            <button
              type="button" className="button is-wide" onClick={() => {
                board.setTool('item')
                if (!hasPlan) goTo('draft')
              }}
            >Poser sur le plan</button>
          )}
      </PeopleChooser>
    </>
  )
}
