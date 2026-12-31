import type { Finish } from '../core/types'

/** Ready finishes offered to the architect. Each one can be copied into a project and given another colour. */
export const finishLibrary: Finish[] = [
  { id: 'brick-light', name: 'Brique claire', pattern: 'brick', colour: '#d9cbb3' },
  { id: 'brick-red', name: 'Brique rouge', pattern: 'brick', colour: '#9c4a35' },
  { id: 'brick-ochre', name: 'Brique ocre', pattern: 'brick', colour: '#c08a4a' },
  { id: 'brick-anthracite', name: 'Brique anthracite', pattern: 'brick', colour: '#3f4245' },
  { id: 'concrete-raw', name: 'Béton brut', pattern: 'concrete', colour: '#a5a39d' },
  { id: 'concrete-light', name: 'Béton clair', pattern: 'concrete', colour: '#c9c8c3' },
  { id: 'render-white', name: 'Enduit blanc cassé', pattern: 'render', colour: '#efebe0' },
  { id: 'render-grey', name: 'Enduit gris', pattern: 'render', colour: '#b7b5af' },
  { id: 'render-beige', name: 'Enduit beige', pattern: 'render', colour: '#d8c8ac' },
  { id: 'cladding', name: 'Bardage bois', pattern: 'wood', colour: '#a87c53' },
  { id: 'zinc', name: 'Zinc', pattern: 'metal', colour: '#8d9499' },
  { id: 'metal-black', name: 'Métal noir', pattern: 'metal', colour: '#2b2d2f' },
  { id: 'metal-white', name: 'Métal blanc', pattern: 'metal', colour: '#f1f1ee' },
  { id: 'aluminium', name: 'Aluminium naturel', pattern: 'metal', colour: '#b9bcbe' },
  { id: 'glass', name: 'Verre clair', pattern: 'glass', colour: '#c7dbe0' },
  { id: 'glass-tinted', name: 'Verre teinté', pattern: 'glass', colour: '#5f6e70' },
  { id: 'oak', name: 'Parquet chêne', pattern: 'wood', colour: '#b98d5c' },
  { id: 'parquet-dark', name: 'Parquet foncé', pattern: 'wood', colour: '#5d4030' },
  { id: 'stone', name: 'Dalles de pierre', pattern: 'tiles', colour: '#b9b4a8' },
  { id: 'tiles-white', name: 'Carrelage blanc', pattern: 'tiles', colour: '#eeece6' },
  { id: 'tiles-terracotta', name: 'Carrelage terre cuite', pattern: 'tiles', colour: '#b5694a' },
  { id: 'paint-white', name: 'Peinture blanche', pattern: 'plain', colour: '#f7f5f0' },
  { id: 'paint-warm-grey', name: 'Peinture gris chaud', pattern: 'plain', colour: '#c4bcb1' },
  { id: 'paint-beige', name: 'Peinture beige', pattern: 'plain', colour: '#e3d7c3' },
]
