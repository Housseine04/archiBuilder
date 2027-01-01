import type { DeviceName } from './step.ts'

export interface Result {
  name: string
  on: DeviceName | 'server' | 'all'
  is: 'passed' | 'failed' | 'skipped'
  /** In seconds. */
  took: number
  /** What was measured, what an architect would see wrong, or why it was left out. */
  note: string
  screenshot?: string
}

const SIGN = { passed: 'ok', failed: 'WRONG', skipped: 'skipped' } as const

const row = (...[is, on, took, name]: string[]) => `${is!.padEnd(8)}${on!.padEnd(8)}${took!.padStart(6)}  ${name}`

/** One line for each step, with its note under it. */
export function table(results: readonly Result[], took: number): string {
  const count = (is: Result['is']) => results.filter((one) => one.is === is).length
  return [
    row('', 'on', 'time', 'what'),
    ...results.flatMap(({ name, on, is, took, note, screenshot }) => [
      row(SIGN[is], on, `${took.toFixed(1)} s`, name),
      ...(note ? [`${' '.repeat(24)}${note}`] : []),
      ...(is === 'failed' && screenshot ? [`${' '.repeat(24)}${screenshot}`] : []),
    ]),
    '',
    `${count('passed')} passed, ${count('failed')} wrong, ${count('skipped')} skipped, in ${took.toFixed(0)} s`,
  ].join('\n')
}
