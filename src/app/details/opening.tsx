import { useState } from 'react'
import type { Command, Opening } from '../../core/types'
import { resolve } from '../../core/values'
import { written } from '../number'
import { common } from '../panels/common'
import { Choice } from '../parts/choice'
import { Fold } from '../parts/fold'
import { useRefusal } from '../parts/refusal'
import { isOpen as isWaiting, type Detail } from './detail'
import { Extras, type Extra } from './extras'
import { Figure } from './figure'
import { FinishSelect } from './finish-select'
import { sideOfJamb, turnedAngle, type Jamb } from './jambs'
import { LevelFollow } from './level-follow'
import { figureText } from './marks'
import { addJambs, addLedge, addPart, followLevel, removePart, squareJamb, toEqual, toUnequal, without } from './opening-commands'
import { JambPicture, SillPicture } from './opening-sections'
import { Removal, RemoveOne } from './removal'
import { OPENING_TILES } from './tiles'
import { frontOf, wallOf } from './wall-section'
import { WindowPicture } from './window-picture'
import './details.css'

const WAITING = 'à préciser'
const LEVELS = [{ field: 'sillAt', label: 'Bas sur un niveau', end: 'Le bas suit' }, { field: 'headAt', label: 'Haut sur un niveau', end: 'Le haut suit' }] as const

/** How an opening looks from the front, and what is rare in it: each detail is folded, and those that are not there wait behind one name. */
export function OpeningDetails(detail: Detail<Opening>) {
  const { project, elements: openings, run } = detail
  const [following, setFollowing] = useState<'sillAt' | 'headAt' | null>(null)
  const kind = common(openings, (one) => one.kind)?.value
  const [first] = openings
  const has = (field: keyof Opening) => openings.every((one) => one[field] !== undefined)
  const isPlain = (['mullions', 'transoms', 'ledge', 'jambs', 'sillAt', 'headAt'] as const).every((field) => openings.every((one) => one[field] === undefined))
  const front = (opening: Opening) => { const wall = wallOf(project, opening); return wall ? frontOf(project, wall) : 'right' }
  const back = (opening: Opening) => (front(opening) === 'left' ? 'right' : 'left')
  const isOutside = openings.every((opening) => wallOf(project, opening)?.external)

  const add = (label: string, commands: Command[]) => () => run(label, commands)
  const extras: Extra[] = [
    ...(kind && kind !== 'void' ? [
      ...(has('mullions') ? [] : [{ name: kind === 'door' ? 'Partie fixe à côté' : 'Vantaux inégaux', picture: OPENING_TILES.mullions, onAdd: add('Vantaux inégaux', toUnequal(openings)) }]),
      ...(has('transoms') ? [] : [{ name: kind === 'door' ? 'Imposte' : 'Traverse', picture: OPENING_TILES.transoms, onAdd: add('Traverse', addPart(openings.filter(({ transoms }) => !transoms), 'transoms')) }]),
    ] : []),
    ...(has('ledge') ? [] : [
      { name: isOutside ? 'Appui extérieur' : 'Appui à droite', picture: OPENING_TILES.outer, onAdd: add('Appui saillant', addLedge(openings, front)) },
      { name: isOutside ? 'Tablette intérieure' : 'Appui à gauche', picture: OPENING_TILES.inner, onAdd: add('Tablette', addLedge(openings, back)) },
    ]),
    ...(has('jambs') ? [] : [{ name: 'Tableaux biais', picture: OPENING_TILES.jambs, onAdd: add('Tableaux biais', addJambs(openings)) }]),
    ...LEVELS.filter(({ field }) => !has(field) && following !== field).map(({ field, label }) => ({ name: label, picture: OPENING_TILES[field], onAdd: () => setFollowing(field) })),
  ]
  return (
    <section>
      {openings.length === 1 && (!isPlain || kind === 'window' || kind === 'glazed') && <WindowPicture project={project} opening={first} run={run} />}
      {has('mullions') && <Uprights detail={detail} />}
      {has('transoms') && <Bars detail={detail} />}
      {has('ledge') && <Sill detail={detail} isOutside={isOutside} />}
      {has('jambs') && <Jambs detail={detail} isMirrored={front(first) === 'left'} />}
      {LEVELS.filter(({ field }) => has(field) || following === field).map(({ field, label, end }) => (
        <Fold key={field} label={label} isOpen={following === field} summary={summaryOfLevel(detail, field)}>
          <LevelFollow detail={detail} field={[field]} label={end} onLevel={(height) => run(label, followLevel(openings, field, height))} />
          <Removal isGentle label={has(field) ? 'Reprendre une hauteur donnée' : 'Annuler'} onRemove={() => { setFollowing(null); return has(field) ? run('Hauteur donnée', followLevel(openings, field, null)) : null }} />
        </Fold>
      ))}
      <Extras extras={extras}>
        <p className="note is-quiet">Un champ laissé vide reste à préciser : il devient une question.</p>
      </Extras>
    </section>
  )
}

function summaryOfLevel({ project, elements }: Detail<Opening>, field: 'sillAt' | 'headAt') {
  const height = common(elements, (one) => one[field])?.value
  return height && (isWaiting(project, height.offset) ? WAITING : project.levels[height.level]?.name)
}

function Uprights({ detail }: { detail: Detail<Opening> }) {
  const { project, elements: openings, run } = detail
  const count = common(openings, ({ mullions = [] }) => mullions.length)?.value
  const isMirrored = common(openings, (one) => { const wall = wallOf(project, one); return wall !== undefined && frontOf(project, wall) === 'left' })?.value
  const from = isMirrored === undefined ? 'du premier tableau' : isMirrored ? 'du tableau de droite' : 'du tableau de gauche'
  const isOpen = openings.some(({ mullions = [] }) => mullions.some((one) => isWaiting(project, one)))
  const { tell, refusal } = useRefusal()
  return (
    <Fold label="Vantaux inégaux" isOpen={isOpen} summary={isOpen ? WAITING : count && `${count + 1} vantaux`}>
      {count === undefined ? <p className="note is-quiet">Ces ouvertures n'ont pas le même nombre de montants.</p> : (
        <>
          <p className="note is-quiet">Place de chaque montant, {from} à son axe.{openings.length === 1 && ' On peut aussi le glisser sur le dessin.'}</p>
          <Places detail={detail} field="mullions" count={count} name="Montant" />
          <button type="button" className="link" onClick={() => tell(run('Montant ajouté', addPart(openings, 'mullions')))}>Ajouter un montant</button>
        </>
      )}
      {refusal}
      <Removal isGentle label="Revenir à des vantaux égaux" onRemove={() => run('Vantaux égaux', toEqual(openings))} />
    </Fold>
  )
}

function Bars({ detail }: { detail: Detail<Opening> }) {
  const { project, elements: openings, run } = detail
  const count = common(openings, ({ transoms = [] }) => transoms.length)?.value
  const isOpen = openings.some(({ transoms = [] }) => transoms.some((one) => isWaiting(project, one)))
  const { tell, refusal } = useRefusal()
  return (
    <Fold label={openings.every(({ kind }) => kind === 'door') ? 'Imposte' : 'Traverses'} isOpen={isOpen} summary={isOpen ? WAITING : count}>
      {count === undefined ? <p className="note is-quiet">Ces ouvertures n'ont pas le même nombre de traverses.</p> : (
        <>
          <p className="note is-quiet">Du bas de l'ouverture à l'axe de chaque traverse.</p>
          <Places detail={detail} field="transoms" count={count} name="Traverse" />
          <button type="button" className="link" onClick={() => tell(run('Traverse ajoutée', addPart(openings, 'transoms')))}>Ajouter une traverse</button>
        </>
      )}
      {refusal}
      <Removal label={count === 1 ? 'Enlever la traverse' : 'Enlever toutes les traverses'} onRemove={() => run('Sans traverse', without(openings, 'transoms'))} />
    </Fold>
  )
}

/** The place of each upright or bar, with a way to take it away. */
function Places({ detail, field, count, name }: { detail: Detail<Opening>; field: 'mullions' | 'transoms'; count: number; name: string }) {
  const { elements, run } = detail
  return Array.from({ length: count }, (_, i) => {
    const label = count === 1 ? name : `${name} ${i + 1}`
    return (
      <div key={i} className="with-removal">
        <Figure detail={detail} field={[field, i]} label={label} rule="size" isPlain />
        {count > 1 && <RemoveOne label={`Enlever : ${label}`} onRemove={() => run(`${label} enlevé${field === 'transoms' ? 'e' : ''}`, removePart(elements, field, i))} />}
      </div>
    )
  })
}

function Sill({ detail, isOutside }: { detail: Detail<Opening>; isOutside: boolean }) {
  const { project, elements: openings, run } = detail
  const { tell, refusal } = useRefusal()
  const sideOf = (opening: Opening, isFront: boolean) => { const wall = wallOf(project, opening); return wall && isFront === (frontOf(project, wall) === 'left') ? 'left' as const : 'right' as const }
  const side = common(openings, (one) => (one.ledge!.side === sideOf(one, true) ? 'front' as const : 'back' as const))?.value ?? null
  const isOpen = openings.some(({ ledge }) => ledge && [ledge.out, ledge.thickness, ledge.beside].some((one) => isWaiting(project, one)))
  const out = common(openings, ({ ledge }) => resolve(project, ledge!.out))?.value
  return (
    <Fold label={side === 'back' && isOutside ? 'Tablette intérieure' : 'Appui saillant'} isOpen={isOpen} summary={isOpen ? WAITING : out !== undefined && `${figureText(out)} m`}>
      {openings.length === 1 && <SillPicture project={project} opening={openings[0]} />}
      <Choice
        label="Côté de l'appui" value={side} options={[{ value: 'front', name: isOutside ? 'Extérieur' : 'À droite' }, { value: 'back', name: isOutside ? 'Intérieur' : 'À gauche' }]}
        onChange={(next) => tell(run("Côté de l'appui", openings.flatMap((one): Command[] => [{ do: 'set', in: 'elements', id: one.id, field: ['ledge', 'side'], to: sideOf(one, next === 'front') }])))}
      />
      <Figure detail={detail} field={['ledge', 'out']} label="Saillie" rule="size" />
      <Figure detail={detail} field={['ledge', 'thickness']} label="Épaisseur" rule="size" />
      <Figure detail={detail} field={['ledge', 'beside']} label="Débord de chaque côté" note="0 : pas plus large que l'ouverture" rule="size" isOptional />
      <FinishSelect detail={detail} field={['ledge', 'finish']} label="Finition" purpose="pillar" none="Sans finition" />
      {refusal}
      <Removal label={side === 'back' ? 'Enlever la tablette' : "Enlever l'appui"} onRemove={() => run('Sans appui', without(openings, 'ledge'))} />
    </Fold>
  )
}

function Jambs({ detail, isMirrored }: { detail: Detail<Opening>; isMirrored: boolean }) {
  const { project, elements: openings, run } = detail
  const isOpen = openings.some(({ jambs }) => [jambs?.start, jambs?.end].some((one) => isWaiting(project, one)))
  const { tell, refusal } = useRefusal()
  const inOrder: readonly Jamb[] = isMirrored ? ['end', 'start'] : ['start', 'end']
  const angles = inOrder.map((jamb) => {
    const param = common(openings, ({ jambs }) => jambs?.[jamb])?.value
    const angle = param ? resolve(project, param) : 90
    return angle === undefined ? '?' : `${written(param ? turnedAngle(sideOfJamb(jamb, isMirrored))(angle) : angle, 'deg')}°`
  })
  return (
    <Fold label="Tableaux biais" isOpen={isOpen} summary={isOpen ? WAITING : angles.join(' · ')}>
      {openings.length === 1 && <JambPicture project={project} opening={openings[0]} />}
      <p className="note is-quiet">Angle entre la face du mur et le tableau. 90° : d'équerre. Au-delà, l'ouverture s'élargit vers {wallOf(project, openings[0])?.external ? "l'intérieur" : "l'autre face"}.</p>
      {inOrder.map((jamb) => {
        const side = sideOfJamb(jamb, isMirrored)
        const label = side === 'left' ? 'Tableau gauche' : 'Tableau droit'
        return openings.every(({ jambs }) => jambs?.[jamb] !== undefined) ? (
          <div key={jamb} className="with-removal">
            <Figure detail={detail} field={['jambs', jamb]} label={label} rule="angle" isPlain turned={turnedAngle(side)} />
            <RemoveOne label={`${label} d'équerre`} onRemove={() => run(`${label} d'équerre`, squareJamb(openings, jamb))} />
          </div>
        ) : (
          <div key={jamb} className="field">
            <span>{label} <small>d'équerre</small></span>
            <button type="button" className="link" onClick={() => tell(run(`${label} biais`, openings.map(({ id }): Command => ({ do: 'set', in: 'elements', id, field: ['jambs', jamb], to: { status: 'unknown' } }))))}>Donner un angle</button>
          </div>
        )
      })}
      {refusal}
      <Removal isGentle label="Remettre les tableaux d'équerre" onRemove={() => run("Tableaux d'équerre", without(openings, 'jambs'))} />
    </Fold>
  )
}
