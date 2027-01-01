import { useEffect, useState } from 'react'
import type { DrawingStyle } from '../../core/types'
import type { Shown } from './specimen'

/** A small picture of a style. It is drawn once the page is there, one after the other. */
export function StylePicture({ style, shown }: { style: DrawingStyle; shown: Shown }) {
  const [url, setUrl] = useState<string | null>(null)
  const key = JSON.stringify(style)
  useEffect(() => {
    let [isGone, made] = [false, '']
    const timer = window.setTimeout(async () => {
      const { specimen } = await import('./specimen')
      const svg = await specimen(JSON.parse(key) as DrawingStyle, shown)
      if (isGone || !svg) return
      made = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
      setUrl(made)
    })
    return () => {
      isGone = true
      clearTimeout(timer)
      if (made) URL.revokeObjectURL(made)
    }
  }, [key, shown])
  return <span className={`style-picture is-${shown}`}>{url && <img src={url} alt="" />}</span>
}
