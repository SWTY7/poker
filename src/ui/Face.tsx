import { useLook } from '../game/settings'
import { castIdOf, Portrait } from './Portrait'
import { personUrl } from './first/people'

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
 * is hidden from screen readers. Bots have a portrait, drawn in Quiet and
 * rendered in First Seat; people get initials.
 */
export function Face({ name, bot = true, me = false }: { name: string; bot?: boolean; me?: boolean }) {
  const first = useLook() === 'first-seat'
  const id = bot ? castIdOf(name) : undefined
  const url = first && id ? personUrl(id) : undefined
  return (
    <span
      className={`face${id ? (first ? ' face-photo' : '') : ' face-initials'}${me || name === 'You' ? ' face-me' : ''}`}
      style={url ? { backgroundImage: `url("${url}")` } : undefined}
      aria-hidden="true"
    >
      {!id ? <span>{me ? 'You' : initialsOf(name)}</span> : first ? null : <Portrait id={id} />}
    </span>
  )
}
