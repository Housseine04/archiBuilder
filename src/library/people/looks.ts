import type { Cut, Look, Skin, Tone } from './types'

export const SKINS: ReadonlyArray<{ id: Skin; name: string; colour: string }> = [
  { id: '1', name: 'Très claire', colour: '#e6c3a9' },
  { id: '2', name: 'Claire', colour: '#d6a684' },
  { id: '3', name: 'Mate', colour: '#b98560' },
  { id: '4', name: 'Brune', colour: '#8a5c40' },
  { id: '5', name: 'Foncée', colour: '#5d3e2e' },
]

export const CUTS: ReadonlyArray<{ id: Cut; name: string }> = [
  { id: 'short', name: 'Courts' },
  { id: 'bob', name: 'Au carré' },
  { id: 'long', name: 'Longs' },
  { id: 'bun', name: 'Chignon' },
  { id: 'curly', name: 'Bouclés' },
  { id: 'shaved', name: 'Ras' },
]

export const TONES: ReadonlyArray<{ id: Tone; name: string; colour: string }> = [
  { id: 'black', name: 'Noirs', colour: '#26211f' },
  { id: 'brown', name: 'Bruns', colour: '#46311f' },
  { id: 'auburn', name: 'Châtains', colour: '#6f4a30' },
  { id: 'blond', name: 'Blonds', colour: '#b3925f' },
  { id: 'grey', name: 'Gris', colour: '#85827d' },
  { id: 'white', name: 'Blancs', colour: '#d3cfc7' },
]

const colourIn = (list: ReadonlyArray<{ id: string; colour: string }>, id: string) => list.find((one) => one.id === id)!.colour
export const skinColour = (skin: Skin): string => colourIn(SKINS, skin)
export const hairColour = (tone: Tone): string => colourIn(TONES, tone)

const bare = (colour = '') => colour.slice(1)

/** As an item keeps it: « woman.3.bun.black », then the colours of the second and third garments when they are chosen. */
export const variantOf = ({ build, skin, cut, tone, second, third }: Look): string =>
  [build, skin, cut, tone, bare(second), bare(third)].join('.').replace(/\.+$/, '')

/** What a variant says. What it does not say, or says with a word that is not known, is the usual look of its build. */
export function lookOf(variant: string | undefined, usual: (build: string | undefined) => Look): Look {
  const [build, skin, cut, tone, second, third] = variant?.split('.') ?? []
  const own = usual(build)
  const known = <T extends string>(list: ReadonlyArray<{ id: T }>, id: string | undefined, other: T) => list.find((one) => one.id === id)?.id ?? other
  const colour = (digits = '') => (/^[0-9a-f]{6}$/i.test(digits) ? `#${digits}` : undefined)
  return {
    build: own.build, skin: known(SKINS, skin, own.skin), cut: known(CUTS, cut, own.cut), tone: known(TONES, tone, own.tone),
    second: colour(second), third: colour(third),
  }
}
