/** What a player's circle says: "You", a player's number, or initials. */
export function initialsOf(name: string): string {
  if (name === 'You') return name
  const numbered = /^Player (\d+)$/.exec(name)
  if (numbered) return numbered[1]
  const words = name.trim().split(/\s+/)
  const letters = words.length > 1 ? [...words[0]][0] + [...words[1]][0] : [...(words[0] ?? '')].slice(0, 1).join('')
  return letters.toUpperCase() || '?'
}

/**
 * A player's circle with their letter, sized by `--face`. Always next to the
 * name, so it is hidden from screen readers.
 */
export function Face({ name, me = false }: { name: string; me?: boolean }) {
  const text = me ? 'You' : initialsOf(name)
  const size = [...text].length === 1 ? ' face-letter' : ''
  return (
    <span className={`face${size}${me || name === 'You' ? ' face-me' : ''}`} aria-hidden="true">
      <span>{text}</span>
    </span>
  )
}
