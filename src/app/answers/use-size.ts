import { useLayoutEffect, useRef, useState } from 'react'
import { roomIn, type Room } from './constants'

/** Calls back with the size of an element, at first and each time that it changes. */
function useSize(look: (size: { width: number; height: number }) => void) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = ref.current!
    const tell = () => look({ width: element.clientWidth, height: element.clientHeight })
    const observer = new ResizeObserver(tell)
    observer.observe(element)
    tell()
    return () => observer.disconnect()
  }, [])
  return ref
}

/** Whether a screen has the room of a whole tablet, or that of a phone. */
export function useRoom() {
  const [room, setRoom] = useState(() => roomIn(0, 0))
  const ref = useSize(({ width, height }) => {
    const next = roomIn(width, height)
    setRoom((before) => ((Object.keys(next) as Array<keyof Room>).every((key) => before[key] === next[key]) ? before : next))
  })
  return { ref, room }
}

/** The width that a picture is given, so that its figures always have the size of a text. Null before it is known. */
export function usePictureSize({ picture }: Room) {
  const [width, setWidth] = useState<number | null>(null)
  const ref = useSize((size) => setWidth(size.width || null))
  return { ref, size: width === null ? null : { width, height: picture } }
}
