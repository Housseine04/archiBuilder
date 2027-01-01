import { useRef, useState } from 'react'
import { metres, quoted } from '../../core/french'
import type { Assembly, Id, Layer, Project } from '../../core/types'
import { find } from '../../core/values'
import { useDesk } from '../context'
import { LayerRoles } from '../details/layer-roles'
import { typeset } from '../number'
import { Icon } from '../parts/icons'
import { useRefusal } from '../parts/refusal'
import { SelectField } from '../parts/select-field'
import { TextField } from '../parts/text-field'
import { blankLayer, copyAssembly, dropIndex, facing, moved, setLayers, totalOf, useOf } from './assembly-commands'
import { LayersPicture } from './layers-picture'
import { usePanel, type Page } from './pages'
import { ParamField } from './param-field'
import { RemoveLink } from './removal'
import { useRun } from './run'
import { SharePage } from './share'
import { newId, usedText } from './value-commands'

/** What stands at each end of the layers, in the words of whoever draws. */
export function endsOf(project: Project, id: Id): readonly [string, string] {
  const use = useOf(project, id)
  if (use === 'plate') return ['Dessus', 'Dessous']
  const { first, last } = facing(project, id)
  if (first.length > last.length) return ['Extérieur', 'Intérieur']
  if (last.length > 0) return ['Intérieur', 'Extérieur']
  // External walls are drawn with the inside on their left.
  return use === 'wall' ? ['Gauche du tracé', 'Droite du tracé'] : ['Intérieur, ou dessus', 'Extérieur, ou dessous']
}

export const assemblyPage = (id: Id): Page => ({ title: (now) => now.assemblies[id]?.name ?? null, view: <AssemblyPage id={id} /> })

function AssemblyPage({ id }: { id: Id }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { open } = usePanel()
  const { tell, refusal } = useRefusal()
  const assembly = find(project.assemblies, id)
  if (!assembly) return null
  const { name } = assembly
  const used = usedText(project, 'assemblies', id)
  function copy() {
    const own = newId()
    const reason = run(`Copie de ${name}`, [copyAssembly(own, assembly!)])
    tell(reason)
    if (!reason) open(assemblyPage(own))
  }
  return (
    <>
      <TextField label="Nom" value={name} onChange={(text) => run(`Composition ${quoted(text)}`, [{ do: 'set', in: 'assemblies', id, field: ['name'], to: text }])} />
      <LayerRoles project={project} run={run} assembly={assembly} />
      <Layers assembly={assembly} />
      <Turned id={id} />
      <p className="note is-quiet">{used ? `Un changement vaut pour : ${typeset(used)}.` : "Rien n'utilise encore cette composition."}</p>
      <button type="button" className="link" onClick={copy}>Dupliquer la composition</button>
      {refusal}
      <RemoveLink from="assemblies" id={id} name={name} />
    </>
  )
}

/** The walls that turn the other end of the layers outdoors, so that nobody looks for a brick that is inside. */
function Turned({ id }: { id: Id }) {
  const project = useDesk((state) => state.project)
  const { select } = usePanel()
  const { first, last } = facing(project, id)
  const turned = first.length > last.length ? last : first
  if (turned.length === 0) return null
  return (
    <div className="incomplete">
      <p>{turned.length === 1 ? '1 mur est tourné' : `${turned.length} murs sont tournés`} dans l'autre sens : {turned.length === 1 ? 'son extérieur est' : 'leur extérieur est'} à l'autre bout des couches.</p>
      <button type="button" className="link" onClick={() => select(turned.map((wall) => wall.id))}>{turned.length === 1 ? 'Voir ce mur' : 'Voir ces murs'}</button>
    </div>
  )
}

interface Drag {
  from: number
  to: number
  by: number
  start: number
  /** Of every row, when the drag began. */
  heights: readonly number[]
}

function Layers({ assembly: { id, name, layers } }: { assembly: Assembly }) {
  const project = useDesk((state) => state.project)
  const run = useRun()
  const { tell, refusal } = useRefusal()
  const [opened, setOpened] = useState<number | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const list = useRef<HTMLOListElement>(null)
  const ends = endsOf(project, id)
  const total = totalOf(project, { layers })
  const change = (next: readonly Layer[], label: string) => {
    const reason = run(`${name} : ${label}`, setLayers(id, next))
    tell(reason)
    return reason
  }
  const order = (from: number, to: number) => {
    setOpened(opened === from ? to : null)
    if (from !== to) change(moved(layers, from, to), `${layers[from]!.name} déplacée`)
  }

  function grab(event: React.PointerEvent<HTMLButtonElement>, from: number) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({ from, to: from, by: 0, start: event.clientY, heights: [...list.current!.children].map((row) => row.getBoundingClientRect().height) })
  }
  const pull = (event: React.PointerEvent) => {
    if (!drag) return
    const by = event.clientY - drag.start
    setDrag({ ...drag, by, to: dropIndex(drag.heights, drag.from, by) })
  }
  function drop(isKept: boolean) {
    if (!drag) return
    setDrag(null)
    if (isKept) order(drag.from, drag.to)
  }
  /** While one row is pulled, those that it passes make room for it. */
  const shiftOf = (i: number) => {
    if (!drag) return 0
    if (i === drag.from) return drag.by
    const height = drag.heights[drag.from]!
    return i > drag.from && i <= drag.to ? -height : i < drag.from && i >= drag.to ? height : 0
  }

  return (
    <>
      <LayersPicture layers={drag ? moved(layers, drag.from, drag.to) : layers} ends={ends} isPlate={useOf(project, id) === 'plate'} />
      <h3>Couches<span>{ends[0]}</span></h3>
      <ol className={`layers${drag ? ' is-sorting' : ''}`} ref={list}>
        {layers.map((layer, i) => (
          <li key={i} className={drag?.from === i ? 'is-pulled' : undefined} style={drag ? { transform: `translateY(${shiftOf(i)}px)` } : undefined}>
            <button
              type="button" className="layer-grip" aria-label={`Déplacer ${layer.name}`}
              onPointerDown={(event) => grab(event, i)} onPointerMove={pull} onPointerUp={() => drop(true)} onPointerCancel={() => drop(false)}
              onKeyDown={(event) => {
                const by = { ArrowUp: -1, ArrowDown: 1 }[event.key]
                if (!by || !layers[i + by]) return
                event.preventDefault()
                order(i, i + by)
              }}
            ><Icon name="grip" /></button>
            <div className="layer">
              <ParamField places={[{ in: 'assemblies', id }]} field={['layers', i, 'thickness']} label={layer.name} rule="thickness" isPlain onOpen={() => setOpened(opened === i ? null : i)} />
              {opened === i && (
                <LayerDetail
                  layer={layer} assembly={id} index={i} isOnly={layers.length === 1}
                  onChange={(next, label) => change(layers.with(i, next), label)} onRemove={() => { setOpened(null); change(layers.toSpliced(i, 1), `${layer.name} supprimée`) }}
                  onMove={{ up: i > 0 ? () => order(i, i - 1) : null, down: i < layers.length - 1 ? () => order(i, i + 1) : null }}
                />
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className="layers-foot"><span>{ends[1]}</span><span>Total <strong>{total === null ? '?' : metres(total)}</strong></span></p>
      {refusal}
      <div className="button-pair">
        <button type="button" className="button" onClick={() => { if (!change([...layers, blankLayer('Nouvelle couche')], 'couche ajoutée')) setOpened(layers.length) }}>Ajouter une couche</button>
        <button type="button" className="button" disabled={layers.length < 2} onClick={() => { setOpened(null); change(layers.toReversed(), 'couches inversées') }}>Inverser l'ordre</button>
      </div>
    </>
  )
}

const ROLES = [{ value: 'structure', name: 'Structure' }, { value: 'insulation', name: 'Isolant' }, { value: 'cavity', name: "Lame d'air" }, { value: 'finish', name: 'Finition' }, { value: 'unknown', name: 'À préciser' }] as const

interface LayerDetailProps {
  layer: Layer
  assembly: Id
  index: number
  isOnly: boolean
  onChange(layer: Layer, label: string): string | null
  onRemove(): void
  onMove: { up: (() => void) | null; down: (() => void) | null }
}

function LayerDetail({ layer, assembly, index, isOnly, onChange, onRemove, onMove }: LayerDetailProps) {
  const finishes = useDesk((state) => state.project.finishes)
  const { open } = usePanel()
  const { material: _, ...bare } = layer
  const field = ['layers', index, 'thickness']
  return (
    <div className="layer-detail">
      <TextField label="Nom" value={layer.name} onChange={(name) => onChange({ ...layer, name }, name)} />
      <SelectField label="Rôle" value={layer.role} options={ROLES} onChange={(role) => onChange({ ...layer, role }, layer.name)} />
      <SelectField
        label="Finition" value={layer.material ?? null} options={Object.values(finishes).map(({ id, name }) => ({ value: id, name }))}
        none={{ name: 'Aucune', onChoose: () => onChange(bare, layer.name) }} onChange={(material) => onChange({ ...layer, material }, layer.name)}
      />
      <button type="button" className="link" onClick={() => open({ title: (now) => (now.assemblies[assembly]?.layers[index] ? `Épaisseur, ${layer.name}` : null), view: <SharePage places={[{ in: 'assemblies', id: assembly }]} field={field} label={layer.name} rule="thickness" /> })}>Partager cette épaisseur</button>
      <div className="layer-acts">
        <button type="button" className="icon-button" aria-label={`Monter ${layer.name}`} disabled={!onMove.up} onClick={onMove.up ?? undefined}><Icon name="up" /></button>
        <button type="button" className="icon-button" aria-label={`Descendre ${layer.name}`} disabled={!onMove.down} onClick={onMove.down ?? undefined}><Icon name="down" /></button>
        <button type="button" className="link is-removing" disabled={isOnly} onClick={onRemove}>Supprimer la couche</button>
      </div>
    </div>
  )
}
