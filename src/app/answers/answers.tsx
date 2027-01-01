import { useEffect, useMemo, useRef, useState } from 'react'
import type { Command, Id, Project, Question, Warning } from '../../core/types'
import { typeset } from '../number'
import type { SheetPlace } from '../part'
import './answers.css'
import { Asking } from './asking'
import { kindOfValue } from './candidates'
import { toShow } from './elements'
import { titleOf } from './facts'
import { arrange, beside, countOf, following, partOf, type Part } from './order'
import { Overview } from './overview'
import type { Rooms } from './places'
import { useRoom } from './use-size'
import type { Way } from './ways'

interface AnswersProps {
  project: Project
  /** Those of `analyse`, joined with those of the ground by `withGround`. */
  questions: readonly Question[]
  warnings: readonly Warning[]
  rooms: Rooms
  /** One step to undo. Gives the reason in French when it is refused, or null. */
  run(label: string, commands: Command[]): string | null
  onUndo(): void
  /** Brings elements in front of the eyes, in the plan or in 3D: those of each question that opens, and those of a warning. */
  onShow(ids: Id[]): void
  onSheet?: (place: SheetPlace) => void
  /** Opens what is needed to draw a contour that the sheets do not show whole. */
  onDraw?: (question: Question) => void
}

/** What was just answered, until the project changes again: undo then takes back something else. */
interface Done {
  id: Id
  text: string
  before: Project
  after: Project | null
}

const LEFT: Record<Part, string> = { blocking: 'pour dessiner', open: 'à choisir', later: 'plus tard' }

/** The questions of the building: a list by place, and then one at a time. It takes the whole height that it is given. */
export function Answers({ project, questions, warnings, rooms, run, onUndo, onShow, onSheet, onDraw }: AnswersProps) {
  const { ref, room } = useRoom()
  const [chosen, setChosen] = useState<Id | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  /** Put off here when the core does not know the question, such as one of the ground. */
  const [aside, setAside] = useState<ReadonlySet<Id>>(new Set())
  const given = useRef(new Map<string, number>())
  /** What was asked before an answer, to go on from there once its questions are known. */
  const left = useRef<{ id: Id; order: readonly Question[]; part: Part } | null>(null)

  const all = useMemo(() => questions.map((question) => (aside.has(question.id) ? { ...question, isLater: true } : question)), [questions, aside])
  const arranged = useMemo(() => arrange(project, rooms, all), [project, rooms, all])
  const { order, parts, placeOf } = arranged

  const open = chosen ?? (room.hasList ? order[0]?.id ?? null : null)
  const question = order.find(({ id }) => id === open)

  useEffect(() => {
    const from = left.current
    if (!from) return
    left.current = null
    const next = following(from.order, from.id, order)
    const found = order.find(({ id }) => id === next)
    // Everything of one kind is answered: the list says so before the next kind begins.
    setChosen(found && partOf(found) === from.part ? found.id : null)
  }, [order])

  useEffect(() => { setDone((last) => (!last || last.after === project ? last : last.after === null && last.before !== project ? { ...last, after: project } : null)) }, [project])

  const show = (one: Question) => {
    const ids = toShow(project, one)
    if (ids.length > 0) onShow(ids)
  }
  useEffect(() => { if (question && chosen !== null) show(question) }, [question?.id, chosen === null])

  function openOne(id: Id | null) {
    setChosen(id)
    setDone(null)
  }

  function reply(one: Question, command: Command, text: string): string | null {
    left.current = { id: one.id, order, part: partOf(one) }
    setDone({ id: one.id, text, before: project, after: null })
    const reason = run('Réponse à une question', [command])
    if (reason !== null) {
      left.current = null
      setDone(null)
    }
    return reason
  }

  function answer(one: Question, { command, said }: Way): string | null {
    const reason = reply(one, command, `${said.head} · ${titleOf(project, one)}`)
    if (reason === null && command.do === 'answer' && typeof command.value === 'number' && !one.candidates.some(({ value }) => value === command.value)) {
      given.current.set(kindOfValue(project, one), command.value)
    }
    return reason
  }

  function putOff(one: Question) {
    if (reply(one, { do: 'answer', question: one.id, value: 'later' }, `Plus tard · ${titleOf(project, one)}`) === null) return
    left.current = { id: one.id, order, part: partOf(one) }
    setAside(new Set([...aside, one.id]))
  }

  const undo = done && done.after === project && (
    <p className="answers-done" role="status"><span>{typeset(done.text)}</span><button type="button" className="link" onClick={() => { onUndo(); setDone(null); setChosen(done.id) }}>Annuler</button></p>
  )
  const part = question && partOf(question)
  const here = part && parts[part].find(({ questions: own }) => own.includes(question))?.questions.length

  return (
    <div ref={ref} className={`answers${room.hasList ? ' is-wide' : room.isLow ? ' is-low' : ''}`}>
      {(room.hasList || !question) && (
        <Overview project={project} arranged={arranged} warnings={warnings} open={question?.id ?? null} onOpen={openOne} onShow={onShow}>{!question && undo}</Overview>
      )}
      {question && part && (
        <Asking
          key={question.id} project={project} question={question} place={placeOf.get(question.id)!} room={room}
          left={{ here: here === 1 ? 'la dernière ici' : `encore ${here} ici`, all: `${countOf(parts[part])} ${LEFT[part]}` }}
          last={given.current.get(kindOfValue(project, question)) ?? null}
          reply={{
            answer: (way) => answer(question, way),
            keep: () => reply(question, { do: 'answer', question: question.id, value: 'keep' }, `Rien ne change · ${titleOf(project, question)}`),
            later: () => putOff(question),
          }}
          onBeside={order.length > 1 ? (way) => openOne(beside(order, question.id, way)) : null}
          onList={room.hasList ? null : () => openOne(null)}
          onShow={() => show(question)} onSheet={onSheet} onDraw={onDraw && (() => onDraw(question))}
        >
          {undo}
        </Asking>
      )}
    </div>
  )
}
