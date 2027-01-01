/** What leaves the device, and to whom. Shown before the first request of each kind. */
export interface Disclosure {
  whom: string
  gets: string
}

export const ADDRESS_LEAVES: readonly Disclosure[] = [
  { whom: 'Registre fédéral des adresses (BeSt, Belgique)', gets: "la rue, le numéro et le code postal, quand vous touchez « Chercher »" },
]

export const ABROAD_LEAVES: readonly Disclosure[] = [
  { whom: 'OpenStreetMap (Royaume-Uni)', gets: "l'adresse que vous tapez et le nom de ce site, quand vous touchez « Chercher »" },
]

export const PLAN_LEAVES: readonly Disclosure[] = [
  { whom: 'Overture Maps (États-Unis)', gets: 'le numéro des carrés de carte que vous regardez, de 1,5 à 400 km de côté' },
]

/** When our server asks for the real volumes of Brussels. */
export const SERVER_LEAVES: readonly Disclosure[] = [
  { whom: 'Notre serveur', gets: "le carré d'un kilomètre des bâtiments en 3D, à Bruxelles seulement. Il le demande à Paradigm sans dire pour qui" },
]

export const MAPS_LEAVE: readonly Disclosure[] = [
  { whom: 'Paradigm (Région de Bruxelles)', gets: "un carré d'environ 700 m autour du lieu, à Bruxelles seulement" },
  { whom: 'Overture Maps (États-Unis)', gets: 'le numéro des carrés de carte autour du lieu, de 1,5 à 3 km de côté' },
  { whom: 'Mapterhorn (relief)', gets: 'le numéro des carrés de carte autour du lieu, de 1,5 à 6 km de côté' },
]

/** True of every service of maps. */
export const ALL_SEE = "Comme tout site, les services de cartes voient aussi l'adresse internet de l'appareil. Ils ne reçoivent ni le projet, ni son nom, ni votre compte."

/** The hosts that the page asks itself, for the rule that keeps everything else in: `connect-src`. */
export const MAP_HOSTS = [
  'https://best.pr.fedservices.be',
  'https://nominatim.openstreetmap.org',
  'https://geoservices-vector.irisnet.be',
  'https://stac.overturemaps.org',
  'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com',
  'https://tiles.mapterhorn.com',
] as const
