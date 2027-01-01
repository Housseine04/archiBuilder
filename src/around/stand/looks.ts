/** How the neighbourhood looks: a calm model of white card, so that the building stays what one looks at. Display only. */
export const TONES = {
  /** A height that the map or the architect gives. */
  measured: '#efece5',
  /** Kraft card: a height worked out from storeys or from the rule of the project. */
  estimated: '#e3d3b6',
  plot: '#dcd8cf',
  street: '#c6c3bd',
  pavement: '#e6e2da',
  green: '#c2c9b2',
  water: '#b7cfd5',
  crown: '#c5d0b0',
}

export const LINES = { width: 0.7, strength: 0.34, nearer: 0.0004 }

/** Where the neighbourhood starts to melt into the horizon, and where it is gone, as parts of its radius. */
export const MELTS = { from: 0.66, to: 0.98 }

/** How far around the building the shadows are as fine as on it, as a part of its reach. Further would make all of them coarser. */
export const FOREGROUND = 1.8

/** Less far than this, nothing is drawn. In metres. */
export const NEAREST = 0.4
