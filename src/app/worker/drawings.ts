import type { Id, OutputId, Project } from '../../core/types'
import { elevationDrawing, missingForSheets, pageOf, pageSvg, pagesPdf, picturePage, planDrawing, roofPlan, sectionDrawing } from '../../draw'
import type { Drawing, NotYet, Page } from '../../draw'
import { isProposed } from '../../draw/project'
import { analyse } from '../../project'
import type { Shape } from '../../shapes'
import type { Asks, Sheet, Unfit } from './messages'

interface Made {
  page: Page | NotYet
  /** Its letters may have to be loaded. */
  sheet: Promise<Sheet | NotYet | Unfit>
}

const JPEG_QUALITY = 0.92

/** The drawings asked for, each kept until something that it shows changes. */
export function createDrawings(shapes: () => ReadonlyMap<Id, Shape>) {
  const kept = new Map<string, Made>()
  let written = ''
  let checked: Project | null = null

  function draw(project: Project, id: Drawing['id']): Drawing | NotYet {
    if (id === 'roof-plan') return roofPlan(project)
    const [kind, of] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)]
    return kind === 'plan' ? planDrawing(project, of) : kind === 'section' ? sectionDrawing(project, of, shapes()) : elevationDrawing(project, of, shapes())
  }

  function make(project: Project, id: Drawing['id']): Made {
    const drawing = draw(project, id)
    if ('missing' in drawing) {
      // Everything that is missing is said at once.
      const missing = { ...drawing, missing: [...drawing.missing, ...missingForSheets(project.settings)] }
      return { page: missing, sheet: Promise.resolve(missing) }
    }
    const page = pageOf(project, drawing)
    const { title, scale, notes } = drawing
    const sheetOf = async (page: Page): Promise<Sheet> => ({ id, title, scale, notes, width: page.width, height: page.height, svg: await pageSvg(page) })
    if (!('missing' in page)) return { page, sheet: sheetOf(page) }
    if (!('tooLarge' in page)) return { page, sheet: Promise.resolve(page) }
    const { tooLarge, ...waiting } = page
    return { page: waiting, sheet: sheetOf(tooLarge.page).then((sheet) => ({ ...waiting, tooLarge: { format: tooLarge.format, sheet } })) }
  }

  function get(project: Project, id: Drawing['id']): Made {
    // Names, open questions and proposed values are printed on drawings, and change without changing what is drawn.
    if (checked !== project) {
      const now = wordsOf(project)
      if (now !== written) kept.clear()
      written = now
      checked = project
    }
    const made = kept.get(id) ?? make(project, id)
    kept.set(id, made)
    return made
  }

  return {
    forget(changed: readonly OutputId[] | null) {
      if (changed) for (const id of changed) kept.delete(id)
      else kept.clear()
    },
    sheet: (project: Project, id: Drawing['id']) => get(project, id).sheet,

    /** The croquis come last. */
    async pdf(project: Project, { drawings, pictures }: Asks['pdf']['ask'], croquis: readonly Page[] = []): Promise<Asks['pdf']['answer']> {
      const all = drawings.map((id) => get(project, id).page)
      const pages = all.filter((page): page is Page => !('missing' in page))
      const notes = analyse(project).questions.map(({ text }) => text)
      for (const { title, image } of pictures) {
        const page = picturePage(project, { title, notes, ...(await jpegOf(image)) })
        if (page) pages.push(page)
      }
<<<<<<< ours
      const title = drawings.length + pictures.length > 1 ? `${project.settings.titleBlock?.project} - Dossier` : undefined
      return { pdf: pages.length > 0 ? await pagesPdf(pages, title) : null, left: all.filter((page): page is NotYet => 'missing' in page) }
=======
      pages.push(...croquis)
      return { pdf: pages.length > 0 ? await pagesPdf(pages) : null, left: all.filter((page): page is NotYet => 'missing' in page) }
>>>>>>> theirs
    },
  }
}

const wordsOf = (project: Project) => JSON.stringify([
  analyse(project).questions.map(({ text, concerns }) => [text, concerns]),
  Object.values(project.elements).map((element) => [element.id, element.name, isProposed(project, element)]),
  project.replaced,
])

/** Much smaller in a PDF than the same picture without loss. */
async function jpegOf(image: Blob): Promise<{ jpeg: Uint8Array; width: number; height: number }> {
  const picture = await createImageBitmap(image)
  const { width, height } = picture
  const canvas = new OffscreenCanvas(width, height)
  canvas.getContext('2d')!.drawImage(picture, 0, 0)
  picture.close()
  const jpeg = await canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY })
  return { jpeg: new Uint8Array(await jpeg.arrayBuffer()), width, height }
}
