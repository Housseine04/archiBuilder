import { useEffect, useRef, useState } from 'react'
import { quoted } from '../../core/french'
import type { DrawingStyle } from '../../core/types'
import { typeset } from '../number'
import { Choice } from '../parts/choice'
import { ColourField } from '../parts/colour-field'
import { Icon } from '../parts/icons'
import { NameDialog } from '../parts/name-dialog'
import { Slider } from '../parts/slider'
import { Switch } from '../parts/switch'
import { TextField } from '../parts/text-field'
import { blobOf, logoFrom } from './logo'
import { StylePicture } from './style-picture'
import { mannerOf } from './styles'

type Part = NonNullable<DrawingStyle['hides']>[number]
type Cut = NonNullable<DrawingStyle['cut']>
type Dimensions = Required<NonNullable<DrawingStyle['dimensions']>>
type Block = NonNullable<DrawingStyle['block']>

/** What a finger can choose, in hundredths. The core accepts more. */
const FACTOR = { min: 50, max: 200, step: 5 }

const FONTS = [
  { value: 'sans', name: 'Simple' }, { value: 'serif', name: 'Classique' }, { value: 'narrow', name: 'Étroite' }, { value: 'hand', name: 'Manuscrite' },
] as const
const CUTS = [{ value: 'layers', name: 'Couches' }, { value: 'solid', name: 'Plein' }, { value: 'empty', name: 'Vide' }] as const
const TONES = [
  { colour: '#111111', name: 'Noir' }, { colour: '#5a5a5a', name: 'Gris foncé' }, { colour: '#8b8b86', name: 'Gris' }, { colour: '#c4beb2', name: 'Sable' },
  { colour: '#8c3b26', name: 'Brique' }, { colour: '#1f5a47', name: 'Vert' }, { colour: '#34506b', name: 'Bleu' },
]
/** What the drawings take when no colour is chosen. */
const USUAL = { layers: '#5a5a5a', solid: '#111111', empty: '#111111' }
const ENDS = [{ value: 'tick', name: 'Traits' }, { value: 'arrow', name: 'Flèches' }, { value: 'dot', name: 'Points' }] as const
const UNITS: Array<{ value: Dimensions['unit']; name: string }> = [{ value: 'm', name: 'Mètres : 2,60' }, { value: 'cm', name: 'Centimètres : 260' }]
const SHOWN: Array<{ value: Dimensions['show']; name: string }> = [{ value: 'all', name: 'Toutes' }, { value: 'outside', name: 'Autour' }, { value: 'none', name: 'Aucune' }]
const PARTS: ReadonlyArray<[Part, string]> = [
  ['furniture', 'Meubles'], ['room-names', 'Noms des pièces'], ['areas', 'Surfaces des pièces'], ['levels', 'Niveaux'], ['finishes', 'Finitions'],
  ['doors', 'Débattement des portes'], ['section-marks', 'Repères des coupes'], ['north', 'Nord'], ['scale-bar', 'Échelle graphique'],
]
const PLACES = [
  { value: 'right', name: 'Colonne', path: 'M33 4v28' }, { value: 'bottom', name: 'Bande', path: 'M4 25h40' }, { value: 'corner', name: 'Coin', path: 'M30 32V18h14' },
] as const

interface ChoicesProps {
  style: DrawingStyle
  /** Gives the reason in French when the style is refused, or null. */
  onChange(change: Partial<DrawingStyle>): string | null
}

/** Every choice of a style, one under the other. */
export function StyleChoices({ style, onChange }: ChoicesProps) {
  const { lines, texts, font, cut, dimensions: { ends } } = mannerOf(style)
  const { dimensions, hides = [], people = false, block } = style
  const { unit = 'm', show = 'all' } = dimensions ?? {}
  const measure = (change: Partial<Dimensions>) => void onChange({ dimensions: { ...dimensions, ...change } })
  return (
    <>
      <h3>Traits et textes</h3>
      <Factor label="Épaisseur des traits" value={lines} onChange={(next) => void onChange({ lines: next })} />
      <Factor label="Taille des textes" value={texts} onChange={(next) => void onChange({ texts: next })} />
      <Pictures label="Écriture" options={FONTS} value={font} onChange={(next) => void onChange({ font: next })}>
        {(value) => <StylePicture style={{ font: value }} shown="letters" />}
      </Pictures>

      <h3>Ce qui est coupé</h3>
      <Pictures label="Ce qui est coupé" options={CUTS} value={cut.look} onChange={(look) => void onChange({ cut: { ...cut, look } })}>
        {(look) => <StylePicture style={{ lines, cut: { ...cut, look } }} shown="wall" />}
      </Pictures>
      <Tones cut={cut} onChange={(next) => void onChange({ cut: next })} />

      <h3>Cotes</h3>
      <Choice<Dimensions['show']> label="Cotes dessinées" options={SHOWN} value={show} onChange={(next) => measure({ show: next })} />
      {show !== 'none' && (
        <>
          <Pictures label="Bouts des lignes de cote" options={ENDS} value={ends} onChange={(next) => measure({ ends: next })}>
            {(value) => <StylePicture style={{ lines, dimensions: { ends: value } }} shown="ends" />}
          </Pictures>
          <Choice<Dimensions['unit']> label="Unité des cotes" options={UNITS} value={unit} onChange={(next) => measure({ unit: next })} />
        </>
      )}

      <h3>Sur les dessins</h3>
      {PARTS.map(([part, name]) => (
        <Switch key={part} label={name} isOn={!hides.includes(part)} onChange={(isOn) => void onChange({ hides: isOn ? hides.filter((one) => one !== part) : [...hides, part] })} />
      ))}
      <Switch label="Personnes" isOn={people} onChange={(isOn) => void onChange({ people: isOn })} />

      <h3>Cartouche</h3>
      <BlockChoices block={block ?? {}} onChange={(change) => onChange({ block: { ...block, ...change } })} />
    </>
  )
}

/** The drawing follows when the finger leaves the slider: one gesture is one change. */
function Factor({ label, value, onChange }: { label: string; value: number; onChange(value: number): void }) {
  const [draft, setDraft] = useState<number | null>(null)
  const percent = draft ?? Math.round(value * 100)
  const commit = () => {
    if (draft !== null && draft !== Math.round(value * 100)) onChange(draft / 100)
    setDraft(null)
  }
  return (
    <div onPointerUp={commit} onPointerCancel={() => setDraft(null)} onKeyUp={commit} onBlur={commit}>
      <Slider label={label} {...FACTOR} value={percent} text={`${percent}\u00a0%`} onChange={setDraft} />
    </div>
  )
}

interface PicturesProps<T extends string> {
  label: string
  options: ReadonlyArray<{ value: T; name: string }>
  value: T
  onChange(value: T): void
  children(value: T): React.ReactNode
}

/** A few options that are easier to see than to read. */
const Pictures = <T extends string>({ label, options, value, onChange, children }: PicturesProps<T>) => (
  <div className="style-options" role="group" aria-label={label}>
    {options.map((option) => (
      <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>{children(option.value)}<span>{option.name}</span></button>
    ))}
  </div>
)

function Tones({ cut, onChange }: { cut: Cut; onChange(cut: Cut): void }) {
  const own = cut.colour && !TONES.some(({ colour }) => colour === cut.colour) ? cut.colour : null
  return (
    <>
      <div className="style-tones" role="group" aria-label="Couleur de ce qui est coupé">
        {TONES.map(({ colour, name }) => (
          <button key={colour} type="button" aria-label={name} aria-pressed={(cut.colour ?? USUAL[cut.look]) === colour} onClick={() => onChange({ ...cut, colour })}><span style={{ background: colour }} /></button>
        ))}
      </div>
      <ColourField label="Une autre couleur" value={own} onChange={(colour) => onChange({ ...cut, colour })} />
    </>
  )
}

function BlockChoices({ block, onChange }: { block: Block; onChange(change: Partial<Block>): string | null }) {
  const { place = 'right', logo, lines = [] } = block
  const [refusal, setRefusal] = useState<string | null>(null)
  const [isAdding, setIsAdding] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  async function take(picture: File) {
    const address = await logoFrom(picture)
    setRefusal(address ? onChange({ logo: address }) : `L'image ${quoted(picture.name)} ne s'ouvre pas. Essayez en PNG ou en JPEG.`)
  }

  return (
    <>
      <Pictures label="Place du cartouche" options={PLACES} value={place} onChange={(next) => void onChange({ place: next })}>
        {(value) => <svg className="style-place" viewBox="0 0 48 36" aria-hidden="true"><path d={`M4 4h40v28H4z${PLACES.find((one) => one.value === value)!.path}`} /></svg>}
      </Pictures>
      <div className="style-logo">
        {logo && <Logo address={logo} />}
        <button type="button" className="link" onClick={() => file.current?.click()}>{logo ? 'Changer le logo' : 'Ajouter un logo'}</button>
        {logo && <button type="button" className="icon-button" aria-label="Retirer le logo" onClick={() => void onChange({ logo: undefined } as Partial<Block>)}><Icon name="remove" /></button>}
        <input
          ref={file} type="file" accept="image/*" hidden onChange={(event) => {
            const [picture] = event.target.files ?? []
            event.target.value = ''
            if (picture) void take(picture)
          }}
        />
      </div>
      {refusal && <p className="refusal" role="alert">{typeset(refusal)}</p>}
      {lines.map(({ label, text }, i) => (
        <div key={i} className="style-line">
          <TextField label={label} value={text} placeholder="À compléter" onChange={(next) => onChange({ lines: lines.map((line, k) => (k === i ? { label, text: next } : line)) })} />
          <button type="button" className="icon-button" aria-label={`Retirer la ligne ${quoted(label)}`} onClick={() => void onChange({ lines: lines.filter((_, k) => k !== i) })}><Icon name="remove" /></button>
        </div>
      ))}
      <button type="button" className="link" onClick={() => setIsAdding(true)}>Ajouter une ligne</button>
      {isAdding && <NameDialog title="Nouvelle ligne du cartouche" label="Nom de la ligne, par exemple Phase ou Date" name="" action="Ajouter" onName={(label) => onChange({ lines: [...lines, { label, text: '' }] })} onClose={() => setIsAdding(false)} />}
    </>
  )
}

function Logo({ address }: { address: string }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const made = URL.createObjectURL(blobOf(address))
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [address])
  return <img src={url} alt="Logo" />
}
