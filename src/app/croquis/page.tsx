import { useState } from 'react'
import { useDesk, useWorkshop } from '../context'
import { SettingsDialog } from '../projects/settings-form'
import { Croquis } from './croquis'
import { useNeighbours } from './neighbours'

/** The croquis of the open project, drawn in the worker beside the technical drawings. */
export function CroquisPage() {
  const { desk } = useWorkshop()
  const project = useDesk((state) => state.project)
  const neighbours = useNeighbours()
  const [isSetting, setIsSetting] = useState(false)
  return (
    <>
      <Croquis
        project={project} neighbours={neighbours} run={desk.run} onSettings={() => setIsSetting(true)}
        sheet={(id) => desk.ask('croquis', { id, neighbours })}
        pdf={async (ids) => (await desk.ask('pdf', { drawings: [], pictures: [], croquis: { ids, neighbours } })).pdf}
      />
      {isSetting && <SettingsDialog onClose={() => setIsSetting(false)} />}
    </>
  )
}
