import { useEffect, useMemo, useRef } from 'react'
import type { Command, Point, Sheet } from '../../core/types'
import { findingsOf, GROUP_NAMES, GROUPS, accepted, corrected, readLines, rejected, type Difference, type Finding } from '../../reading'
import { sizeOf } from '../../sheets/record'
import { useDesk, useWorkshop } from '../context'
import { EDGE, REACH, STEADY } from '../draft/constants'
import type { Tip } from '../draft/hands'
import type { Spot, View } from '../draft/view'
import { typeset } from '../number'
import { Fold } from '../parts/fold'
import { Icon } from '../parts/icons'
import { useRefusal } from '../parts/refusal'
import { boxOf, FLAT, fromSheet, toSheet } from '../sheets/flat'
import type { Guest, Lightbox } from '../sheets/lightbox'
import { clear, TABLE } from '../sheets/marks'
import { useSheetsSide } from '../sheets/own'
import { paintPlaced } from '../sheets/sheet-picture'
import { nameOf } from '../sheets/shows'
import { Table } from '../sheets/table'
import { useSheetPicture } from '../sheets/use-picture'
import { createStore, useStore } from '../store'
import { useCompared } from './compared'
import { Differences } from './differences'
import { doubtOf } from './doubt'
import { FindingCard } from './finding-card'
import { LayByReading } from './lay'
import { isUncertain, marksOf, nearestMark, type Mark } from './marks'
import { useClaude } from './own'
import { paintMark } from './paint'
import { WhatShows } from './what-shows'
import './reading.css'

/** What Claude read on one sheet, over the sheet: the architect accepts, corrects or refuses it. */
export function Review({ sheet }: { sheet: Sheet }) {
  const { drawer } = useSheetsSide()
  const { run } = useWorkshop().desk
  const project = useDesk((state) => state.project)
  const { readings, review, left } = useClaude()
  const states = useStore(readings.state, (one) => one.sheets)
  const all = useMemo(() => [...states?.values() ?? []].flatMap(({ reading }) => reading ?? []), [states])
  const reading = all.find((one) => one.sheet === sheet.id) ?? null
  const shown = useSheetPicture(drawer, sheet)
  const { state, failure } = useStore(shown, (one) => one)
  const size = useMemo(() => sizeOf(sheet.size!), [sheet.size])
  const findings = useMemo(() => findingsOf(project, sheet.id), [project, sheet.id])
  const { isMoved, differences, notes } = useCompared(sheet, reading)
  const things = useMemo(() => (reading ? readLines(reading).reading.things : []), [reading])
  const marks = useMemo(() => (isMoved ? [] : marksOf(sheet.id, things, findings, differences)), [sheet.id, things, isMoved, findings, differences])
  const over = useMemo(() => createStore<{ marks: Mark[]; chosen: string | null }>({ marks: [], chosen: null }), [sheet.id])
  const chosen = useStore(over, (one) => one.chosen)
  const lightbox = useRef<Lightbox>(null)
  const list = useRef<HTMLElement>(null)
  const { tell, refusal } = useRefusal()
  useEffect(() => over.set({ marks }), [over, marks])

  const guest = useMemo((): Guest => {
    // Nothing is drawn here: the Pencil and the mouse point, or slide the sheet.
    let held: { from: Spot; last: Spot; tip: Tip; isSliding: boolean } | null = null
    const point = (at: Spot, view: View, tip: Tip) => over.set({ chosen: nearestMark(over.get().marks, toSheet(view, size, at), (REACH[tip] * 1000) / view.scale)?.of ?? null })
    return {
      box: () => boxOf(size),
      paint(pen, view, room, ratio) {
        clear(pen, room, TABLE)
        const [left, top] = fromSheet(view, size, [0, 0])
        pen.fillStyle = '#fff'
        pen.fillRect(left, top, size.width * view.scale / 1000, size.height * view.scale / 1000)
        const { picture } = shown.get()
        if (picture) paintPlaced(pen, picture, FLAT, view, ratio)
        const { marks: all, chosen: now } = over.get()
        const to = (at: Point) => fromSheet(view, size, at)
        for (const mark of all) if (mark.of === null || mark.of !== now) paintMark(pen, mark, false, to)
        for (const mark of all) if (mark.of !== null && mark.of === now) paintMark(pen, mark, true, to)
      },
      glass: () => null,
      fingerDraws: () => false,
      down: (at, tip) => { held = { from: at, last: at, tip, isSliding: false } },
      move(at) {
        if (!held) return
        held.isSliding ||= Math.hypot(at[0] - held.from[0], at[1] - held.from[1]) > STEADY
        if (held.isSliding) lightbox.current?.slide(at[0] - held.last[0], at[1] - held.last[1])
        held.last = held.isSliding ? at : held.from
      },
      up(at, view) {
        if (held && !held.isSliding) point(at, view, held.tip)
        held = null
      },
      abandon: () => { held = null },
      tap: (at, view) => point(at, view, 'finger'),
    }
  }, [over, shown, size])

  // A touch on the sheet shows the card, and a touch in the list shows the place.
  useEffect(() => { list.current?.querySelector('[data-chosen]')?.scrollIntoView({ block: 'nearest' }) }, [chosen])
  function show(at: Point) {
    const { view, size: room } = lightbox.current!.state.get()
    const [x, y] = fromSheet(view, size, at)
    const isSeen = x > EDGE && y > EDGE && x < room.width - EDGE && y < room.height - EDGE
    if (!isSeen) lightbox.current!.centre(at[0] / 1000, (size.height - at[1]) / 1000)
  }
  function look(one: Finding | Difference | null) {
    over.set({ chosen: one?.id ?? null })
    if (one?.at) show(one.at)
  }

  /** After one is settled, the next one is shown. */
  function settle(label: string, commands: Command[], done: readonly Finding[]): string | null {
    const reason = run(label, commands)
    tell(reason)
    if (!reason) {
      const gone = new Set(done.map(({ id }) => id))
      const order = ordered(findings)
      const from = Math.max(0, order.findIndex(({ id }) => gone.has(id)))
      look([...order.slice(from), ...order.slice(0, from)].find(({ id }) => !gone.has(id)) ?? null)
    }
    return reason
  }
  const acceptAll = (some: readonly Finding[], name: string) => settle(`Accepter : ${name}`, accepted(some), some)

  const isAsking = reading !== null && sheet.shows.kind === 'unknown'
  const uncertain = findings.filter(isUncertain)
  const groups = GROUPS.map((group) => ({ name: GROUP_NAMES[group], some: findings.filter((one) => one.group === group && !isUncertain(one)) })).filter(({ some }) => some.length > 0)
  const card = (finding: Finding) => (
    <FindingCard
      key={finding.id} finding={finding} doubt={doubtOf(finding, things)} isOpen={finding.id === chosen} onOpen={() => look(finding.id === chosen ? null : finding)}
      onAccept={() => void settle(`Accepter : ${finding.text}`, accepted([finding]), [finding])}
      onReject={() => void settle(`Refuser : ${finding.text}`, rejected(project, [finding]), [finding])}
      onCorrect={(field, value, origin) => settle(`Corriger : ${finding.text}`, corrected(finding, field, value, origin), [finding])}
    />
  )

  return (
    <div className="sheets-reader claude-review">
      <header className="sheets-header">
        <button type="button" className="icon-button" aria-label="Retour" onClick={() => review.set({ sheet: null })}><Icon name="back" /></button>
        <h2>{sheet.name}<small>{nameOf(project, sheet.shows)}</small></h2>
        <span className="claude-key"><i className="is-uncertain" />Incertain<i className="is-waiting" />À vérifier<i />Vérifié</span>
      </header>
      <div className="sheets-desk">
        <Table label={`${sheet.name}, ce que Claude a lu`} guest={guest} stores={[shown, over]} onReady={(made) => { lightbox.current = made }}>
          {state !== 'shown' && (
            <p className="sheets-state" role={state === 'failed' ? 'alert' : 'status'}>
              {typeset(state === 'waiting' ? 'Ouverture de la feuille' : state === 'missing' ? "L'image de cette feuille n'est pas sur cet appareil." : failure ?? '')}
            </p>
          )}
        </Table>
        <section ref={list} className="sheets-panel" aria-label="Ce que Claude a lu">
          {isAsking
            ? <WhatShows project={project} sheet={sheet} reading={reading} others={all.filter((one) => one !== reading)} run={run} />
            : (findings.length > 0 || differences.length === 0) && (
              <div className="claude-count">
                <p role="status">{findings.length === 0 ? 'Rien à vérifier' : findings.length === 1 ? '1 lecture à vérifier' : `${findings.length} lectures à vérifier`}</p>
                {findings.length > 1 && <button type="button" className="link" onClick={() => acceptAll(findings, sheet.name)}>Tout accepter</button>}
              </div>
            )}
          {refusal}
          {!isAsking && findings.length === 0 && <LayByReading sheet={sheet} />}
          {isMoved && <p className="incomplete">{typeset('Les coins de cette feuille ont été corrigés depuis sa lecture : les traits ne seraient plus à leur place. Relisez-la pour les revoir.')}</p>}
          {differences.length > 0 && <Differences differences={differences} chosen={chosen} run={run} onLook={look} onKeep={({ id }) => left.set({ ids: new Set([...left.get().ids, `${sheet.id} ${id}`]) })} />}
          {uncertain.length > 0 && (
            <div className="claude-group is-uncertain">
              <h3>Incertaines <span className="figure">{uncertain.length}</span></h3>
              <ul>{uncertain.map(card)}</ul>
            </div>
          )}
          {groups.map(({ name, some }) => (
            <div key={name} className="claude-group">
              <h3><span>{name} <span className="figure">{some.length}</span></span><button type="button" className="link" aria-label={`Accepter : ${name}`} onClick={() => acceptAll(some, name)}>Accepter</button></h3>
              <ul>{some.map(card)}</ul>
            </div>
          ))}
          {!isAsking && notes.length > 0 && (
            <Fold label="Non repris" summary={notes.length}>
              <ul className="claude-notes">
                {notes.map(({ at, text }) => <li key={text}>{at ? <button type="button" onClick={() => show(at)}>{typeset(text)}</button> : typeset(text)}</li>)}
              </ul>
            </Fold>
          )}
        </section>
      </div>
    </div>
  )
}

/** As the panel shows them: the uncertain ones first, then group by group. */
const ordered = (findings: readonly Finding[]) => [...findings.filter(isUncertain), ...GROUPS.flatMap((group) => findings.filter((one) => one.group === group && !isUncertain(one)))]
