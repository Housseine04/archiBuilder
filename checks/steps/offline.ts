import { button, field, fileFrom, open, openDrawing, pressButton, see, shown, type, valueOf } from '../app.ts'
import { readPdf, widthUnder } from '../ruler.ts'
import { must, Skipped, type BrowserStep } from '../step.ts'
import { exportImage, exportModel } from './files.ts'

export const offline: BrowserStep[] = [
  {
    name: 'once it is loaded, the app works without a connection', on: ['ipad'], sharpness: 0.3, limit: 90,
    async run(visitor) {
      await open(visitor)
      await visitor.page.context().setOffline(true)
      const image = await exportImage(visitor)
      await pressButton(visitor, 'Valeurs')
      const doors = field(visitor, 'Hauteur des portes')
      await type(visitor, doors, 'The height of the doors', '2,25')
      await valueOf(doors, 'The height of the doors', '2,25')
      const model = await exportModel(visitor)
      await openDrawing(visitor, 'Plan R+1')
      const [page] = readPdf((await fileFrom(visitor, () => pressButton(visitor, 'PDF'))).content)
      must(page !== undefined && widthUnder(page, '14,90') > 0, 'the PDF is empty')
      await pressButton(visitor, 'Visite')
      await see(button(visitor, 'Quitter la visite'), 'The visit')
      return `image, GLB and PDF made without a connection (${image}, ${model})`
    },
  },
  {
    name: 'the app opens again without a connection', on: ['ipad'], sharpness: 0, limit: 60,
    async run(visitor) {
      await open(visitor)
      const isKept = await visitor.page.evaluate(async () => (await navigator.serviceWorker.getRegistration()) !== undefined)
      if (!isKept) throw new Skipped('this version does not open without a connection yet')
      await visitor.page.evaluate(async () => { await navigator.serviceWorker.ready })
      await visitor.page.context().setOffline(true)
      await visitor.page.reload()
      await shown(visitor)
      await pressButton(visitor, 'Plans')
      await openDrawing(visitor, 'Plan RDC')
    },
  },
]
