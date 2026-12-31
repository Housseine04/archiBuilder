import { useId, useLayoutEffect, useRef } from 'react'

interface DialogProps {
  title: string
  children: React.ReactNode
  /** Without it, the dialog cannot be left by the keyboard. */
  onClose?: (() => void) | undefined
}

/** Something that waits for an answer before the rest goes on. */
export function Dialog({ title, children, onClose }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const name = useId()
  // Closed while it is still in the page, it gives the keyboard back to the button that opened it.
  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return (
    <dialog
      ref={dialog} className="dialog" aria-labelledby={name}
      onCancel={(event) => {
        event.preventDefault()
        onClose?.()
      }}
    >
      <h2 id={name}>{title}</h2>
      {children}
    </dialog>
  )
}
