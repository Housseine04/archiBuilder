/** Thin line drawings on a square of 24, in the colour of the text. */
const PATHS = {
  views: 'M4 8.5 12 4l8 4.5v7L12 20l-8-4.5zM4 8.5l8 4.5 8-4.5M12 13v7',
  both: 'M3.5 5h17v14h-17zM10.5 5v14M13 10.2l2.5-1.3 2.5 1.3v3.4l-2.5 1.3-2.5-1.3zM13 10.2l2.5 1.3 2.5-1.3M15.5 11.5v3.4',
  storeys: 'm3.5 8 8.5-4 8.5 4-8.5 4zM3.5 12l8.5 4 8.5-4M3.5 16l8.5 4 8.5-4',
  cut: 'M4 7v13h16V7M4 7h5m11 0h-5M12 3v18M9 11h6',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2.5v2.2m0 14.6v2.2M2.5 12h2.2m14.6 0h2.2M5.3 5.3l1.5 1.5m10.4 10.4 1.5 1.5m0-13.4-1.5 1.5M6.8 17.2l-1.5 1.5',
  display: 'M4 7h9m4 0h3M4 17h3m4 0h9M15 4.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4M9 14.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4',
  values: 'M3 9.5h18v6H3zM7 9.5v2.7m3.3-2.7v3.6m3.4-3.6v2.7M17 9.5v3.6',
  questions: 'M9 9.2a3 3 0 1 1 4.6 2.6c-1 .6-1.6 1.2-1.6 2.4M12 17.4v.1M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',
  undo: 'M8.5 5 4.5 9l4 4M4.8 9H14a5 5 0 0 1 0 10h-4',
  redo: 'm15.5 5 4 4-4 4M19.2 9H10a5 5 0 0 0 0 10h4',
  close: 'm6 6 12 12M18 6 6 18',
  back: 'M14.5 5.5 8 12l6.5 6.5',
  plus: 'M12 5.5v13M5.5 12h13',
  minus: 'M5.5 12h13',
  down: 'm6.5 9.5 5.5 5.5 5.5-5.5',
  target: 'M12 6.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M12 3v5m0 8v5M3 12h5m8 0h5',
  fit: 'M4.5 9V4.5H9M15 4.5h4.5V9m0 6v4.5H15M9 19.5H4.5V15',
  export: 'M12 15V4.5M8 8.2l4-3.7 4 3.7M5 13.5v6h14v-6',
  remove: 'M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7M10.3 10.5v5.5m3.4-5.5v5.5',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  more: 'M5.5 11.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6M12 11.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6M18.5 11.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6',
  edit: 'M4.5 19.5l1-4.2L16.3 4.5l3.2 3.2L8.7 18.5zM14 6.8l3.2 3.2',
  up: 'm6.5 14.5 5.5-5.5 5.5 5.5',
  grip: 'M5 9.5h14M5 14.5h14',
  next: 'm9.5 6.5 5.5 5.5-5.5 5.5',
  tables: 'M4 5h16v14H4zM4 9.7h16M4 14.3h16M10 5v14',
  search: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12M15 15l4.5 4.5',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
