import type { Id, Project, Question, Warning } from '../../core/types'
import { find, groupBy } from '../../core/values'
import { typeset } from '../number'
import { Fold } from '../parts/fold'
import { summaryOf } from './candidates'
import { FEW } from './constants'
import { titleOf } from './facts'
import { countOf, type Arranged, type Group } from './order'

interface OverviewProps {
  project: Project
  arranged: Arranged
  warnings: readonly Warning[]
  /** The question that is open beside the list. */
  open: Id | null
  onOpen(id: Id): void
  onShow(ids: Id[]): void
  children?: React.ReactNode
}

/** All the questions by place. Only what keeps the building from being drawn is counted in large. */
export function Overview({ project, arranged, warnings, open, onOpen, onShow, children }: OverviewProps) {
  const { parts, order } = arranged
  const [blocking, choices, later] = [countOf(parts.blocking), countOf(parts.open), countOf(parts.later)]
  const first = order.find(({ isLater }) => !isLater) ?? order[0]
  const list = (groups: readonly Group[]) => <Places project={project} groups={groups} isOpen={countOf(groups) <= FEW} open={open} onOpen={onOpen} />
  return (
    <div className="answers-overview">
      <div className="answers-body">
        <div className="answers-count">
          {blocking > 0
            ? <><strong>{blocking}</strong><p>{blocking > 1 ? 'questions bloquent' : 'question bloque'} un dessin ou la 3D.{choices > 0 && <small>{choices > 1 ? `Les ${choices} autres sont des choix` : "L'autre est un choix"}, sans urgence.</small>}</p></>
            : <p>{order.length === 0 ? 'Aucune question.' : 'Rien ne bloque les dessins ni la 3D.'}{choices > 0 && <small>{choices > 1 ? `Il reste ${choices} choix` : 'Il reste un choix'}, sans urgence.</small>}</p>}
        </div>
        {blocking > 0 && <section aria-label="Pour dessiner"><h3>Pour dessiner<span>{blocking}</span></h3>{list(parts.blocking)}</section>}
        {choices > 0 && <section aria-label="À choisir"><h3>À choisir<span>{choices}</span></h3>{list(parts.open)}</section>}
        {later > 0 && <section aria-label="Plus tard" className="is-later"><h3>Plus tard<span>{later}</span></h3>{list(parts.later)}</section>}
        {warnings.length > 0 && (
          <section aria-label="À vérifier">
            <h3>À vérifier<span>{warnings.length}</span></h3>
            <ul className="answers-warnings">
              {warnings.map(({ id, text, concerns }) => {
                const ids = concerns.filter((one) => find(project.elements, one))
                return <li key={id}><p>{typeset(text)}</p>{ids.length > 0 && <button type="button" className="link" onClick={() => onShow(ids)}>Montrer</button>}</li>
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

function Places({ project, groups, isOpen, open, onOpen }: Pick<OverviewProps, 'project' | 'open' | 'onOpen'> & { groups: readonly Group[]; isOpen: boolean }) {
  return [...groupBy(groups, ({ place }) => place.title)].map(([title, own]) => (
    <div key={title} className="answers-storey">
      <h4>{title}</h4>
      {own.map(({ place: { key, name }, questions }) => (
        <Fold key={`${key} ${isOpen}`} label={name || "Tout l'étage"} summary={questions.length} isOpen={isOpen || questions.some(({ id }) => id === open)}>
          <ul>{questions.map((question) => <Row key={question.id} project={project} question={question} isOpen={question.id === open} onOpen={onOpen} />)}</ul>
        </Fold>
      ))}
    </div>
  ))
}

const Row = ({ project, question, isOpen, onOpen }: { project: Project; question: Question; isOpen: boolean; onOpen(id: Id): void }) => (
  <li><button type="button" className="answers-row" aria-current={isOpen} onClick={() => onOpen(question.id)}><span>{typeset(titleOf(project, question))}</span><small>{typeset(summaryOf(question))}</small></button></li>
)
