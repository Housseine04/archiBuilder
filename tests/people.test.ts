import { describe, expect, test } from 'vitest'
import type { Item, Point } from '../src/core/types'
import { isPerson, modelOf, models, people, personOf, seatsAround, silhouetteOf, sizeOf, type LibraryPiece, type Person } from '../src/library'
import { CUTS, seatedOn, seatsOf, SKINS, TONES, variantOf } from '../src/library/people'
import { area } from '../src/plan/polygon'

const builds = people.flatMap((person) => person.variants.map(({ id }) => ({ name: `${person.name}, ${id}`, person, build: id })))
const styled = builds.flatMap(({ name, person, build }) => CUTS.map(({ id: cut }) => ({ name: `${name}, ${cut}`, person, variant: `${build}.3.${cut}.brown` })))

type Spot = readonly [number, number, number]
const spotsOf = ({ positions }: Pick<LibraryPiece, 'positions'>): Spot[] =>
  Array.from({ length: positions.length / 3 }, (_, i) => [positions[3 * i]!, positions[3 * i + 1]!, positions[3 * i + 2]!])
const trianglesOf = (pieces: readonly LibraryPiece[]): Array<readonly [Spot, Spot, Spot]> => pieces.flatMap((piece) => {
  const spots = spotsOf(piece)
  return Array.from({ length: piece.indices.length / 3 }, (_, i) => [0, 1, 2].map((k) => spots[piece.indices[3 * i + k]!]!) as unknown as readonly [Spot, Spot, Spot])
})
const extent = (pieces: readonly LibraryPiece[], axis: 0 | 1 | 2, where: (spot: Spot) => boolean = () => true): [number, number] => {
  const values = pieces.flatMap(spotsOf).filter(where).map((spot) => spot[axis])
  return [Math.min(...values), Math.max(...values)]
}

/** Sides of triangles without a neighbour that turns the other way. A closed volume has none. */
function openSides({ indices }: LibraryPiece): number {
  const sides = new Set<string>()
  for (let i = 0; i < indices.length; i += 3) for (let k = 0; k < 3; k++) sides.add(`${indices[i + k]}-${indices[i + ((k + 1) % 3)]}`)
  return indices.length - sides.size + [...sides].filter((side) => !sides.has(side.split('-').reverse().join('-'))).length
}

/** Volume of each separate body, positive when its faces look outwards. */
function volumes(piece: LibraryPiece): number[] {
  const parent = Array.from({ length: piece.positions.length / 3 }, (_, i) => i)
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)))
  for (let i = 0; i < piece.indices.length; i += 3) for (const k of [1, 2]) parent[root(piece.indices[i]!)] = root(piece.indices[i + k]!)
  const bodies = new Map<number, number>()
  trianglesOf([piece]).forEach(([a, b, c], i) => {
    const volume = (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
    const body = root(piece.indices[3 * i]!)
    bodies.set(body, (bodies.get(body) ?? 0) + volume)
  })
  return [...bodies.values()]
}

describe('the figures', () => {
  test('there are twelve, by posture and age, in a group of their own', () => {
    expect(people.map(({ name }) => name)).toEqual([
      'Debout', 'En conversation', 'En marche', 'Avec un sac', 'Adossé à un mur', 'Assis sur une chaise', 'Assis dans un canapé', 'Assis à table',
      'Avec un enfant', 'Enfant', 'Personne âgée', 'En fauteuil roulant',
    ])
    expect(new Set(people.map(({ group }) => group))).toEqual(new Set(['Personnes']))
    expect(models.filter(({ id }) => isPerson(id))).toEqual([])
    expect(modelOf('person-walking')?.name).toBe('En marche')
    expect(isPerson('chair')).toBe(false)
  })

  test.each(styled)('$name: closed volumes, fewer than 700 triangles', ({ person, variant }) => {
    const pieces = person.build(variant)
    for (const piece of pieces) {
      expect(openSides(piece)).toBe(0)
      expect(Math.min(...volumes(piece))).toBeGreaterThan(0)
    }
    expect(trianglesOf(pieces).length).toBeLessThan(700)
  })

  test.each(builds)('$name: stands on the floor, in the middle of its place', ({ person, build }) => {
    const [width, depth, height] = person.sizeOf(build)
    for (const { id: cut } of CUTS) {
      const pieces = person.build(`${build}.1.${cut}`)
      const [[left, right], [front, back], [low, high]] = [extent(pieces, 0), extent(pieces, 1), extent(pieces, 2)]
      expect(Math.abs(low)).toBeLessThan(0.012)
      expect(Math.max(-left, right)).toBeLessThanOrEqual(width / 2 + 1e-6)
      expect(Math.max(-front, back)).toBeLessThanOrEqual(depth / 2 + 1e-6)
      expect(high).toBeLessThanOrEqual(height + 1e-6)
      expect(high).toBeGreaterThan(height - 0.05)
    }
  })

  test('true sizes', () => {
    const tall = (id: string, build: string) => personOf(id)!.sizeOf(build)[2]
    // Hair adds at most 3 cm to a height of 1.68 m, 1.80 m, 1.03 m and 1.23 m.
    for (const [id, build, height] of [['person-standing', 'woman', 1.68], ['person-standing', 'man', 1.8], ['person-child', 'child-4', 1.03], ['person-child', 'child-7', 1.23]] as const) {
      expect(tall(id, build)).toBeGreaterThan(height - 0.03)
      expect(tall(id, build)).toBeLessThan(height + 0.03)
    }
    // On a seat of 0.46 m, the top of the head of a man of 1.80 m is between 1.35 and 1.45 m above the floor.
    expect(tall('person-seated', 'man')).toBeGreaterThan(1.35)
    expect(tall('person-seated', 'man')).toBeLessThan(1.45)
    // A wheelchair goes through a door of 0.80 m.
    expect(personOf('person-wheelchair')!.size[0]).toBeLessThan(0.7)
  })

  test('looks towards -y: the knees of who sits are in front of the head', () => {
    const pieces = personOf('person-seated')!.build('man')
    const [, head] = extent(pieces, 1, ([, , z]) => z > 1.2)
    const [knees] = extent(pieces, 1, ([, , z]) => z > 0.4 && z < 0.55)
    expect(knees).toBeLessThan(head - 0.4)
  })
})

describe('the look of a person', () => {
  const standing = personOf('person-standing')!

  test('a build alone wears its usual look, and a word that is not known changes nothing', () => {
    expect(standing.look()).toEqual(standing.look('woman'))
    expect(standing.look('woman.9.bald.green.zz')).toEqual(standing.look('woman'))
    expect(standing.look('nobody').build).toBe('woman')
  })

  test('the variant keeps the build, the skin, the hair and two colours', () => {
    const look = { build: 'man', skin: '5', cut: 'curly', tone: 'grey', second: '#123456', third: undefined } as const
    expect(variantOf(look)).toBe('man.5.curly.grey.123456')
    expect(standing.look(variantOf(look))).toEqual(look)
    expect(standing.look(variantOf({ ...look, second: undefined, third: '#abcdef' }))).toEqual({ ...look, second: undefined, third: '#abcdef' })
  })

  test('the colour of the item goes to the first garment, and the others follow the variant', () => {
    expect(standing.clothes('man').map(({ name }) => name)).toEqual(['Haut', 'Pantalon', 'Chaussures'])
    expect(standing.clothes('woman').map(({ name }) => name)).toEqual(['Robe', 'Collants', 'Chaussures'])
    const pieces = standing.build('man.5.short.grey.123456.abcdef')
    const [jumper] = standing.clothes('man')
    expect(pieces.filter(({ tint }) => tint).map(({ colour }) => colour)).toEqual([jumper!.colour])
    const colours = pieces.map(({ colour }) => colour)
    expect(colours).toContain('#123456')
    expect(colours).toContain('#abcdef')
    expect(colours).toContain(SKINS.find(({ id }) => id === '5')!.colour)
    expect(colours).toContain(TONES.find(({ id }) => id === 'grey')!.colour)
  })
})

describe('on the seats of the library', () => {
  /** The highest point of an object above a place. */
  function topAt(pieces: readonly LibraryPiece[], x: number, y: number): number {
    return trianglesOf(pieces).reduce((best, [a, b, c]) => {
      const size = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
      if (Math.abs(size) < 1e-9) return best
      const s = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / size
      const t = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / size
      return s < 0 || t < 0 || s + t > 1 ? best : Math.max(best, a[2] + s * (b[2] - a[2]) + t * (c[2] - a[2]))
    }, 0)
  }
  const seats = ['chair', 'sofa', 'armchair'].flatMap((id) => modelOf(id)!.variants.flatMap((variant) =>
    seatsOf(id, variant.id).map((place, i) => ({ name: `${id}, ${variant.id}, place ${i + 1}`, id, variant: variant.id, place }))))
  const itemAt = (model: string, variant: string, at: Point = [0, 0], rotation = 0): Item => ({ id: 'seat', type: 'item', storey: 'ground', model, variant, at, rotation })

  test('a chair has one place, a sofa as many as its name says, a stool none for these figures', () => {
    expect(seats.map(({ name }) => name.replace(/, place \d/, ''))).toEqual([
      'chair, dining', 'chair, arms', 'sofa, three', 'sofa, three', 'sofa, three', 'sofa, two', 'sofa, two',
      'sofa, corner-right', 'sofa, corner-right', 'sofa, corner-left', 'sofa, corner-left', 'armchair, usual',
    ])
    expect(seatsOf('table-rect')).toEqual([])
  })

  test.each(seats)('$name is where the volume of the seat is', ({ id, variant, place }) => {
    const pieces = modelOf(id)!.build(variant)
    // In the middle of the seat, and a little behind the face of its back.
    expect(topAt(pieces, place.x + 0.013, (place.front + place.back) / 2 - 0.02)).toBeCloseTo(place.height, 1)
    expect(Math.abs(topAt(pieces, place.x + 0.013, place.front + 0.15) - place.height)).toBeLessThan(0.02)
    expect(topAt(pieces, place.x + 0.013, place.back + 0.05)).toBeGreaterThan(place.height + 0.1)
  })

  const sitters = seats.filter(({ name }) => !name.startsWith('sofa, two, place 2')).flatMap((seat) => people.filter(({ sits }) => sits && (sits.on === 'sofa') === (seat.place.on === 'sofa'))
    .flatMap((person) => person.variants.map(({ id }) => ({ ...seat, name: `${person.name}, ${id}, on ${seat.name}`, person, build: id }))))

  test.each(sitters)('$name', ({ person, build, id, variant, place }) => {
    const seated = seatedOn(person, build, itemAt(id, variant), place)!
    const body = person.build(build).map((piece) => ({ ...piece, positions: piece.positions.map((value, i) => value + (i % 3 < 2 ? seated.at[i % 3]! : 0)) }))
    const seat = modelOf(id)!.build(variant)
    // The hips rest on the seat: what is lowest of them is at its height, to 3 cm.
    const hips = body.flatMap(spotsOf).filter(([, y, z]) => y > place.front + 0.1 && y < place.back && z > 0.3 && z < 0.7).map(([, , z]) => z)
    expect(Math.abs(Math.min(...hips) - place.height)).toBeLessThan(0.03)
    // The calves hang in front of it, and the feet are on the floor.
    const [, calves] = extent(body, 1, ([, , z]) => z < 0.25)
    expect(calves).toBeLessThan(place.front + 0.03)
    // The back stays in front of the backrest. It may sink 5 cm into a cushion.
    const highest = Math.max(...seat.flatMap(spotsOf).map(([, , z]) => z))
    const [, back] = extent(body, 1, ([x, , z]) => z > place.height + 0.02 && z < highest && Math.abs(x - place.x) < 0.2)
    expect(back).toBeLessThan(place.back + 0.05 + (place.on === 'chair' ? 0 : 0.03))
  })

  test('someone at a table has the hands on it', () => {
    const pieces = personOf('person-table')!.build('man')
    // The hands are the part of the skin that is furthest ahead. A table of the library is 0.74 or 0.75 m high.
    const skin = pieces.find(({ colour }) => SKINS.some((one) => one.colour === colour))!
    const [hands] = extent([skin], 2, ([, y]) => y < -0.1)
    expect(hands).toBeGreaterThan(0.74)
    expect(hands).toBeLessThan(0.78)
  })

  test('follows a seat that is turned', () => {
    const person = personOf('person-seated')!
    const [x, y] = seatedOn(person, 'man', itemAt('chair', 'dining'), seatsOf('chair', 'dining')[0]!)!.at
    const turned = seatedOn(person, 'man', itemAt('chair', 'dining', [5, 2], 90), seatsOf('chair', 'dining')[0]!)!
    // A quarter turn brings (x, y) to (-y, x).
    expect(turned.at[0]).toBeCloseTo(5 - y)
    expect(turned.at[1]).toBeCloseTo(2 + x)
    expect(turned.rotation).toBe(90)
  })

  test('only on a seat of its kind and height, the nearest place first', () => {
    const [chair, lounge] = [personOf('person-seated')!, personOf('person-sofa')!]
    const [sofa, stool] = [itemAt('sofa', 'three'), itemAt('chair', 'stool')]
    expect(seatsAround(chair, 'man', [sofa, stool], [0, 0], 5)).toEqual([])
    // A chair made twice as high is not a seat for anyone.
    expect(seatsAround(chair, 'man', [{ ...itemAt('chair', 'dining'), scale: [1, 1, 2] }], [0, 0], 5)).toEqual([])
    const places = seatsAround(lounge, 'man', [sofa], [0.7, 0], 5).map(({ at }) => at[0])
    expect(places).toEqual([0.62, 0, -0.62])
    expect(seatsAround(lounge, 'man', [sofa], [0.62, 0], 0.3)).toHaveLength(1)
  })
})

describe('on paper', () => {
  const itemOf = (person: Person, variant: string, rest: Partial<Item> = {}): Item => ({ id: 'someone', type: 'item', storey: 'ground', model: person.id, variant, at: [3, 4], rotation: 0, ...rest })
  const sum = (silhouette: ReturnType<typeof silhouetteOf>) => silhouette.reduce((total, polygon) => total + area(polygon), 0)
  const bounds = (silhouette: ReturnType<typeof silhouetteOf>, axis: 0 | 1) => {
    const values = silhouette.flatMap(({ outer }) => outer.map((corner) => corner[axis]))
    return [Math.min(...values), Math.max(...values)] as const
  }
  const [TO_NORTH, TO_SOUTH, TO_EAST] = [[0, 1], [0, -1], [1, 0]] as const

  test.each(builds)('$name: its symbol on a plan is closed, has a head, and keeps to its place', ({ person, build }) => {
    const [width, depth] = sizeOf(modelOf(person.id)!, build)
    const symbol = modelOf(person.id)!.symbol(build)
    expect(symbol.length).toBeGreaterThanOrEqual(2)
    for (const { points, closed } of symbol) {
      expect(closed).toBe(true)
      for (const [x, y] of points) {
        expect(Math.abs(x)).toBeLessThanOrEqual(width / 2 + 1e-4)
        expect(Math.abs(y)).toBeLessThanOrEqual(depth / 2 + 1e-4)
      }
    }
  })

  test.each(builds)('$name: one tone from any side, as tall as it is', ({ person, build }) => {
    const [width, depth, height] = person.sizeOf(build)
    for (let angle = 0; angle < 360; angle += 45) {
      const silhouette = silhouetteOf(itemOf(person, build), [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)])
      const [[low, high], [left, right]] = [bounds(silhouette, 1), bounds(silhouette, 0)]
      expect(Math.abs(low)).toBeLessThan(0.012)
      expect(high).toBeGreaterThan(height - 0.05)
      expect(right - left).toBeLessThanOrEqual(Math.hypot(width, depth) + 1e-3)
      // More than a quarter of its frame, and not all of it: it is a person, and not a box.
      const frame = (right - left) * (high - low)
      expect(sum(silhouette)).toBeGreaterThan(frame * 0.25)
      expect(sum(silhouette)).toBeLessThan(frame * 0.85)
    }
  }, 20_000)

  test('is the same from the other side, as in a mirror', () => {
    const walker = itemOf(personOf('person-walking')!, 'man')
    const [south, north] = [silhouetteOf(walker, TO_NORTH), silhouetteOf(walker, TO_SOUTH)]
    expect(sum(south)).toBeCloseTo(sum(north), 2)
    expect(bounds(south, 0)[0]).toBeCloseTo(-bounds(north, 0)[1], 2)
  })

  test('the picture goes to the right of someone who looks', () => {
    // Looking to the north, east is to the right: what is at +x stays at the right.
    const talker = itemOf(personOf('person-bag')!, 'man')
    const pieces = personOf('person-bag')!.build('man')
    const [left, right] = extent(pieces, 0)
    const [from, to] = bounds(silhouetteOf(talker, TO_NORTH), 0)
    expect(from).toBeCloseTo(left, 2)
    expect(to).toBeCloseTo(right, 2)
    // Looking to the east, south is to the right: what is ahead, towards -y, is at the right.
    const [front] = extent(pieces, 1)
    expect(bounds(silhouetteOf(talker, TO_EAST), 0)[1]).toBeCloseTo(-front, 2)
  })

  test('follows the rotation and the size of the item', () => {
    const walker = personOf('person-walking')!
    const [straight, turned] = [silhouetteOf(itemOf(walker, 'man'), TO_NORTH), silhouetteOf(itemOf(walker, 'man', { rotation: 90 }), [-1, 0])]
    // Turned by a quarter and seen from a quarter further on, nothing changes.
    expect(sum(turned)).toBeCloseTo(sum(straight), 4)
    const larger = silhouetteOf(itemOf(walker, 'man', { scale: [2, 1, 1.5] }), TO_NORTH)
    // Twice as wide and once and a half as tall: 3 times the surface.
    expect(sum(larger)).toBeCloseTo(3 * sum(straight), 3)
  })

  test('the stick of an older person is in the picture', () => {
    const older = itemOf(personOf('person-older')!, 'older-man')
    const fromSide = silhouetteOf(older, TO_EAST)
    // At 20 cm above the floor, the line across the legs and the stick is cut in at least two places.
    const crossings = fromSide.flatMap(({ outer }) => outer.filter(([, v], i) => { const next = outer[(i + 1) % outer.length]!; return (v - 0.2) * (next[1] - 0.2) < 0 }))
    expect(crossings.length).toBeGreaterThanOrEqual(4)
  })
})
