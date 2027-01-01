import { useEffect, useRef, useState } from 'react'
import { ZOOM_STEP } from '../draft/constants'
import { Icon } from '../parts/icons'
import { createLightbox, type Guest, type Lightbox } from './lightbox'

interface TableProps {
  label: string
  guest: Guest
  /** What is painted comes from these: each change paints it again. */
  stores: ReadonlyArray<{ subscribe(listener: () => void): () => void }>
  onReady?(lightbox: Lightbox): void
  /** Beside the zoom. */
  children?: React.ReactNode
}

/** The table on which a sheet lies, under the Pencil and the fingers. */
export function Table({ label, guest, stores, onReady, children }: TableProps) {
  const frame = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [lightbox, setLightbox] = useState<Lightbox | null>(null)

  useEffect(() => {
    const made = createLightbox(frame.current!, canvas.current!, guest)
    const unlisten = stores.map((store) => store.subscribe(made.repaint))
    setLightbox(made)
    onReady?.(made)
    return () => {
      for (const stop of unlisten) stop()
      made.dispose()
    }
    // The stores are made with the guest.
  }, [guest])

  return (
    <div className="sheets-table">
      <div ref={frame} className="sheets-frame" tabIndex={0} role="application" aria-label={label}><canvas ref={canvas} /></div>
      <div className="sheets-zoom" role="group" aria-label="Zoom">
        <button type="button" className="icon-button" aria-label="Agrandir" onClick={() => lightbox?.zoom(ZOOM_STEP)}><Icon name="plus" /></button>
        <button type="button" className="icon-button" aria-label="Réduire" onClick={() => lightbox?.zoom(1 / ZOOM_STEP)}><Icon name="minus" /></button>
        <button type="button" className="icon-button" aria-label="Voir la feuille entière" onClick={() => lightbox?.fit()}><Icon name="fit" /></button>
      </div>
      {children}
    </div>
  )
}
