import { useState } from 'react'
import { capital, elementName } from '../../core/french'
import type { CroquisAnchor, CroquisChoices, Id, Project } from '../../core/types'
import type { CroquisSheet, SheetNote } from '../../croquis'
import { hidden, moved, removed, rewritten } from '../../croquis/choices'
import { typeset } from '../number'
import { Fold } from '../parts/fold'
import { Icon } from '../parts/icons'
import { useRefusal } from '../parts/refusal'
import { useStore } from '../store'
import type { Bench, Doing } from './bench'
import type { Change } from './croquis'
import { LookChoices } from './look-choices'

interface NotesPanelProps {
  project: Project
  sheet: CroquisSheet
  choices: CroquisChoices
  bench: Bench
  change: Change
}

/** What is chosen for the croquis, or the note that is being written or changed. */
export function NotesPanel({ project, sheet, choices, bench, change }: NotesPanelProps) {
  const { doing, chosen, refusal: refused } = useStore(bench.state, (state) => state)
  const { tell, refusal } = useRefusal()
  const note = sheet.notes.find(({ id }) => id === chosen)
  const put: Change = (label, make) => {
    const reason = change(label, make)
    tell(reason)
    return reason
  }
  return (
    <>
      {refused ? <p className="refusal" role="alert">{typeset(refused)}</p> : refusal}
      {doing.step !== 'look'
        ? <Step doing={doing} project={project} bench={bench} />
        : note
          ? <Chosen key={note.id} note={note} sheet={sheet} isMoved={(choices.facts?.[note.id] ?? choices.notes?.[note.id])?.away !== undefined} change={put} bench={bench} />
          : (
            <>
              <LookChoices project={project} sheet={sheet} choices={choices} onChange={put} />
              <List sheet={sheet} change={put} bench={bench} />
            </>
          )}
    </>
  )
}

/** What the architect is asked while a note is made. */
function Step({ doing, project, bench }: { doing: Exclude<Doing, { step: 'look' }>; project: Project; bench: Bench }) {
  const aimed = useStore(bench.state, (state) => state.aimed)
  const count = useStore(bench.state, (state) => state.strokes.length)
  if (doing.step === 'aim') {
    return (
      <Form title="De quoi parle la note ?" onCancel={bench.cancel}>
        <p className="note">Touchez sur le croquis ce dont elle parle. Elle y restera accrochée quand le bâtiment change.</p>
        <p className="croquis-aimed" role="status">{aimed ? nameOf(project, aimed.on) : '\u00a0'}</p>
        <button type="button" className="button" onClick={() => bench.about(null)}>De tout le croquis</button>
      </Form>
    )
  }
  if (doing.step === 'type') {
    return (
      <Form title={nameOf(project, doing.on)} onCancel={bench.cancel}>
        <Words label="Note" value="" action="Écrire" onKeep={bench.type} />
      </Form>
    )
  }
  return (
    <Form title={nameOf(project, doing.on)} onCancel={bench.cancel}>
      <p className="note">Écrivez sur la feuille avec le Pencil ou la souris. Les doigts la déplacent.</p>
      <div className="croquis-buttons">
        <button type="button" className="button" disabled={count === 0} onClick={bench.takeBack}>Effacer le dernier trait</button>
        <button type="button" className="button is-main" disabled={count === 0} onClick={bench.finish}>Terminé</button>
      </div>
    </Form>
  )
}

function Form({ title, onCancel, children }: { title: string; onCancel(): void; children: React.ReactNode }) {
  return (
    <>
      <header>
        <h2>{typeset(title)}</h2>
        <button type="button" className="icon-button" aria-label="Annuler la note" onClick={onCancel}><Icon name="close" /></button>
      </header>
      {children}
    </>
  )
}

const nameOf = (project: Project, { element: id, at }: CroquisAnchor): string => {
  const element = id === undefined ? undefined : project.elements[id]
  return element ? capital(elementName(project, element)) : at ? 'Le terrain' : 'Tout le croquis'
}

/** One note, to rewrite, place again or leave out. */
function Chosen({ note, sheet, isMoved, change, bench }: { note: SheetNote; sheet: CroquisSheet; isMoved: boolean; change: Change; bench: Bench }) {
  const { id, kind, text, changed, isAnchored } = note
  const isFact = kind === 'fact'
  return (
    <>
      <header>
        <h2>{isFact ? 'Ce que dit le projet' : 'Votre note'}</h2>
        <button type="button" className="icon-button" aria-label="Fermer la note" onClick={() => bench.choose(null)}><Icon name="close" /></button>
      </header>
      {changed !== undefined && (
        <div className="croquis-changed">
          <p>Le projet dit maintenant : {typeset(changed)}</p>
          <button type="button" className="link" onClick={() => change('Réécrire une note', (all) => rewritten(all, note, '', changed))}>Reprendre ce texte</button>
        </div>
      )}
      {kind !== 'strokes' && <Words label="Texte" value={text} action="Réécrire" onKeep={(next) => change('Réécrire une note', (all) => rewritten(all, note, next, changed ?? text))} />}
      <p className="note is-quiet">Glissez la note sur la feuille pour la déplacer.</p>
      <ul className="rows">
        {isMoved && <li><button type="button" onClick={() => change('Placer une note', (all) => moved(all, note, null))}>Laisser l'app la placer</button></li>}
        {!isFact && <li><button type="button" onClick={() => bench.aim({ step: 'aim', for: 'hung', id })}>{isAnchored ? "L'accrocher ailleurs" : "L'accrocher au bâtiment"}</button></li>}
        <li>
          {isFact
            ? <button type="button" onClick={() => { if (!change('Masquer une note', (all) => hidden(all, id, true))) bench.choose(null) }}>Masquer sur {sheet.title.toLowerCase()}</button>
            : <button type="button" onClick={() => { if (!change('Supprimer une note', (all) => removed(all, id))) bench.choose(null) }}>Supprimer</button>}
        </li>
      </ul>
    </>
  )
}

/** A text that is kept with Enter or the button. */
function Words({ label, value, action, onKeep }: { label: string; value: string; action: string; onKeep(text: string): void }) {
  const [text, setText] = useState(value)
  return (
    <form className="croquis-words" autoComplete="off" onSubmit={(event) => { event.preventDefault(); onKeep(text) }}>
      <input type="text" autoFocus={value === ''} aria-label={label} enterKeyHint="done" value={text} onChange={(event) => setText(event.target.value)} />
      <button type="submit" className="button is-main" disabled={text.trim() === value}>{action}</button>
    </form>
  )
}

/** Everything written on this croquis, and what is not on it any more. */
function List({ sheet: { notes, hidden: without, aside, missing }, change, bench }: { sheet: CroquisSheet; change: Change; bench: Bench }) {
  const nameOfNote = ({ text }: { text: string }) => typeset(text || 'Note manuscrite')
  const remove = (id: Id) => change('Supprimer une note', (all) => removed(all, id))
  return (
    <>
      <h3>Notes</h3>
      <div className="croquis-buttons">
        <button type="button" className="button" onClick={() => bench.aim({ step: 'aim', for: 'typed' })}>Au clavier</button>
        <button type="button" className="button" onClick={() => bench.aim({ step: 'aim', for: 'written' })}>À la main</button>
      </div>
      {aside.length > 0 && (
        <ul className="croquis-aside" aria-label="Notes mises de côté">
          {aside.map(({ id, kind, text, reason }) => (
            <li key={id}>
              <p>{nameOfNote({ text })}<small>{reason}</small></p>
              <div>
                {kind !== 'fact' && <button type="button" className="link" onClick={() => bench.aim({ step: 'aim', for: 'hung', id })}>L'accrocher ailleurs</button>}
                <button type="button" className="link" onClick={() => remove(id)}>Supprimer</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ul className="rows">
        {notes.map((note) => (
          <li key={note.id}>
            <button type="button" className={note.kind === 'fact' ? undefined : 'is-own'} onClick={() => bench.choose(note.id)}>
              <span>{nameOfNote(note)}{note.changed !== undefined && <small>Le projet dit autre chose</small>}</span>
            </button>
          </li>
        ))}
      </ul>
      {without.length > 0 && (
        <Fold label="Masquées" summary={without.length}>
          <ul className="rows">
            {without.map(({ id, text }) => <li key={id}><button type="button" onClick={() => change('Montrer une note', (all) => hidden(all, id, false))}>{typeset(text)}<span className="figure">Montrer</span></button></li>)}
          </ul>
        </Fold>
      )}
      {missing.length > 0 && (
        <>
          <h3>À compléter</h3>
          <ul className="croquis-missing">{missing.map((text) => <li key={text}>{typeset(text)}</li>)}</ul>
        </>
      )}
    </>
  )
}
