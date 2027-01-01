import { typeset } from '../number'
import { Dialog } from '../parts/dialog'

interface HomeScreenProps {
  /** Projects that only this browser keeps. The app of the Home Screen would not have them. */
  left: number
  /** Saves a copy of each of them in a file. */
  onSave(): void
  onClose(): void
}

/** How to put the app on the Home Screen of an iPad, in the words of iPadOS. */
export function HomeScreen({ left, onSave, onClose }: HomeScreenProps) {
  return (
    <Dialog title="Installer l'app sur l'iPad" onClose={onClose}>
      <p>Safari peut effacer ce qu'un site garde après sept jours sans visite. Une app de l'écran d'accueil n'est pas concernée.</p>
      <ol className="home-steps">
        <li><HomePicture of="share" /><span>Dans Safari, touchez <b>Partager</b>.</span></li>
        <li><HomePicture of="more" /><span>Touchez <b>En voir plus</b>, puis <b>Sur l'écran d'accueil</b>.</span></li>
        <li><HomePicture of="switch" /><span>Laissez <b>Ouvrir comme app web</b> activé.</span></li>
        <li><HomePicture of="app" /><span>Touchez <b>Ajouter</b>, puis ouvrez archiBuilder depuis l'écran d'accueil.</span></li>
      </ol>
      {left > 0 && (
        <div className="incomplete">
          <p>{typeset(left === 1 ? "Un projet est gardé seulement dans Safari. L'app de l'écran d'accueil ne le verra pas : enregistrez une copie, puis ouvrez-la dans l'app." : `${left} projets sont gardés seulement dans Safari. L'app de l'écran d'accueil ne les verra pas : enregistrez les copies, puis ouvrez-les dans l'app.`)}</p>
          <button type="button" className="button" onClick={onSave}>{left === 1 ? 'Enregistrer une copie' : 'Enregistrer les copies'}</button>
        </div>
      )}
      <div className="dialog-buttons"><button type="button" className="button is-main" onClick={onClose}>Fermer</button></div>
    </Dialog>
  )
}

/** What to look for on the screen, in thin lines. */
const PICTURES = {
  share: 'M16 20V6.5M11 11l5-4.5 5 4.5M12 14H8.5v12h15V14H20',
  more: 'M7 9h18v14H7zM11 16h.1M16 16h.1M21 16h.1',
  switch: 'M11 10h10a6 6 0 0 1 0 12H11a6 6 0 0 1 0-12M21 12.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7',
  app: 'M11 6.5h10a4.5 4.5 0 0 1 4.5 4.5v10a4.5 4.5 0 0 1-4.5 4.5H11A4.5 4.5 0 0 1 6.5 21V11A4.5 4.5 0 0 1 11 6.5M20.5 14.5V11h-9v10H22M20.5 14.5h-6a6 6 0 0 0 6 6',
} as const

const HomePicture = ({ of }: { of: keyof typeof PICTURES }) => <svg viewBox="0 0 32 32" aria-hidden="true"><path d={PICTURES[of]} /></svg>
