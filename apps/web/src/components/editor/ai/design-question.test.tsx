// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { UIMessage } from 'ai'
import { DesignQuestion } from './design-question'
import { pendingDesignQuestions } from '@/lib/agent/design/pending-question'

afterEach(cleanup)
const question = { question: 'What should the deck feel like?', options: ['Colorful and bold', 'Quiet and editorial'] }

describe('design clarification', () => {
  it('waits for explicit submission and allows a free-text direction', () => {
    const answer = vi.fn()
    render(<DesignQuestion question={question} onAnswer={answer} />)
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByLabelText('Colorful and bold'))
    expect(answer).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Your design direction'), { target: { value: 'Light and playful, for students' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(answer).toHaveBeenCalledExactlyOnceWith('Light and playful, for students')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(answer).toHaveBeenCalledTimes(1)
  })

  it('restores unanswered questions from history and ignores partial or completed input', () => {
    const message = { id: 'm', role: 'assistant', parts: [{ type: 'tool-requestDesignInput', toolCallId: 'q1', state: 'input-available', input: question }] } as UIMessage
    expect(pendingDesignQuestions(JSON.parse(JSON.stringify([message])))).toEqual([{ ...question, toolCallId: 'q1' }])
    for (const state of ['input-streaming', 'output-available', 'output-error']) {
      expect(pendingDesignQuestions([{ ...message, parts: [{ ...message.parts[0], state }] } as UIMessage])).toEqual([])
    }
    expect(pendingDesignQuestions([message, { id: 'u', role: 'user', parts: [{ type: 'text', text: 'Cancel' }] }])).toEqual([])
  })
})
