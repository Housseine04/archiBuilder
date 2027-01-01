import { expect, test } from 'vitest'
import { copyFiles, createFiles, tidy, type Cabinet, type List } from '../src/sheets/files'
import type { SheetFile } from '../src/sheets/types'

/** A cabinet in memory, which takes its time. */
function createCabinet() {
  const lists: Record<List, Map<string, unknown>> = { originals: new Map(), sheets: new Map() }
  const later = <T>(work: () => T) => new Promise<T>((resolve) => setTimeout(() => resolve(work()), 1))
  const cabinet: Cabinet = {
    get: <T>(list: List, name: string) => later(() => lists[list].get(name) as T | undefined),
    put: (list, name, thing) => later(() => void lists[list].set(name, thing)),
    delete: (list, name) => later(() => void lists[list].delete(name)),
    names: (list, start) => later(() => [...lists[list].keys()].filter((name) => name.startsWith(start))),
  }
  return { lists, files: createFiles(cabinet) }
}

const fileOf = (content: string, page = 1): SheetFile => ({
  original: new Blob([content]), name: 'plans.pdf', straight: new Blob(['straight']), small: new Blob(['small']),
  source: { page, corners: [[0, 0], [4, 0], [4, 3], [0, 3]], evened: false },
})

test('the original comes back as it was given', async () => {
  const { files } = createCabinet()
  await files.put('p', 'a', fileOf('every byte of it'))
  const file = await files.get('p', 'a')
  expect(await file!.original.text()).toBe('every byte of it')
  expect(file).toMatchObject({ name: 'plans.pdf', source: { page: 1 } })
  expect(await files.get('p', 'other')).toBeNull()
  expect(await files.get('other', 'a')).toBeNull()
})

test('the pages of a PDF share one original, which stays as long as one of them needs it', async () => {
  const { files, lists } = createCabinet()
  await Promise.all([1, 2, 3].map((page) => files.put('p', `page-${page}`, fileOf('pdf', page))))
  expect(lists.originals.size).toBe(1)
  await Promise.all([files.remove('p', 'page-1'), files.remove('p', 'page-2')])
  expect(await (await files.get('p', 'page-3'))!.original.text()).toBe('pdf')
  await files.remove('p', 'page-3')
  expect(lists.originals.size).toBe(0)
})

test('an original is not lost when a sheet goes while another one with the same file comes', async () => {
  const { files } = createCabinet()
  await files.put('p', 'a', fileOf('photo'))
  await Promise.all([files.remove('p', 'a'), files.put('p', 'b', fileOf('photo'))])
  expect(await (await files.get('p', 'b'))!.original.text()).toBe('photo')
})

test('opening a project removes the files of the sheets that it no longer has', async () => {
  const { files } = createCabinet()
  for (const sheet of ['a', 'b', 'c']) await files.put('p', sheet, fileOf(sheet))
  await files.put('q', 'a', fileOf('a'))
  await tidy(files, 'p', ['b'])
  expect(await files.list('p')).toEqual(['b'])
  expect(await files.list('q')).toEqual(['a'])
})

test('a copy of a project keeps its files when the first one goes', async () => {
  const { files } = createCabinet()
  await files.put('p', 'a', fileOf('photo'))
  await copyFiles(files, 'p', 'copy')
  await tidy(files, 'p', [])
  expect(await (await files.get('copy', 'a'))!.original.text()).toBe('photo')
})
