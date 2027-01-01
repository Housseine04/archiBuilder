import { useState } from 'react'
import { Icon } from './icons'

interface FoldProps {
  label: string
  /** What is inside, in a word, so that it is known without opening. */
  summary?: React.ReactNode
  isOpen?: boolean
  children: React.ReactNode
}

/** Something that is one tap away. What is inside is only made once it is opened. */
export function Fold({ label, summary, isOpen: startsOpen = false, children }: FoldProps) {
  const [isOpen, setIsOpen] = useState(startsOpen)
  return (
    <details className="fold" open={isOpen} onToggle={(event) => setIsOpen(event.currentTarget.open)}>
      <summary><span>{label}</span>{summary && <span className="figure">{summary}</span>}<Icon name="down" /></summary>
      {isOpen && children}
    </details>
  )
}
