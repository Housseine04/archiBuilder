import { useEffect, useRef, useState } from 'react'
import { capital, metres } from '../../core/french'
import { emptyProject } from '../../core/empty'
import type { Id, Project } from '../../core/types'
import type { Online } from '../../online/online'
import { contentOf } from '../desk'
import { DOUBT, typeset, written } from '../number'
import type { Spot } from '../opening'
import { Choice } from '../parts/choice'
import { NumberField } from '../parts/number-field'
import { SelectField } from '../parts/select-field'
import { TextField } from '../parts/text-field'
import { isWaiting } from '../parts/waiting'
import { keptStyle } from '../plans/styles'
import { recall, remember } from '../remembered'
import type { Shelf } from '../shelf'
import { AreaField, keepEnter, LATER, NorthField, PlaceFields, SheetFields, type SettingsDraft } from './settings-fields'
import { choicesOf, emptyDraft, floorsOf, problemOf, started, storeysText, USES, type StartDraft } from './start'
import { troubleOf, troubleOfProject } from './trouble'

type Step = 'name' | 'storeys' | 'assemblies' | 'sheets' | 'site'

const STEPS: Array<{ id: Step; name: string }> = [
  { id: 'name', name: 'Projet' }, { id: 'storeys', name: 'Étages' }, { id: 'assemblies', name: 'Compositions' }, { id: 'sheets', name: 'Dessins' }, { id: 'site', name: 'Situation' },
]
/** Far above any building: it only stops slips of the finger. */
const MOST_STOREYS = 150

interface NewProjectProps {
  shelf: Shelf
  /** Null when nobody is signed in. */
  online: Online | null
  onClose(): void
  onDone(project: Project, where: Spot['where']): void
}

/** Starts a project from its name alone, or from as much as the architect wants to say now. */
export function NewProject({ shelf, online, onClose, onDone }: NewProjectProps) {
  const [empty] = useState<StartDraft>(() => emptyDraft(emptyProject('', '').settings))
  const [begun, setBegun] = useState(() => recall('start-1'))
  const [draft, setDraft] = useState<StartDraft>(begun?.draft ?? empty)
  const [earlier, setEarlier] = useState<Id | null>(begun?.earlier ?? null)
  const [step, setStep] = useState<Step>('name')
  const [refusal, setRefusal] = useState<string | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const [where, setWhere] = useState<Spot['where']>(online && !online.connection.state.get().isLost ? 'online' : 'here')
  const [projects, setProjects] = useState(() => [...shelf.state.get().all.values()]
    .filter((kept) => kept.example === null && kept.removed === null && !troubleOf(kept)).sort((a, b) => b.changed - a.changed).map((kept) => ({ id: kept.id, project: contentOf(kept) })))
  const source = projects.find(({ id }) => id === earlier)?.project ?? null

  useEffect(() => { body.current?.scrollTo(0, 0) }, [step])
  // Whoever leaves the form or reloads the page finds the answers again.
  useEffect(() => remember('start-1', draft === empty ? null : { draft, earlier }), [draft, earlier])
  // Those that are online can be taken as a model too, as far as this device has a copy of them.
  useEffect(() => {
    const cards = online?.state.get().cards.filter(({ removed }) => !removed).sort((a, b) => b.changed - a.changed) ?? []
    void Promise.all(cards.map(async ({ id }) => ({ id, project: await online!.picture(id) })))
      .then((found) => setProjects((here) => [...found.flatMap(({ id, project }) => (project && !troubleOfProject(project) ? [{ id, project }] : [])), ...here.filter((own) => !found.some(({ id }) => id === own.id))]))
  }, [online])

  function startAgain() {
    setBegun(null)
    setDraft(empty)
    setEarlier(null)
    setRefusal(null)
  }

  const change = (next: Partial<StartDraft>) => {
    setDraft((before) => ({ ...before, ...next }))
    setRefusal(null)
  }
  const settings = (next: Partial<SettingsDraft>) => change({ settings: { ...draft.settings, ...next } })
  function takeOver(id: Id | null) {
    const project = projects.find((one) => one.id === id)?.project
    setEarlier(id)
    if (project) settings(choicesOf(project))
  }

  const at = STEPS.findIndex(({ id }) => id === step)
  const following = STEPS[at + 1]
  const isNamed = draft.name.trim() !== ''
  const said = summaries(draft, source)

  function goTo(next: Step) {
    if (!isWaiting(body.current)) setStep(next)
  }

  function create() {
    if (isWaiting(body.current)) return
    const project = started(crypto.randomUUID(), draft, source, keptStyle(shelf.state.get().library)?.style)
    if (typeof project === 'string') return setRefusal(project)
    remember('start-1', null)
    onDone(project, where)
  }

  return (
    <form
      className="new-project" autoComplete="off" onKeyDown={step === 'name' ? undefined : keepEnter} onSubmit={(event) => {
        event.preventDefault()
        if (following) goTo(following.id)
        else if (isNamed) create()
      }}
    >
      <nav className="steps" aria-label="Étapes">
        <h1>Nouveau projet</h1>
        <ol>
          {STEPS.map(({ id, name }, i) => (
            <li key={id}>
              <button type="button" aria-current={id === step ? 'step' : undefined} onClick={() => goTo(id)}>
                <span className="step-number">{i + 1}</span><span className="step-name">{name}<small>{said[id] ?? (id === 'name' ? 'À nommer' : LATER)}</small></span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div className="step-body" ref={body}>
        <div className="step-page" key={step}>
          {step === 'name' && (
            <>
              <h2>Comment s'appelle le projet ?</h2>
              <input className="wide-input" type="text" autoFocus aria-label="Nom du projet" value={draft.name} onChange={(event) => change({ name: event.target.value })} />
              {begun && <p className="begun"><span>Vos réponses de la dernière fois sont encore là.</span><button type="button" className="link" onClick={startAgain}>Repartir de zéro</button></p>}
              {online && (
                <>
                  <h3>Où le garder</h3>
                  <Choice<Spot['where']> label="Où le garder" value={where} onChange={setWhere} options={[{ value: 'online', name: 'En ligne' }, { value: 'here', name: 'Sur cet appareil seulement' }]} />
                  <p className="note is-quiet">En ligne, il s'ouvre sur tous vos appareils.</p>
                </>
              )}
              {projects.length > 0 && (
                <>
                  <h3>D'après un autre projet</h3>
                  <SelectField label="Reprendre les réglages de" value={earlier} options={projects.map(({ id, project }) => ({ value: id, name: project.name }))} none={{ name: 'Aucun', onChoose: () => takeOver(null) }} onChange={takeOver} />
                  <p className="note is-quiet">Les choix de dessin, les compositions et les finitions.</p>
                </>
              )}
            </>
          )}
          {step === 'storeys' && <StoreysStep draft={draft} onChange={change} />}
          {step === 'assemblies' && <AssembliesStep draft={draft} onChange={change} source={source} />}
          {step === 'sheets' && (
            <>
              <h2>Comment dessiner et mesurer ?</h2>
              <SheetFields value={draft.settings} onChange={settings} />
              <AreaField value={draft.settings} onChange={settings} />
            </>
          )}
          {step === 'site' && (
            <>
              <h2>Où se trouve le projet ?</h2>
              <NorthField value={draft.settings} onChange={settings} />
              <PlaceFields value={draft.settings} onChange={settings} />
              <p className="note is-quiet">{typeset('Une adresse se cherche ensuite, dans « Alentours », avec les voisins et le relief.')}</p>
            </>
          )}
          {step !== 'name' && <p className="note is-quiet">Ce qui reste vide sera demandé plus tard.</p>}
          {refusal && <p className="refusal" role="alert">{typeset(refusal)}</p>}
        </div>
      </div>
      <footer>
        <button type="button" className="button" onClick={onClose}>Annuler</button>
        <span />
        {following && <button type="button" className="button" disabled={!isNamed} onClick={create}>Créer maintenant</button>}
        {following
          ? <button type="submit" className="button is-main" disabled={step === 'name' && !isNamed}>Continuer</button>
          : <button type="submit" className="button is-main" disabled={!isNamed}>Créer le projet</button>}
      </footer>
    </form>
  )
}

interface StepProps {
  draft: StartDraft
  onChange(change: Partial<StartDraft>): void
}

function StoreysStep({ draft, onChange }: StepProps) {
  const { above, below, heights, height, own } = draft
  const floors = floorsOf(draft).reverse()
  const count = (field: 'above' | 'below') => ({
    onClear: () => (onChange({ [field]: null }), null),
    onChange(value: number) {
      if (!Number.isInteger(value) || value < 0) return 'Il faut un nombre entier, zéro ou plus.'
      if (value > MOST_STOREYS) return `${MOST_STOREYS} étages au plus.`
      onChange({ [field]: value })
      return null
    },
  })
  const say = (order: number, what: { name?: string; height?: number | null }) => onChange({ own: { ...own, [order]: { ...own[order], ...what } } })
  return (
    <>
      <h2>Combien d'étages ?</h2>
      <NumberField label="Étages" note="RDC compris" value={above} unit="count" empty={LATER} {...count('above')} />
      <NumberField label="Sous-sols" value={below} unit="count" empty={LATER} {...count('below')} />
      <h3>Hauteurs, de sol à sol</h3>
      <Choice<StartDraft['heights']> label="Hauteurs des étages" value={heights} onChange={(next) => onChange({ heights: next })} options={[{ value: 'later', name: 'Plus tard' }, { value: 'one', name: 'La même partout' }, { value: 'each', name: 'Par étage' }]} />
      {heights === 'one' && <NumberField label="Hauteur de chaque étage" value={height} unit="m" doubtful={DOUBT.size} isPlain empty={LATER} onClear={() => (onChange({ height: null }), null)} onChange={(value) => problemOf('size', value) ?? (onChange({ height: value }), null)} />}
      {floors.length > 0 && (
        <ol className="floors" aria-label="Étages, du plus haut au plus bas">
          {floors.map(({ order, name, height: own }, i) => (
            <li key={order}>
              <TextField label={`Nom de l'étage ${floors.length - i}`} value={name} onChange={(text) => (text ? (say(order, { name: text }), null) : 'Il faut un nom.')} />
              {heights === 'each'
                ? <NumberField label={`Hauteur de ${name}`} value={own} unit="m" doubtful={DOUBT.size} isPlain empty={LATER} onClear={() => (say(order, { height: null }), null)} onChange={(value) => problemOf('size', value) ?? (say(order, { height: value }), null)} />
                : <span className="figure">{own === null ? LATER : metres(own)}</span>}
            </li>
          ))}
        </ol>
      )}
      {floors.length > 0 && heights !== 'later' && <p className="note is-quiet">La hauteur du dernier étage va jusqu'au-dessus de la toiture, ou jusqu'à l'égout d'un toit en pente.</p>}
    </>
  )
}

function AssembliesStep({ draft, onChange, source }: StepProps & { source: Project | null }) {
  const { thicknesses } = draft
  if (source) {
    const names = Object.values(source.assemblies).map(({ name }) => name)
    return (
      <>
        <h2>{typeset(`Compositions de « ${source.name} »`)}</h2>
        {names.length === 0 ? <p className="note">Ce projet n'a pas de composition.</p> : <ul className="rows is-plain">{names.map((name, i) => <li key={i}>{name}</li>)}</ul>}
        <p className="note is-quiet">Elles seront copiées avec leurs couches. Vous pourrez les changer ensuite.</p>
      </>
    )
  }
  return (
    <>
      <h2>Quelles épaisseurs, au total ?</h2>
      {USES.map(({ use, name }) => (
        <NumberField
          key={use} label={name} value={thicknesses[use]} unit="m" doubtful={DOUBT.thickness} isPlain empty={LATER}
          onClear={() => (onChange({ thicknesses: { ...thicknesses, [use]: null } }), null)}
          onChange={(value) => problemOf('thickness', value) ?? (onChange({ thicknesses: { ...thicknesses, [use]: value } }), null)}
        />
      ))}
      <p className="note is-quiet">Les couches pourront être détaillées ensuite.</p>
    </>
  )
}

/** What was said at each step, in a few words. A step without any answer is absent. */
function summaries(draft: StartDraft, source: Project | null): Partial<Record<Step, string>> {
  const { settings, thicknesses } = draft
  const floors = floorsOf(draft)
  const known = Object.values(thicknesses).filter((one) => one !== null).length
  const drawing = [settings.sheetFormat, settings.scales.plan && `1:${settings.scales.plan}`, settings.planCut && `coupe à ${metres(settings.planCut)}`, settings.block.author].filter(Boolean)
  const site = [settings.north !== null && `nord à ${written(settings.north, 'deg')}°`, settings.place.latitude && (settings.place.name || 'lieu donné')].filter(Boolean)
  const others = [settings.areaRule, ...Object.values(settings.scales), ...Object.values(settings.block)].some(Boolean)
  const heights = floors.filter(({ height }) => height !== null).length
  return {
    ...(draft.name.trim() && { name: draft.name.trim() }),
    ...(floors.length > 0 && { storeys: `${storeysText(floors)}${heights === floors.length ? '' : heights > 0 ? ', hauteurs en partie' : ', hauteurs plus tard'}` }),
    ...(source ? { assemblies: `De « ${source.name} »` } : known > 0 && { assemblies: known === USES.length ? 'Toutes données' : `${known} sur ${USES.length}` }),
    ...((drawing.length > 0 || others) && { sheets: drawing.join(', ') || 'En partie' }),
    ...(site.length > 0 && { site: capital(site.join(', ')) }),
  }
}
