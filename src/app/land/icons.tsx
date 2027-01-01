import type { LandToolId } from '../../edit/land'

/** Signs of the land, drawn like those of the rest of the app: thin lines on a square of 24. */
const PATHS: Record<LandToolId, string> = {
  select: 'M6 3.8 18.6 11l-5.9 1.5-2.6 5.6z',
  plot: 'M4.6 6.4 17.4 4.4l2.4 13.4-13.6 1.8zM3.4 6.5a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 0 0-2.4 0m12.8-2.1a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 0 0-2.4 0m2.4 13.4a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 0 0-2.4 0M5 19.6a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 0 0-2.4 0',
  point: 'M8 8v10M3 13h10M14.5 6.5h6m-6 3.5H18',
  line: 'M2.5 17.5c4-.5 4.5-5 9-5.5s5.5 1.5 10-1M2.5 11c4-.5 4.5-4.5 8.5-5s6 1 10.5-1M2.5 21.5c5 0 5.5-3 10-3.5 3.5-.4 5 1 9-.5',
  flat: 'M3.5 6.5h17v11h-17zM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6M9.2 12h5.6M12 9.2v5.6',
  well: 'M2.5 7.5H7v10h10v-10h4.5M4 7.5l-1.5 2M7 10l-2 2.5M7 14l-2 2.5M17 10l2 2.5M17 14l2 2.5',
  ramp: 'M2.5 18.5h4L18 8.5h3.5M6.5 18.5H18v-10M9.5 11.5l4-3.5m-2.8-.2 2.8.2-.3 2.8',
}

export const LandSign = ({ name }: { name: LandToolId }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
)
