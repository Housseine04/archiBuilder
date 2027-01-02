import { useEffect, useRef } from 'react'
import type { Command, Id, Project, Question, Warning } from '../../core/types'
import { find, groupBy } from '../../core/values'
import { OPEN_UNDER } from '../../shapes/open-walls'
import { typeset } from '../number'
import { upToRoof } from '../panels/to-roof'
import { Fold } from '../parts/fold'
import { useRefusal } from '../parts/refusal'
import { summaryOf } from './candidates'
import { FEW } from './constants'
import { titleOf } from './facts'
import { countOf, type Arranged, type Group } from './order'
import { placeText, type Place } from './places'
import { sheetsAwait, SheetsChoice } from './sheets-choice'

interface OverviewProps {
  project: Project
  arranged: Arranged
  warnings: readonly Warning[]
  /** The question that is open beside the list. */
  open: Id | null
  onOpen(id: Id): void
  onShow(ids: Id[]): void
  /** One step to undo, for a warning that offers what ends it. */
  run(label: string, commands: Command[]): string | null
  children?: React.ReactNode
}

/** All the questions by place. Only what keeps the building from being drawn is counted in large. */
export function Overview({ project, arranged, warnings, open, onOpen, onShow, run, children }: OverviewProps) {
  const { parts, order } = arranged
  const sheets = sheetsAwait(project)
  const [blocking, choices, later] = [countOf(parts.blocking), countOf(parts.open) + (sheets.length > 0 ? 1 : 0), countOf(parts.later)]
  const first = order.find(({ isLater }) => !isLater) ?? order[0]
  const list = (groups: readonly Group[]) => <Places project={project} groups={groups} isOpen={countOf(groups) <= FEW} open={open} onOpen={onOpen} />
  return (
    <div className="answers-overview">
      <div className="answers-body">
        <div className="answers-count">
          {blocking > 0
            ? <><strong>{blocking}</strong><p>{blocking > 1 ? 'questions bloquent' : 'question bloque'} un dessin ou la 3D.{choices > 0 && <small>{choices > 1 ? `Les ${choices} autres sont des choix` : "L'autre est un choix"}, sans urgence.</small>}</p></>
            : <p>{order.length === 0 && choices === 0 ? 'Aucune question.' : 'Rien ne bloque les dessins ni la 3D.'}{choices > 0 && <small>{choices > 1 ? `Il reste ${choices} choix` : 'Il reste un choix'}, sans urgence.</small>}</p>}
        </div>
        {blocking > 0 && <section aria-label="Pour dessiner"><h3>Pour dessiner<span>{blocking}</span></h3>{list(parts.blocking)}</section>}
        {choices > 0 && <section aria-label="À choisir"><h3>À choisir<span>{choices}</span></h3>{list(parts.open)}{sheets.length > 0 && <SheetsChoice sentences={sheets} />}</section>}
        {later > 0 && <section aria-label="Plus tard" className="is-later"><h3>Plus tard<span>{later}</span></h3>{list(parts.later)}</section>}
        {warnings.length > 0 && (
          <section aria-label="À vérifier">
            <h3>À vérifier<span>{warnings.length}</span></h3>
            <ul className="answers-warnings">
              {warnings.map(({ id, text, concerns }) => {
                const ids = concerns.filter((one) => find(project.elements, one))
                return (
                  <li key={id}>
                    <p>{typeset(text)}</p>
                    {id.startsWith(OPEN_UNDER) && <ToRoof project={project} ids={ids} run={run} />}
                    {ids.length > 0 && <button type="button" className="link" onClick={() => onShow(ids)}>Montrer</button>}
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </div>
      {(children || (first && open === null)) && (
        <div className="answers-foot">
          {children}
          {first && open === null && <button type="button" className="button is-main answers-accept" onClick={() => onOpen(first.id)}>{first.isLater ? 'Reprendre ce qui attend' : 'Répondre une à une'}</button>}
        </div>
      )}
    </div>
  )
}

/** What closes the walls that a roof leaves open, as in their own panel. */
function ToRoof({ project, ids, run }: Pick<OverviewProps, 'project' | 'run'> & { ids: readonly Id[] }) {
  const { tell, refusal } = useRefusal()
  const commands = upToRoof(project, ids.map((id) => find(project.elements, id)!))
  if (commands.length === 0) return null
  return (
    <>
      <button type="button" className="link" onClick={() => tell(run("Monter jusqu'au toit", commands))}>Monter jusqu'au toit</button>
      {refusal}
    </>
  )
}

/** A few questions stand under the names of their places. Many of them are folded away, storey by storey. */
function Places({ project, groups, isOpen, open, onOpen }: Pick<OverviewProps, 'project' | 'open' | 'onOpen'> & { groups: readonly Group[]; isOpen: boolean }) {
  const list = (own: readonly Group[], nameOf: (place: Place) => string) => own.map(({ place, questions }) => (
    <div key={place.key} className="answers-group">
      {nameOf(place) && <h4>{typeset(nameOf(place))}</h4>}
      <ul>{questions.map((question) => <Row key={question.id} project={project} question={question} isOpen={question.id === open} onOpen={onOpen} />)}</ul>
    </div>
  ))
  if (isOpen) return list(groups, placeText)
  return [...groupBy(groups, ({ place }) => place.title)].map(([title, own]) => {
    const hasOpen = own.some(({ questions }) => questions.some(({ id }) => id === open))
    return <Fold key={`${title} ${hasOpen}`} label={title} summary={countOf(own)} isOpen={hasOpen}>{list(own, ({ name }) => name)}</Fold>
  })
}

function Row({ project, question, isOpen, onOpen }: { project: Project; question: Question; isOpen: boolean; onOpen(id: Id): void }) {
  const row = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (isOpen) row.current?.scrollIntoView({ block: 'nearest' }) }, [isOpen])
  return (
    <li>
      <button ref={row} type="button" className="answers-row" aria-current={isOpen} onClick={() => onOpen(question.id)}>
        <span>{typeset(titleOf(project, question))}</span><small>{typeset(summaryOf(question))}</small>
      </button>
    </li>
  )
}
