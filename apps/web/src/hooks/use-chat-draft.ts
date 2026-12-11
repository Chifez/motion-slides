import { useSyncExternalStore } from 'react'
import { getStorageItem, removeStorageItem, setStorageItem } from '@/lib/safe-storage'

const DRAFT_KEY_PREFIX = 'ms:copilot-draft:'

const draftCache = new Map<string, string>()
const listeners = new Set<() => void>()

export function getChatDraftStorageKey(projectId: string | null): string {
  return `${DRAFT_KEY_PREFIX}${projectId ?? 'default'}`
}

function readDraft(key: string): string {
  if (draftCache.has(key)) {
    return draftCache.get(key) ?? ''
  }
  const persisted = getStorageItem(key) ?? ''
  if (typeof window !== 'undefined') {
    draftCache.set(key, persisted)
  }
  return persisted
}

function writeDraft(key: string, value: string): void {
  draftCache.set(key, value)
  if (value.length > 0) {
    setStorageItem(key, value)
  } else {
    removeStorageItem(key)
  }
  for (const listener of listeners) {
    listener()
  }
}

function handleStorageEvent(event: StorageEvent): void {
  if (event.key === null) {
    draftCache.clear()
  } else if (event.key.startsWith(DRAFT_KEY_PREFIX)) {
    draftCache.set(event.key, event.newValue ?? '')
  } else {
    return
  }
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  const isFirstSubscriber = listeners.size === 0
  listeners.add(listener)
  if (isFirstSubscriber && typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorageEvent)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorageEvent)
    }
  }
}

/** Clears the in-memory draft cache (used in tests simulating a full reload). */
export function clearChatDraftCache(): void {
  draftCache.clear()
}

/** Persists the Copilot composer draft per project across reloads and panel toggles. */
export function useChatDraft(projectId: string | null): [string, (value: string) => void] {
  const storageKey = getChatDraftStorageKey(projectId)
  const draft = useSyncExternalStore(
    subscribe,
    () => readDraft(storageKey),
    () => '',
  )
  const setDraft = (value: string) => {
    writeDraft(storageKey, value)
  }
  return [draft, setDraft]
}
