import { describe, expect, it } from 'vitest'
import { prepareAgentMarkdown } from './agent-markdown'

describe('prepareAgentMarkdown', () => {
  it('converts literal <br> tags cleanly inside GFM table rows and regular prose without touching code blocks', () => {
    const input = [
      '| Slide | Details |',
      '| --- | --- |',
      '| 3 | • client → api<br>• api → store<br/><br/>• done |',
      '',
      'Line one<br>Line two',
      '',
      '```html',
      '<div>Keep <br> inside code</div>',
      '```',
    ].join('\n')

    const out = prepareAgentMarkdown(input, 4)

    expect(out).toContain('| 3 | • client → api • api → store • done |')
    expect(out).toContain('Line one  \nLine two')
    expect(out).toContain('<div>Keep <br> inside code</div>')
  })

  it('linkifies valid Slide N references while leaving code spans untouched', () => {
    const out = prepareAgentMarkdown('Inspect Slide 2 and `Slide 3` plus Slide 9.', 4)
    expect(out).toContain('[Slide 2](ms-slide:2)')
    expect(out).toContain('`Slide 3`')
    expect(out).toContain('Slide 9.')
    expect(out).not.toContain('ms-slide:9')
  })
})
