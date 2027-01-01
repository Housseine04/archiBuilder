import { useEffect, useState } from 'react'
import type { Project, Question } from '../../core/types'
import { TYPING } from './constants'
import { areReady, waysOf, type Way } from './ways'

/** The ways to give the value that is looked at. Null while they are worked out: the touch is answered first. */
export function useWays(project: Project, question: Question, value: number | null, isTyped: boolean): Way[] | null {
  const [, setCount] = useState(0)
  const isReady = value !== null && areReady(project, question, value)
  useEffect(() => {
    if (value === null || isReady) return
    const timer = window.setTimeout(() => {
      waysOf(project, question, value)
      setCount((count) => count + 1)
    }, isTyped ? TYPING : 0)
    return () => clearTimeout(timer)
  }, [project, question, value, isTyped, isReady])

  // While the question is read, its answers are tried one by one, so that the first touch already finds them.
  useEffect(() => {
    let timer = 0
    const next = () => {
      const open = question.candidates.find((candidate) => !areReady(project, question, candidate.value))
      if (question.kind === 'area' || !open) return
      timer = window.setTimeout(() => {
        waysOf(project, question, open.value)
        setCount((count) => count + 1)
        next()
      }, TYPING)
    }
    next()
    return () => clearTimeout(timer)
  }, [project, question])

  return isReady ? waysOf(project, question, value) : null
}
