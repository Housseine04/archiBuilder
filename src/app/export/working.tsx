import { useEffect, useRef, useState } from 'react'
import { typeset } from '../number'
import { Dialog } from '../parts/dialog'
import { deliver } from './deliver'

export interface Work {
  title: string
  /** Between 0 and 1. */
  progress(share: number): void
  signal: AbortSignal
}

/** What is left to say once the files are made. */
export interface Made {
  files: File[]
  /** What the files do not contain, in French. */
  left?: string[]
}

type State =
  | { step: 'working'; title: string; share: number | null }
  | { step: 'ready'; files: File[]; left: string[] }
  | { step: 'left'; left: string[] }
  | { step: 'failed' }

/**
 * Runs an export behind a window that shows how far it is. Nothing can be changed meanwhile, so the files show one state.
 * `onDone` is called once the files are delivered and everything about them is said.
 */
export function useExport(onDone?: () => void) {
  const [state, setState] = useState<State | null>(null)
  const stop = useRef<AbortController | null>(null)
  useEffect(() => () => stop.current?.abort(), [])

  function finish() {
    setState(null)
    onDone?.()
  }

  async function run(title: string, make: (work: Work) => Promise<Made>) {
    const controller = (stop.current = new AbortController())
    setState({ step: 'working', title, share: null })
    try {
      const { files, left = [] } = await make({ title, signal: controller.signal, progress: (share) => { if (!controller.signal.aborted) setState({ step: 'working', title, share }) } })
      if (controller.signal.aborted) return setState(null)
      if (await deliver(files) === 'late') return setState({ step: 'ready', files, left })
      if (left.length > 0) setState({ step: 'left', left })
      else finish()
    } catch {
      setState(controller.signal.aborted ? null : { step: 'failed' })
    }
  }

  const close = () => setState(null)
  // Once the files are delivered there is nothing to go back to.
  const leave = state?.step === 'left' ? finish : close
  const view = state && (
    <Dialog key={state.step} title={{ working: state.step === 'working' ? state.title : '', ready: 'Fichier prêt', left: 'Export terminé', failed: "L'export a échoué" }[state.step]} onClose={state.step === 'working' ? undefined : leave}>
      {state.step === 'working' && (
        <>
          <progress className="progress" aria-label={state.title} max={1} {...(state.share !== null && { value: state.share })} />
          <div className="dialog-buttons"><button type="button" className="button" onClick={() => { stop.current?.abort(); close() }}>Annuler</button></div>
        </>
      )}
      {'left' in state && state.left.length > 0 && <Left texts={state.left} />}
      {state.step === 'failed' && <p>Rien n'a été enregistré. Vos données sont intactes.</p>}
      {state.step === 'ready' && (
        <div className="dialog-buttons">
          <button type="button" className="button" onClick={close}>Annuler</button>
          <button type="button" className="button is-main" onClick={() => { void deliver(state.files); finish() }}>Enregistrer</button>
        </div>
      )}
      {(state.step === 'left' || state.step === 'failed') && <div className="dialog-buttons"><button type="button" className="button is-main" onClick={leave}>Fermer</button></div>}
    </Dialog>
  )
  return { run, view }
}

/** What the files do not contain. */
export function Left({ texts, title = 'À compléter, absent des fichiers :' }: { texts: string[]; title?: string }) {
  return <><p>{title}</p><ul className="left">{texts.map((text) => <li key={text}>{typeset(text)}</li>)}</ul></>
}
