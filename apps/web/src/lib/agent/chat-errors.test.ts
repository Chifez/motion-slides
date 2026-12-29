import { describe, expect, it } from 'vitest'
import { formatToolStepError, formatUserFacingChatError } from './chat-errors'

describe('formatUserFacingChatError', () => {
  it('hides raw Cloudflare HTML 503 / Worker 1102 pages', () => {
    const html = '<!DOCTYPE html><html><head><title>Worker exceeded resource limits | motionslides.app | Cloudflare</title></head><body>Ray ID: a71965ca0b960b52</body></html>'
    const msg = formatUserFacingChatError(new Error(html))
    expect(msg).toBe('The assistant is temporarily busy. Please try again in a moment.')
    expect(msg.toLowerCase()).not.toContain('cloudflare')
    expect(msg.toLowerCase()).not.toContain('doctype')
    expect(msg.toLowerCase()).not.toContain('worker')
  })

  it('maps 413 / oversized document errors to a clear message', () => {
    const msg = formatUserFacingChatError('Request exceeded groq token limit (413 Request too large)')
    expect(msg).toContain('too large')
    expect(msg.toLowerCase()).not.toContain('groq')
    expect(msg).not.toContain('413')
  })

  it('maps Groq tool_use_failed without exposing provider or internal code', () => {
    const msg = formatUserFacingChatError('groq failed to format a tool call (tool_use_failed).')
    expect(msg).toContain('trouble structuring')
    expect(msg.toLowerCase()).not.toContain('groq')
    expect(msg.toLowerCase()).not.toContain('tool_use_failed')
  })

  it('unwraps JSON error envelopes and sanitizes API key errors', () => {
    const msg = formatUserFacingChatError('{"error":"OpenAI models require an API key. Please configure OPENAI_API_KEY."}')
    expect(msg).toBe("Your API key couldn't be verified. Check your key in Settings or switch to Auto.")
    expect(msg).not.toContain('OPENAI_API_KEY')
  })

  it('masks billing / insufficient_quota errors cleanly', () => {
    const msg = formatUserFacingChatError('The openai API key has no credits remaining (insufficient_quota).')
    expect(msg).toBe("This model isn't available right now. Switch to Auto or check your API key in Settings.")
    expect(msg.toLowerCase()).not.toContain('openai')
    expect(msg.toLowerCase()).not.toContain('insufficient_quota')
  })

  it('masks raw Zod paths, stack traces, and arbitrary long errors', () => {
    expect(formatUserFacingChatError('slides.0.items.0.heading: Invalid input at Object.parse (index.js:42:10)')).toBe(
      'Something went wrong while processing your request. Please try again.',
    )
    expect(formatUserFacingChatError('ECONNREFUSED 127.0.0.1:5432 postgres')).toBe(
      'Something went wrong while processing your request. Please try again.',
    )
  })
})

describe('formatToolStepError', () => {
  it('hides raw Zod field paths in tool step UI', () => {
    const msg = formatToolStepError('slides.0.items.0.heading: Invalid input; slides.1.items.0.heading: Invalid input')
    expect(msg).toBe('Could not format the slide structure cleanly.')
    expect(msg).not.toContain('slides.0')
  })

  it('translates layout text budget errors cleanly', () => {
    const msg = formatToolStepError('Slide "Core Capabilities": subtitle exceeds its text budget. Shorten the copy or split the slide.')
    expect(msg).toBe('Text was slightly too long for the slide layout.')
  })

  it('translates multi-artifact errors cleanly', () => {
    const msg = formatToolStepError('Slide "Getting Started": keep one native artifact per slide for legibility.')
    expect(msg).toBe('Too many visual blocks for one slide.')
  })
})
