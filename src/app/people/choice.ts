import { personOf, variantOf, type Look, type Person, type PersonChoice } from '../../library/people'
import type { Part } from '../../library/people/types'

/** What the variant says of a person, as short as possible: one in its usual look is only a build. */
function dressed(person: Person, look: Look, colour: string | undefined): PersonChoice {
  const variant = variantOf(look)
  return { model: person.id, variant: variant === variantOf(person.look(look.build)) ? look.build : variant, ...(colour !== undefined && { colour }) }
}

/** What differs from the usual look of a build was chosen by the architect, and stays when something else changes. */
function chosenIn(person: Person, variant: string | undefined): Partial<Look> {
  const look = person.look(variant)
  const usual = person.look(look.build)
  return Object.fromEntries(Object.entries(look).filter(([key, value]) => value !== undefined && value !== usual[key as keyof Look]))
}

/** Another posture for the same person: the same build when it exists, the same skin and hair. Its clothes are those of the new figure. */
export function withPosture(choice: PersonChoice | null, model: string): PersonChoice {
  const person = personOf(model)!
  const before = choice && personOf(choice.model)
  const { build } = before?.look(choice?.variant) ?? {}
  if (!before || !person.variants.some(({ id }) => id === build)) return dressed(person, person.look(), undefined)
  const { skin, cut, tone } = before.look(choice?.variant)
  return dressed(person, { ...person.look(build), skin, cut, tone }, undefined)
}

/** Another build, skin or hair. */
export function withLook(choice: PersonChoice, change: Partial<Pick<Look, 'build' | 'skin' | 'cut' | 'tone'>>): PersonChoice {
  const person = personOf(choice.model)!
  const look = person.look(choice.variant)
  return dressed(person, { ...person.look(change.build ?? look.build), ...chosenIn(person, choice.variant), ...change }, choice.colour)
}

/** Another colour for a garment, or its usual one. */
export function withColour(choice: PersonChoice, part: Part, colour: string | undefined): PersonChoice {
  const person = personOf(choice.model)!
  const look = person.look(choice.variant)
  return part === 'first' ? dressed(person, look, colour) : dressed(person, { ...look, [part]: colour }, choice.colour)
}

/** Each garment, its colour and the one that it has when nothing is chosen. */
export function garmentsOf({ model, variant, colour }: PersonChoice): Array<{ part: Part; name: string; colour: string; usual: string }> {
  const person = personOf(model)!
  const usual = person.clothes(person.look(variant).build)
  return person.clothes(variant).map((garment, i) => ({ ...garment, colour: garment.part === 'first' ? colour ?? garment.colour : garment.colour, usual: usual[i]!.colour }))
}
