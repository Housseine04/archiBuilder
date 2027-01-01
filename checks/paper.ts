import type { Page } from '@playwright/test'
import type { Spot } from './hands.ts'

/**
 * Three sheets of an invented house, made here: nothing of a real project is ever needed. In metres from its south-west corner it is
 * 10 by 8, with walls of 0,30, a partition of 0,10 in the middle of x = 4, a door in the south wall and a window in the north wall.
 */
export const HOUSE = { width: 10, depth: 8, wall: 0.3, partition: { at: 4, thickness: 0.1 }, door: [5.5, 6.4], window: [6, 7.2] } as const

/** The plan is 16 m by 12 m, with the house in its middle: 100 pixels for one metre. */
export const PLAN = { width: 1600, height: 1200, metre: 100 }
/** In its pixels, from the top left corner. */
export const onPlan = ([x, y]: Spot): Spot => [300 + x * PLAN.metre, 1000 - y * PLAN.metre]
/** Where the line of the width is drawn, in metres. */
export const WIDTH_LINE = -1.2

interface PaperFile {
  name: string
  mimeType: string
  buffer: Buffer
}

/** The browser draws the pictures, as a scanner would give them. */
export async function paperFiles(page: Page): Promise<PaperFile[]> {
  const { width, depth, wall, partition, door, window } = HOUSE
  const half = partition.thickness / 2
  // Each one from its south-west to its north-east corner.
  const walls = [[0, 0, door[0], wall], [door[1], 0, width, wall], [0, depth - wall, window[0], depth], [window[1], depth - wall, width, depth], [0, 0, wall, depth], [width - wall, 0, width, depth], [partition.at - half, 0, partition.at + half, depth]] as const
  const plan = await drawn(page, [
    ...walls.map(([west, south, east, north]) => [onPlan([west, north]), onPlan([east, south])] as const),
    [onPlan([0, WIDTH_LINE]), onPlan([width, WIDTH_LINE - 0.02])],
  ], { text: '10,00', at: onPlan([width / 2, WIDTH_LINE + 0.1]) })
  // Four thick lines around the south side, 3 m high, with its door.
  const facade = await drawn(page, [[[300, 500], [1300, 510]], [[300, 200], [1300, 206]], [[300, 200], [306, 500]], [[1294, 200], [1300, 500]], [[850, 290], [940, 500]]], null)
  return [
    { name: 'plan.png', mimeType: 'image/png', buffer: plan },
    { name: 'coupe.pdf', mimeType: 'application/pdf', buffer: sectionPdf() },
    { name: 'facade.png', mimeType: 'image/png', buffer: facade },
  ]
}

async function drawn(page: Page, boxes: ReadonlyArray<readonly [Spot, Spot]>, word: { text: string; at: Spot } | null): Promise<Buffer> {
  const address = await page.evaluate(([boxes, word, { width, height }]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width, height })
    const pen = canvas.getContext('2d')!
    pen.fillStyle = '#fff'
    pen.fillRect(0, 0, width, height)
    pen.fillStyle = '#111'
    for (const [[left, top], [right, bottom]] of boxes) pen.fillRect(left, top, right - left, bottom - top)
    pen.font = '28px sans-serif'
    pen.textAlign = 'center'
    if (word) pen.fillText(word.text, ...word.at)
    return canvas.toDataURL('image/png')
  }, [boxes, word, PLAN] as const)
  return Buffer.from(address.slice(address.indexOf(',') + 1), 'base64')
}

/** An A3 at 1:50, where one metre is 56,7 points: two floors of 0,30 and two walls of 3 m. */
function sectionPdf(): Buffer {
  const drawing = '0 g 300 250 567 17 re f 300 437 567 17 re f 300 267 17 170 re f 850 267 17 170 re f'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1191 842] /Contents 4 0 R /Resources << >> >>',
    `<< /Length ${drawing.length} >>\nstream\n${drawing}\nendstream`,
  ]
  let text = '%PDF-1.4\n'
  const places = objects.map((object, i) => {
    const place = text.length
    text += `${i + 1} 0 obj\n${object}\nendobj\n`
    return `${String(place).padStart(10, '0')} 00000 n \n`
  })
  return Buffer.from(`${text}xref\n0 5\n0000000000 65535 f \n${places.join('')}trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${text.length}\n%%EOF\n`, 'latin1')
}

/** What Claude sees of the plan: one picture, a part of the sheet, with the code that is written under it. */
export interface Seen {
  box: readonly [number, number, number, number]
  width: number
  code: string
}

/** What Claude would answer about the plan. `size` is the width of the sheet in the app, in pixels. */
export function planLines({ box, width, code }: Seen, size: number): string {
  const at = (x: number, y: number) => `1:${onPlan([x, y]).map((place, axis) => Math.round(((place * size) / PLAN.width - box[axis as 0 | 1]) * (width / (box[2] - box[0])))).join(',')}`
  const { width: east, depth: north, partition, door, window } = HOUSE
  return [
    `vu 1 ${code}`,
    'feuille plan "Rez-de-chaussée" m',
    `cote ${at(0, WIDTH_LINE)} ${at(east, WIDTH_LINE)} "10,00"`,
    `mur m1 ext ${at(0, 0)} ${at(east, 0)} ${at(east, north)} ${at(0, north)} ${at(0, 0)} ep "30"`,
    `mur m2 cloison ${at(partition.at, 0.3)} ${at(partition.at, north - 0.3)} ep "10"`,
    `porte m1 ${at(door[0], 0.15)} ${at(door[1], 0.15)} vers ${at(door[0], 1.05)} l "0,90" h "2,10" a "0"`,
    `fenetre m1 ${at(window[0], north - 0.15)} ${at(window[1], north - 0.15)} l "1,20" h "1,20" a "0,90"`,
    `piece ${at(2, 4)} "Bureau"`,
    `piece ${at(7, 4)} "Séjour"`,
  ].join('\n')
}
