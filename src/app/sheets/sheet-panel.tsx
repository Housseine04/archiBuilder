import { useState } from 'react'
import { decimal, metres } from '../../core/french'
import type { Id, Sheet } from '../../core/types'
import { find } from '../../core/values'
import { notesOn, type Note } from '../../sheets/notes'
import { forgotten, scaleFrom, withoutSheet } from '../../sheets/record'
import type { SheetFile } from '../../sheets/types'
import { useDesk, useWorkshop } from '../context'
import { typeset } from '../number'
import { Dialog } from '../parts/dialog'
import { useRefusal } from '../parts/refusal'
import { SelectField } from '../parts/select-field'
import { TextField } from '../parts/text-field'
import { LayByReading } from '../reading/lay'
import { ClaudeOnSheet } from '../reading/on-sheet'
import { canAlign } from './align'
import { comparedOn } from './differences'
import { optionsOf, showsOf, storeyOf, valueOf } from './shows'
import { useAddress } from './use-picture'

interface SheetPanelProps {
  sheet: Sheet
  file: SheetFile | null
  selected: string | null
  onSelect(note: Note | null): void
  onCorners(): void
  onAlign(): void
}

/** What is known of a sheet, and every figure that was taken from it. */
export function SheetPanel({ sheet, file, selected, onSelect, onCorners, onAlign }: SheetPanelProps) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const [isLeaving, setIsLeaving] = useState(false)
  const { tell, refusal } = useRefusal()
  const original = useAddress(file?.original)
  const notes = notesOn(project, sheet.id)
  const storey = storeyOf(project, sheet)
  const set = (label: string, field: string, to: unknown) => desk.run(label, [{ do: 'set', in: 'sheets', id: sheet.id, field: [field], to }])
  const options = optionsOf(project)

  return (
    <section className="sheets-panel" aria-label="À propos de la feuille">
      <TextField label="Nom" value={sheet.name} onChange={(name) => (name ? set('Nom de la feuille', 'name', name) : 'Il faut un nom.')} />
      <SelectField
        label="Montre" options={options} value={valueOf(sheet.shows)}
        none={{ name: 'À dire plus tard', onChoose: () => tell(set('Ce que montre la feuille', 'shows', showsOf(null))) }}
        onChange={(value) => tell(set('Ce que montre la feuille', 'shows', showsOf(value)))}
      />
      {options.length === 0 && <p className="note is-quiet">Les étages, les coupes et les façades du projet apparaîtront dans cette liste.</p>}
      {options.length > 0 && sheet.shows.kind === 'unknown' && Object.keys(project.storeys).length === 0 && <p className="note is-quiet">{typeset("Un plan entre dans cette liste une fois son étage ajouté, dans « Dessin ».")}</p>}
      {options.length > 0 && sheet.shows.kind === 'unknown' && Object.keys(project.sections).length === 0 && <p className="note is-quiet">{typeset('Une coupe entre dans cette liste une fois sa ligne tracée dans « Dessin », avec l\'outil « Coupe ».')}</p>}
      {refusal}

      <h3>Échelle</h3>
      {sheet.placed && sheet.size
        ? <p className="note">{scaleText(sheet)}</p>
        : <p className="note">{typeset("À donner : tirez un trait d'un bout à l'autre d'une cote, puis tapez ce qui est écrit.")}</p>}
      <LayByReading sheet={sheet} />
      {storey && canAlign(project, sheet) && <button type="button" className="link" onClick={onAlign}>Caler sur les autres étages</button>}

      {sheet.size && <ClaudeOnSheet sheet={sheet} />}

      <h3>Relevé sur la feuille <span className="figure">{notes.length > 0 ? notes.length : ''}</span></h3>
      {notes.length === 0 && <p className="note is-quiet">Touchez un chiffre, ou tirez un trait d'un bout à l'autre de ce qu'il mesure.</p>}
      <ul className="sheets-notes">
        {notes.map((note) => (
          <li key={note.id} className={note.id === selected ? 'is-open' : ''}>
            <NoteRow note={note} isOpen={note.id === selected} onSelect={() => onSelect(note.id === selected ? null : note)} />
            {note.id === selected && <NoteDetail note={note} sheet={sheet} onGone={() => onSelect(null)} />}
          </li>
        ))}
      </ul>

      <h3>Fichier</h3>
      {sheet.file && (
        <p className="note sheets-file">
          <span>{sheet.file.name}{sheet.source?.page !== undefined && <small>Page {sheet.source.page}</small>}</span>
          {file && <a className="link" href={original} download={file.name}>Original</a>}
        </p>
      )}
      {file && <button type="button" className="link" onClick={onCorners}>Corriger les coins, tourner, éclaircir</button>}
      <button type="button" className="link is-removal" onClick={() => setIsLeaving(true)}>Supprimer la feuille</button>
      {isLeaving && <RemoveDialog sheet={sheet} count={notes.length} onClose={() => setIsLeaving(false)} />}
    </section>
  )
}

/** The size of a PDF page is known, so that its scale can be written as on the sheet. */
function scaleText({ placed, size, source }: Sheet): string {
  const [width, height] = size!.map((pixels) => pixels * placed!.metresPerPixel) as [number, number]
  const covers = `La feuille couvre ${decimal(Math.round(width * 100) / 100)} × ${metres(Math.round(height * 100) / 100)}`
  if (source?.page === undefined) return `${covers}.`
  const [[ax, ay], [bx, by]] = source.corners
  const paper = (Math.hypot(bx - ax, by - ay) * 0.0254) / 72
  const scale = width / paper
  return `${covers}, soit une échelle de 1:${scale < 100 ? String(Math.round(scale * 10) / 10).replace('.', ',') : Math.round(scale)}.`
}

function NoteRow({ note, isOpen, onSelect }: { note: Note; isOpen: boolean; onSelect(): void }) {
  const project = useDesk((state) => state.project)
  const compared = comparedOn(project, note)
  return (
    <button type="button" className="sheets-note" aria-expanded={isOpen} onClick={onSelect}>
      <span>{note.about}{compared && <small className={compared.isApart ? 'is-apart' : ''}>{compared.text}</small>}{note.isMeasured && <small>mesuré, et non écrit</small>}</span>
      <span className="figure">{note.text}</span>
    </button>
  )
}

/** What can be done with a figure, and what the app asks about it. */
function NoteDetail({ note, sheet, onGone }: { note: Note; sheet: Sheet; onGone(): void }) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const questions = useDesk((state) => state.questions)
  const { tell, refusal } = useRefusal()
  const { place } = note
  const dimension = place.in === 'dimensions' ? find(project.dimensions, place.id) : undefined
  const asked = place.in === 'settings' ? [] : questions.filter(({ concerns }) => concerns.some((one) => one.in === place.in && one.id === place.id))
  const remove = forgotten(project, note.id, sheet.id)

  function run(label: string, commands: Parameters<typeof desk.run>[1], isGone: boolean) {
    const reason = desk.run(label, commands)
    tell(reason)
    if (isGone && reason === null) onGone()
  }

  return (
    <div className="sheets-detail">
      {dimension?.measures.kind === 'length' && (
        <TextField
          label="Nom" value={dimension.measures.label}
          onChange={(label) => (label ? desk.run('Nom de la cote', [{ do: 'set', in: 'dimensions', id: dimension.id, field: ['measures', 'label'], to: label }]) : 'Il faut un nom.')}
        />
      )}
      {asked.map(({ id, text }) => <p key={id} className="incomplete">{typeset(text)}</p>)}
      {refusal}
      <div className="sheets-actions">
        {dimension && note.at?.length === 2 && <button type="button" className="link" onClick={() => run(`Échelle de ${sheet.name}`, scaleFrom(project, dimension), false)}>Donne l'échelle</button>}
        {remove.length > 0
          ? <button type="button" className="link is-removal" onClick={() => run('Relevé enlevé', remove, true)}>Enlever</button>
          : <small>Cette valeur se corrige là où elle sert.</small>}
      </div>
    </div>
  )
}

function RemoveDialog({ sheet, count, onClose }: { sheet: { id: Id; name: string }; count: number; onClose(): void }) {
  const { desk } = useWorkshop()
  const { tell, refusal } = useRefusal()
  const project = useDesk((state) => state.project)
  return (
    <Dialog title={typeset(`Supprimer « ${sheet.name} » ?`)} onClose={onClose}>
      {count > 0 && <p>{count > 1 ? `Les ${count} chiffres relevés sur elle partent aussi.` : 'Le chiffre relevé sur elle part aussi.'}</p>}
      {refusal}
      <div className="dialog-buttons">
        <button type="button" className="button" onClick={onClose}>Annuler</button>
        <button
          type="button" className="button is-main" onClick={() => {
            const reason = desk.run('Feuille supprimée', withoutSheet(project, sheet.id))
            tell(reason)
            if (reason === null) onClose()
          }}
        >
          Supprimer
        </button>
      </div>
    </Dialog>
  )
}
