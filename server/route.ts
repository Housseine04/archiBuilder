import { VERSION } from '../src/app/version'
import { passed, relay } from '../src/around/relay'
import { FORMAT } from '../src/online/types'
import { addressOf } from './connector/door'
import { fields, flag, json, name, UUID, uuid, whole } from './given'
import { answer, bytesOf, cookie, cookieOf, fileAnswer, jsonAnswer, privately, refusalAnswer, textOf } from './http'
import { LARGEST_LIBRARY, LARGEST_READING, LARGEST_REQUEST, LARGEST_TEXT, PIECE } from './limits'
import { invalid, missing, noLink, outdated, Refusal } from './refusal'
import type { Online } from './online'
import { printOf } from './secrets'

interface Visit {
  request: Request
  url: URL
  online: Online
  /** Of the cookie, whether or not it still opens a session. */
  print: string | null
  /** Parts of the address that change, in order. */
  parts: string[]
}

/** With a session that is open, and a project that can be opened when the address names one. */
interface SignedVisit extends Visit {
  print: string
  session: string
  /** The first identifier of the address: the project, where there is one. */
  id: string
}

type Open = (visit: Visit) => Promise<Response>
type Signed = (visit: SignedVisit) => Promise<Response>

const ARCHITECT = { author: 'architect' } as const

/**
 * A page of before does not know what was added to the project since. It would draw it wrongly without a word, and write over what it does not know:
 * it is led to the newer version, in the words that it shows. Nothing of a project is read by it, changed for it or put online by it.
 */
function checkFormat({ request, url }: Visit, text?: string) {
  const known = Number(request.headers.get(FORMAT.header) ?? url.searchParams.get(FORMAT.query))
  if (!(known >= VERSION)) throw outdated(text)
}

const small = (request: Request) => textOf(request, LARGEST_REQUEST)
const askerOf = ({ request, url, print }: Visit) => ({ host: url.hostname, origin: url.origin, print, from: placeOf(request.headers.get('CF-Connecting-IP') ?? '') })

/** A home or an office has one IPv4 address, or one group of 2^64 IPv6 addresses. */
const placeOf = (address: string) => (address.includes(':') ? address.split(':').slice(0, 4).join(':') : address)

async function closeEverywhere(online: Online, session: string | null) {
  const projects = await online.account.projects.there()
  await Promise.all(projects.map((id) => online.room(id).close(session, 'signed-out')))
}

const OPEN: Record<string, Open> = {
  'GET me': async (visit) => answer({ ...(await visit.online.account.me(askerOf(visit))), ...(visit.online.hasExamples && { hasExamples: true }) }),
  'POST sign-in/options': async (visit) => answer(await visit.online.account.signInOptions(askerOf(visit))),
  'POST sign-in': async (visit) => {
    const { token, me } = await visit.online.account.signIn(askerOf(visit), await small(visit.request))
    return answer(me, cookie(token))
  },
  'POST sign-in/code': async (visit) => {
    const { token, me } = await visit.online.account.signInWithCode(askerOf(visit), await small(visit.request))
    return answer(me, cookie(token))
  },
  'POST register/options': async (visit) => answer(await visit.online.account.registrationOptions(askerOf(visit), await small(visit.request))),
  'POST register': async (visit) => {
    const { token, registered, isNewOwner } = await visit.online.account.register(askerOf(visit), await small(visit.request))
    // The new owner receives the codes even when something could not be closed.
    if (isNewOwner) await Promise.allSettled([closeEverywhere(visit.online, null), visit.online.access.disconnectAll(visit.url.origin)])
    return answer(registered, cookie(token))
  },
  'GET shared': async (visit) => {
    const { project, title, shows } = await linkOf(visit)
    return jsonAnswer(await visit.online.room(project).shared(title, shows))
  },
  'GET shared/surroundings': async (visit) => {
    const { project, shows } = await linkOf(visit)
    const maps = shows.surroundings ? await visit.online.room(project).surroundings() : null
    if (!maps) throw missing()
    const { file, bytes } = await visit.online.files(project).readWithout(maps.file, maps.hidden)
    return fileAnswer(bytes, file.name, file.type!)
  },
}

function linkOf({ request, online }: Visit) {
  const [, token] = /^Bearer ([\w-]{43})$/.exec(request.headers.get('Authorization') ?? '') ?? []
  if (!token) throw noLink()
  return online.account.openLink(token)
}

async function sent(online: Online, project: string, id: string): Promise<Response> {
  const { file, bytes } = await online.files(project).read(id)
  return fileAnswer(bytes, file.name, file.type!)
}

const SIGNED: Record<string, Signed> = {
  'POST sign-out': async ({ online, print }) => {
    const ended = await online.account.signOut(print)
    if (ended) await closeEverywhere(online, ended)
    return answer(null, cookie(null))
  },
  'GET devices': async ({ online, print }) => answer(await online.account.devices(print)),
  'DELETE devices/:': async ({ online, id }) => {
    for (const session of await online.account.removeDevice(id)) await closeEverywhere(online, session)
    return answer(null)
  },
  'DELETE sessions/:': async ({ online, id }) => {
    await online.account.endSession(id)
    await closeEverywhere(online, id)
    return answer(null)
  },
  'POST devices/invitation': async ({ online, print }) => answer(await online.account.inviteDevice(print)),
  'DELETE devices/invitation': async ({ online }) => {
    await online.account.endInvitation()
    return answer(null)
  },
  'POST codes': async ({ online, print }) => answer(await online.account.renewCodes(print)),
  'POST handover': async ({ online, print }) => answer(await online.account.inviteOwner(print)),
  'DELETE handover': async ({ online }) => {
    await online.account.keepOwner()
    return answer(null)
  },

  // What it keeps goes into the projects: a page of before would take in, or write over, what it does not know. The library page shows these words.
  'POST library': async (visit) => {
    checkFormat(visit, "Votre bibliothèque demande la nouvelle version d'archiBuilder : au bas de l'écran, touchez « Recharger » sur la ligne « Nouvelle version prête », ou rechargez la page si cette ligne n'y est pas.")
    return answer(await visit.online.account.library.change(await textOf(visit.request, LARGEST_LIBRARY)))
  },
  'GET projects': async ({ online }) => answer(await online.account.projects.all()),
  // The identifier may be new, or the one of a project that was deleted.
  'PUT projects/:': async (visit) => {
    // The page could not open what it puts online: until it is the newer one, the project stays whole on its device.
    checkFormat(visit)
    const { request, online, id } = visit
    const called = await online.room(id).create(id, await textOf(request, LARGEST_TEXT))
    return answer(await online.account.projects.add(id, called))
  },
  'DELETE projects/:': async ({ online, id }) => {
    const card = await online.account.projects.remove(id)
    await online.room(id).close(null, 'gone')
    return answer(card)
  },
  'GET claude': async ({ url, online }) => answer({ address: addressOf(url.origin), connections: await online.claude.connections() }),
  'DELETE claude/connections/:': async ({ url, online, id }) => {
    await online.access.disconnect(url.origin, id)
    return answer(null)
  },
  'POST claude/entrance': async ({ request, url, online }) => answer(await online.access.entrance(url.origin, await queryOf(request))),
  'POST claude/entrance/yes': async ({ request, url, online, print }) => {
    const source = await online.account.source(print)
    return answer(await online.access.letIn(url.origin, await queryOf(request), source))
  },
  /** The 3D buildings of Brussels, which their service refuses to the pages of other sites. */
  'GET around/*': async ({ request, parts }) => {
    const asked = relay(request, `/${parts[0]!}`)
    return privately(asked instanceof Response ? asked : passed(await fetch(asked)))
  },
  'POST projects/:/back': async ({ online, id }) => answer(await online.account.projects.takeBack(id)),
}

/** For a project that can be opened. */
const PROJECT: Record<string, Signed> = {
  'GET projects/:': async (visit) => {
    checkFormat(visit)
    return jsonAnswer(await visit.online.room(visit.id).open())
  },
  'PATCH projects/:': async ({ request, online, id }) => {
    const change = fields(json(await small(request)), 'name', 'isArchived')
    const isArchived = change.isArchived === undefined ? null : flag(change.isArchived)
    if (change.name !== undefined) await online.room(id).rename(name(change.name))
    if (isArchived !== null) await online.account.projects.setArchived(id, isArchived)
    return answer(await online.account.projects.card(id))
  },
  'POST projects/:/duplicate': async ({ request, online, id }) => {
    const { id: given, name: called } = fields(json(await small(request)), 'id', 'name')
    const copy = uuid(given)
    const before = await online.account.projects.known(copy)
    if (before) return answer(before)
    const text = await online.room(id).copied(copy, name(called))
    await checkRoom(online, (await online.account.projects.card(id)).used)
    // The project comes last: as long as it is not in the list, asking again goes on with the files.
    await online.files(copy).copyFrom(id)
    await online.claude.copy(id, copy)
    await online.account.projects.add(copy, await online.room(copy).create(copy, text))
    await online.account.projects.setUsed(copy, await online.files(copy).used())
    return answer(await online.account.projects.card(copy))
  },
  'POST projects/:/changes': async (visit) => {
    checkFormat(visit)
    return jsonAnswer(await visit.online.room(visit.id).change(ARCHITECT, await textOf(visit.request, LARGEST_TEXT)))
  },
  'GET projects/:/steps': async ({ url, online, id }) => {
    const before = url.searchParams.get('before')
    return answer(await online.room(id).steps(before === null ? null : uuid(before)))
  },
  'GET projects/:/versions/:': async (visit) => {
    checkFormat(visit)
    return jsonAnswer(await visit.online.room(visit.id).version(visit.parts[1]!))
  },
  'GET projects/:/copy': async ({ online, id }) => {
    const { name, bytes } = await online.files(id).copyOf(id)
    return fileAnswer(bytes, name, 'application/zip')
  },
  'GET projects/:/live': async (visit) => {
    const { request, url, online, id, session } = visit
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') throw missing()
    checkFormat(visit)
    return online.room(id).live(request, session, whole(Number(url.searchParams.get('since') ?? NaN)))
  },

  'GET projects/:/files': async ({ online, id }) => answer({ files: await online.files(id).list(), storage: await online.account.projects.storage() }),
  'POST projects/:/files': async ({ request, online, id }) => {
    const { used, limit } = await online.account.projects.storage()
    const upload = await online.files(id).start(await small(request), limit - used)
    await online.account.projects.setUsed(id, await online.files(id).used())
    return answer(upload)
  },
  'PUT projects/:/files/:/pieces/#': async ({ request, online, id, parts: [, file, n] }) => {
    const bytes = await bytesOf(request, PIECE)
    try {
      return answer(await online.files(id).put(file!, Number(n), bytes.buffer))
    } catch (error) {
      // A file that is refused is gone.
      await online.account.projects.setUsed(id, await online.files(id).used())
      throw error
    }
  },
  'GET projects/:/files/:': ({ online, id, parts }) => sent(online, id, parts[1]!),
  'DELETE projects/:/files/:': async ({ online, id, parts }) => {
    await online.files(id).remove(parts[1]!)
    await online.account.projects.setUsed(id, await online.files(id).used())
    return answer(null)
  },

  'GET projects/:/readings': async ({ online, id }) => answer(await online.claude.readings(id)),
  'POST projects/:/readings': async ({ online, id }) => answer(await online.claude.takeAgain(id)),
  'PUT projects/:/readings/:': async ({ request, online, id, parts }) => answer(await online.claude.prepare(id, parts[1]!, await textOf(request, LARGEST_READING))),
  'PUT projects/:/readings/:/pictures/#': async ({ request, online, id, parts }) => {
    const bytes = await bytesOf(request, PIECE)
    return answer(await online.claude.putPicture(id, parts[1]!, Number(parts[2]), bytes.buffer))
  },
  'POST projects/:/readings/:': async ({ request, online, id, parts }) => answer(await online.claude.paste(id, parts[1]!, await textOf(request, LARGEST_READING))),
  'DELETE projects/:/readings/:': async ({ online, id, parts }) => {
    await online.claude.forgetSheet(id, parts[1]!)
    return answer(null)
  },
  'POST projects/:/claude': async ({ request, online, id }) => answer(await online.claude.start(id, await small(request))),

  'GET projects/:/links': async ({ online, id }) => answer(await online.account.links.of(id)),
  'POST projects/:/links': async ({ request, online, id }) => answer(await online.account.links.add(id, await small(request))),
  'DELETE projects/:/links/:': async ({ online, id, parts }) => {
    await online.account.links.revoke(id, parts[1]!)
    return answer(null)
  },
}

async function checkRoom(online: Online, size: number) {
  const { used, limit } = await online.account.projects.storage()
  if (used + size > limit) throw new Refusal('full', "Il n'y a plus assez de place pour copier les fichiers de ce projet. Supprimez des fichiers ou des projets dont vous n'avez plus besoin.")
}

/** What Claude asked when it sent the architect here. */
async function queryOf(request: Request): Promise<string> {
  const { query } = fields(json(await small(request)), 'query')
  if (typeof query !== 'string') throw invalid()
  return query
}

type Route = { method: string; address: RegExp } & ({ kind: 'open'; respond: Open } | { kind: 'signed' | 'project'; respond: Signed })

/** `:` stands for an identifier, `#` for a small number, and `*` for the end of an address that its own function checks. Nothing else that changes can be in an address. */
function placed(key: string) {
  const [method, path] = key.split(' ') as [string, string]
  return { method, address: new RegExp(`^/api/${path.replaceAll(':', `(${UUID})`).replaceAll('#', '(\\d{1,4})').replaceAll('*', '(.+)')}$`) }
}

const ROUTES: Route[] = [
  ...Object.entries(OPEN).map(([key, respond]) => ({ ...placed(key), kind: 'open' as const, respond })),
  ...Object.entries(SIGNED).map(([key, respond]) => ({ ...placed(key), kind: 'signed' as const, respond })),
  ...Object.entries(PROJECT).map(([key, respond]) => ({ ...placed(key), kind: 'project' as const, respond })),
]

/** A browser says which site a change comes from. Another site cannot make one in the name of the architect, nor listen to a project. */
function checkOrigin(request: Request, url: URL) {
  const isReading = request.method === 'GET' && !request.headers.has('Upgrade')
  if (!isReading && request.headers.get('Origin') !== url.origin) throw new Refusal('invalid', "Cette demande ne vient pas de l'application.")
}

async function respond(request: Request, online: Online): Promise<Response> {
  const url = new URL(request.url)
  const [route, parts] = ROUTES.filter(({ method }) => method === request.method)
    .map((route) => [route, route.address.exec(url.pathname)?.slice(1)] as const)
    .find(([, parts]) => parts) ?? []
  if (!route || !parts) throw missing()
  checkOrigin(request, url)
  const token = cookieOf(request)
  const visit: Visit = { request, url, online, print: token === null ? null : await printOf(token), parts }
  if (route.kind === 'open') return route.respond(visit)
  const id = parts[0] ?? ''
  const { session } = await online.account.enter(visit.print, route.kind === 'project' ? id : null)
  return route.respond({ ...visit, print: visit.print!, session, id })
}

/** Everything under /api/. The worker itself only leads each request to the object that answers it: it has 10 ms for that. */
export const routeTo = (request: Request, online: Online): Promise<Response> => respond(request, online).catch(refusalAnswer)
