// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  clearChatDraftCache,
  getChatDraftStorageKey,
  useChatDraft,
} from './use-chat-draft'

function DraftHarness({ projectId }: { projectId: string | null }) {
  const [draft, setDraft] = useChatDraft(projectId)
  return (
    <div>
      <textarea
        aria-label="Prompt draft"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <button type="button" onClick={() => setDraft('')}>
        Clear
      </button>
    </div>
  )
}

describe('useChatDraft', () => {
  beforeEach(() => {
    window.localStorage.clear()
    clearChatDraftCache()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    cleanup()
  })

  it('persists typed input synchronously and restores it after simulated reload', () => {
    const { unmount } = render(<DraftHarness projectId="proj-1" />)
    const textarea = screen.getByLabelText('Prompt draft') as HTMLTextAreaElement

    fireEvent.change(textarea, {
      target: { value: 'Build a Netflix architecture breakdown deck' },
    })

    const key = getChatDraftStorageKey('proj-1')
    expect(window.localStorage.getItem(key)).toBe(
      'Build a Netflix architecture breakdown deck',
    )

    unmount()
    clearChatDraftCache()

    render(<DraftHarness projectId="proj-1" />)
    expect((screen.getByLabelText('Prompt draft') as HTMLTextAreaElement).value).toBe(
      'Build a Netflix architecture breakdown deck',
    )
  })

  it('removes the storage key when the draft is cleared', () => {
    render(<DraftHarness projectId="proj-1" />)
    const key = getChatDraftStorageKey('proj-1')

    fireEvent.change(screen.getByLabelText('Prompt draft'), {
      target: { value: 'Temporary prompt' },
    })
    expect(window.localStorage.getItem(key)).toBe('Temporary prompt')

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect((screen.getByLabelText('Prompt draft') as HTMLTextAreaElement).value).toBe('')
    expect(window.localStorage.getItem(key)).toBeNull()
  })

  it('isolates drafts per projectId', () => {
    const { rerender } = render(<DraftHarness projectId="proj-a" />)
    fireEvent.change(screen.getByLabelText('Prompt draft'), {
      target: { value: 'Draft for A' },
    })

    rerender(<DraftHarness projectId="proj-b" />)
    expect((screen.getByLabelText('Prompt draft') as HTMLTextAreaElement).value).toBe('')

    fireEvent.change(screen.getByLabelText('Prompt draft'), {
      target: { value: 'Draft for B' },
    })

    rerender(<DraftHarness projectId="proj-a" />)
    expect((screen.getByLabelText('Prompt draft') as HTMLTextAreaElement).value).toBe(
      'Draft for A',
    )
    expect(window.localStorage.getItem(getChatDraftStorageKey('proj-a'))).toBe('Draft for A')
    expect(window.localStorage.getItem(getChatDraftStorageKey('proj-b'))).toBe('Draft for B')
  })

  it('syncs drafts across tabs via storage events', () => {
    render(<DraftHarness projectId="proj-1" />)
    const key = getChatDraftStorageKey('proj-1')

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key,
          newValue: 'Updated in another tab',
        }),
      )
    })

    expect((screen.getByLabelText('Prompt draft') as HTMLTextAreaElement).value).toBe(
      'Updated in another tab',
    )

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: null }))
    })

    expect((screen.getByLabelText('Prompt draft') as HTMLTextAreaElement).value).toBe('')
  })

  it('keeps working in memory if localStorage.setItem throws QuotaExceededError', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError')
    })

    render(<DraftHarness projectId="proj-quota" />)
    fireEvent.change(screen.getByLabelText('Prompt draft'), {
      target: { value: 'Draft without storage quota' },
    })

    expect((screen.getByLabelText('Prompt draft') as HTMLTextAreaElement).value).toBe(
      'Draft without storage quota',
    )
  })
})
