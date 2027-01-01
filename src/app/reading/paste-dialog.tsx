import { useState } from 'react'
import type { Project, Sheet } from '../../core/types'
import { pastedRequest } from '../../reading'
import type { Taken } from '../../reading/exchange'
import { deliver } from '../export/deliver'
import { typeset } from '../number'
import { useTask } from '../online/use-task'
import { Dialog } from '../parts/dialog'
import type { Drawer } from '../sheets/drawer'
import { CopyLine } from './copy-line'
import type { Readings } from './home'
import { prepareSheet } from './prepare'

interface PasteDialogProps {
  project: Project
  sheet: Sheet
  drawer: Drawer
  readings: Readings
  onDone(): void
  onClose(): void
}

/** Without the connector, for one sheet: its pictures and a request to give to Claude, then its answer to paste here. */
export function PasteDialog({ project, sheet, drawer, readings, onDone, onClose }: PasteDialogProps) {
  const [files, setFiles] = useState<File[] | null>(null)
  const [answer, setAnswer] = useState('')
  const [taken, setTaken] = useState<Taken | null>(null)
  const { run, refusal, isBusy } = useTask()

  async function prepare() {
    const pictures = await prepareSheet(sheet, drawer, readings.home)
    setFiles(pictures.map((picture, n) => new File([picture], `${sheet.name.replace(/[\\/:*?"<>|]/g, ' ')} ${n + 1}.png`, { type: 'image/png' })))
  }
  async function take() {
    setTaken(await readings.home.paste(sheet.id, answer))
    await readings.refresh()
  }

  if (taken) {
    return (
      <Dialog title="Lecture reprise" onClose={onDone}>
        <p role="status">{taken.things === 1 ? '1 chose lue.' : `${taken.things} choses lues.`}</p>
        {taken.problems.length > 0 && (
          <>
            <p>{typeset('Ces lignes n\'ont pas été comprises :')}</p>
            <ul className="left">{taken.problems.map(({ line, text }) => <li key={line}>{typeset(`Ligne ${line} : ${text}`)}</li>)}</ul>
          </>
        )}
        <div className="dialog-buttons"><button type="button" className="button is-main" onClick={onDone}>Vérifier</button></div>
      </Dialog>
    )
  }

  return (
    <Dialog title={typeset(`Lire « ${sheet.name} » avec Claude`)} isWide onClose={onClose}>
      <ol className="claude-steps">
        <li>
          <p>Préparez les images, puis ajoutez-les dans une nouvelle conversation de Claude, dans l'ordre.</p>
          {files
            ? <button type="button" className="button" onClick={() => void deliver(files)}>{files.length === 1 ? "Enregistrer l'image" : `Enregistrer les ${files.length} images`}</button>
            : <button type="button" className="button is-main" disabled={isBusy} onClick={() => void run(prepare)}>{isBusy ? 'Préparation' : 'Préparer les images'}</button>}
        </li>
        <li aria-disabled={!files}>
          <p>Collez cette demande sous les images, puis envoyez.</p>
          {files && <CopyLine text={pastedRequest(project, sheet, files.length)} action="Copier la demande" isLong />}
        </li>
        <li aria-disabled={!files}>
          <p>Copiez toute la réponse de Claude et collez-la ici.</p>
          {files && (
            <div className="claude-line">
              <textarea rows={4} aria-label="Réponse de Claude" value={answer} onChange={(event) => setAnswer(event.target.value)} />
              <button type="button" className="button is-main" disabled={answer.trim() === '' || isBusy} onClick={() => void run(take)}>Reprendre la lecture</button>
            </div>
          )}
        </li>
      </ol>
      {refusal}
      <div className="dialog-buttons"><button type="button" className="button" onClick={onClose}>Retour</button></div>
    </Dialog>
  )
}
