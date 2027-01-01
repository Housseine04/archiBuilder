import { useState } from 'react'
import type { Id } from '../../core/types'
import { useDesk } from '../context'
import { LandPanel } from '../land/panel'
import type { Way } from '../land/profile'
import { useRun } from './run'

/** The ground outside. `part` is what it shows first. */
export function LandFields({ part, onDraw }: { part: Id | null; onDraw(part: Id | null): void }) {
  const project = useDesk((state) => state.project)
  const questions = useDesk((state) => state.questions)
  const run = useRun()
  const [selected, select] = useState(part)
  const [way, setWay] = useState<Way | null>(null)
  return <LandPanel project={project} questions={questions} run={run} selected={selected} onSelect={select} way={way} onWay={setWay} onDraw={() => onDraw(selected)} />
}
