/** Small line drawings of what the architect will see in Claude: where to touch, never a copy of its screens. */

const LINE = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.2 } as const

function Scene({ children, label }: { children: React.ReactNode; label: string }) {
  return <svg className="claude-scene" viewBox="0 0 220 132" role="img" aria-label={label}>{children}</svg>
}

/** Lines that stand for a text. */
const Words = ({ x, y, lengths }: { x: number; y: number; lengths: number[] }) => (
  <path className="is-quiet" d={lengths.map((length, i) => `M${x} ${y + i * 9}h${length}`).join('')} {...LINE} />
)

const Window = () => <rect x="30.5" y="10.5" width="159" height="111" {...LINE} />
const Main = ({ x, y, text }: { x: number; y: number; text: string }) => (
  <g className="is-main"><rect x={x} y={y} width="62" height="20" /><text x={x + 31} y={y + 13.5}>{text}</text></g>
)

export const AddScene = () => (
  <Scene label="Une fenêtre de Claude avec le nom archiBuilder, son adresse et le bouton Ajouter">
    <Window />
    <rect x="44.5" y="30.5" width="131" height="18" {...LINE} /><text x="52" y="43">archiBuilder</text>
    <rect x="44.5" y="56.5" width="131" height="18" {...LINE} /><Words x={52} y={66} lengths={[92]} />
    <Main x={113} y={90} text="Ajouter" />
  </Scene>
)

export const AllowScene = () => (
  <Scene label="archiBuilder demande si Claude peut entrer, avec les boutons Refuser et Autoriser">
    <Window />
    <circle cx="88" cy="42" r="12" {...LINE} /><path d="M82 48V37l6-4 6 4v11z" {...LINE} />
    <path className="is-accent" d="M104 42h12m-4-4 4 4-4 4" {...LINE} />
    <circle cx="132" cy="42" r="12" {...LINE} /><path d="M132 35v14m-7-7h14m-12-5 10 10m0-10-10 10" {...LINE} />
    <Words x={66} y={68} lengths={[88, 64]} />
    <rect x="44.5" y="90.5" width="62" height="19" {...LINE} /><text className="is-centred" x="75.5" y="103.5">Refuser</text>
    <Main x={113} y={90} text="Autoriser" />
  </Scene>
)

export const ToolsScene = () => (
  <Scene label="Les quatre outils d'archiBuilder, chacun réglé sur Toujours autoriser">
    <Window />
    {[0, 1, 2, 3].map((i) => (
      <g key={i}>
        <Words x={44} y={32 + i * 24} lengths={[[70, 58, 76, 66][i]!]} />
        <path className="is-accent" d={`m150 ${32 + i * 24} 5 5 10-11`} {...LINE} strokeWidth={2} />
        {i < 3 && <path className="is-rule" d={`M44 ${44 + i * 24}h132`} {...LINE} />}
      </g>
    ))}
  </Scene>
)

export const PasteScene = () => (
  <Scene label="Une conversation de Claude où la ligne est collée, puis envoyée">
    <Window />
    <Words x={60} y={34} lengths={[100]} />
    <rect x="44.5" y="76.5" width="131" height="32" {...LINE} />
    <path className="is-accent" d="M52 88h98M52 97h60" {...LINE} strokeWidth={2} />
    <g className="is-main"><rect x="156" y="88" width="15" height="15" /><path className="is-arrow" d="M163.500 100v-8m-3.500 3.500 3.500-3.500 3.500 3.500" {...LINE} /></g>
  </Scene>
)
