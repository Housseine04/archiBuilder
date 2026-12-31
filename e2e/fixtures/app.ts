import { expect, test as base, type Locator, type Page } from '@playwright/test'

/** Every test of the app also checks that nothing leaves the site and that nothing goes wrong in silence. */
export const test = base.extend<{ expected: RegExp | null; watch: void }>({
  /** An error that a test provokes. */
  expected: [null, { option: true }],
  watch: [async ({ page, baseURL, expected }, use) => {
    const outside: string[] = []
    const errors: string[] = []
    page.context().on('request', (request) => {
      const url = request.url().replace(/^blob:/, '')
      if (!url.startsWith(baseURL!) && !url.startsWith('data:')) outside.push(url)
    })
    page.on('console', (message) => { if (message.type() === 'error') errors.push(`${message.text()} ${message.location().url}`) })
    page.on('pageerror', (error) => errors.push(error.message))
    await use()
    expect(outside, 'requests to other hosts').toEqual([])
    expect(errors.filter((text) => !expected?.test(text)), 'errors').toEqual([])
  }, { auto: true }],
})

export const button = (page: Page, name: string | RegExp): Locator => page.getByRole('button', { name, exact: true })
export const canvas = (page: Page): Locator => page.locator('.picture canvas')
export const panel = (page: Page): Locator => page.getByRole('complementary')

export async function open(page: Page) {
  await page.goto('/')
  await visible(page)
}

export async function visible(page: Page) {
  // The canvas first: a page that is still empty does not say that it is loading.
  await expect(canvas(page)).toBeVisible({ timeout: 40_000 })
  await expect(page.getByText('Chargement de la maquette')).toHaveCount(0, { timeout: 40_000 })
}

export async function openExample(page: Page, name: string) {
  await page.getByRole('button', { name: /Villa d'exemple/ }).click()
  await button(page, name).click()
}

export interface Box { left: number; right: number; top: number; bottom: number; pixels: number }

/** Around the pixels of the 3D view that look like something, once two pictures in a row are the same. Null when there are none. */
export async function boxOf(page: Page, look: 'ink' | 'selected' | 'light brick'): Promise<Box | null> {
  let before = ''
  for (let i = 0; i < 40; i++) {
    const picture = (await canvas(page).screenshot()).toString('base64')
    if (picture === before) break
    before = picture
    await page.waitForTimeout(400)
  }
  return page.evaluate(async ({ picture, look }) => {
    const bytes = Uint8Array.from(atob(picture), (letter) => letter.charCodeAt(0))
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const { width, height } = image
    const pen = new OffscreenCanvas(width, height).getContext('2d')!
    pen.drawImage(image, 0, 0)
    const { data } = pen.getImageData(0, 0, width, height)
    const looks = {
      // The lines and the dark walls.
      ink: (r: number, g: number, b: number) => r + g + b < 260,
      // The lines around the element in use are green.
      selected: (r: number, g: number, b: number) => g - r > 50 && g > b && g - b < 70,
      'light brick': (r: number, g: number, b: number) => r > 150 && r - b > 22 && r - b < 70 && r - g < 32,
    }
    const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity, pixels: 0 }
    const [columns, rows] = [new Uint32Array(width), new Uint32Array(height)]
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i += 4) {
        if (!looks[look](data[i]!, data[i + 1]!, data[i + 2]!)) continue
        box.pixels++
        columns[x]!++
        rows[y]!++
      }
    }
    // A few pixels alone are not a wall.
    columns.forEach((count, x) => { if (count > 5) [box.left, box.right] = [Math.min(box.left, x), Math.max(box.right, x + 1)] })
    rows.forEach((count, y) => { if (count > 5) [box.top, box.bottom] = [Math.min(box.top, y), Math.max(box.bottom, y + 1)] })
    return box.left < box.right ? box : null
  }, { picture: before, look })
}
