/** The small pictures of the details that can be added, on a square of 48. What is added is in the accent colour. */

const Pane = () => <path d="M9 9h30v30H9z" />
const Cut = ({ x }: { x: number }) => <path className="is-cut" d={`M${x} 26h18v19h-18z`} />

export const OPENING_TILES = {
  mullions: <><Pane /><path className="is-new" d="M16 9v30M31 9v30" /></>,
  transoms: <><Pane /><path className="is-new" d="M9 18h30" /></>,
  outer: <><Cut x={20} /><path d="M31 5v17" /><path className="is-new is-full" d="M8 22h23v4H8z" /></>,
  inner: <><Cut x={10} /><path d="M17 5v17" /><path className="is-new is-full" d="M17 22h23v4H17z" /></>,
  jambs: <><path className="is-cut" d="M2 14h6l8 20H2zM46 14h-6l-8 20h14z" /><path className="is-new" d="m8 14 8 20M40 14l-8 20" /></>,
  sillAt: <><path d="M14 8h20v26H14z" /><path className="is-new" d="M4 34h40M8 34l-4-5h8z" /></>,
  headAt: <><path d="M14 14h20v26H14z" /><path className="is-new" d="M4 14h40M8 14l-4-5h8z" /></>,
}

export const WALL_TILES = {
  cap: <><path className="is-cut" d="M15 16h18v29H15z" /><path className="is-new is-full" d="M10 11h28v5H10z" /></>,
  upper: <><path className="is-cut" d="M14 24h20v21H14z" /><path className="is-new is-full" d="M14 7h9v17h-9z" /></>,
}

export const STAIR_TILES = {
  landing: <><path d="M4 42v-5h6v-5h6M32 22v-5h6v-5h6" /><path className="is-new" d="M16 32v-5h16v-5" /></>,
}

export const FOOTING_TILES = {
  hole: <><path d="M7 11h34v26H7z" /><path className="is-new is-full" d="M19 19h11v10H19z" /></>,
  partial: <><path d="M26 11H7v26h19" /><path className="is-new is-dashed" d="M26 11h16M26 37h16" /></>,
}
