import { useLayoutEffect, useRef, useState } from 'react'
import { pictureHeight, WIDE } from './constants'

export interface Room {
  isWide: boolean
  /** How high the picture of a question is, in pixels. */
  picture: number
}

/** Whether a screen has the room of a whole tablet, or that of a phone. */
export function useRoom() {
  const ref = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState<Room>({ isWide: false, picture: 0 })
  useLayoutEffect(() => {
    const look = () => {
      const { clientWidth, clientHeight } = ref.current!
      const isWide = clientWidth >= WIDE
      const picture = pictureHeight(isWide, clientHeight)
      setRoom((before) => (before.isWide === isWide && before.picture === picture ? before : { isWide, picture }))
    }
    const observer = new ResizeObserver(look)
    observer.observe(ref.current!)
    look()
    return () => observer.disconnect()
  }, [])
  return { ref, room }
}

/** The width that a picture is given, so that its figures always have the size of a text. Null before it is known. */
export function usePictureSize({ picture }: Room) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number | null>(null)
  useLayoutEffect(() => {
    const look = () => setWidth(ref.current?.clientWidth || null)
    const observer = new ResizeObserver(look)
    observer.observe(ref.current!)
    look()
    return () => observer.disconnect()
  }, [])
  return { ref, size: width === null ? null : { width, height: picture } }
}
