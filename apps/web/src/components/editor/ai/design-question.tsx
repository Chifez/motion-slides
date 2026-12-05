import { useState } from 'react'
import type { DesignQuestion as Question } from '@/lib/agent/design/brief'

interface Props {
  question: Question
  disabled?: boolean
  onAnswer: (answer: string) => void
}

export function DesignQuestion({ question, disabled, onAnswer }: Props) {
  const [answer, setAnswer] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const locked = disabled || submitted
  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!answer.trim() || locked) return
    setSubmitted(true)
    onAnswer(answer.trim())
  }
  return (
    <form onSubmit={submit} className="mt-4 rounded-xl border border-(--ms-border) bg-(--ms-bg-elevated) p-4">
      <fieldset disabled={locked}>
        <legend className="mb-3 text-sm font-medium text-(--ms-text-primary)">{question.question}</legend>
        <div className="flex flex-col gap-2">
          {question.options.map(option => (
            <label key={option} className="flex cursor-pointer items-center gap-2 rounded-lg border border-(--ms-border) px-3 py-2 text-sm text-(--ms-text-primary)">
              <input type="radio" name="design-answer" value={option} checked={answer === option} onChange={() => setAnswer(option)} className="accent-(--ms-accent)" />
              {option}
            </label>
          ))}
        </div>
        <label className="mt-3 block text-xs text-(--ms-text-secondary)">
          Or describe what you have in mind
          <input aria-label="Your design direction" value={question.options.includes(answer) ? '' : answer} onChange={event => setAnswer(event.target.value)} maxLength={1000}
            className="ms-focus-ring mt-2 w-full rounded-lg border border-(--ms-border) bg-(--ms-bg-surface) px-3 py-2 text-sm text-(--ms-text-primary)" />
        </label>
        <button type="submit" disabled={!answer.trim() || locked}
          className="ms-focus-ring mt-3 rounded-lg bg-(--ms-accent) px-3 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">
          Continue
        </button>
      </fieldset>
    </form>
  )
}
