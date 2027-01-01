import { useState } from 'react'
import type { Choices } from '../../edit/types'
import { isPerson, modelOf, type Model } from '../../library'
import { useNavigation } from '../navigation'
import { Icon } from '../parts/icons'
import { useBench } from './bench'
import { Slot } from './fields'
import { Sign } from './icons'
import { Library } from './library'
import { ModelSymbol } from './model-picture'

type Chosen = Choices['item']

/** Quiet colours that go together, and any other one. */
const COLOURS = ['#d9d1c3', '#b4745a', '#8b9582', '#4d6370', '#45484a', '#f2efe9']
const QUARTER = 90

export function ItemChoices({ item, onChange }: { item: Chosen; onChange(item: Chosen): void }) {
  const { ask } = useBench()
  const { openPanel } = useNavigation()
  const [isOpen, setIsOpen] = useState(item === null)
  const model = item ? modelOf(item.model) : undefined
  /** Chosen with its clothes in a panel of its own. */
  const isSomeone = item !== null && isPerson(item.model)
  const take = (next: Model) => {
    onChange({ model: next.id, rotation: item?.rotation ?? 0 })
    setIsOpen(false)
  }
  const openPeople = () => {
    setIsOpen(false)
    openPanel('people')
  }
  const set = (change: Partial<NonNullable<Chosen>>) => { if (item) onChange({ ...item, ...change }) }
  return (
    <>
      <button type="button" className={`draft-slot draft-model${model ? '' : ' is-open'}`} aria-expanded={isOpen} onClick={() => (isSomeone ? openPeople() : setIsOpen(!isOpen))}>
        {model && <ModelSymbol model={model} variant={item?.variant} />}
        <span><small>{isSomeone ? 'Personne' : 'Meuble'}</small><span>{model?.name ?? 'à choisir'}</span></span>
        <Icon name="down" />
      </button>
      {item && model && (
        <>
          {!isSomeone && model.variants.length > 1 && (
            <Slot label="Forme">
              <select value={item.variant ?? model.variants[0]!.id} onChange={(event) => set({ variant: event.target.value })}>
                {model.variants.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </Slot>
          )}
          <button
            type="button" className="draft-slot" aria-haspopup="dialog"
            onClick={(event) => ask({
              kind: 'value', label: 'Rotation', unit: 'deg', isSigned: true, value: item.rotation, from: event.currentTarget,
              give(rotation) {
                set({ rotation })
                return null
              },
            })}
          >
            <small>Rotation</small><span>{item.rotation}°</span>
          </button>
          <button type="button" className="draft-flip" aria-label="Tourner d'un quart" title="Tourner d'un quart" onClick={() => set({ rotation: (item.rotation + QUARTER) % 360 })}><Sign name="turn" /></button>
          {isSomeone ? <button type="button" className="draft-slot" onClick={() => setIsOpen(true)}><span>Meubles</span></button> : (
            <Colours value={item.colour} onChange={(colour) => {
              const { colour: _, ...rest } = item
              onChange(colour === undefined ? rest : { ...rest, colour })
            }} />
          )}
        </>
      )}
      {isOpen && <Library chosen={item?.model ?? null} onChoose={take} onPeople={openPeople} onClose={() => setIsOpen(false)} />}
    </>
  )
}

function Colours({ value, onChange }: { value: string | undefined; onChange(colour: string | undefined): void }) {
  const isOther = value !== undefined && !COLOURS.includes(value)
  return (
    <div className="draft-colours" role="group" aria-label="Couleur">
      <button type="button" className="is-own" aria-pressed={value === undefined} onClick={() => onChange(undefined)}>Couleurs du modèle</button>
      {COLOURS.map((colour) => <button key={colour} type="button" aria-label={`Couleur ${colour}`} aria-pressed={colour === value} onClick={() => onChange(colour)}><i style={{ background: colour }} /></button>)}
      <label className={`is-any${isOther ? ' is-chosen' : ''}`} title="Autre couleur">
        <i style={isOther ? { background: value } : undefined}>{!isOther && <Icon name="plus" />}</i>
        <input type="color" aria-label="Autre couleur" value={value ?? COLOURS[0]} onChange={(event) => onChange(event.target.value)} />
      </label>
    </div>
  )
}
