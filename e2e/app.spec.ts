import { readFile } from 'node:fs/promises'
import { expect, type Page } from '@playwright/test'
import { given, setProject } from './fixtures/device'
import { boxOf, button, canvas, open, openExample, panel, test, visible, type Box } from './fixtures/app'
import { visitorOf } from './fixtures/visitor'

// Without a graphics card a picture of this size takes about a second.
test.describe.configure({ timeout: 120_000 })

const widthOf = ({ left, right }: Box) => right - left
const heightOf = ({ top, bottom }: Box) => bottom - top

/** The south façade in the picture, with the panel open beside it. It is 14,90 m wide. */
async function southFacade(page: Page): Promise<Box> {
  await button(page, 'Vues').click()
  await button(page, 'Façade sud').click()
  return (await boxOf(page, 'ink'))!
}

/** Window F1.1 starts 1,20 m from the corner, is 1,80 m wide, and its middle is 4,80 m above the ground. */
async function tapWindow(page: Page, facade: Box) {
  const metre = widthOf(facade) / 14.9
  await canvas(page).click({ position: { x: facade.left + 2.5 * metre, y: facade.bottom - 4.8 * metre } })
  await expect(panel(page).getByRole('heading', { name: 'F1.1' })).toBeVisible()
}

const field = (page: Page, name: string) => panel(page).getByRole('textbox', { name, exact: true })

async function change(page: Page, name: string, value: string) {
  await field(page, name).fill(value)
  await field(page, name).press('Enter')
}

async function exported(page: Page, kind: 'PDF' | 'SVG' | 'PNG'): Promise<Buffer> {
  const download = page.waitForEvent('download')
  await button(page, kind).click()
  return readFile(await (await download).path())
}

/** On a phone the list of drawings covers the sheet. */
async function openDrawing(page: Page, name: string) {
  const back = button(page, 'Tous les dessins')
  if (await back.isVisible()) await back.click()
  await page.getByRole('navigation', { name: 'Dessins' }).getByRole('button', { name }).click()
  await expect(page.getByRole('img', { name })).toBeVisible()
}

test('the invented villa opens, labelled as an example', async ({ page }) => {
  await open(page)
  await expect(page.getByRole('button', { name: "Villa d'exemple Projet d'exemple" })).toBeVisible()
  const building = await boxOf(page, 'ink')
  expect(widthOf(building!)).toBeGreaterThan(page.viewportSize()!.width * 0.5)
  await expect(button(page, 'Annuler')).toBeDisabled()
})

test('one storey is shown alone', async ({ page }) => {
  await open(page)
  const whole = await southFacade(page)
  // 9,75 m high for 14,90 m: 0,65. The last storey stands back, so it looks a little smaller.
  expect(heightOf(whole) / widthOf(whole)).toBeGreaterThan(0.56)
  expect(await boxOf(page, 'light brick')).not.toBeNull()

  await button(page, 'Étages').click()
  await button(page, 'RDC ±0,00').click()
  // The ground floor is 3,20 m high: 3,20 / 14,90 = 0,21. The porch in front looks a little larger.
  const ground = (await boxOf(page, 'ink'))!
  expect(heightOf(ground) / widthOf(ground)).toBeGreaterThan(0.18)
  expect(heightOf(ground) / widthOf(ground)).toBeLessThan(0.26)

  await button(page, 'Tout le bâtiment').click()
  expect(heightOf((await boxOf(page, 'ink'))!)).toBeCloseTo(heightOf(whole), -1)
})

test('a new width changes the 3D and the plan, can be undone, and is kept on the device', async ({ page }) => {
  await open(page)
  const facade = await southFacade(page)
  await tapWindow(page, facade)
  const before = widthOf((await boxOf(page, 'selected'))!)

  const width = panel(page).getByRole('textbox', { name: 'Largeur' })
  await expect(width).toHaveValue('1,80')
  await width.fill('2,40')
  await width.press('Enter')
  // 2,40 / 1,80 = 1,33
  expect(widthOf((await boxOf(page, 'selected'))!) / before).toBeCloseTo(1.333, 1)

  await button(page, 'Annuler').click()
  await expect(width).toHaveValue('1,80')
  expect(widthOf((await boxOf(page, 'selected'))!) / before).toBeCloseTo(1, 1)
  await button(page, 'Rétablir').click()
  await expect(width).toHaveValue('2,40')

  await button(page, 'Plans').click()
  await openDrawing(page, 'Plan R+1')
  expect((await exported(page, 'SVG')).toString()).toContain('>2,40<')

  await page.reload()
  await visible(page)
  await tapWindow(page, await southFacade(page))
  await expect(panel(page).getByRole('textbox', { name: 'Largeur' })).toHaveValue('2,40')

  await page.getByRole('button', { name: /Villa d'exemple/ }).click()
  await button(page, "Revenir à l'exemple d'origine").click()
  await button(page, 'Tout effacer').click()
  await expect(panel(page).getByRole('textbox', { name: 'Largeur' })).toHaveValue('1,80')
})

test('a value that cannot be built is refused beside its field', async ({ page }) => {
  await open(page)
  await button(page, 'Valeurs').click()
  const doors = panel(page).getByRole('textbox', { name: 'Hauteur des portes' })
  await doors.fill('-2')
  await doors.press('Enter')
  await expect(panel(page).getByRole('alert')).toBeVisible()
  await expect(button(page, 'Annuler')).toBeDisabled()
  await doors.press('Escape')
  await expect(doors).toHaveValue('2,10')

  // A slip of the finger, which would take minutes to calculate.
  await change(page, 'Toiture', '100000000')
  await expect(panel(page).getByRole('alert')).toContainText('Cette valeur dépasse 1 000 m.')
  await expect(button(page, 'Annuler')).toBeDisabled()
})

test('a shared value says who follows it, and an element can leave it', async ({ page }) => {
  await open(page)
  await tapWindow(page, await southFacade(page))
  const height = panel(page).locator('.number', { hasText: 'Hauteur' })
  await expect(height).toContainText('partagée par 22 éléments')
  await height.getByRole('button', { name: 'Donner sa propre valeur' }).click()
  await panel(page).getByRole('textbox', { name: 'Hauteur' }).fill('1,20')
  await panel(page).getByRole('textbox', { name: 'Hauteur' }).press('Enter')
  await expect(height.getByRole('button', { name: 'Reprendre la valeur partagée, 1,40 m' })).toBeVisible()

  await button(page, 'Toutes les valeurs').click()
  await expect(panel(page).getByRole('textbox', { name: 'Hauteur des fenêtres' })).toHaveValue('1,40')
})

test('the finish of a whole storey is changed at once, then takes any colour', async ({ page }) => {
  await open(page)
  const facade = await southFacade(page)
  const before = (await boxOf(page, 'light brick'))!
  // Between the corner and window F1.1, which starts at 1,20 m.
  const metre = widthOf(facade) / 14.9
  await canvas(page).click({ position: { x: facade.left + 0.8 * metre, y: facade.bottom - 4.8 * metre } })
  await button(page, 'Étage').click()
  await button(page, 'Brique anthracite').click()
  await expect(button(page, 'Brique anthracite')).toHaveAttribute('aria-pressed', 'true')
  // Only joints and furniture behind the glass are still of that colour.
  const after = await boxOf(page, 'light brick')
  expect(after?.pixels ?? 0).toBeLessThan(before.pixels / 10)

  const colour = panel(page).getByLabel('Autre couleur')
  await colour.fill('#8a9a5b')
  await colour.fill('#5b7a9a')
  await button(page, 'Annuler').click()
  await expect(colour).toHaveValue('#8a9a5b')
  await button(page, 'Annuler').click()
  await expect(button(page, 'Brique anthracite')).toHaveAttribute('aria-pressed', 'true')
})

test('a value is changed with the keyboard alone', async ({ page }) => {
  await open(page)
  await button(page, 'Valeurs').focus()
  await page.keyboard.press('Enter')
  const doors = panel(page).getByRole('textbox', { name: 'Hauteur des portes' })
  for (let i = 0; i < 60 && !(await doors.evaluate((field) => field === document.activeElement)); i++) await page.keyboard.press('Tab')
  // One step is 5 cm: 2,10 + 0,05 = 2,15.
  await page.keyboard.press('ArrowUp')
  await expect(doors).toHaveValue('2,15')
  await page.keyboard.press('Escape')
  await expect(panel(page)).toHaveCount(0)
  await expect(button(page, 'Valeurs')).toBeFocused()
  await page.keyboard.press('Control+z')
  await expect(button(page, 'Rétablir')).toBeEnabled()
})

test('Escape closes what is open, and the keyboard goes back to where it was', async ({ page, hasTouch }) => {
  test.skip(hasTouch, 'on the laptop')
  await open(page)
  await button(page, 'Valeurs').press('Enter')
  await expect(panel(page)).toBeVisible()
  await expect(button(page, 'Valeurs')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(panel(page)).toHaveCount(0)

  await button(page, 'Plans').click()
  await button(page, 'Tout exporter').press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(button(page, 'Tout exporter')).toBeFocused()

  await button(page, 'Visite').click()
  await expect(page.locator('.visit-place')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button(page, 'Étages')).toBeVisible()
})

test('an answered question disappears', async ({ page }) => {
  await open(page)
  await openExample(page, 'Exemple incomplet')
  await button(page, 'Questions, 3 à répondre').click()
  const roof = panel(page).getByRole('listitem').filter({ hasText: 'le niveau « Toiture »' })
  await roof.getByRole('button', { name: '9,40 m, soit 3,10 m au-dessus de « R+2 »' }).click()
  await expect(roof).toHaveCount(0)
  await expect(button(page, 'Questions, 2 à répondre')).toBeVisible()

  // The other partitions of the villa have a frame of 7 cm. This one is answered with another value.
  await panel(page).getByRole('textbox', { name: 'Votre valeur' }).fill('0,20')
  await panel(page).getByRole('textbox', { name: 'Votre valeur' }).press('Enter')
  await expect(button(page, 'Questions, 1 à répondre')).toBeVisible()
})

test.describe('during a visit', () => {
  // Fewer pixels, so that the pictures follow each other fast enough to walk.
  test.use({ deviceScaleFactor: 0.3 })

  test('one walks through a door and up the stairs', async ({ page }, { project }) => {
    await open(page)
    await button(page, 'Visite').click()
    const place = page.locator('.visit-place')
    await expect(place).toHaveText('EntréeRDC')
    await expect(page.locator('.map-visitor')).toBeVisible()
    // The visit starts in the middle of the hall, at 4,20 m and 3,00 m from the corner of the villa.
    const visitor = await visitorOf(page, { x: 4.2, y: 3 }, project.use.hasTouch ?? false)

    // The door of the study is in the wall at 3,00 m, between 2,60 m and 3,50 m.
    await visitor.walkTo(3.6, 3.05)
    await visitor.walkTo(1.8, 3.05)
    await expect(place).toHaveText('BureauRDC')

    // Then back, and up the eighteen steps: north, across, and south.
    await visitor.walkTo(3.6, 3.05)
    await visitor.walkTo(4.2, 5.6)
    await visitor.walkTo(5.7, 5.8)
    await visitor.walkTo(5.7, 8.4)
    await expect(place).toHaveText("Cage d'escalierRDC")
    await visitor.walkTo(5.7, 10.3)
    await visitor.walkTo(6.95, 10.4)
    await visitor.walkTo(7, 8)
    await expect(place).toContainText('R+1')

    await button(page, 'Quitter la visite').click()
    await expect(button(page, 'Étages')).toBeVisible()
  })

  test('a touch on the small plan goes there', async ({ page }) => {
    await open(page)
    await button(page, 'Visite').click()
    const map = page.locator('.map-plan')
    const { width, height } = (await map.boundingBox())!
    // The kitchen is in the north-west corner.
    await map.click({ position: { x: width * 0.27, y: height * 0.22 } })
    await expect(page.locator('.visit-place')).toHaveText('CuisineRDC')
    await page.getByRole('group', { name: "Aller à l'étage" }).getByRole('button', { name: 'R+2' }).click()
    await expect(page.locator('.visit-place')).toContainText('R+2')
  })
})

test('the plan of the ground floor is exported at its size', async ({ page }) => {
  await open(page)
  await button(page, 'Plans').click()
  await openDrawing(page, 'Plan RDC')

  // An A2 sheet: 594 × 420 mm.
  const svg = (await exported(page, 'SVG')).toString()
  expect(svg).toContain('width="594mm" height="420mm"')
  // The axes are 14,00 m apart and each façade is 0,45 m thick outside them: 14,00 + 2 × 0,45 = 14,90 m.
  expect(svg).toContain('>14,90<')
  expect(svg).toContain('Échelle 1:50')

  // The same in points of 1/72 inch: 594 / 25,4 × 72 = 1683,78 and 420 / 25,4 × 72 = 1190,55.
  const pdf = (await exported(page, 'PDF')).toString('latin1')
  const [, width, height] = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf)!
  expect(Number(width)).toBeCloseTo(1683.78, 0)
  expect(Number(height)).toBeCloseTo(1190.55, 0)

  // At 300 pixels per inch: 594 / 25,4 × 300 = 7016.
  const png = await exported(page, 'PNG')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([7016, 4961])
})

test('a pinch keeps what is under the fingers', async ({ page }) => {
  await open(page)
  await button(page, 'Plans').click()
  await openDrawing(page, 'Plan RDC')
  const sheet = page.getByRole('img', { name: 'Plan RDC' })
  const frame = (await page.locator('.sheet-frame').boundingBox())!
  const before = (await sheet.boundingBox())!
  const at = { x: frame.x + frame.width * 0.4, y: frame.y + frame.height * 0.5 }
  await page.mouse.move(at.x, at.y)
  await page.mouse.wheel(0, -240)
  await page.waitForTimeout(400)
  const after = (await sheet.boundingBox())!
  expect(after.width).toBeGreaterThan(before.width * 1.5)
  // The same place of the sheet is still there.
  expect((at.x - after.x) / after.width).toBeCloseTo((at.x - before.x) / before.width, 2)

  await button(page, 'Voir la feuille entière').click()
  await page.waitForTimeout(600)
  expect((await sheet.boundingBox())!.width).toBeCloseTo(before.width, 0)
})

test('the whole project is exported in one file', async ({ page }) => {
  await open(page)
  await button(page, 'Plans').click()
  // Smaller sheets, so that the views take less time here.
  await button(page, 'Format et échelles').click()
  const form = page.getByRole('dialog')
  await form.getByRole('button', { name: 'A3' }).click()
  await form.getByLabel('Échelle des plans').selectOption('1:100')
  await form.getByLabel('Échelle des coupes').selectOption('1:100')
  await form.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(form).toHaveCount(0)

  await button(page, 'Tout exporter').click()
  await expect(form).toContainText('Un PDF en A3 : 3 plans, 2 coupes, 4 façades, 3 vues 3D.')
  const download = page.waitForEvent('download', { timeout: 90_000 })
  await form.getByRole('button', { name: 'Exporter' }).click()
  const pdf = (await readFile(await (await download).path())).toString('latin1')
  // 3 + 2 + 4 + 3 = 12 pages.
  expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(12)
  await expect(form).toHaveCount(0)
})

test('what the sheets need is asked, and nothing is chosen for the architect', async ({ page }) => {
  await setProject(page, (project) => {
    Object.assign(project.settings, { sheetFormat: null, scales: { plan: null, section: null, elevation: null }, planCut: null, titleBlock: null, north: { status: 'unknown' }, location: null })
  })
  await open(page)
  await button(page, 'Soleil').click()
  await expect(panel(page)).toContainText('Il manque la direction du nord et le lieu pour placer le soleil. La lumière est neutre.')

  await button(page, 'Plans').click()
  await page.getByRole('navigation', { name: 'Dessins' }).getByRole('button', { name: 'Plan RDC' }).click()
  await expect(page.getByRole('heading', { name: 'Avant de dessiner' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Format des feuilles' }).locator('[aria-pressed=true]')).toHaveCount(0)
  await page.getByRole('button', { name: 'A2' }).click()
  await page.getByLabel('Échelle des plans').selectOption('1:50')
  await page.getByLabel('Échelle des coupes').selectOption('1:50')
  await page.getByLabel('Échelle des façades').selectOption('1:100')
  await page.getByLabel('Hauteur de coupe').fill('1,20')
  await page.getByLabel('Projet').fill(given.block)
  await page.getByLabel('Client').fill(given.block)
  await page.getByLabel('Auteur', { exact: true }).fill(given.block)
  await button(page, 'Enregistrer').click()
  await expect(page.getByRole('img', { name: 'Plan RDC' })).toBeVisible()
  expect((await exported(page, 'SVG')).toString()).toContain('Quelle est la direction du nord ?')
})

test('a saved view is kept with its name and what it shows', async ({ page }) => {
  await open(page)
  await button(page, 'Étages').click()
  await button(page, 'RDC ±0,00').click()
  await button(page, 'Vues').click()
  await button(page, 'Dessus').click()
  await button(page, 'Garder cette vue').click()
  await page.getByRole('textbox', { name: 'Nom de la vue' }).fill('Plan en volume')
  await button(page, 'Garder').click()
  await page.reload()
  await visible(page)
  await button(page, 'Vues').click()
  await button(page, 'Plan en volume').click()
  await button(page, 'Étages').click()
  await expect(button(page, 'RDC ±0,00')).toHaveAttribute('aria-pressed', 'true')
})

test('changes that could not be read are never written over', async ({ page }) => {
  await setProject(page, (project) => { project.globals['door-height']!.value = { status: 'confirmed', value: 2.25, origin: { kind: 'architect' } } })
  await page.evaluate(() => sessionStorage.setItem('storage', 'lost'))
  await page.addInitScript(() => {
    if (sessionStorage.getItem('storage') === 'lost') IDBObjectStore.prototype.getAll = () => { throw new Error('Connection lost') }
  })
  await open(page)
  await button(page, 'Valeurs').click()
  const doors = panel(page).getByRole('textbox', { name: 'Hauteur des portes' })
  await expect(doors).toHaveValue('2,10')
  await button(page, 'Augmenter : Hauteur des portes').click()
  await expect(page.getByText('Changements non gardés sur cet appareil')).toBeVisible()

  await page.evaluate(() => sessionStorage.clear())
  await page.reload()
  await visible(page)
  await button(page, 'Valeurs').click()
  await expect(doors).toHaveValue('2,25')
})

test.describe('with two tabs', () => {
  test.skip(({ hasTouch }) => hasTouch, 'once is enough')
  // Two pictures are drawn at the same time.
  test.use({ viewport: { width: 700, height: 500 } })

  test('each one follows the changes of the other', async ({ page, context }) => {
    const other = await context.newPage()
    for (const tab of [page, other]) {
      await open(tab)
      await button(tab, 'Valeurs').click()
    }
    await change(page, 'Hauteur des portes', '2,25')
    await expect(field(other, 'Hauteur des portes')).toHaveValue('2,25')
    await change(other, 'Hauteur des garde-corps', '1,20')
    await expect(field(page, 'Hauteur des garde-corps')).toHaveValue('1,20')
    await other.close()

    await page.reload()
    await visible(page)
    await button(page, 'Valeurs').click()
    await expect(field(page, 'Hauteur des portes')).toHaveValue('2,25')
    await expect(field(page, 'Hauteur des garde-corps')).toHaveValue('1,20')
  })

  test('one that heard nothing of a change says so, and does not write over it', async ({ page, context }) => {
    const other = await context.newPage()
    await other.addInitScript(() => { BroadcastChannel.prototype.addEventListener = () => undefined })
    for (const tab of [page, other]) {
      await open(tab)
      await button(tab, 'Valeurs').click()
    }
    const before = await field(other, 'Hauteur des garde-corps').inputValue()
    await change(page, 'Hauteur des portes', '2,25')
    await expect(field(page, 'Hauteur des portes')).toHaveValue('2,25')
    await expect(field(other, 'Hauteur des portes')).toHaveValue('2,10')

    await change(other, 'Hauteur des garde-corps', '1,20')
    const message = other.getByText('Projet modifié dans un autre onglet : votre dernier changement est à refaire')
    await expect(message).toBeVisible()
    await expect(field(other, 'Hauteur des portes')).toHaveValue('2,25')
    await expect(field(other, 'Hauteur des garde-corps')).toHaveValue(before)
    await change(other, 'Hauteur des garde-corps', '1,20')
    await expect(message).toHaveCount(0)
    await expect(field(page, 'Hauteur des garde-corps')).toHaveValue('1,20')
    await expect(field(page, 'Hauteur des portes')).toHaveValue('2,25')
  })
})

test.describe('without a connection', () => {
  test.use({ expected: /ERR_INTERNET_DISCONNECTED|WebSocket/ })

  test('the drawings open and are exported, once the app is loaded', async ({ page, context }) => {
    const library = context.waitForEvent('requestfinished', { predicate: (request) => request.url().includes('jspdf'), timeout: 60_000 })
    await open(page)
    await library
    await page.waitForTimeout(1500)
    await context.setOffline(true)
    await button(page, 'Plans').click()
    await openDrawing(page, 'Plan RDC')
    expect((await exported(page, 'PDF')).toString('latin1')).toMatch(/^%PDF/)
  })
})

test.describe('on a device far from the building', () => {
  test.use({ timezoneId: 'Asia/Tokyo' })
  test.skip(({ hasTouch }) => hasTouch, 'once is enough')

  test('the hour of the sun says which clock it follows', async ({ page }) => {
    await open(page)
    await button(page, 'Soleil').click()
    await panel(page).getByRole('switch', { name: 'Soleil réel' }).click()
    await expect(panel(page)).toContainText('Heure de cet appareil : heure normale du Japon')
  })
})

test('what has to be checked is signalled before the panel is opened', async ({ page }) => {
  await open(page)
  await expect(button(page, 'Questions')).toBeVisible()
  await button(page, 'Valeurs').click()
  // The walls are about 3 m high.
  await change(page, 'Hauteur des portes', '4,95')
  await expect(page.getByRole('button', { name: /^Questions, \d+ à vérifier$/ })).toBeVisible()
})

test('a level stays under the finger while it is changed', async ({ page }) => {
  await open(page)
  await button(page, 'Valeurs').click()
  const names = () => panel(page).locator('.number-name').evaluateAll((all) => all.slice(0, 4).map((name) => name.firstChild!.textContent))
  expect(await names()).toEqual(['Toiture', 'R+2', 'R+1', 'RDC'])
  await change(page, 'Toiture', '-5')
  await expect(field(page, 'Toiture')).toHaveValue('−5,00')
  expect(await names()).toEqual(['Toiture', 'R+2', 'R+1', 'RDC'])
})

test('in the narrowest window everything can be read and touched', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'on the phone')
  await page.setViewportSize({ width: 320, height: 568 })
  await open(page)
  for (const one of await page.locator('.rail button').all()) {
    const { x, width } = (await one.boundingBox())!
    expect(x).toBeGreaterThanOrEqual(0)
    expect(x + width).toBeLessThanOrEqual(320)
    expect(await one.evaluate(({ scrollWidth, clientWidth }) => scrollWidth <= clientWidth)).toBe(true)
  }
  await button(page, 'Visite').click()
  const plan = (await page.locator('.map').boundingBox())!
  const out = (await button(page, 'Quitter la visite').boundingBox())!
  expect(out.x + out.width).toBeLessThanOrEqual(plan.x)
})

test.describe('when a kept project is damaged', () => {
  test.use({ expected: /./ })

  test('the original example can be opened again', async ({ page, context }) => {
    await setProject(page, (project) => { delete (project as Partial<typeof project>).elements })
    await page.goto('/')
    await expect(page.getByRole('alert')).toContainText('Une erreur est survenue.')
    // Loading the page again without a connection would lose even this message.
    await context.setOffline(true)
    for (const name of ['Réessayer', "Revenir à l'exemple d'origine"]) {
      await button(page, name).click()
      await expect(page.getByRole('alert')).toContainText('Pas de connexion. Réessayez quand elle sera revenue.')
    }
    await context.setOffline(false)
    page.once('dialog', (dialog) => void dialog.accept())
    await button(page, "Revenir à l'exemple d'origine").click()
    await visible(page)
    expect(await boxOf(page, 'ink')).not.toBeNull()
  })
})

test.describe('when the calculation cannot start', () => {
  test.use({ expected: /ERR_FAILED/ })

  test('one sentence says so, and it can be tried again', async ({ page }) => {
    await page.route(/worker/, (route) => route.abort())
    await page.goto('/')
    await expect(page.getByRole('alert')).toContainText("Le calcul du bâtiment s'est arrêté.")
    await page.unroute(/worker/)
    await button(page, 'Réessayer').click()
    await visible(page)
    expect(await boxOf(page, 'ink')).not.toBeNull()
  })
})

test.describe('when the graphics card is taken away', () => {
  test.use({ expected: /Context Lost/i })

  test('one sentence says so, and it can be tried again', async ({ page }) => {
    await open(page)
    await canvas(page).evaluate((canvas) => (canvas as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext())
    await expect(page.getByRole('alert')).toContainText("La 3D ne peut pas s'afficher dans ce navigateur.", { timeout: 15_000 })
    await button(page, 'Réessayer').click()
    await visible(page)
    expect(await boxOf(page, 'ink')).not.toBeNull()
  })
})

test('without 3D, one sentence says so and the drawings still work', async ({ page }) => {
  await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith('webgl') ? null : Reflect.apply(getContext, this, [kind, ...rest])
    } as typeof getContext
  })
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText("La 3D ne peut pas s'afficher dans ce navigateur.")
  await expect(button(page, 'Réessayer')).toBeVisible()
  await button(page, 'Plans').click()
  await openDrawing(page, 'Plan RDC')
})
