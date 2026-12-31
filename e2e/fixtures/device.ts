import type { Page } from '@playwright/test'
import type { Project } from '../../src/project'
import { sampleVilla } from '../../src/samples/villa'

/** An invented name for the title block. */
export const given = { block: 'Nom inventé' }

/** Opens the app once, then replaces the villa kept on the device. */
export async function setProject(page: Page, change: (project: Project) => void) {
  const project = sampleVilla()
  change(project)
  await page.goto('/robots.txt')
  await page.evaluate((project) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('archibuilder', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('projects', { keyPath: 'example' })
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const transaction = request.result.transaction('projects', 'readwrite')
      transaction.objectStore('projects').put({ example: 'villa', project, views: [], at: 1 })
      transaction.oncomplete = () => {
        request.result.close()
        resolve()
      }
    }
  }), project)
}
