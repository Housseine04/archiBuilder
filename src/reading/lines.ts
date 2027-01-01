import { LIMITS, RULES } from '../core/check'
import { models } from '../library'
import type { Point } from '../core/types'
import { figureOf, metres } from './figures'
import { VOID, type Drawn, type Figured, type KeptReading, type Kind, type Part, type Problem, type Reading, type Thing, type Unit } from './types'

/** What Claude does not say about its certainty. */
const UNSAID = 0.8
const MOST_LINES = 800
const MOST_TEXT = 80
/** How far beyond the edge of a picture a point may be, in its pixels: a hand that points at the edge. */
const EDGE = 3

type Body<T> = T extends Thing ? Omit<T, 'id' | 'at' | 'certainty' | 'others'> & { at?: Point; id?: string } : never

/** Reads the lines of Claude. A line that is not understood is left out and said, and the others stay. */
export function readLines({ lines, parts }: Pick<KeptReading, 'lines' | 'parts'>): { reading: Reading; problems: Problem[] } {
  const reading: Reading = { shows: null, unit: null, things: [] }
  const problems: Problem[] = []
  const counts = new Map<Kind, number>()
  for (const [index, line] of written(lines)) {
    try {
      const words = new Words(line, parts)
      const word = words.word('un mot')
      if (word === 'vu') continue
      if (word === 'feuille') {
        reading.shows = { kind: words.one(SHOWS), ...optional('name', words.text()), certainty: words.certainty() }
        reading.unit = words.maybeOne(UNITS) ?? null
        words.end()
        continue
      }
      const read = Object.hasOwn(THINGS, word) ? THINGS[word]! : refuse(`« ${word} » n'est pas un mot prévu`)
      const body = read(words)
      const certainty = words.certainty()
      words.end()
      const nth = (counts.get(body.kind) ?? 0) + 1
      counts.set(body.kind, nth)
      const { id = `${body.kind}${nth}`, at = placeOf(body), ...rest } = body
      if (reading.things.some((thing) => thing.id === id)) refuse(`« ${id} » est écrit deux fois`)
      if (rest.kind === 'opening' && rest.wall && !reading.things.some((thing) => thing.id === rest.wall)) refuse(`le mur « ${rest.wall} » n'est pas écrit plus haut`)
      reading.things.push({ id, at, certainty, ...rest, ...(Object.keys(words.others).length > 0 && { others: words.others }) } as Thing)
    } catch (error) {
      if (!(error instanceof Unreadable)) throw error
      problems.push({ line: index, text: error.message })
    }
  }
  if (lines.split('\n').length > MOST_LINES) problems.push({ line: MOST_LINES + 1, text: 'il y a trop de lignes : la suite est laissée de côté' })
  return { reading, problems }
}

/** What is wrong with the codes, in French. A picture that was used without its code was not looked at. */
export function codesProblem({ lines, parts }: Pick<KeptReading, 'lines' | 'parts'>): string | null {
  const seen = new Map<number, string>()
  const used = new Set([1])
  for (const [, line] of written(lines)) {
    const said = /^vu\s+(\d+)\s+(\S+)$/.exec(line)
    if (said) seen.set(Number(said[1]), said[2]!.toUpperCase())
    else for (const [, picture] of line.replace(QUOTED, '').matchAll(/(?<!\S)(\d+):/g)) used.add(Number(picture))
  }
  for (const [picture, code] of seen) if (parts[picture - 1]?.code !== code) return `Le code de l'image ${picture} n'est pas le bon. Cette lecture est peut-être celle d'une autre feuille.`
  const missing = [...used].sort((a, b) => a - b).find((picture) => parts[picture - 1] && !seen.has(picture))
  return missing === undefined ? null : `Il manque le code de l'image ${missing}.`
}

/** The lines that hold something, with their numbers. Lists and blocks of code are dressings that Claude likes to add. */
function written(lines: string): Array<readonly [number, string]> {
  const all = lines.split(/\r?\n/).slice(0, MOST_LINES)
  const isFence = (line: string) => line.trimStart().startsWith('```')
  /** Around a block, Claude talks to the architect. */
  let isTalk = all.some(isFence)
  return all.flatMap((line, i) => {
    if (isFence(line)) {
      isTalk = !isTalk
      return []
    }
    const text = line.replace(/[“”«»]/g, '"').replace(/^\s*[-*•]\s+/, '').trim()
    return text === '' || (isTalk && !isWord(text.split(/\s/, 1)[0]!)) ? [] : [[i + 1, text] as const]
  })
}

const isWord = (word: string) => word === 'vu' || word === 'feuille' || Object.hasOwn(THINGS, word)

const QUOTED = /"[^"]*"/g
/** The fewest points that go around something. */
const OUTLINE = 3
const SHOWS = { plan: 'plan', coupe: 'section', facade: 'elevation' } as const
const UNITS: Record<string, Unit> = { m: 'm', cm: 'cm', mm: 'mm' }
const ROLES = { ext: 'external', porteur: 'bearing', cloison: 'partition' } as const
const APART = { voisin: 'neighbour', rue: 'street', autre: 'other' } as const
const MODELS = Object.fromEntries(models.map(({ id }) => [id, id]))

const opening = (type: 'door' | 'window' | 'glazed' | 'void') => (words: Words): Body<Thing> => {
  const wall = words.maybeName()
  return {
    kind: 'opening', type, ...optional('wall', wall), ends: words.ends(), ...optional('swing', words.after('vers', () => words.point())),
    ...words.figures({ l: 'width', h: 'height', a: 'sill' }),
  }
}
const room = (use: 'interior' | 'terrace') => (words: Words): Body<Thing> =>
  ({ kind: 'room', use, at: words.point(), name: words.text() ?? refuse('il faut un nom entre guillemets'), ...optional('area', words.text()) })
/** A cross on a plan often has no name. */
const open = (words: Words): Body<Thing> => ({ kind: 'room', use: 'void', at: words.point(), name: words.text() ?? VOID })

/** One line for each thing, as `guide.ts` explains them to Claude. */
const THINGS: Record<string, (words: Words) => Body<Thing>> = {
  cote: (words) => ({ kind: 'figure', ends: words.ends(), text: words.figure('text') }),
  niveau: (words) => ({ kind: 'level', at: words.point(), text: words.figure('text'), ...optional('name', words.text()) }),
  mur: (words) => ({
    kind: 'wall', id: words.name(), role: words.one(ROLES), ...words.line(2), ...words.figures({ ep: 'thickness' }),
  }),
  porte: opening('door'), fenetre: opening('window'), baie: opening('glazed'), passage: opening('void'),
  piece: room('interior'), terrasse: room('terrace'), vide: open,
  limite: (words) => ({ kind: 'limit', ...words.line(2) }),
  escalier: (words) => ({
    kind: 'stair', ...words.line(2), ...counted(words.figures({ l: 'width', n: 'risers' })), ...optional('steps', words.after('marches', () => [words.count(), words.count()] as const)),
  }),
  poteau: (words) => ({ kind: 'block', type: 'pillar', ends: words.ends() }),
  ascenseur: (words) => ({ kind: 'block', type: 'lift', ends: words.ends() }),
  garde: (words) => ({ kind: 'railing', ...words.line(2), ...words.figures({ h: 'height' }) }),
  plancher: (words) => ({ kind: 'slab', ...words.outline() }),
  tremie: (words) => ({ kind: 'hole', ...words.outline() }),
  toit: (words) => {
    const outline = words.outline()
    return { kind: 'roof', ...outline, ...optional('slopes', words.after('pentes', () => outline.points.map(() => words.slope()))) }
  },
  dalle: (words) => ({ kind: 'floor', ends: words.ends(), ...words.figures({ ep: 'thickness' }) }),
  coupe: (words) => ({ kind: 'section', ends: words.ends(), name: words.text() ?? refuse('il faut un nom entre guillemets') }),
  meuble: (words) => ({ kind: 'item', at: words.point(), model: words.one(MODELS), rotation: words.number() }),
  hors: (words) => ({ kind: 'apart', ends: words.ends(), what: words.one(APART) }),
  illisible: (words) => ({ kind: 'unreadable', at: words.point(), text: words.text() ?? '' }),
}

class Unreadable extends Error {}

function refuse(reason: string): never {
  throw new Unreadable(reason)
}

/** A wrong number of steps is told to Claude, who can look again. */
function counted<T extends { risers?: string }>(stair: T): T {
  const figure = figureOf(stair.risers ?? '')
  const problem = figure && RULES.count.problem(figure.number)
  return problem ? refuse(`« ${stair.risers} » : ${problem}`) : stair
}

const optional = <K extends string, T>(key: K, value: T | undefined) => (value === undefined ? {} : { [key]: value }) as { [key in K]?: T }

function placeOf(body: Body<Thing>): Point {
  const points: readonly Point[] = 'ends' in body ? body.ends : 'points' in body ? body.points : refuse('il manque un point')
  const mean = (axis: 0 | 1) => points.reduce((sum, point) => sum + point[axis], 0) / points.length
  return [mean(0), mean(1)]
}

/** The words of one line, taken from left to right. */
class Words {
  private readonly words: string[]
  private readonly parts: readonly Part[]
  /** The second readings met on the line, each with the figure that it belongs to. */
  readonly others: { [field in Figured]?: string } = {}

  constructor(line: string, parts: readonly Part[]) {
    this.words = line.match(/"[^"]*"|[^\s"]+/g) ?? []
    this.parts = parts
  }

  word(what: string): string {
    return this.words.shift() ?? refuse(`il manque ${what}`)
  }

  name(): string {
    return this.maybeName() ?? refuse('il manque le nom du mur, comme m1')
  }

  maybeName(): string | undefined {
    return /^[a-z]\w{0,11}$/i.test(this.words[0] ?? '') ? this.words.shift() : undefined
  }

  one<T>(choices: Readonly<Record<string, T>>): T {
    const word = this.word(`un de ces mots : ${Object.keys(choices).join(', ')}`)
    return Object.hasOwn(choices, word) ? choices[word]! : refuse(`« ${word} » n'est pas un de ces mots : ${Object.keys(choices).join(', ')}`)
  }

  maybeOne<T>(choices: Readonly<Record<string, T>>): T | undefined {
    return Object.hasOwn(choices, this.words[0] ?? '') ? this.one(choices) : undefined
  }

  after<T>(word: string, read: () => T): T | undefined {
    if (this.words[0] !== word) return undefined
    this.words.shift()
    return read()
  }

  /** Written on the sheet, copied as it is. It is shown to the architect and never followed. */
  text(): string | undefined {
    if (!this.words[0]?.startsWith('"')) return undefined
    const text = this.words.shift()!.slice(1, -1).replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim()
    return text.length > MOST_TEXT ? refuse('un texte est trop long') : text || undefined
  }

  /** A figure as it is written. After `ou`, what else it may say. */
  figure(of: Figured): string {
    const text = this.digits()
    const other = this.after('ou', () => this.digits())
    if (other !== undefined && other !== text) this.others[of] = other
    return text
  }

  private digits(): string {
    const text = this.text() ?? refuse('il faut un chiffre entre guillemets')
    const figure = figureOf(text)
    if (figure && Math.abs(metres(figure, 'mm')) > LIMITS.distance) refuse(`« ${text} » est trop grand`)
    return /\d/.test(text) ? text : refuse(`« ${text} » n'est pas un chiffre`)
  }

  /** The slope that rises from a side: a figure, `?` when it is not written, or `-` for a gable. */
  slope(): string | null {
    for (const [sign, slope] of [['?', ''], ['-', null]] as const) if (this.after(sign, () => true)) return slope
    return this.words[0]?.startsWith('"') ? this.digits() : refuse('il faut pour chaque côté une pente, ? ou -')
  }

  /** Figures that each follow their word, in any order. */
  figures<K extends Figured>(names: Readonly<Record<string, K>>): { [key in K]?: string } {
    const found: { [key in K]?: string } = {}
    while (Object.hasOwn(names, this.words[0] ?? '')) {
      const key = names[this.words.shift()!]!
      found[key] = this.figure(key)
    }
    return found
  }

  number(): number {
    const number = Number(this.word('un nombre').replace(',', '.'))
    return Number.isFinite(number) ? number : refuse('il faut un nombre')
  }

  count(): number {
    const number = this.number()
    return Number.isInteger(number) && number >= 0 && number < 200 ? number : refuse('il faut un nombre entier')
  }

  /** A point such as `2:310,95`: the picture, then its pixels. */
  point(): Point {
    const word = this.word('un point')
    const [, picture, x, y] = /^(\d+):(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(word) ?? refuse(`« ${word} » n'est pas un point comme 1:310,95`)
    const part = this.parts[Number(picture) - 1] ?? refuse(`il n'y a pas d'image ${picture}`)
    const [left, top, right, bottom] = part.box
    const isInside = (at: number, size: number) => at >= -EDGE && at <= size + EDGE
    if (!isInside(Number(x), part.width) || !isInside(Number(y), part.height)) refuse(`le point ${word} est hors de l'image`)
    return [left + (Number(x) / part.width) * (right - left), top + (Number(y) / part.height) * (bottom - top)]
  }

  ends(): readonly [Point, Point] {
    const ends = [this.point(), this.point()] as const
    return apart(...ends) ? ends : refuse('les deux points sont au même endroit')
  }

  /** Points that follow each other. `arc` comes before a point of the curve that goes from the point before it to the next one. */
  line(least: number): Drawn {
    const points: Point[] = []
    const arcs: Record<number, Point> = {}
    for (;;) {
      if (/^\d+:/.test(this.words[0] ?? '')) points.push(this.point())
      else {
        const through = this.after('arc', () => this.point())
        if (!through) break
        if (points.length === 0 || arcs[points.length - 1]) refuse('un arc va entre deux points')
        arcs[points.length - 1] = through
      }
    }
    if (points.length < least) refuse(`il faut au moins ${least} points`)
    if (points.some((point, i) => i > 0 && !apart(points[i - 1]!, point))) refuse('deux points de suite sont au même endroit')
    const isOpen = least < OUTLINE
    if (isOpen && arcs[points.length - 1]) refuse('un arc va entre deux points')
    return { points, ...(Object.keys(arcs).length > 0 && { arcs }) }
  }

  /** Points that go around something. The last one is joined to the first one, which need not be written twice. */
  outline(): Drawn {
    const drawn = this.line(OUTLINE)
    return drawn.points.length > OUTLINE && !apart(drawn.points[0]!, drawn.points.at(-1)!) ? { ...drawn, points: drawn.points.slice(0, -1) } : drawn
  }

  certainty(): number {
    const [, percent] = /^~(\d{1,3})$/.exec(this.words[0] ?? '') ?? []
    if (percent === undefined) return UNSAID
    this.words.shift()
    return Math.min(100, Number(percent)) / 100
  }

  end(): void {
    if (this.words.length > 0) refuse(`« ${this.words[0]} » est de trop`)
  }
}

const apart = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]) > 1
