import { useEffect, useMemo, useRef, useState } from 'react'
import { capital } from '../../core/french'
import type { Project, Question } from '../../core/types'
import { read, tooLarge, typeset, UNIT, written } from '../number'
import { directionOf, wrongSide } from '../panels/offsets'
import type { SheetPlace } from '../part'
import { Icon } from '../parts/icons'
import { useRefusal } from '../parts/refusal'
import { Keypad } from '../sheets/keypad'
import '../sheets/sheets.css'
import { AreaTable } from './area-table'
import { cardsOf, gapText, takesFigure, type Card } from './candidates'
import { WAYS, type Room } from './constants'
import { titleOf } from './facts'
import { QuestionPicture } from './question-picture'
import { pictureOf } from './picture'
import { placeText, type Place } from './places'
import { sourcesFor } from './sources'
import { usePictureSize } from './use-size'
import { useWays } from './use-ways'
import { consequences, type Way } from './ways'

interface Reply {
  /** Gives the reason in French when it is refused, or null. */
  answer(way: Way): string | null
  /** Leaves everything as it is and closes the question. */
  keep(): string | null
  later(): void
}

interface AskingProps {
  project: Project
  question: Question
  place: Place
  /** What is left here and in all, in words. */
  left: { here: string; all: string }
  /** The value that the architect gave last for the same thing elsewhere. */
  last: number | null
  room: Room
  reply: Reply
  onBeside: ((way: 1 | -1) => void) | null
  /** Goes back to the list. Null when it is beside the question. */
  onList: (() => void) | null
  onShow(): void
  onSheet?: ((place: SheetPlace) => void) | undefined
  onDraw?: (() => void) | undefined
  /** What was just answered, in front of the buttons. */
  children?: React.ReactNode
}

/** One question: what it is about, the values that were found, what each one moves, and one button to accept it. */
export function Asking({ project, question, place, left, last, room, reply, onBeside, onList, onShow, onSheet, onDraw, children }: AskingProps) {
  const cards = useMemo(() => cardsOf(question), [question])
  const canType = takesFigure(question)
  const [picked, setPicked] = useState<Card | null>(null)
  const [typed, setTyped] = useState<string | null>(canType && cards.length === 0 ? '' : null)
  const [index, setIndex] = useState<number | null>(null)
  const { tell, refusal } = useRefusal()
  const { ref, size } = usePictureSize(room)
  const title = useRef<HTMLHeadingElement>(null)
  const keys = useRef<HTMLDivElement>(null)
  useEffect(() => { if (typed === null) title.current?.focus({ preventScroll: true }) }, [])
  // The whole keypad comes up when it is asked for.
  const isTyping = typed !== null
  useEffect(() => { if (isTyping && cards.length > 0) keys.current?.scrollIntoView({ block: 'nearest' }) }, [isTyping])

  const unit = question.unit ?? 'm'
  const figure = typed === null ? null : read(typed)
  const [first] = question.concerns
  const unfit = figure === null ? null : tooLarge(figure, unit) ?? (first?.in === 'globals' ? wrongSide(first.id, figure) : null)
  const value = unfit ? null : typed === null ? picked?.value ?? null : figure
  const ways = useWays(project, question, value, typed !== null)?.filter(({ said }) => picked === null || said.head === picked.head) ?? null
  const way = ways?.length === 1 ? ways[0]! : index === null ? null : ways?.[index] ?? null
  const after = way && way.problem === undefined ? way.after : null
  const shown = way ? value : null
  const picture = useMemo(
    () => (size ? pictureOf(project, question, { value: shown, after }, size) : null),
    [project, question, shown, after, size?.width, size?.height],
  )
  // Of two values, the one that the model already shows needs no explanation.
  const does = way && way.said.does !== '' && !(ways!.length > 1) ? capital(way.said.does) : ''
  const also = way && way.problem === undefined ? consequences(project, question, way) : []
  const says = saysOf(question, cards)
  const direction = useMemo(() => directionOf(project, question), [project, question])
  const sources = useMemo(() => sourcesFor(project, question), [project, question])
  const isKept = question.kind === 'area' || question.kind === 'drawing'
  const canKeep = question.kind === 'contradiction' && !cards.some(({ isShown }) => isShown) && !isKept

  function look(next: Card | null, text: string | null) {
    setPicked(next)
    setTyped(text)
    setIndex(null)
    tell(null)
  }

  function accept(event: React.FormEvent) {
    event.preventDefault()
    if (isKept) tell(reply.keep())
    else if (way && way.problem === undefined) tell(reply.answer(way))
  }

  const form = useRef<HTMLFormElement>(null)
  const submit = () => form.current?.requestSubmit()

  /** With a mouse, the figure that was just touched keeps the keyboard: Enter accepts all the same. */
  function enter(event: React.KeyboardEvent) {
    if (event.key !== 'Enter' || typed === '') return
    event.preventDefault()
    event.stopPropagation()
    submit()
  }

  return (
    <form ref={form} className="answers-asking" onSubmit={accept}>
      <div className="answers-top">
        {onList && <button type="button" className="icon-button" aria-label="Toutes les questions" onClick={onList}><Icon name="back" /></button>}
        <button type="button" className="answers-place" aria-label={`Montrer : ${placeText(place)}`} onClick={onShow}>
          <span><span>{typeset(placeText(place))}</span><small>{left.here}</small></span><Icon name="target" />
        </button>
        <span className="answers-left">{left.all}</span>
      </div>

      <div className="answers-body">
        <div className="answers-about">
          <h3 ref={title} className="answers-title" tabIndex={-1}>{typeset(titleOf(project, question))}</h3>
          {says && <p className="answers-says">{typeset(says)}</p>}
          <div ref={ref} className="answers-drawing" style={{ minHeight: size ? 0 : room.picture }}>{picture && <QuestionPicture picture={picture} />}</div>
        </div>

        <div className="answers-choice">
          {question.kind === 'area' && <AreaTable candidates={question.candidates} />}
          {question.kind === 'drawing' && onDraw && <button type="button" className="button answers-wide" onClick={onDraw}>Dessiner le contour</button>}
          {!isKept && cards.length > 0 && (
            <div className={`answers-cards${cards.some(({ from }) => from !== '') ? '' : ' is-plain'}`} role="radiogroup" aria-label="Valeurs trouvées">
              {cards.map((card) => (
                <label key={card.head} className="answers-card">
                  <input type="radio" name="value" checked={typed === null && picked?.head === card.head} onChange={() => look(card, null)} />
                  <strong>{typeset(card.head)}</strong>
                  {card.from && !(card.isShown && card.from.includes('maquette')) && <span>{typeset(capital(card.from))}</span>}
                  {card.isShown && <em>Dans la maquette</em>}
                </label>
              ))}
              {cards.length === 2 && question.difference !== undefined && <span className="answers-gap">{typeset(`écart ${gapText(question.difference, question.unit)}`)}</span>}
            </div>
          )}
          {canType && typed === null && <button type="button" className="link" onClick={() => look(null, '')}>Une autre valeur</button>}
          {onSheet && sources.length > 0 && (
            <div className="answers-sheets" role="group" aria-label="Voir sur la feuille">
              {sources.map(({ sheet, at, text }) => {
                const name = project.sheets[sheet]!.name
                const isOnlyOne = sources.filter((one) => one.sheet === sheet).length === 1
                return <button key={`${sheet} ${at} ${text}`} type="button" aria-label={typeset(`${text} sur ${name}`)} onClick={() => onSheet({ sheet, ...(at && { at }) })}><Icon name="sheets" />{typeset(isOnlyOne ? name : `${name}, ${text}`)}</button>
              })}
            </div>
          )}
          {typed !== null && (
            <div ref={keys} onKeyDownCapture={enter}>
              {direction && <p className="note is-quiet">{typeset(direction)}</p>}
              {last !== null && typed === '' && (
                <button type="button" className="answers-again" onClick={() => look(null, written(last, unit))}><strong>{written(last, unit)}{unit === 'm' && ' '}{UNIT[unit]}</strong> votre dernière réponse</button>
              )}
              <Keypad label="Votre valeur" unit={UNIT[unit]} text={typed} isSigned onChange={(text) => look(null, text)} onEnter={submit} />
            </div>
          )}

          {ways && ways.length > 1 && <Ways ways={ways} index={index} size={size} project={project} question={question} value={value!} onPick={(next) => { setIndex(next); tell(null) }} />}
          <div aria-live="polite">
            {unfit && <p className="refusal">{typeset(unfit)}</p>}
            {way?.problem && <p className="refusal">{typeset(way.problem)}</p>}
            {(does || also.length > 0) && !way?.problem && (
              <div className="answers-effect">{does && <p>{typeset(does)}.</p>}{also.map((text) => <p key={text} className="is-also">{typeset(text)}</p>)}</div>
            )}
          </div>
          {refusal}
        </div>
      </div>

      <div className="answers-foot">
        {children}
        <button type="submit" className="button is-main answers-accept" disabled={!isKept && (!way || way.problem !== undefined)}>
          {typeset(acceptText(question, way, ways, value !== null, typed !== null))}
        </button>
        <div className="answers-steps">
          <button type="button" className="icon-button" aria-label="Question précédente" disabled={!onBeside} onClick={() => onBeside?.(-1)}><Icon name="back" /></button>
          <button type="button" className="link" onClick={reply.later}>Je ne sais pas</button>
          <button type="button" className="icon-button" aria-label="Question suivante" disabled={!onBeside} onClick={() => onBeside?.(1)}><Icon name="next" /></button>
        </div>
      </div>
    </form>
  )
}


/** What the title and the cards do not say. */
function saysOf(question: Question, cards: readonly Card[]): string {
  const { id, kind, text, difference, unit, setting, concerns: [first] } = question
  if (kind === 'area') return 'La feuille et la maquette ne donnent pas les mêmes surfaces. Ce sont les murs qui décident.'
  // A height says from where it counts. Of other sizes, the name and the picture say all.
  if (kind === 'missing' && cards.length === 0 && first?.in !== 'levels' && (!setting || setting[1] === 'digs')) return ''
  if (cards.length < 2 || !takesFigure(question) || id.startsWith('chain:')) return text.replace(/ \(\d+ sur \d+\)$/, '')
  if (cards.length === 2) return 'Deux valeurs trouvées. Laquelle retenir ?'
  return `${cards.length} valeurs trouvées${difference === undefined ? '' : `, jusqu'à ${gapText(difference, unit)} d'écart`}. Laquelle retenir ?`
}

function acceptText({ kind }: Question, way: Way | null, ways: Way[] | null, isLooked: boolean, isTyped: boolean): string {
  if (kind === 'area') return 'Garder les surfaces calculées'
  if (kind === 'drawing') return 'Garder ce contour'
  if (way && way.problem === undefined) return /^\D/.test(way.said.head) && !way.said.head.startsWith('−') ? way.said.head : `Retenir ${way.said.head}`
  if (ways && ways.length > 1) return 'Choisissez ce qui bouge'
  return isLooked ? 'Retenir' : isTyped ? 'Tapez une valeur' : kind === 'choice' ? 'Choisissez une réponse' : 'Choisissez une valeur'
}

interface WaysProps {
  ways: readonly Way[]
  index: number | null
  project: Project
  question: Question
  value: number
  size: { width: number; height: number } | null
  onPick(index: number): void
}

/** One value, and the ends that can give way for it. */
function Ways({ ways, index, project, question, value, size, onPick }: WaysProps) {
  const [isLong, setIsLong] = useState(false)
  const shown = isLong ? ways : ways.slice(0, WAYS)
  return (
    <fieldset className="answers-ways">
      <legend>Qu'est-ce qui bouge ?</legend>
      {shown.map((way, i) => (
        <label key={i}>
          <input type="radio" name="way" checked={index === i} onChange={() => onPick(i)} />
          <Direction way={way} project={project} question={question} value={value} size={size} />
          <span>{typeset(capital([way.said.instead, way.said.does || 'rien ne bouge'].filter(Boolean).join(' : ')))}</span>
        </label>
      ))}
      {ways.length > shown.length && <button type="button" className="link" onClick={() => setIsLong(true)}>Voir les {ways.length - shown.length} autres façons</button>}
    </fieldset>
  )
}

/** Towards where the first end goes, as the drawing shows it. */
function Direction({ way, project, question, value, size }: { way: Way } & Pick<WaysProps, 'project' | 'question' | 'value' | 'size'>) {
  const arrow = useMemo(
    () => (size && way.problem === undefined ? pictureOf(project, question, { value, after: way.after }, size)?.arrows[0] : undefined),
    [way, project, question, value, size?.width, size?.height],
  )
  if (!arrow) return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 12h10" /></svg>
  const turn = (Math.atan2(arrow.towards[1], arrow.towards[0]) * 180) / Math.PI
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path transform={`rotate(${turn.toFixed(0)} 12 12)`} d="M4.5 12h15m-6-6 6 6-6 6" /></svg>
}
