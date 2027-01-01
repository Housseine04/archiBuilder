import { deliver } from '../export/deliver'
import { typeset } from '../number'

/** The recovery codes, on the only occasion when they can be read. */
export function RecoveryCodes({ codes, onDone }: { codes: readonly string[]; onDone(): void }) {
  const save = () => deliver([new File([`Codes de secours d'archiBuilder\nChaque code ne sert qu'une fois.\n\n${codes.join('\n')}\n`], 'archiBuilder - Codes de secours.txt', { type: 'text/plain' })])
  return (
    <section className="codes">
      <p>{typeset("Si vous perdez vos appareils, un de ces codes ouvre votre compte archiBuilder. Chacun ne sert qu'une fois. Ils ne seront plus montrés : imprimez-les ou enregistrez-les hors de cet appareil.")}</p>
      <ol>{codes.map((code) => <li key={code}>{code}</li>)}</ol>
      <div className="button-pair codes-actions">
        <button type="button" className="button" onClick={() => window.print()}>Imprimer</button>
        <button type="button" className="button" onClick={() => void save()}>Enregistrer</button>
      </div>
      <button type="button" className="button is-main codes-actions" onClick={onDone}>Je les ai gardés</button>
    </section>
  )
}
