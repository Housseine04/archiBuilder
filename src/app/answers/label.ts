/** What the core says of an answer in one sentence, in the parts that a screen sets out. */
export interface Said {
  /** The value, or the name of a choice. */
  head: string
  /** Where it comes from. Empty when there is nothing to say. */
  from: string
  /** The figure of a row that gives way. */
  instead: string
  /** What moves. */
  does: string
}

/** The first place of `mark` outside of guillemets, where sheets and levels have names of their own. */
function find(text: string, mark: string): number {
  let depth = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '«') depth++
    else if (text[i] === '»') depth--
    // « demandé à Claude : « … » » is one piece.
    else if (depth === 0 && text.startsWith(mark, i) && !text.startsWith('«', i + mark.length)) return i
  }
  return -1
}

function cut(text: string, mark: string): [string, string] {
  const at = find(text, mark)
  return at === -1 ? [text, ''] : [text.slice(0, at), text.slice(at + mark.length)]
}

/** "4,05 m, écrit sur la feuille « Plan » : le mur se déplace" is a value, where it comes from, and what it does. */
export function partsOf(label: string): Said {
  const [what, does] = cut(label.replace(/ \(impossible : .*\)$/, ''), ' : ')
  const [head, about] = cut(what, ', ')
  const instead = /(?:^|, )(avec \S+ m au lieu de \S+ m)$/.exec(about)
  return { head, from: instead ? about.slice(0, instead.index) : about, instead: instead?.[1] ?? '', does }
}
