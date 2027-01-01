import { useRef, useState } from 'react'

interface CopyLineProps {
  text: string
  /** What the button says, such as « Copier la ligne ». */
  action: string
  /** Long texts are not shown in full. */
  isLong?: boolean
  /** Beside the button. */
  children?: React.ReactNode
}

/** A text to copy for Claude. Where the browser does not allow it, the text is ready for a copy by hand. */
export function CopyLine({ text, action, isLong, children }: CopyLineProps) {
  const [isCopied, setIsCopied] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  async function copy() {
    await navigator.clipboard.writeText(text).then(() => setIsCopied(true), () => field.current?.select())
  }
  return (
    <div className="claude-line">
      <textarea ref={field} className={isLong ? 'is-long' : undefined} readOnly rows={isLong ? 3 : 2} aria-label="Texte à donner à Claude" value={text} onClick={(event) => event.currentTarget.select()} />
      <div className="claude-ways">
        <button type="button" className={`button${isCopied ? '' : ' is-main'}`} onClick={() => void copy()}>{isCopied ? 'Copié' : action}</button>
        {children}
      </div>
    </div>
  )
}
