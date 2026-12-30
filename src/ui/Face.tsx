const FILES = import.meta.glob<string>('../assets/faces/*.webp', {
  eager: true,
  query: '?no-inline',
  import: 'default',
})

const BY_NAME = new Map(
  Object.entries(FILES).map(([path, url]) => [path.replace(/^.*\/|\.webp$/g, ''), url] as const),
)

/** The regulars at the cash tables keep their names and borrow a portrait. */
const STAND_IN: Record<string, string> = {
  chip: 'gus',
  chris: 'sam',
  darla: 'dee',
  holly: 'kit',
  scarlet: 'pia',
  sparky: 'max',
  connie: 'bea',
  lars: 'otto',
  nova: 'nadia',
}

/** The portrait for a bot's name, or undefined for people. */
export function portraitOf(name: string): string | undefined {
  const key = name.toLowerCase()
  return BY_NAME.get(STAND_IN[key] ?? key)
}

/** What stands in for a portrait: "You", a player's number, or initials. */
export function initialsOf(name: string): string {
  if (name === 'You') return name
  const numbered = /^Player (\d+)$/.exec(name)
  if (numbered) return numbered[1]
  const words = name.trim().split(/\s+/)
  const letters = words.length > 1 ? [...words[0]][0] + [...words[1]][0] : [...(words[0] ?? '')].slice(0, 1).join('')
  return letters.toUpperCase() || '?'
}

/**
 * A player's round picture, sized by `--face`. Always next to the name, so it
 * is hidden from screen readers. Bots have a portrait; people get initials.
 */
export function Face({ name, bot = true, me = false }: { name: string; bot?: boolean; me?: boolean }) {
  const url = bot ? portraitOf(name) : undefined
  return (
    <span
      className={`face${url ? '' : ' face-initials'}${me || name === 'You' ? ' face-me' : ''}`}
      style={url ? { backgroundImage: `url("${url}")` } : undefined}
      aria-hidden="true"
    >
      {url ? null : <span>{me ? 'You' : initialsOf(name)}</span>}
    </span>
  )
}
