import type { Link, NewLink, Shows } from '../../src/online/types'
import { fields, flag, json, name, whole } from '../given'
import { invalid, missing, noLink, Refusal } from '../refusal'
import { newToken, printOf } from '../secrets'
import type { Store } from '../store'

interface Row {
  print: string
  id: string
  project: string
  title: string
  shows: string
  created: number
  ends: number | null
}

const linkOf = ({ id, title, shows, created, ends }: Row): Link => ({ id, title, shows: JSON.parse(shows) as Shows, created, ends })

const MOST = 50

/** Read-only links. The address of a link is shown once, then only its print is known here. */
export function createLinks(store: Store, now: () => number) {
  store.all('CREATE TABLE IF NOT EXISTS links (print TEXT PRIMARY KEY, id TEXT, project TEXT, title TEXT, shows TEXT, created INTEGER, ends INTEGER) WITHOUT ROWID')
  const of = (project: string) => store.all<Row>('SELECT * FROM links WHERE project = ? ORDER BY created', project)

  return {
    of: (project: string): { links: Link[] } => ({ links: of(project).map(linkOf) }),
    async add(project: string, text: string): Promise<NewLink> {
      const { title, shows, ends } = fields(json(text), 'title', 'shows', 'ends')
      const row = { id: crypto.randomUUID(), project, title: name(title), shows: JSON.stringify(showsOf(shows)), created: now(), ends: ends === null ? null : whole(ends) }
      if (row.ends !== null && row.ends <= now()) throw new Refusal('refused', 'La date de fin est déjà passée.')
      const token = newToken()
      const print = await printOf(token)
      if (of(project).length >= MOST) throw new Refusal('refused', `Ce projet a déjà ${MOST} liens. Supprimez-en un avant d'en créer un autre.`)
      store.all('INSERT INTO links VALUES (?, ?, ?, ?, ?, ?, ?)', print, row.id, project, row.title, row.shows, row.created, row.ends)
      return { link: linkOf({ print, ...row }), token }
    },
    revoke(project: string, id: string) {
      if (store.all('DELETE FROM links WHERE project = ? AND id = ? RETURNING id', project, id).length === 0) throw missing()
    },
    /** What the link opens. Every other case gives one and the same refusal. */
    async open(token: string, isThere: (project: string) => boolean): Promise<{ project: string; title: string; shows: Shows }> {
      const print = await printOf(token)
      const row = store.all<Row>('SELECT * FROM links WHERE print = ?', print)[0]
      if (!row || (row.ends !== null && row.ends <= now()) || !isThere(row.project)) throw noLink()
      return { project: row.project, title: row.title, shows: linkOf(row).shows }
    },
    forget(project: string) { store.all('DELETE FROM links WHERE project = ?', project) },
    forgetAll() { store.all('DELETE FROM links') },
  }
}

function showsOf(data: unknown): Shows {
  const { storeys, furniture, rooms, sections, elevations, views } = fields(data, 'storeys', 'furniture', 'rooms', 'sections', 'elevations', 'views')
  if (storeys !== null && !(Array.isArray(storeys) && storeys.every((id) => typeof id === 'string'))) throw invalid()
  return { storeys: storeys as string[] | null, furniture: flag(furniture), rooms: flag(rooms), sections: flag(sections), elevations: flag(elevations), views: flag(views) }
}
