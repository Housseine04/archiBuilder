import type { Mesh } from '../mesh'
import { bodyOf, type Body, type BuildId } from './builds'
import { handOf, seatedTop, shin, shoeOf, sits, sleeve, top, trouserLeg } from './dress'
import { LIGHT, SMALL, USUAL, type Detail } from './flesh'
import { hair, head } from './head'
import * as poses from './poses'
import { skeletonOf, type Pose, type Skeleton } from './skeleton'
import { CHAIR, shoulderBag, stick, wheelchair } from './things'
import type { Cut, Garment, Look, Part, Sitting } from './types'

/** Which colour a part of a figure has: that of a garment, of the body, or its own. */
export type Paint = Part | 'skin' | 'hair' | `#${string}`
export type Painted = Array<readonly [Paint, Mesh]>

export interface Figure {
  id: string
  /** In French. */
  name: string
  /** The first one is the usual one. */
  looks: readonly Look[]
  clothes(build: BuildId): readonly [Garment, Garment, Garment]
  make(build: BuildId, cut: Cut): Painted
  sits?: Omit<Sitting, 'fit'>
  isAgainstWall?: boolean
}

type Style = 'jumper' | 'jacket' | 'coat' | 'dress'

/** How far below the hips each top goes, in parts of the height, and how wide it is. */
const STYLES: Record<Style, { name: string; hems: readonly number[]; loose: number }> = {
  jumper: { name: 'Haut', hems: [0.034], loose: 0.007 },
  jacket: { name: 'Veste', hems: [0.062], loose: 0.013 },
  coat: { name: 'Manteau', hems: [0.215, 0.03], loose: 0.018 },
  dress: { name: 'Robe', hems: [0.285, 0.03], loose: 0.005 },
}

/** A body in its clothes. */
function dressed(body: Body, skeleton: Skeleton, style: Style, cut: Cut, detail: Detail = USUAL): Painted {
  const { hems, loose } = STYLES[style]
  const { legs, arms, chest } = skeleton
  const isSeated = sits(body, legs[0].hip, legs[0].knee)
  const downs = hems.slice(0, detail.isPlain ? 1 : undefined).map((down) => down * body.height)
  const shown = Math.max(0, (downs[0]! - 0.13) / body.thigh)
  return [
    ['first', isSeated ? seatedTop(body, skeleton, loose, detail) : top(body, skeleton, downs, loose, detail)],
    ...arms.map((arm, i) => ['first', sleeve(body, arm, chest, i === 0 ? -1 : 1, loose * 0.6, detail)] as const),
    ...legs.map((leg) => ['second', style === 'dress' ? shin(body, leg, detail) : trouserLeg(body, leg, 0.005, detail, shown)] as const),
    ...legs.map((leg) => ['third', shoeOf(body, leg, detail)] as const),
    ['skin', head(skeleton.head, body.head, body.neck, detail)],
    ...arms.filter(({ reach }) => !reach.isHidden).map((arm) => ['skin', handOf(body, arm, detail)] as const),
    ...hair(skeleton.head, body.head, cut, detail).map((mesh) => ['hair', mesh] as const),
  ]
}

const wears = (style: Style, first: string, second: string, third = '#2e2b2a', shoes = 'Chaussures'): readonly [Garment, Garment, Garment] => [
  { part: 'first', name: STYLES[style].name, colour: first },
  { part: 'second', name: style === 'dress' ? 'Collants' : 'Pantalon', colour: second },
  { part: 'third', name: shoes, colour: third },
]

const look = (build: BuildId, skin: Look['skin'], cut: Cut, tone: Look['tone']): Look => ({ build, skin, cut, tone })

/** The usual looks of the four adults. Each figure starts with another one, so that a group is not made of twins. */
const ADULTS = [
  look('woman', '2', 'bun', 'brown'), look('man', '4', 'short', 'black'), look('woman-full', '4', 'curly', 'black'), look('man-broad', '1', 'short', 'auburn'),
] as const
const from = (first: number): Look[] => [...ADULTS.slice(first), ...ADULTS.slice(0, first)]

interface Simple extends Omit<Figure, 'clothes' | 'make'> {
  pose(body: Body): Pose
  /** What a woman and a man wear in this figure. */
  styles: readonly [woman: Style, man: Style]
  colours: readonly [first: string, second: string]
  more?(body: Body, skeleton: Skeleton): Painted
  shoes?: string
}

/** One person, with what it carries. */
const single = ({ pose, styles, colours, more, shoes, ...figure }: Simple): Figure => {
  const styleOf = (build: BuildId) => styles[build.includes('woman') ? 0 : 1]
  return {
    ...figure,
    clothes: (build) => wears(styleOf(build), ...colours, undefined, shoes),
    make(build, cut) {
      const body = bodyOf(build)
      const skeleton = skeletonOf(body, pose(body))
      return [...dressed(body, skeleton, styleOf(build), cut), ...(more?.(body, skeleton) ?? [])]
    },
  }
}

/** The child wears the colours of the adult the other way round. */
const swapped = (paint: Paint): Paint => (paint === 'first' ? 'second' : paint === 'second' ? 'first' : paint)

const SEAT = { chair: 0.46, sofa: 0.44, table: 0.75 }

export const figures: readonly Figure[] = [
  single({ id: 'person-standing', name: 'Debout', looks: from(0), pose: poses.standing, styles: ['dress', 'jumper'], colours: ['#7f8b7d', '#3a4048'] }),
  single({ id: 'person-talking', name: 'En conversation', looks: from(1), pose: poses.talking, styles: ['jacket', 'jacket'], colours: ['#56636b', '#c9bda6'] }),
  single({ id: 'person-walking', name: 'En marche', looks: from(2), pose: poses.walking, styles: ['coat', 'coat'], colours: ['#a9705a', '#33383f'] }),
  single({
    id: 'person-bag', name: 'Avec un sac', looks: from(3), pose: poses.strolling, styles: ['jumper', 'jumper'], colours: ['#e0d8c8', '#4a5a66'],
    more: (body, skeleton) => [['third', shoulderBag(body, skeleton)]], shoes: 'Sac et chaussures',
  }),
  single({ id: 'person-leaning', name: 'Adossé à un mur', looks: from(1), pose: poses.leaning, styles: ['jumper', 'jumper'], colours: ['#b89a5c', '#3a4048'], isAgainstWall: true }),
  single({
    id: 'person-seated', name: 'Assis sur une chaise', looks: from(0), pose: (body) => poses.seated(body, SEAT.chair), styles: ['jumper', 'jumper'], colours: ['#8d5344', '#39434d'],
    sits: { height: SEAT.chair, on: 'chair' },
  }),
  single({
    id: 'person-sofa', name: 'Assis dans un canapé', looks: from(2), pose: (body) => poses.lounging(body, SEAT.sofa), styles: ['jumper', 'jumper'], colours: ['#cdbfa6', '#4a5560'],
    sits: { height: SEAT.sofa, on: 'sofa' },
  }),
  single({
    id: 'person-table', name: 'Assis à table', looks: from(3), pose: (body) => poses.atTable(body, SEAT.chair, SEAT.table), styles: ['jumper', 'jumper'], colours: ['#7f8b7d', '#3a4048'],
    sits: { height: SEAT.chair, on: 'table' },
  }),
  {
    id: 'person-with-child', name: 'Avec un enfant', looks: from(0),
    clothes: () => wears('coat', '#4d6370', '#c2b194'),
    make(build, cut) {
      const [adult, child] = [bodyOf(build), bodyOf('child-4')]
      const pose = poses.handInHand(adult, child)
      const [tall, small] = [skeletonOf(adult, pose.adult), skeletonOf(child, pose.child)]
      return [...dressed(adult, tall, 'coat', cut, LIGHT), ...dressed(child, small, 'jumper', 'short', SMALL).map(([paint, mesh]) => [swapped(paint), mesh] as const)]
    },
  },
  single({
    id: 'person-child', name: 'Enfant', looks: [look('child-7', '2', 'bob', 'auburn'), look('child-4', '4', 'curly', 'black'), look('child-10', '3', 'short', 'black')],
    pose: poses.skipping, styles: ['jumper', 'jumper'], colours: ['#c39a4b', '#4d6370'],
  }),
  single({
    id: 'person-older', name: 'Personne âgée', looks: [look('older-woman', '1', 'bob', 'white'), look('older-man', '3', 'short', 'grey')],
    pose: poses.withStick, styles: ['coat', 'jacket'], colours: ['#8b7f8c', '#45484a'],
    more: (body, skeleton) => [['#4b3d33', stick(skeleton, body.hand)]],
  }),
  {
    id: 'person-wheelchair', name: 'En fauteuil roulant', looks: from(1),
    clothes: () => wears('jumper', '#4f6b62', '#39434d'),
    make(build, cut) {
      const body = bodyOf(build)
      const { dark, light } = wheelchair()
      return [...dressed(body, skeletonOf(body, poses.rolling(body, CHAIR)), 'jumper', cut, LIGHT), ['#26282a', dark], ['#b4b8ba', light]]
    },
  },
]
