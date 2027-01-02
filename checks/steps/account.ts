import type { Locator } from '@playwright/test'
import { VERSION as KNOWN } from '../../src/app/version.ts'
import { FORMAT } from '../../src/online/types.ts'
import { button, dialog, fileFrom, openExample, openMenu, panel, press, pressButton, see, seeGone, shown } from '../app.ts'
import { giveKeys, keepCredential, onlyForTests, readCredential, takeCredential, type Account } from '../credential.ts'
import { openPanel } from '../house.ts'
import { must, Skipped, until, type BrowserStep } from '../step.ts'
import { visit, type Visitor } from '../visitor.ts'

/** What these steps make on the test address begins with it, and nothing of the architect does: what is left when they stop in the middle is taken away by the next run. */
export const MARK = 'Test automatique'
const SECOND = `${MARK}, second appareil`
const COPY = `${MARK} (copie)`
const VERSION = 'Première idée'
/** A project travels to the server and back. */
export const PATIENCE = 30_000

const listed = ({ page }: Visitor) => page.getByRole('list', { name: 'Projets en ligne' })
const title = ({ page }: Visitor, name: string) => page.getByRole('heading', { name, exact: true })
const inDialog = (visitor: Visitor, name: string) => dialog(visitor).getByRole('button', { name, exact: true })
export const pressIn = (visitor: Visitor, name: string) => press(visitor, inDialog(visitor, name), `The button « ${name} » of the window`)

async function fill(visitor: Visitor, what: Locator, words: string, text: string) {
  await press(visitor, what, words)
  await what.fill(text)
}

export const askOnline = (visitor: Visitor, what: string) => visitor.page.evaluate(async ({ what, headers }) => {
  const [method, path] = what.split(' ') as [string, string]
  const answer = await fetch(path, { method, headers })
  return { status: answer.status, body: answer.status === 200 ? await answer.json() : null }
}, { what, headers: { [FORMAT.header]: String(KNOWN) } })

/** What an earlier run could not take away. */
export async function clean(visitor: Visitor) {
  const { projects } = (await askOnline(visitor, 'GET /api/projects')).body as { projects: Array<{ id: string; name: string; removed: unknown }> }
  const left = projects.filter(({ name, removed }) => name.startsWith(MARK) && !removed)
  for (const { id } of left) await askOnline(visitor, `DELETE /api/projects/${id}`)
  const { devices } = (await askOnline(visitor, 'GET /api/devices')).body as { devices: Array<{ id: string; name: string }> }
  const others = devices.filter(({ name }) => name === SECOND)
  for (const { id } of others) await askOnline(visitor, `DELETE /api/devices/${id}`)
  return left.length + others.length > 0
}

/** As on a device that the architect uses for the first time. */
async function openSignIn(visitor: Visitor) {
  await visitor.page.goto(visitor.address.href)
  const projects = title(visitor, 'Projets')
  await see(projects.or(button(visitor, 'Plans')), 'The app', PATIENCE)
  if (!(await projects.isVisible())) {
    await openMenu(visitor)
    await pressButton(visitor, 'Tous les projets')
  }
  await pressButton(visitor, 'Se connecter')
}

export async function signIn(visitor: Visitor, account: Account | null) {
  if (!account) throw new Skipped('say with --account <file> which passkey may sign in here')
  await onlyForTests(visitor.address)
  const credential = await readCredential(account)
  if (!credential && !account.invitation) throw new Skipped(`${account.file} is not there yet: --invitation <code> makes it, with a code of « Ajouter un appareil »`)
  const keys = await giveKeys(visitor, credential)
  await openSignIn(visitor)
  if (credential) await pressButton(visitor, 'Se connecter')
  else {
    const codes = await register(visitor, account.invitation!, MARK)
    await keepCredential(account, { ...(await takeCredential(visitor, keys)), ...(codes.length > 0 && { codes }) })
    if (codes.length > 0) await pressButton(visitor, 'Je les ai gardés')
  }
  await see(button(visitor, 'Compte et appareils'), 'After signing in, the list of the projects online')
  if (!(await clean(visitor))) return
  await visitor.page.reload()
  await see(button(visitor, 'Compte et appareils'), 'The list of the projects online')
}

/** Gives the recovery codes, when this made the account. */
async function register(visitor: Visitor, invitation: string, name: string): Promise<string[]> {
  const { page } = visitor
  await pressButton(visitor, "J'ai un code d'invitation")
  await fill(visitor, page.getByLabel("Code d'invitation"), 'The field of the code', invitation)
  await fill(visitor, page.getByLabel('Nom de cet appareil'), 'The name of the device', name)
  await pressButton(visitor, 'Continuer')
  const codes = title(visitor, 'Vos codes de secours')
  await see(codes.or(title(visitor, 'Projets')), 'What follows the registration of a device')
  return (await codes.isVisible()) ? page.locator('ol li').allInnerTexts() : []
}

const choose = async (visitor: Visitor, project: string, action: string) => {
  await press(visitor, button(visitor, `Actions sur ${project}`), `The menu of « ${project} »`)
  await pressButton(visitor, action)
}

/** A copy of the invented villa, under a name that says where it comes from. */
async function bringVilla(visitor: Visitor) {
  const { page } = visitor
  await choose(visitor, "Projet d'exemple", 'Dupliquer dans mes projets')
  const here = page.getByRole('list', { name: 'Mes projets' })
  await press(visitor, here.getByRole('button', { name: /^Actions sur/ }), 'The menu of the copy on this device')
  await pressButton(visitor, 'Renommer')
  await dialog(visitor).getByRole('textbox').fill(MARK)
  await page.keyboard.press('Enter')
  await choose(visitor, MARK, 'Mettre en ligne')
  await pressIn(visitor, `Mettre en ligne ${MARK}`)
  await see(dialog(visitor).getByText('en ligne', { exact: true }), 'The word that the project is online', PATIENCE)
  await pressIn(visitor, 'Terminé')
  await see(listed(visitor).getByText(MARK), 'The project in the list online')
  await seeGone(here, 'The project that went online, in the list of this device,')
}

async function removeProject(visitor: Visitor, project: string) {
  await choose(visitor, project, 'Supprimer')
  await pressIn(visitor, 'Supprimer')
  await seeGone(listed(visitor).getByText(project, { exact: true }), 'The deleted project')
}

const openProject = async (visitor: Visitor) => {
  await press(visitor, listed(visitor).getByText(MARK, { exact: true }), 'The project online')
  await see(visitor.page.getByRole('banner').getByText(MARK), 'The project online, opened', PATIENCE)
}

/** The app of the architect, and what makes a PDF or reads one: a client does neither. */
const NOT_FOR_CLIENTS = /\/(?:start|app|jspdf|pdf)[-.][^/]*\.js$/

/** Nothing but the picture of the project, on the phone of somebody else. */
async function lookAsClient(visitor: Visitor, link: string): Promise<Visitor> {
  const client = await visit(visitor.page.context().browser()!, visitor.address, 'phone', { sharpness: 0.2 })
  const loaded: string[] = []
  client.page.context().on('request', (request) => loaded.push(new URL(request.url().replace(/^blob:/, '')).pathname))
  await client.page.goto(link)
  await see(title(client, MARK), 'For a client, the title of the link', PATIENCE)
  await shown(client)
  await pressButton(client, 'Plans')
  await see(client.page.getByRole('img', { name: 'Plan RDC' }), 'For a client, the plan of the ground floor', PATIENCE)
  await pressButton(client, 'Finitions')
  await see(client.page.getByText('Brique claire'), 'For a client, the finishes')
  must(client.outside.length === 0, `the page for clients asks another site: ${client.outside.join(', ')}`)
  must(client.complaints.length === 0, `the page for clients complains: ${client.complaints.join(', ')}`)
  const unused = loaded.filter((path) => NOT_FOR_CLIENTS.test(path))
  must(unused.length === 0, `the page for clients loads what only the architect uses: ${unused.join(', ')}`)
  const { status } = await askOnline(client, 'GET /api/projects')
  must(status === 401, `a client who asks for the projects gets ${status} instead of a refusal`)
  return client
}

/** « Ma bibliothèque » of the villa, from the panel of the values. */
async function openLibrary(visitor: Visitor) {
  await openExample(visitor, 'villa')
  await openPanel(visitor, 'Valeurs')
  await press(visitor, panel(visitor).getByRole('button', { name: /^Ma bibliothèque/ }), '« Ma bibliothèque »')
}

/** What an earlier run left in the library of the account. */
const cleanLibrary = (visitor: Visitor) => visitor.page.evaluate(async ({ mark, headers }) => {
  const ask = async (removed: string[]) => (await (await fetch('/api/library', { method: 'POST', headers, body: JSON.stringify({ had: [], put: [], removed }) })).json()) as { library: Array<{ id: string; name: string }> }
  const left = (await ask([])).library.filter(({ name }) => name.startsWith(mark)).map(({ id }) => id)
  if (left.length > 0) await ask(left)
}, { mark: MARK, headers: { [FORMAT.header]: String(KNOWN), 'Content-Type': 'application/json' } })

/** These steps sign in, on the test address only, with a passkey that is kept outside the repository. */
export const signedIn = (account: Account | null): BrowserStep[] => [
  {
    name: 'online: signing in with a passkey, and out', on: ['ipad'], sharpness: 0, limit: 90,
    async run(visitor) {
      await signIn(visitor, account)
      await visitor.page.reload()
      await pressButton(visitor, 'Compte et appareils')
      await see(dialog(visitor).getByText(/cet appareil, depuis/), 'This device among the open connections')
      await pressIn(visitor, 'Se déconnecter')
      await see(title(visitor, 'Se déconnecter ?'), 'The question before signing out')
      await pressIn(visitor, 'Se déconnecter')
      await see(button(visitor, 'Se connecter').or(button(visitor, 'Plans')), 'The app without an account')
      const { body } = await askOnline(visitor, 'GET /api/me')
      must((body as { isSignedIn: boolean }).isSignedIn === false, 'after signing out, the server still knows this browser')
    },
  },
  {
    name: 'online: a project goes online, keeps its steps and versions, and comes back after a reload', on: ['ipad'], sharpness: 0.2, limit: 150,
    async run(visitor) {
      const { page } = visitor
      await signIn(visitor, account)
      await bringVilla(visitor)
      await openProject(visitor)
      await openMenu(visitor)
      await pressButton(visitor, 'Étapes et versions')
      await fill(visitor, page.getByRole('textbox', { name: 'Nom de la version' }), 'The field of the version', VERSION)
      await pressButton(visitor, 'Garder')
      await see(button(visitor, `Voir ${VERSION}`), 'The version that was kept', PATIENCE)
      await openMenu(visitor)
      await pressButton(visitor, 'Renommer')
      await dialog(visitor).getByRole('textbox').fill(`${MARK} 2`)
      await page.keyboard.press('Enter')
      await see(page.getByRole('banner').getByText(`${MARK} 2`), 'The new name')
      await see(button(visitor, 'Annuler Nom du projet'), 'The step « Nom du projet »', PATIENCE)
      await page.reload()
      await see(page.getByRole('banner').getByText(`${MARK} 2`), 'After the page is opened again, the project online with its new name', PATIENCE)
      await openMenu(visitor)
      await pressButton(visitor, 'Étapes et versions')
      await pressButton(visitor, `Voir ${VERSION}`)
      await see(page.getByRole('dialog', { name: VERSION }), 'The version in front', PATIENCE)
      await pressButton(visitor, 'Fermer la version')
      await pressButton(visitor, 'Annuler Nom du projet')
      await see(page.getByRole('banner').getByText(MARK, { exact: true }), 'The former name, after its step was taken back', PATIENCE)
      await clean(visitor)
    },
  },
  {
    name: 'online: a client opens a link, until it is taken back', on: ['ipad'], sharpness: 0, limit: 200,
    async run(visitor) {
      await signIn(visitor, account)
      await bringVilla(visitor)
      await choose(visitor, MARK, 'Liens pour vos clients')
      await pressIn(visitor, 'Créer un lien')
      await pressIn(visitor, 'Créer')
      const address = dialog(visitor).getByLabel('Adresse à envoyer')
      await see(address, 'The address of the link')
      const client = await lookAsClient(visitor, await address.inputValue())
      try {
        await pressIn(visitor, 'Terminé')
        await pressIn(visitor, 'Fermer')
        await pressButton(visitor, 'Compte et appareils')
        await see(dialog(visitor).getByText(new RegExp(`liens? (est ouvert|sont ouverts).*${MARK}`)), 'In « Votre compte », the project that a client can open')
        await pressIn(visitor, 'Fermer')
        await choose(visitor, MARK, 'Liens pour vos clients')
        await pressIn(visitor, `Retirer le lien ${MARK}`)
        await pressIn(visitor, 'Retirer')
        await seeGone(inDialog(visitor, `Retirer le lien ${MARK}`), 'The link that was taken back')
        await client.page.reload()
        await see(client.page.getByText("Ce lien n'est plus valable."), 'For the client, the end of the link')
      } finally {
        await client.leave()
      }
      await clean(visitor)
    },
  },
  {
    name: 'online: a project is duplicated, saved as a file, deleted and taken back', on: ['ipad'], sharpness: 0, limit: 150,
    async run(visitor) {
      await signIn(visitor, account)
      await bringVilla(visitor)
      await choose(visitor, MARK, 'Dupliquer')
      await see(listed(visitor).getByText(COPY), 'The copy of the project', PATIENCE)
      const { name, content } = await fileFrom(visitor, () => choose(visitor, MARK, 'Télécharger une copie complète'))
      must(name === `${MARK}.zip` && content.readUInt32LE(0) === 0x04034b50, `« ${name} » is not a ZIP file with the name of the project`)
      await removeProject(visitor, COPY)
      await press(visitor, visitor.page.getByText('Supprimés récemment'), '« Supprimés récemment »')
      await press(visitor, visitor.page.getByRole('listitem').filter({ hasText: COPY }).getByRole('button', { name: 'Reprendre' }).first(), 'The button « Reprendre »')
      await see(listed(visitor).getByText(COPY), 'The project that was taken back', PATIENCE)
      // The complete copy opens as it was downloaded, as a project of its own.
      await visitor.page.getByLabel('Fichier de projet').setInputFiles({ name, mimeType: 'application/zip', buffer: content })
      await see(visitor.page.getByRole('banner').getByText(MARK, { exact: true }), 'The project of the complete copy, opened with « Ouvrir un fichier »', PATIENCE)
      await clean(visitor)
      return `${(content.length / 1000).toFixed(0)} KB`
    },
  },
  {
    name: 'online: « Ma bibliothèque » follows the account to a second device', on: ['ipad'], sharpness: 0, limit: 200,
    async run(visitor) {
      await signIn(visitor, account)
      await cleanLibrary(visitor)
      await pressButton(visitor, 'Compte et appareils')
      await pressIn(visitor, 'Ajouter un appareil')
      const code = dialog(visitor).locator('.invitation-code')
      await see(code, 'The code for another device')
      const other = await visit(visitor.page.context().browser()!, visitor.address, 'phone', { sharpness: 0 })
      try {
        await giveKeys(other, null)
        await openSignIn(other)
        await register(other, await code.innerText(), SECOND)
        await see(button(other, 'Compte et appareils'), 'On the second device, the projects online')
        await pressIn(visitor, 'Terminé')
        await pressIn(visitor, 'Fermer')

        // A finish of the villa is kept on the first device, under a name of these checks.
        await openExample(visitor, 'villa')
        await openPanel(visitor, 'Valeurs')
        await press(visitor, panel(visitor).getByRole('button', { name: /^Finitions/ }), '« Finitions »')
        await press(visitor, panel(visitor).getByRole('button', { name: /^Brique claire/ }), 'The finish « Brique claire »')
        await pressButton(visitor, 'Garder dans ma bibliothèque')
        await pressButton(visitor, 'Revenir à Finitions')
        await pressButton(visitor, 'Revenir à Valeurs')
        await press(visitor, panel(visitor).getByRole('button', { name: /^Ma bibliothèque/ }), '« Ma bibliothèque »')
        await see(panel(visitor).getByText('Elle suit votre compte'), 'The words that the library follows the account')
        await pressButton(visitor, 'Actions sur Brique claire')
        await pressButton(visitor, 'Renommer')
        await dialog(visitor).getByRole('textbox').fill(MARK)
        await visitor.page.keyboard.press('Enter')

        await openLibrary(other)
        await see(button(other, `Actions sur ${MARK}`), 'On the second device, what the first one kept', PATIENCE)
        // Removed there, it leaves the first device too.
        await pressButton(other, `Actions sur ${MARK}`)
        await pressButton(other, 'Supprimer')
        await pressIn(other, 'Supprimer')
        await seeGone(button(other, `Actions sur ${MARK}`), 'On the second device, what it removed')
        await visitor.page.reload()
        await openLibrary(visitor)
        await see(panel(visitor).getByText('Elle suit votre compte'), 'On the first device, the library after a reload')
        await seeGone(button(visitor, `Actions sur ${MARK}`), 'On the first device, what the second one removed', PATIENCE)
      } finally {
        await other.leave()
        await cleanLibrary(visitor).catch(() => undefined)
        await clean(visitor).catch(() => undefined)
      }
    },
  },
  {
    name: 'online: a second device is invited, then taken out', on: ['ipad'], sharpness: 0, limit: 120,
    async run(visitor) {
      await signIn(visitor, account)
      await pressButton(visitor, 'Compte et appareils')
      await pressIn(visitor, 'Ajouter un appareil')
      const code = dialog(visitor).locator('.invitation-code')
      await see(code, 'The code for another device')
      const other = await visit(visitor.page.context().browser()!, visitor.address, 'phone', { sharpness: 0 })
      try {
        await giveKeys(other, null)
        await openSignIn(other)
        const codes = await register(other, await code.innerText(), SECOND)
        must(codes.length === 0, 'adding a device made new recovery codes')
        await see(button(other, 'Compte et appareils'), 'On the second device, the projects online')
        await pressIn(visitor, 'Terminé')
        await pressIn(visitor, `Retirer ${SECOND}`)
        await pressIn(visitor, 'Retirer')
        // The codes of the account stay: they may be the only way in for its owner.
        await pressIn(visitor, 'Garder mes codes')
        await seeGone(inDialog(visitor, `Retirer ${SECOND}`), 'The device that was taken out')
        await other.page.reload()
        await see(title(other, 'Connexion fermée'), 'On the device that was taken out, the word about it')
        const { status } = await until(() => askOnline(other, 'GET /api/projects'), (answer) => answer.status !== 200, () => 'the device that was taken out still reads the projects')
        // An invitation that nobody used stays in sight until it is taken back.
        await pressIn(visitor, 'Ajouter un appareil')
        await pressIn(visitor, 'Terminé')
        const waiting = dialog(visitor).getByText(/^Une invitation pour ajouter un appareil peut servir/)
        await see(waiting, 'In « Votre compte », the invitation that was not used')
        await pressIn(visitor, "Annuler l'invitation")
        await seeGone(waiting, 'The invitation that was taken back')
        return `it then gets ${status}`
      } finally {
        await other.leave()
      }
    },
  },
]
