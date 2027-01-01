import { dialog, fileFrom, open, picture, press, pressButton, see, seeGone } from '../app.ts'
import { placeOf } from '../hands.ts'
import { boxIn, widthOf } from '../picture.ts'
import { readPdf, widthUnder } from '../ruler.ts'
import { metres, millimetres, must, type BrowserStep } from '../step.ts'
import type { Visitor } from '../visitor.ts'

const PAGES = [
  'Plan RDC', 'Plan R+1', 'Plan R+2', 'Coupe AA', 'Coupe BB', 'Façade sud', 'Façade est', 'Façade nord', 'Façade ouest', 'Vue de la rue', "Vue d'angle", 'Vue de dessus',
]
/** The croquis come last, and their titles are drawn by hand. */
const CROQUIS = 6
/** Three 3D views at the size of a sheet take a while without a graphics card. */
const SET_PATIENCE = 100_000

/** The image of the 3D view as it is on the screen, checked. */
export async function exportImage(visitor: Visitor) {
  await pressButton(visitor, 'Vues')
  await pressButton(visitor, 'Exporter cette vue en image')
  const { content } = await fileFrom(visitor, () => press(visitor, dialog(visitor).getByRole('button', { name: 'Exporter' }), 'The button « Exporter »'))
  const { width, height } = await placeOf(picture(visitor), 'The 3D view')
  const [across, up] = [content.readUInt32BE(16), content.readUInt32BE(20)]
  must(Math.abs(across - width * visitor.sharpness) <= 1 && Math.abs(up - height * visitor.sharpness) <= 1, `the image is ${across} × ${up} pixels instead of the size of the view`)
  const box = await boxIn(visitor, content, 'ink')
  must(box !== null && widthOf(box) > width * 0.4, 'the building is not in the image')
  return `${across} × ${up} pixels`
}

interface Gltf {
  nodes: Array<{ mesh?: number; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }>
  meshes: Array<{ primitives: Array<{ attributes: { POSITION: number } }> }>
  accessors: Array<{ min?: number[]; max?: number[] }>
}

/** Of everything that stands on the ground, in metres. In a GLB the second axis goes up. */
function sizeOf({ nodes, meshes, accessors }: Gltf) {
  must(nodes.every(({ rotation, scale, matrix }) => !rotation && !scale && !matrix), 'the check cannot measure a GLB with parts that are turned')
  const parts = nodes.flatMap(({ mesh, translation = [0, 0, 0] }) => (mesh === undefined ? [] : meshes[mesh]!.primitives.map(({ attributes }) => {
    const { min, max } = accessors[attributes.POSITION]!
    return { min: min!.map((value, i) => value + translation[i]!), max: max!.map((value, i) => value + translation[i]!) }
  }))).filter(({ min }) => min[1]! > -0.001)
  return {
    width: Math.max(...parts.map(({ max }) => max[0]!)) - Math.min(...parts.map(({ min }) => min[0]!)),
    height: Math.max(...parts.map(({ max }) => max[1]!)),
  }
}

/** The model as a file, checked and measured. The villa is 14,90 m wide, and 9,40 + 0,35 = 9,75 m high. */
export async function exportModel(visitor: Visitor) {
  await pressButton(visitor, 'Plans')
  const { content } = await fileFrom(visitor, () => pressButton(visitor, 'Modèle GLB'))
  must(content.toString('latin1', 0, 4) === 'glTF' && content.readUInt32LE(4) === 2 && content.readUInt32LE(8) === content.length, 'the file is not a whole GLB')
  const { width, height } = sizeOf(JSON.parse(content.toString('utf8', 20, 20 + content.readUInt32LE(12))) as Gltf)
  const size = `${metres(width)} wide and ${metres(height)} high in the GLB`
  must(Math.abs(width - 14.9) < 0.01 && Math.abs(height - 9.75) < 0.01, `the villa is ${size} instead of 14,90 m and 9,75 m`)
  return size
}

/** Smaller sheets, so that the views take less time here. */
async function chooseA4(visitor: Visitor) {
  await pressButton(visitor, 'Réglages du projet')
  await press(visitor, dialog(visitor).getByRole('button', { name: 'A4', exact: true }), 'The format A4')
  for (const kind of ['plans', 'coupes', 'façades']) await dialog(visitor).getByLabel(`Échelle des ${kind}`).selectOption('1:200')
  await press(visitor, dialog(visitor).getByRole('button', { name: 'Enregistrer' }), 'The button « Enregistrer »')
  await seeGone(dialog(visitor), 'The window of the format')
}

export const files: BrowserStep[] = [
  {
    name: 'the 3D view is exported as an image', on: ['phone'], sharpness: 1, limit: 70,
    async run(visitor) {
      await open(visitor)
      return exportImage(visitor)
    },
  },
  {
    name: 'the model is exported as a GLB file of the right size', on: ['laptop'], sharpness: 0.3, limit: 50,
    async run(visitor) {
      await open(visitor)
      return exportModel(visitor)
    },
  },
  {
    name: 'the whole set is exported in one file', on: ['laptop'], sharpness: 0.3, limit: 120,
    async run(visitor) {
      await open(visitor)
      await pressButton(visitor, 'Plans')
      await chooseA4(visitor)
      await pressButton(visitor, 'Tout exporter')
      await see(dialog(visitor).getByText(`Un PDF en A4 : 3 plans, 2 coupes, 4 façades, 3 vues 3D, ${CROQUIS} croquis.`), 'What the set contains')
      const { name, content } = await fileFrom(visitor, () => press(visitor, dialog(visitor).getByRole('button', { name: 'Exporter' }), 'The button « Exporter »'), SET_PATIENCE)
      must(name.endsWith('.pdf'), `the file is called « ${name} »`)
      const pages = readPdf(content)
      must(pages.length === PAGES.length + CROQUIS, `the file has ${pages.length} pages instead of ${PAGES.length + CROQUIS}`)
      const absent = PAGES.filter((title, i) => !pages[i]!.texts.some(({ text }) => text === title))
      must(absent.length === 0, `these pages are missing, or not in this order: ${absent.join(', ')}`)
      await seeGone(dialog(visitor), 'The window of the export')
      // Every sheet of the file is an A4, and at 1:200 the villa is 14 900 / 200 = 74,5 mm wide.
      must(pages.every(({ width, height }) => Math.round(width) === 297 && Math.round(height) === 210), 'a page of the file is not an A4')
      const width = widthUnder(pages[0]!, '14,90')
      must(Math.abs(width - 74.5) < 0.2, `on the plan at 1:200 the villa is ${millimetres(width)} wide instead of 74,5 mm`)
      return `${pages.length} pages, ${(content.length / 1_000_000).toFixed(1).replace('.', ',')} MB`
    },
  },
]
