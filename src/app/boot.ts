/**
 * Runs before anything else, from a file whose name never changes: for some seconds after a new version was put online, the page can come from one
 * version and its other files from the other. What is missing then is there a moment later, so that the page is opened again.
 * It stands alone: nothing can be imported here. `app-missing` comes from missing.ts.
 */
{
  const TRIES = 5
  /** In milliseconds. */
  const PAUSE = 3000
  /** After this time, it is another trouble than the last one. */
  const PAST = 60_000
  const KEY = 'opening'

  let isTouched = false
  let isSaid = false

  /** How many times the page was opened again for this. Without a place to count, it is never opened again by itself. */
  function countTry(): number {
    try {
      const { count, at } = JSON.parse(sessionStorage.getItem(KEY) ?? '{"count":0,"at":0}') as { count: number; at: number }
      const next = Date.now() - at < PAST ? count + 1 : 1
      sessionStorage.setItem(KEY, JSON.stringify({ count: next, at: Date.now() }))
      return next
    } catch {
      return Infinity
    }
  }

  function again() {
    try {
      sessionStorage.removeItem(KEY)
    } catch {
      // Nothing was counted either.
    }
    location.reload()
  }

  /** The styles may be what is missing: these ones go without them. */
  function say(text: string, hasButton: boolean) {
    const box = document.createElement('div')
    box.setAttribute('role', hasButton ? 'alert' : 'status')
    Object.assign(box.style, { position: 'fixed', inset: '0', zIndex: '100', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: '16px', padding: '24px', textAlign: 'center', font: '17px/1.5 system-ui, sans-serif', color: '#1f1f1f', background: '#faf8f3' })
    box.append(Object.assign(document.createElement('p'), { textContent: text }))
    if (hasButton) {
      const button = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Réessayer', onclick: again })
      Object.assign(button.style, { font: 'inherit', minHeight: '48px', padding: '0 24px', color: 'inherit', background: 'transparent', border: '1px solid currentColor' })
      box.append(button)
    }
    document.querySelector('#opening')?.remove()
    box.id = 'opening'
    document.body.append(box)
  }

  function missing() {
    // The app says it itself to somebody who works in it.
    if (isSaid || (isTouched && document.querySelector('#app')?.hasChildNodes())) return
    isSaid = true
    const isLast = countTry() > TRIES
    const tell = () => (isLast
      ? say("Une partie de l'app ne peut pas être chargée pour le moment. Vos projets sont gardés.", true)
      : say("Une partie de l'app n'est pas encore arrivée. Nouvel essai dans un instant.", false))
    if (document.body) tell()
    else addEventListener('DOMContentLoaded', tell)
    if (isLast) return
    setTimeout(() => {
      // Without a connection the browser would put its own error page here.
      if (navigator.onLine) location.reload()
      else addEventListener('online', () => location.reload())
    }, PAUSE)
  }

  for (const name of ['pointerdown', 'keydown']) addEventListener(name, () => { isTouched = true }, { capture: true })
  // A file that does not come tells its own element only.
  addEventListener('error', ({ target }) => {
    if (target instanceof HTMLScriptElement || (target instanceof HTMLLinkElement && target.rel === 'stylesheet')) missing()
  }, { capture: true })
  addEventListener('app-missing', missing)
}
