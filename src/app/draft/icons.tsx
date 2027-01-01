/** Signs of the drawing board, drawn like those of the rest of the app: thin lines on a square of 24. */
const PATHS = {
  select: 'M6 3.8 18.6 11l-5.9 1.5-2.6 5.6z',
  wall: 'M3.5 20.5v-17h17M9 20.5V9h11.5M3.5 20.5H9M20.5 3.5V9M3.5 14.5 9 9m-5.5-.5 5-5m2.5 5.5L16.5 3.5',
  opening: 'M2.5 18.5h4.6m9.8 0h4.6M7.1 16.5v4m9.8-4v4M7.1 18.5V8.7a9.8 9.8 0 0 1 9.8 9.8',
  slab: 'm3 10.2 9-4.4 9 4.4-9 4.4zM3 10.2v3.4l9 4.6 9-4.6v-3.4M12 14.6v3.6',
  roof: 'M3 6h18v12H3zM3 6l6 6-6 6M21 6l-6 6 6 6M9 12h6',
  stair: 'M3 19.5v-3.8h4.5v-3.8H12V8.1h4.5V4.3H21M3 19.5h18V4.3',
  railing: 'M2.5 6.5h19M4.5 6.5v12m3.75-12v12M12 6.5v12m3.75-12v12m3.75-12v12M2.5 18.5h19',
  pillar: 'M8 8h8v8H8zM12 2.8v2.6m0 13.2v2.6M2.8 12h2.6m13.2 0h2.6M8 16l8-8m-8 4 4-4m0 8 4-4',
  lift: 'M4.5 4.5h15v15h-15zM4.5 4.5l15 15M19.5 4.5l-15 15',
  footing: 'M9.7 3.5v9.3h4.6V3.5M4 12.8h16v5.4H4zM5 21l2-2.8m3 2.8 2-2.8m3 2.8 2-2.8',
  room: 'M3.5 4.5h17v15h-17zM8 10.4h8M9.8 13.8h4.4',
  limit: 'M3.5 4v16M20.5 4v16M6 12h3.6M11.8 12h.4M14.4 12H18',
  item: 'M6.3 10.6V7.8a2.4 2.4 0 0 1 2.4-2.4h6.6a2.4 2.4 0 0 1 2.4 2.4v2.8M4 12.4a1.75 1.75 0 0 1 3.5 0v2.5h9v-2.5a1.75 1.75 0 0 1 3.5 0v5.4H4zM6 17.8v1.8m12-1.8v1.8',
  section: 'M4.5 5.5V16h15V5.5M2 8.2l2.5-2.9L7 8.2m10 0 2.5-2.9L22 8.2M4.5 19.5h2.6m2.5 0h1m2.6 0h1m2.5 0h2.8',
  magnet: 'M5.5 4.5v7.3a6.5 6.5 0 0 0 13 0V4.5h-4.2v7.3a2.3 2.3 0 0 1-4.6 0V4.5zM5.5 8h4.2m4.6 0h4.2',
  below: 'm4 8 8-3.8L20 8l-8 3.8zM4 15.5l8 3.8 8-3.8',
  finger: 'M9.2 12.8V5.6a1.6 1.6 0 0 1 3.2 0v5l4.3.9a2.4 2.4 0 0 1 1.9 2.8l-.6 3a4 4 0 0 1-3.9 3.2h-1.7a4 4 0 0 1-3.2-1.6L5.7 14.4a1.5 1.5 0 0 1 2.3-1.9z',
  duplicate: 'M8.5 8.5V4.5h11v11h-4M4.5 8.5h11v11h-11z',
  turn: 'M18.8 9.5A7.5 7.5 0 1 0 19.5 13.5M19.3 4.8v4.9h-4.9',
  flip: 'M12 3.5v17M9 7.5v9H3.5zM15 7.5v9h5.5z',
  hinge: 'M5 19.5V5.2A14.3 14.3 0 0 1 19.3 19.5zM3 19.5h18',
  side: 'M3 12h5m8 0h5M8 12V4.5A7.5 7.5 0 0 1 15.5 12M8 12v7.5a7.5 7.5 0 0 0 7.5-7.5',
  furnish: 'M3.5 4.5h17v15h-17zM6.5 7.5h5.5v3.5H6.5zM14.5 13.5a2 2 0 1 0 4 0 2 2 0 0 0-4 0M6.5 14.5h4v2.5h-4z',
  erase: 'M8.5 6h12v12h-12L3 12zM11.5 9.5l5 5m0-5-5 5',
} as const

export type SignName = keyof typeof PATHS

export function Sign({ name }: { name: SignName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}

/** Which part of a wall follows the line that is drawn: its left, its middle or its right. */
export function LineSign({ line }: { line: 'left' | 'centre' | 'right' }) {
  const [near, far] = { left: [12, 18.5], centre: [8.7, 15.3], right: [5.5, 12] }[line] as [number, number]
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={`M${near} 5v15M${far} 5v15`} />
      <path className="is-line" d="M12 2.5v19" />
    </svg>
  )
}
