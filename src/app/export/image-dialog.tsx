import { useState } from 'react'
import { useDesk, useStage, useWorkshop } from '../context'
import { Dialog } from '../parts/dialog'
import { Switch } from '../parts/switch'
import { credited } from './credit'
import { fileOf } from './deliver'
import { useExport } from './working'

/** An image of the 3D view as it is on the screen. */
export function ImageDialog({ onClose }: { onClose(): void }) {
  const { desk, stage } = useWorkshop()
  const name = useDesk((state) => state.project.name)
  const isReady = useStage((state) => state.picture === 'shown')
  const [screen] = useState(() => {
    const { width, height } = stage.size()
    return { name: 'Écran', width: Math.round(width * devicePixelRatio), height: Math.round(height * devicePixelRatio) }
  })
  const sizes = [screen, { name: '4K', width: 3840, height: 2160 }, { name: 'A3 à 300 ppp', width: 4961, height: 3508 }, { name: '8K', width: 7680, height: 4320 }]
  const [size, setSize] = useState(screen)
  const [isSoft, setIsSoft] = useState(false)
  const { run, view } = useExport(onClose)

  async function make() {
    await run("Calcul de l'image", async ({ progress, signal }) => {
      const image = await stage.image({ width: size.width, height: size.height, soft: isSoft, progress, signal })
      return { files: [fileOf(name, 'Vue 3D', 'png', await credited(image, desk.state.get().project))] }
    })
  }

  return view ?? (
    <Dialog title="Image de la vue 3D" onClose={onClose}>
      <ul className="rows">
        {sizes.map((one) => (
          <li key={one.name}>
            <button type="button" aria-pressed={one.name === size.name} onClick={() => setSize(one)}>{one.name}<span className="figure">{one.width} × {one.height}</span></button>
          </li>
        ))}
      </ul>
      <Switch label="Haute qualité : lumière douce, plus long" isOn={isSoft} onChange={setIsSoft} />
      <div className="dialog-buttons">
        <button type="button" className="button" onClick={onClose}>Fermer</button>
        <button type="button" className="button is-main" disabled={!isReady} onClick={() => void make()}>Exporter</button>
      </div>
    </Dialog>
  )
}
