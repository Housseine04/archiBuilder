import { afterEach, expect, test, vi } from 'vitest'
import { claudeText, linksText } from '../src/app/online/access'
import { createGuestDesk, createOnlineDesk, createStillDesk } from '../src/app/online/desk'
import { deviceName } from '../src/app/online/device'
import { leftText, outdatedText } from '../src/app/online/frame'
import { whereText } from '../src/app/online/guest-finishes'
import { partsOf, seenIn } from '../src/app/online/links'
import { leavingNow, signOut } from '../src/app/online/sign-out'
import { onDay, until } from '../src/app/online/when'
import { createGate, type Ask } from '../src/app/reading/gate'
import { Refused } from '../src/online/api'
import type { Online } from '../src/online/online'
import { createConnection } from '../src/online/connection'
import { createLine } from '../src/online/line'
import { people } from '../src/library/people'
import { sampleVilla } from '../src/samples/villa'
import { around } from './around-town'
import { add, after, set } from './core-sample'
import { FakeServer, FakeSignals, memory } from './online-server'

/** The calculation is not what is tried here. */
vi.stubGlobal('Worker', class extends EventTarget {
  postMessage() {}
  terminate() {}
})

const lasting: Array<() => void> = []
afterEach(() => { for (const end of lasting.splice(0)) end() })

const LOOK = { position: [10, 10, 5], target: [0, 0, 0] }

async function open() {
  const server = new FakeServer(sampleVilla())
  const signals = new FakeSignals()
  const connection = createConnection(server.read, signals)
  const line = createLine('villa', await server.read(), [], { send: server.send, read: server.read, open: server.open, copies: memory(), connection, signals, onEnd: () => undefined })
  const desk = createOnlineDesk(line)
  lasting.push(desk.dispose, connection.dispose)
  return { server, line, desk, signals, connection }
}

test('a change in an online project is on the screen at once, then on the server, and can be undone there', async () => {
  const { server, desk } = await open()
  expect(desk.state.get().canUndo).toBe(false)
  expect(desk.run('Nom du projet', [{ do: 'rename', name: 'Maison du Verger' }])).toBeNull()
  expect(desk.state.get().project.name).toBe('Maison du Verger')
  await vi.waitFor(() => expect(server.project.name).toBe('Maison du Verger'))
  await vi.waitFor(() => expect(desk.state.get().canUndo).toBe(true))
  desk.undo()
  await vi.waitFor(() => expect(desk.state.get().project.name).toBe("Villa d'exemple"))
  await vi.waitFor(() => expect(desk.state.get().canRedo).toBe(true))
})

test('without a connection, nothing can be changed or undone, and the project stays on the screen', async () => {
  const { server, desk, connection } = await open()
  desk.run('Nom du projet', [{ do: 'rename', name: 'Maison du Verger' }])
  await vi.waitFor(() => expect(server.version).toBe(1))
  await vi.waitFor(() => expect(desk.state.get().canUndo).toBe(true))
  server.cut()
  connection.check()
  await vi.waitFor(() => expect(desk.state.get().canUndo).toBe(false))
  expect(desk.run('Nom du projet', [{ do: 'rename', name: 'Autre' }])).toBe('Pas de connexion : le projet peut être regardé, pas changé.')
  expect(desk.state.get().project.name).toBe('Maison du Verger')
})

test('without a connection, a change is only promised to leave later when this device kept it', () => {
  expect(leftText(0, 0)).toBe('')
  expect(leftText(1, 0)).toBe(' Votre dernier changement partira à son retour.')
  expect(leftText(3, 0)).toBe(' Vos 3 derniers changements partiront à son retour.')
  expect(leftText(1, 1)).toBe(" Votre dernier changement n'est pas gardé sur cet appareil : laissez cette page ouverte jusqu'à son retour.")
  expect(leftText(3, 1)).toBe(" Vos 3 derniers changements ne sont pas tous gardés sur cet appareil : laissez cette page ouverte jusqu'à son retour.")
})

test('on a page that the server finds too old, what was changed is promised to leave with the newer version', () => {
  expect(outdatedText(0)).toBe("Ce projet demande la nouvelle version d'archiBuilder. Il peut être regardé, pas changé.")
  expect(outdatedText(1)).toMatch(/pas changé\. Votre dernier changement partira avec elle\.$/)
  expect(outdatedText(3)).toMatch(/pas changé\. Vos 3 derniers changements partiront avec elle\.$/)
})

test('the account says in full sentences who comes in without being a device', () => {
  expect(claudeText(0)).toBe("Aucun compte Claude n'est relié.")
  expect(claudeText(1)).toBe('Un compte Claude est relié. Il ne lit et ne propose que dans un projet dont vous lui donnez la ligne.')
  expect(claudeText(2)).toBe('2 comptes Claude sont reliés. Ils ne lisent et ne proposent que dans un projet dont vous leur donnez la ligne.')
  expect(linksText([])).toBe("Aucun lien n'est ouvert.")
  expect(linksText([{ project: 'a', name: 'Maison inventée', count: 1 }])).toBe('Un lien est ouvert, pour Maison inventée. Il se retire dans le menu de ce projet, avec « Liens pour vos clients ».')
  expect(linksText([{ project: 'a', name: 'Maison inventée', count: 2 }, { project: 'b', name: 'Grange inventée', count: 1 }]))
    .toBe('3 liens sont ouverts : Maison inventée (2), Grange inventée (1). Ils se retirent dans le menu de chaque projet, avec « Liens pour vos clients ».')
})

test('a client sees the title of the link, and can change nothing', () => {
  const desk = createGuestDesk({ title: 'Votre maison', project: { ...sampleVilla(), name: 'Dossier 12' }, views: [{ id: 'x', name: 'Vue inconnue', ...LOOK }] as never })
  lasting.push(desk.dispose)
  const { project, views } = desk.state.get()
  expect(project.name).toBe('Votre maison')
  expect(project.settings.titleBlock).toEqual({ project: 'Votre maison', client: '', author: '' })
  expect(views).toEqual([])
  expect(desk.run('Nom', [{ do: 'rename', name: 'Autre' }])).toBe('Ce lien permet seulement de regarder.')
  expect(desk.state.get().project.name).toBe('Votre maison')
})

test('a version is looked at as it was kept, and cannot be changed', () => {
  const desk = createStillDesk({ ...sampleVilla(), name: 'Première idée' }, [], 'Une version se regarde, elle ne se change pas.')
  lasting.push(desk.dispose)
  expect(desk.run('Nom', [{ do: 'rename', name: 'Autre' }])).toBe('Une version se regarde, elle ne se change pas.')
  desk.undo()
  expect(desk.state.get()).toMatchObject({ project: { name: 'Première idée' }, canUndo: false, canRedo: false })
})

const shows = { storeys: null, rooms: false, finishes: false, furniture: false, people: false, sections: false, elevations: false, views: false, surroundings: false }

test('the form of a link only asks about what the project has', () => {
  const villa = sampleVilla()
  const asked = (project: typeof villa) => partsOf(project).map(([, label]) => label)
  expect(asked(villa)).toEqual(['Noms des pièces', 'Finitions', 'Mobilier', 'Coupes', 'Façades', 'Vues enregistrées'])
  const storey = Object.keys(villa.storeys)[0]
  const lively = after(villa, [add('elements', { id: 'someone', type: 'item', model: people[0]!.id, storey, at: [1, 1], rotation: 0 }), { do: 'settings', field: ['around'], to: around() }])
  expect(asked(lively)).toEqual(['Noms des pièces', 'Finitions', 'Mobilier', 'Personnes', 'Coupes', 'Façades', 'Vues enregistrées', 'Alentours'])
})

test('the list of the links says in words what each of them shows', () => {
  const villa = sampleVilla()
  const [ground] = Object.values(villa.storeys).filter(({ name }) => name === 'RDC')
  expect(seenIn({ ...shows, rooms: true, surroundings: true }, villa)).toBe('Tous les étages, noms des pièces, alentours')
  expect(seenIn({ ...shows, storeys: [ground!.id], sections: true }, villa)).toBe('RDC, coupes')
  // The storey was deleted since.
  expect(seenIn({ ...shows, storeys: ['gone'] }, villa)).toBe('Aucun étage')
})

test('a client reads where each finish is, also through what the walls are made of', () => {
  const villa = sampleVilla()
  const colour = add('finishes', { id: 'lime', name: 'Chaux', pattern: 'plain', colour: '#eeeeee' })
  const unused = after(villa, [colour])
  expect(whereText(unused, 'lime')).toBe('')
  // One wall wears it itself, and two others through the layers that they are made of.
  const [own, ...others] = Object.values(villa.elements).filter((one) => one.type === 'wall').slice(0, 3)
  const model = villa.assemblies[others[0]!.assembly]!
  const limed = { ...model, id: 'limed', name: 'Mur à la chaux', layers: model.layers.map((layer) => ({ ...layer, material: 'lime' })) }
  const project = after(unused, [set(own!.id, ['finish'], 'lime'), add('assemblies', limed), ...others.map(({ id }) => set(id, ['assembly'], 'limed'))])
  expect(whereText(project, 'lime')).toBe('3 murs')
})

test('an iPad is named so, although it says that it is a Mac', () => {
  const userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15'
  expect(deviceName({ userAgent, maxTouchPoints: 5 })).toBe('iPad')
  expect(deviceName({ userAgent, maxTouchPoints: 0 })).toBe('Mac')
  expect(deviceName({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 0 })).toBe('Ordinateur')
})

test('days are written as one says them', () => {
  const now = new Date(2027, 2, 12, 15)
  expect(onDay(new Date(2027, 2, 12, 9, 5).getTime(), now)).toBe("aujourd'hui à 09:05")
  expect(onDay(new Date(2027, 2, 1, 9, 5).getTime(), now)).toBe('le 1er mars')
  expect(onDay(new Date(2026, 11, 31).getTime(), now)).toBe('le 31 décembre 2026')
  expect(until(new Date(2027, 2, 12, 15, 15).getTime(), now)).toBe("jusqu'à 15:15")
  expect(until(new Date(2027, 2, 19).getTime(), now)).toBe("jusqu'au 19 mars")
})

test('who signs out learns that Claude stays, and can take it away before leaving', async () => {
  let claude = ['first', 'second']
  const asked: string[] = []
  const gate = createGate((async (what, { at }) => {
    asked.push(what.split(' ')[0]!)
    if (what === 'GET /api/claude') return { address: '', connections: claude.map((id) => ({ id })) }
    // The answer to the first time was lost: it is gone already.
    if (!claude.includes(at.connection!)) throw new Refused({ code: 'missing', text: '' })
    claude = claude.filter((id) => id !== at.connection)
    return null
  }) as Ask)
  const online = { countWaiting: async () => 2, signOut: async () => { asked.push('out') } } as Online
  expect(await leavingNow(online, gate)).toEqual({ waiting: 2, claude: ['first', 'second'] })
  await signOut(online, gate, [])
  expect([asked, claude]).toEqual([['GET', 'out'], ['first', 'second']])
  await signOut(online, gate, ['away', 'first', 'second'])
  expect([asked.at(-1), claude]).toEqual(['out', []])
})
