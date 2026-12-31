import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Face, initialsOf } from '../../src/ui/Face'

describe('Face', () => {
  it('is a letter for a bot, never a picture', () => {
    const html = renderToString(<Face name="Mona" />)
    expect(html).toContain('<span>M</span>')
    expect(html).not.toMatch(/background|url\(|<img/)
  })

  it('says You for you, and keeps numbers and two-word names apart', () => {
    expect(renderToString(<Face name="Sam" me />)).toContain('<span>You</span>')
    expect(initialsOf('Player 3')).toBe('3')
    expect(initialsOf('ana maria')).toBe('AM')
    expect(initialsOf(' ')).toBe('?')
  })
})
