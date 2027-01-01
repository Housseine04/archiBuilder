import { useState } from 'react'
import type { Id, Wall } from '../../core/types'
import { resolve } from '../../core/values'
import { common, setAll } from '../panels/common'
import { Choice } from '../parts/choice'
import { Fold } from '../parts/fold'
import { useRefusal } from '../parts/refusal'
import { SelectField } from '../parts/select-field'
import { isOpen as isWaiting, type Detail } from './detail'
import { Extras } from './extras'
import { Figure } from './figure'
import { FinishSelect } from './finish-select'
import { LevelFollow } from './level-follow'
import { figureText } from './marks'
import { Removal } from './removal'
import { WALL_TILES } from './tiles'
import { addCap, addUpper, withoutPart } from './wall-commands'
import { WallTopPicture } from './wall-picture'
import { above, frontOf } from './wall-section'
import './details.css'

/** Where the thinner part stands on the wall, as its picture shows it. */
type Flush = 'front' | 'centre' | 'back'

/** What a wall has at its top, such as the cap and the thinner part of a parapet. */
export function WallDetails(detail: Detail<Wall>) {
  const { project, elements: walls, run } = detail
  const [isChoosing, setIsChoosing] = useState(false)
  const [hasCap, hasUpper] = (['cap', 'upper'] as const).map((part) => walls.every((wall) => wall[part]))
  const isSimple = walls.every(({ cap, upper }) => !cap && !upper)
  return (
    <section>
      {walls.length === 1 && !isSimple && <WallTopPicture project={project} wall={walls[0]} />}
      {hasCap && <Cap detail={detail} />}
      {hasUpper && <Upper detail={detail} />}
      {!hasUpper && isChoosing && <NewUpper detail={detail} onDone={() => setIsChoosing(false)} />}
      <Extras extras={[
        ...(hasCap ? [] : [{ name: 'Couvertine', picture: WALL_TILES.cap, onAdd: () => run('Couvertine', addCap(walls)) }]),
        ...(hasUpper || isChoosing ? [] : [{ name: 'Partie haute différente', picture: WALL_TILES.upper, onAdd: () => setIsChoosing(true) }]),
      ]}>
        <p className="note is-quiet">Un champ laissé vide reste à préciser : il devient une question.</p>
      </Extras>
    </section>
  )
}

function Cap({ detail }: { detail: Detail<Wall> }) {
  const { project, elements: walls, run } = detail
  const front = common(walls, (wall) => frontOf(project, wall))?.value ?? 'right'
  const back = front === 'left' ? 'right' : 'left'
  const isOutside = walls.every(({ external }) => external)
  const isOpen = walls.some(({ cap }) => cap && [cap.thickness, cap.left, cap.right].some((one) => isWaiting(project, one)))
  const thickness = common(walls, ({ cap }) => resolve(project, cap!.thickness))?.value
  return (
    <Fold label="Couvertine" isOpen={isOpen} summary={isOpen ? 'à préciser' : thickness !== undefined && `${figureText(thickness)} m`}>
      <Figure detail={detail} field={['cap', 'thickness']} label="Épaisseur" rule="size" note="Elle compte dans la hauteur du mur" />
      <Figure detail={detail} field={['cap', front]} label={isOutside ? 'Débord extérieur' : 'Débord à droite'} rule="size" isOptional />
      <Figure detail={detail} field={['cap', back]} label={isOutside ? 'Débord intérieur' : 'Débord à gauche'} rule="size" isOptional />
      <FinishSelect detail={detail} field={['cap', 'finish']} label="Finition" purpose="pillar" none="Sans finition" />
      <Removal label="Enlever la couvertine" onRemove={() => run('Sans couvertine', withoutPart(walls, 'cap'))} />
    </Fold>
  )
}

const flushOptions = (isOutside: boolean): ReadonlyArray<{ value: Flush; name: string }> => [
  { value: 'front', name: isOutside ? 'Extérieur' : 'Face droite' }, { value: 'centre', name: 'Milieu' }, { value: 'back', name: isOutside ? 'Intérieur' : 'Face gauche' },
]

function Upper({ detail }: { detail: Detail<Wall> }) {
  const { project, elements: walls, run } = detail
  const { tell, refusal } = useRefusal()
  const isOpen = walls.some(({ upper }) => isWaiting(project, upper?.from.offset))
  const assembly = common(walls, ({ upper }) => upper!.assembly)
  const flush = common(walls, (wall) => flushSeen(wall.upper!.flush, frontOf(project, wall)))?.value ?? null
  const height = common(walls, (wall) => above(project, wall.top, wall.upper!.from))?.value
  const isOutside = walls.every(({ external }) => external)
  return (
    <Fold label="Partie haute différente" isOpen={isOpen} summary={isOpen ? 'à préciser' : height !== undefined && `${figureText(height)} m`}>
      <SelectField
        label="Composition" value={assembly?.value ?? null} isMixed={!assembly} options={Object.values(project.assemblies).map(({ id, name }) => ({ value: id, name }))}
        onChange={(id) => tell(run('Composition de la partie haute', setAll('elements', walls, ['upper', 'assembly'], id)))}
      />
      <h4>Alignée sur la face</h4>
      <Choice
        label="Alignée sur la face" options={flushOptions(isOutside)} value={flush}
        onChange={(next) => tell(run('Place de la partie haute', walls.flatMap((wall) => setAll('elements', [wall], ['upper', 'flush'], flushSeen(next, frontOf(project, wall))))))}
      />
      <LevelFollow detail={detail} field={['upper', 'from']} label="Commence au niveau" onLevel={(from) => run('Départ de la partie haute', setAll('elements', walls, ['upper', 'from'], from))} />
      {refusal}
      <Removal isGentle label="Revenir au même mur jusqu'en haut" onRemove={() => run('Sans partie haute', withoutPart(walls, 'upper'))} />
    </Fold>
  )
}

/** From the side of the path to what the picture shows, and back. */
function flushSeen(flush: Flush, front: 'left' | 'right'): Wall['line']
function flushSeen(flush: Wall['line'], front: 'left' | 'right'): Flush
function flushSeen(flush: Flush | Wall['line'], front: 'left' | 'right'): Flush | Wall['line'] {
  const back = front === 'left' ? 'right' : 'left'
  if (flush === 'centre') return 'centre'
  return flush === 'front' ? front : flush === 'back' ? back : flush === front ? 'front' : 'back'
}

/** What it is made of and where it stands are chosen before it is there: nothing would be a guess. */
function NewUpper({ detail: { project, elements: walls, run }, onDone }: { detail: Detail<Wall>; onDone(): void }) {
  const [assembly, setAssembly] = useState<Id | null>(null)
  const [flush, setFlush] = useState<Flush | null>(null)
  const { tell, refusal } = useRefusal()
  return (
    <Fold label="Partie haute différente" isOpen>
      <SelectField label="Composition" value={assembly} options={Object.values(project.assemblies).map(({ id, name }) => ({ value: id, name }))} onChange={setAssembly} />
      <h4>Alignée sur la face</h4>
      <Choice label="Alignée sur la face" options={flushOptions(walls.every(({ external }) => external))} value={flush} onChange={(next) => setFlush(next)} />
      {refusal}
      <div className="button-pair is-folded">
        <button type="button" className="button" onClick={onDone}>Annuler</button>
        <button
          type="button" className="button is-main" disabled={!assembly || !flush}
          onClick={() => {
            const reason = run('Partie haute', addUpper(walls, assembly!, (wall) => flushSeen(flush!, frontOf(project, wall))))
            tell(reason)
            if (!reason) onDone()
          }}
        >Ajouter</button>
      </div>
    </Fold>
  )
}
