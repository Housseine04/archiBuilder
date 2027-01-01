/** What the architect chooses between, in the same words on the plan and in the panels. */
export const OPENING_KINDS = [{ value: 'window', name: 'Fenêtre' }, { value: 'door', name: 'Porte' }, { value: 'glazed', name: 'Baie' }, { value: 'void', name: 'Passage' }] as const
export const CORNERS = [{ value: 'steps', name: 'Marches tournantes' }, { value: 'landing', name: 'Palier' }] as const
export const RAILING_STYLES = [{ value: 'bars', name: 'Barreaux' }, { value: 'glass', name: 'Verre' }, { value: 'solid', name: 'Plein' }] as const
export const ROOM_USES = [{ value: 'interior', name: 'Intérieur' }, { value: 'terrace', name: 'Terrasse' }, { value: 'void', name: 'Vide' }] as const
