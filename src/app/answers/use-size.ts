import { useLayoutEffect, useRef, useState } from 'react'
import { PICTURE, SHORT, WIDE } from './constants'

export interface Room {
  isWide: boolean
  isShort: boolean
}

/** Whether a screen has the room of a whole tablet, or that of a phone. */
export function useRoom() {
  const ref = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState<Room>({ isWide: false, isShort: false })
  useLayoutEffect(() => {
    const look = () => {
      const { clientWidth, clientHeight } = ref.current!
      const next = { isWide: clientWidth >= WIDE, isShort: clientHeight < SHORT }
      setRoom((before) => (before.isWide === next.isWide && before.isShort === next.isShort ? before : next))
    }
    const observer = new ResizeObserver(look)
    observer.observe(ref.current!)
    look()
    return () => observer.disconnect()
  }, [])
  return { ref, room }
}

/** The width that a picture is given, so that its figures always have the size of a text. Null before it is known. */
export function usePictureSize({ isWide, isShort }: Room) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number | null>(null)
  useLayoutEffect(() => {
    const look = () => setWidth(ref.current?.clientWidth || null)
    const observer = new ResizeObserver(look)
    observer.observe(ref.current!)
    look()
    return () => observer.disconnect()
  }, [])
  return { ref, size: width === null ? null : { width, height: isWide ? PICTURE.wide : isShort ? PICTURE.short : PICTURE.narrow } }
}
