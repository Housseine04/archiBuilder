import { useEffect, useRef } from 'react'
import { Icon } from '../parts/icons'
import { createPaper, type Paper } from './paper'
import type { Loaded } from './sheets'

const ZOOM = 1.6
/** One press of an arrow, in pixels. */
const SLIDE = 80

/** One sheet, large, under the fingers. */
export function SheetView({ sheet, url }: Loaded) {
  const frame = useRef<HTMLDivElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const buttons = useRef<HTMLDivElement>(null)
  const paper = useRef<Paper>(null)
  useEffect(() => {
    paper.current = createPaper(frame.current!, image.current!, canvas.current!, buttons.current!)
    return () => paper.current?.dispose()
  }, [])
  const { id, width, height } = sheet
  useEffect(() => paper.current?.open({ id, url, width, height }), [id, url, width, height])

  function key(event: React.KeyboardEvent) {
    const does: Record<string, () => void> = {
      '+': () => paper.current?.zoom(ZOOM), '=': () => paper.current?.zoom(ZOOM), '-': () => paper.current?.zoom(1 / ZOOM), '0': () => paper.current?.fit(),
      ArrowLeft: () => paper.current?.slide(SLIDE, 0), ArrowRight: () => paper.current?.slide(-SLIDE, 0), ArrowUp: () => paper.current?.slide(0, SLIDE), ArrowDown: () => paper.current?.slide(0, -SLIDE),
    }
    const act = does[event.key]
    if (!act || event.metaKey || event.ctrlKey) return
    event.preventDefault()
    act()
  }

  return (
    <div className="sheet-view">
      <div ref={frame} className="sheet-frame" tabIndex={0} role="group" aria-label={`${sheet.title}, zoom et déplacement`} onKeyDown={key}>
        <img ref={image} alt={sheet.title} />
        <canvas ref={canvas} aria-hidden="true" />
      </div>
      <div ref={buttons} className="zoom" role="group" aria-label="Zoom">
        <button type="button" className="icon-button" aria-label="Agrandir" onClick={() => paper.current?.zoom(ZOOM)}><Icon name="plus" /></button>
        <button type="button" className="icon-button" aria-label="Réduire" onClick={() => paper.current?.zoom(1 / ZOOM)}><Icon name="minus" /></button>
        <button type="button" className="icon-button" aria-label="Voir la feuille entière" onClick={() => paper.current?.fit()}><Icon name="fit" /></button>
      </div>
    </div>
  )
}
