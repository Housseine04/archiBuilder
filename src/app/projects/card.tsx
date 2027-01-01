import { useMemo } from 'react'
import { contentOf } from '../desk'
import type { Kept } from '../keep'
import { typeset } from '../number'
import { Menu } from '../parts/menu'
import { nameOf, needsCopy, uncopiedText } from './actions'
import { PlanPicture } from '../parts/plan-picture'
import { storeysText } from './start'
import { troubleOf } from './trouble'

export function dayText(time: number, now = new Date()): string {
  const date = new Date(time)
  if (date.toDateString() === now.toDateString()) return `aujourd'hui à ${date.toLocaleTimeString('fr', { hour: '2-digit', minute: '2-digit' })}`
  return date.toLocaleDateString('fr', { day: 'numeric', month: 'short', ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }) })
}

interface CardProps {
  kept: Kept
  onOpen(): void
  actions: React.ComponentProps<typeof Menu>['actions']
}

/** One project in the list: its plan, its name, and when it was changed. */
export function Card({ kept, onOpen, actions }: CardProps) {
  const { changed, uncopied } = kept
  const project = useMemo(() => (troubleOf(kept) ? null : contentOf(kept)), [kept.id, kept.project])
  const isEmpty = project !== null && Object.keys(project.elements).length === 0
  const name = nameOf(kept)
  const about = [project ? storeysText(Object.values(project.storeys)) : 'Ne peut pas être ouvert', ...(changed > 0 ? [dayText(changed)] : [])].join(' · ')
  return (
    <li className="card">
      <div className="card-plan">{isEmpty ? <small>À dessiner</small> : <PlanPicture project={project} />}</div>
      <div className="card-foot">
        <button type="button" className="card-open" onClick={onOpen}>
          <span className="card-name">{name}</span>
          <small>{typeset(about)}</small>
          {needsCopy(kept) && <small className="card-due">{uncopiedText(uncopied)}</small>}
        </button>
        {actions.length > 0 && <Menu label={`Actions sur ${name}`} actions={actions} />}
      </div>
    </li>
  )
}
