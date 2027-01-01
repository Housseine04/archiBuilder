/**
 * For some seconds after a new version was put online, a file of the app may be refused. It is asked again a few times,
 * then the app says so. Before anybody touched the page, boot.ts opens the whole of it again instead.
 */
export const TRIES = 5
/** In milliseconds. */
export const PAUSE = 3000

export const tellMissing = () => { window.dispatchEvent(new Event('app-missing')) }

/** What the screen then says. */
export const MISSING = "Une partie de l'app ne peut pas être chargée pour le moment."
/** A part of the app did not come. */
export class MissingPart extends Error {}

/** For a part of the app that is needed now. */
export async function needed<T>(load: () => Promise<T>): Promise<T> {
  for (let left = TRIES; ; left--) {
    try {
      return await load()
    } catch (cause) {
      tellMissing()
      // Nothing comes without a connection, however often it is asked.
      if (left === 0 || !navigator.onLine) throw new MissingPart(MISSING, { cause })
    }
    await new Promise((resolve) => setTimeout(resolve, PAUSE))
    for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')) if (!link.sheet) link.replaceWith(link.cloneNode())
  }
}
