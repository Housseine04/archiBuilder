import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { Size, Spot } from '../types'
import type { Pen } from './canvas'

/** What a PDF may need that is not inside it: the usual fonts, and the readers of two kinds of scans. Served by the app itself. */
const ASSETS: Record<string, string> = import.meta.glob(
  ['../../../node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}', '../../../node_modules/pdfjs-dist/wasm/{openjpeg,jbig2}.wasm'],
  { query: '?url', import: 'default', eager: true },
)

class Assets {
  async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
    const address = Object.entries(ASSETS).find(([path]) => path.endsWith(`/${filename}`))?.[1]
    if (!address) throw new Error(`${filename} is not served`)
    return new Uint8Array(await (await fetch(address)).arrayBuffer())
  }
}

/** The library makes its canvases in a page. Here there is none. */
class Canvases {
  create(width: number, height: number) {
    const canvas = new OffscreenCanvas(width, height)
    return { canvas, context: canvas.getContext('2d') }
  }
  reset({ canvas }: { canvas: OffscreenCanvas }, width: number, height: number) {
    canvas.width = width
    canvas.height = height
  }
  destroy({ canvas }: { canvas: OffscreenCanvas }) {
    canvas.width = canvas.height = 0
  }
  getNoAlphaContext(canvas: OffscreenCanvas) {
    return canvas.getContext('2d', { alpha: false })
  }
}

/** Filters need a page too. Only rare colour effects are lost. */
class NoFilters {
  addFilter = () => 'none'
  addAlphaFilter = () => 'none'
  addLuminosityFilter = () => 'none'
  addKnockoutFilter = () => 'none'
  addHCMFilter = () => 'none'
  addHighlightHCMFilter = () => 'none'
  addSelectionHCMFilter = () => 'none'
  addSelectionFilter = () => 'none'
  createSelectionStyle = () => null
  destroy = () => undefined
}

export async function isPdf(file: Blob): Promise<boolean> {
  return (await file.slice(0, 1024).text()).includes('%PDF-')
}

export async function openPdf(file: Blob): Promise<PDFDocumentProxy> {
  // Loaded with the first PDF only. Its two halves work here, side by side, away from the display.
  const [library] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.min.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs')])
  const task = library.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    CanvasFactory: Canvases, FilterFactory: NoFilters, BinaryDataFactory: Assets, useWorkerFetch: false,
    // Letters are drawn as shapes: a worker has no fonts of its own.
    disableFontFace: true, disableWorkerRendering: true, verbosity: library.VerbosityLevel.ERRORS,
  })
  try {
    return await task.promise
  } catch (error) {
    throw new Error(error instanceof library.PasswordException
      ? "Ce PDF est protégé par un mot de passe. Enregistrez-en une copie sans protection, puis ajoutez-la."
      : 'Ce PDF est abîmé ou incomplet : il ne peut pas être ouvert.')
  }
}

export interface PdfPage {
  /** In points. */
  size: Size
  /** Draws it with `scale` pixels for one point, starting at some pixel of it. */
  draw(pen: Pen, from: Spot, scale: number): Promise<void>
}

export async function pageOf(document: PDFDocumentProxy, number: number): Promise<PdfPage> {
  const page = await document.getPage(number)
  const { width, height } = page.getViewport({ scale: 1 })
  return {
    size: { width, height },
    async draw(pen, [left, top], scale) {
      const viewport = page.getViewport({ scale, offsetX: -left, offsetY: -top })
      // Made for a page, its types only know the canvas of one.
      await page.render({ canvas: null, canvasContext: pen as unknown as CanvasRenderingContext2D, viewport, background: '#fff' }).promise
    },
  }
}
