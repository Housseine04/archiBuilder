import { mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as after } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import type { Browser } from '@playwright/test'
import { isInRepository } from './credential.ts'
import { table, type Result } from './report.ts'
import { Skipped, Wrong, type BrowserStep, type DeviceName, type Step } from './step.ts'
import { signedIn } from './steps/account.ts'
import { answers } from './steps/answers.ts'
import { building } from './steps/building.ts'
import { drawing } from './steps/drawing.ts'
import { files } from './steps/files.ts'
import { levels } from './steps/levels.ts'
import { mapsDown, oneGround, realMaps } from './steps/maps.ts'
import { offline } from './steps/offline.ts'
import { wholePath } from './steps/path.ts'
import { plans } from './steps/plans.ts'
import { projects } from './steps/projects.ts'
import { surroundings } from './steps/site.ts'
import { sketching } from './steps/sketching.ts'
import { values } from './steps/values.ts'
import { walking } from './steps/walking.ts'
import { windows } from './steps/windows.ts'
import { launch, visit } from './visitor.ts'

/**
 * Checks the app where it is online, as an architect uses it: npm run check:online -- https://app.example
 *   --only <words>   only the steps whose name contains these words
 *   --shots <folder> where the last picture of each step is kept
 *   --json           for a machine
 *   --account <file> on the test address, also signs in with the passkey of this file, which stays outside the repository
 *   --invitation <code>  makes that file when it is not there yet, with a code of « Ajouter un appareil »
 *   --maps           also asks the real map services for the surroundings of two public squares: by hand, a few times at most
 * It only reads: everything that it changes stays in a browser that is thrown away. With --account, what it makes online begins
 * with « Test automatique » and is deleted at the end.
 */

const DEVICES: DeviceName[] = ['ipad', 'laptop', 'phone']

const { values: options, positionals: [given] } = parseArgs({
  allowPositionals: true,
  options: { only: { type: 'string' }, shots: { type: 'string', default: join(tmpdir(), `archibuilder-${Date.now()}`) }, json: { type: 'boolean', default: false }, account: { type: 'string' }, invitation: { type: 'string' }, maps: { type: 'boolean', default: false } },
})
const { account, invitation } = options
if (account && isInRepository(account)) {
  console.error('The file of --account opens the account: keep it outside the repository.')
  process.exit(2)
}
const keys = account ? { file: account, invitation } : null
const STEPS: Step[] = [...answers, ...building, ...values, ...walking, ...plans, ...files, ...offline, ...projects, ...sketching, ...drawing, ...levels, ...windows, ...surroundings, ...oneGround, ...mapsDown, ...(options.maps ? realMaps : []), ...signedIn(keys), ...wholePath(keys)]
if (!given || !URL.canParse(given)) {
  console.error('Say which address to check: npm run check:online -- https://…')
  process.exit(2)
}
const address = new URL('/', given)
const chosen = STEPS.filter(({ name }) => name.includes(options.only ?? ''))
if (chosen.length === 0) {
  console.error(`No step has this name. They are:\n${STEPS.map(({ name }) => `  ${name}`).join('\n')}`)
  process.exit(2)
}
await mkdir(options.shots, { recursive: true })

type Outcome = Pick<Result, 'is' | 'took' | 'note'>

/** Runs one step for no longer than its limit. */
async function outcomeOf(limit: number, run: () => Promise<string | void>): Promise<Outcome> {
  const start = Date.now()
  const took = () => (Date.now() - start) / 1000
  const isLate = Symbol()
  try {
    const running = run()
    // Its page is closed under a late step, which then complains for nothing.
    running.catch(() => undefined)
    const note = await Promise.race([running, after(limit * 1000, isLate, { ref: false })])
    if (typeof note === 'symbol') throw new Wrong(`this was not finished after ${limit} s`)
    return { is: 'passed', took: took(), note: note ?? '' }
  } catch (error) {
    const note = error instanceof Error ? error.message : String(error)
    return { is: error instanceof Skipped ? 'skipped' : 'failed', took: took(), note: error instanceof Wrong || error instanceof Skipped ? note : `the check itself stopped: ${note}` }
  }
}

const heard: Record<'outside' | 'complaints', Set<string>> = { outside: new Set(), complaints: new Set() }

async function checkOn(browser: Browser, device: DeviceName, step: BrowserStep): Promise<Result> {
  const { name, limit } = step
  const visitor = await visit(browser, address, device, step).catch((error: Error) => error)
  if (visitor instanceof Error) return { name, on: device, is: 'failed', took: 0, note: `the browser does not open a page: ${visitor.message}` }
  const outcome = await outcomeOf(limit, () => step.run(visitor))
  const screenshot = join(options.shots, `${name.replace(/[^a-z0-9]+/gi, '-')}-${device}.png`)
  const isKept = await visitor.page.screenshot({ path: screenshot, timeout: 20_000 }).then(() => true, () => false)
  for (const what of ['outside', 'complaints'] as const) for (const one of visitor[what]) heard[what].add(`${one} (${name}, ${device})`)
  await visitor.leave().catch(() => undefined)
  return { name, on: device, ...outcome, ...(isKept && { screenshot }) }
}

/** One visitor after the other, in a browser of their own. */
async function visits(device: DeviceName): Promise<Result[]> {
  const steps = chosen.filter((step): step is BrowserStep => step.on !== 'server' && step.on.includes(device))
  if (steps.length === 0) return []
  const browser = await launch()
  try {
    const results: Result[] = []
    for (const step of steps) results.push(await checkOn(browser, device, step))
    return results
  } finally {
    await browser.close()
  }
}

async function questions(): Promise<Result[]> {
  const results: Result[] = []
  for (const step of chosen) if (step.on === 'server') results.push({ name: step.name, on: 'server', ...(await outcomeOf(step.limit, () => step.run(address))) })
  return results
}

/** What holds during every visit. */
const always = (on: readonly Result[]): Result[] => on.length === 0 ? [] : ([['nothing is asked from another site', 'outside'], ['the console stays silent', 'complaints']] as const)
  .map(([name, what]) => ({ name, on: 'all', is: heard[what].size > 0 ? 'failed' : 'passed', took: 0, note: [...heard[what]].join(' | ') }))

const start = Date.now()
const [answered, ...visited] = await Promise.all([questions(), ...DEVICES.map(visits)])
const seen = visited.flat()
const results = [...answered, ...seen, ...always(seen)]
console.log(options.json ? JSON.stringify({ address: address.href, results }, null, 2) : table(results, (Date.now() - start) / 1000))
process.exitCode = results.some(({ is }) => is === 'failed') ? 1 : 0
