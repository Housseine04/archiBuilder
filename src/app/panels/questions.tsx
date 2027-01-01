import { capital, elementNames, entryName, list } from '../../core/french'
import type { Id, Project, Question } from '../../core/types'
import { find } from '../../core/values'
import { useDesk, useWorkshop } from '../context'
import { typeset, type Unit } from '../number'
import { NumberField } from '../parts/number-field'
import { useRefusal } from '../parts/refusal'
import { AREA_RULES } from '../projects/settings-fields'
import { followers } from '../sharing'
import { Sources } from '../sheets/sources'
import { directionOf, wrongSide } from './offsets'
import { usePanel } from './pages'
import { giveAreaRule, projectChoices, type ProjectChoice } from './project-choices'
import { SettingsLink } from './settings-link'

export function QuestionsPanel() {
  const questions = useDesk((state) => state.questions)
  const warnings = useDesk((state) => state.warnings)
  const project = useDesk((state) => state.project)
  const choices = projectChoices(project)
  return (
    <>
      {questions.length + choices.length === 0 && <p className="note">Aucune question.</p>}
      <ol className="questions">
        {questions.map((question) => <QuestionItem key={question.id} question={question} />)}
        {choices.map((choice) => <ChoiceItem key={choice.id} choice={choice} />)}
      </ol>
      {warnings.length > 0 && (
        <>
          <h3>À vérifier</h3>
          <ul className="questions">
            {warnings.map(({ id, text, concerns }) => (
              <li key={id}>
                <p>{typeset(text)}</p>
                <Show ids={concerns.filter((one) => find(project.elements, one))} />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

/** What the settings of the project do not say yet, answered here or where they are. */
function ChoiceItem({ choice: { id, text, note } }: { choice: ProjectChoice }) {
  const { desk } = useWorkshop()
  const { tell, refusal } = useRefusal()
  return (
    <li>
      <p>{typeset(text)}</p>
      <p className="note is-quiet">{typeset(note)}</p>
      {id === 'areas' && (
        <ul className="candidates">
          {AREA_RULES.map(({ value, name }) => <li key={value}><button type="button" className="button" onClick={() => tell(desk.run('Surfaces des pièces', [giveAreaRule(value)]))}>{name}</button></li>)}
        </ul>
      )}
      {refusal}
      {id === 'sheets' && <div className="question-links"><SettingsLink>Compléter les réglages</SettingsLink></div>}
    </li>
  )
}

function QuestionItem({ question }: { question: Question }) {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const { id, kind, text, candidates } = question
  const { tell, refusal } = useRefusal()
  const answer = (value: number | 'keep') => desk.run('Réponse à une question', [{ do: 'answer', question: id, value }])
  const [first] = question.concerns
  const give = (value: number) => (first?.in === 'globals' && wrongSide(first.id, value)) || answer(value)
  const direction = directionOf(project, question)
  return (
    <li>
      <p>{typeset(text)}</p>
      <p className="note is-quiet">{typeset(concerned(project, question))}</p>
      {kind === 'area'
        // A printed area is never copied: the walls decide.
        ? <button type="button" className="button" onClick={() => tell(answer('keep'))}>Garder les surfaces calculées</button>
        : (
          <>
            {candidates.length > 0 && (
              <ul className="candidates">
                {candidates.map((candidate) => <li key={`${candidate.value} ${candidate.label}`}><button type="button" className="button" onClick={() => tell(answer(candidate.value))}>{typeset(candidate.label)}</button></li>)}
              </ul>
            )}
            <NumberField label={candidates.length > 0 ? 'Autre valeur' : 'Votre valeur'} value={null} unit={unitOf(project, question)} isPlain isSigned={direction !== null || first?.in === 'levels'} note={direction ? typeset(direction) : undefined} onChange={give} />
          </>
        )}
      {refusal}
      <Sources places={question.concerns} />
      <div className="question-links">
        <Show ids={elementsOf(project, question)} />
        {kind === 'contradiction' && <button type="button" className="link" onClick={() => tell(answer('keep'))}>Laisser tel quel</button>}
      </div>
    </li>
  )
}

function Show({ ids }: { ids: Id[] }) {
  const { select } = usePanel()
  return ids.length > 0 && <button type="button" className="link" onClick={() => select(ids)}>Montrer</button>
}

function concerned(project: Project, { concerns }: Question): string {
  const elements = concerns.flatMap((place) => (place.in === 'elements' ? (find(project.elements, place.id) ?? []) : []))
  if (elements.length > 0) return capital(elementNames(project, elements))
  return capital(list(concerns.map((place) => entryName(project, place.in, place.id))))
}

/** What to look at: the elements of the question, or else those that stand on its levels. */
function elementsOf(project: Project, { concerns }: Question): Id[] {
  const elements = concerns.flatMap((place) => (place.in === 'elements' ? [place.id] : []))
  return elements.length > 0 ? elements : concerns.flatMap((place) => (place.in === 'levels' ? followers(project, 'levels', place.id).map(({ id }) => id) : []))
}

function unitOf(project: Project, { concerns: [first] }: Question): Unit {
  if (first?.in === 'globals') return find(project.globals, first.id)?.unit ?? 'm'
  return first?.field?.[0] === 'slopes' ? 'deg' : first?.field?.[0] === 'risers' ? 'count' : 'm'
}
