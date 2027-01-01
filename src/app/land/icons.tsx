import type { LandToolId } from '../../edit/land'

/** Signs of the land, drawn like those of the rest of the app: thin lines on a square of 24. */
const PATHS: Record<LandToolId, string> = {
  select: 'M6 3.8 18.6 11l-5.9 1.5-2.6 5.6z',
  plot: 'M4.6 6.4 17.4 4.4l2.4 13.4-13.6 1.8zM3.4 6.5a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 0 0-2.4 0m12.8-2.1a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 0 0-2.4 0m2.4 13.4a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 0 0-2.4 0M5 19.6a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 0 0-2.4 0',
  point: 'M8 8v10M3 13h10M14.5 6.5h6m-6 3.5H18',
  line: 'M2.5 17.5c4-.5 4.500-5 9-5.500s5.500 1.500 10-1M2.5 11c4-.5 4.500-4.500 8.500-5s6 1 10.500-1M2.5 21.500c5 0 5.500-3 10-3.500 3.500-.4 5 1 9-.5',
  flat: 'M3.500 6.500h17v11h-17zM12 9.200a2.800 2.800 0 1 0 0 5.600 2.800 2.800 0 0 0 0-5.600M9.200 12h5.600M12 9.200v5.600',
  well: 'M2.500 7.500H7v10h10v-10h4.500M4 7.500l-1.500 2M7 10l-2 2.500M7 14l-2 2.500M17 10l2 2.500M17 14l2 2.500',
  ramp: 'M2.500 18.500h4L18 8.500h3.500M6.500 18.500H18v-10M9.500 11.500l4-3.500m-2.800-.2 2.800.2-.3 2.800',
}

export const LandSign = ({ name }: { name: LandToolId }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
)
