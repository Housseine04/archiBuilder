import { useRef, useState } from 'react'

interface SendAddressProps {
  address: string
  /** What the other person sees first when it is shared. */
  title: string
}

/** An address shown once, with the ways to send it. */
export function SendAddress({ address, title }: SendAddressProps) {
  const [isCopied, setIsCopied] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const canShare = navigator.canShare?.({ url: address }) === true

  /** Where the browser does not allow it, the address is ready for a copy by hand. */
  async function copy() {
    await navigator.clipboard.writeText(address).then(() => setIsCopied(true), () => field.current?.select())
  }

  return (
    <div className="send-address">
      <input ref={field} type="text" readOnly aria-label="Adresse à envoyer" value={address} onClick={(event) => event.currentTarget.select()} />
      <div className="button-pair">
        {/* Closing the list of the apps is not an error. */}
        {canShare && <button type="button" className="button is-main" onClick={() => void navigator.share({ title, url: address }).catch(() => undefined)}>Envoyer</button>}
        <button type="button" className={`button${canShare ? '' : ' is-main'}`} onClick={() => void copy()}>{isCopied ? 'Copiée' : "Copier l'adresse"}</button>
      </div>
    </div>
  )
}
