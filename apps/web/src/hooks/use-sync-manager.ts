import { useEffect } from 'react'
import { useEditorStore } from '@/store/editor-store'

/**
 * useSyncManager — Cross-device Synchronization Manager.
 *
 * Keeps desktop and mobile browsers in sync by triggering `syncProjects()`:
 * 1. On tab hide / `pagehide` / `beforeunload` when local unsynced edits exist
 *    (critical on iOS Safari & mobile Chrome where `beforeunload` rarely fires)
 * 2. On tab foreground (`visibilitychange` -> `visible`) and network reconnect (`online`)
 *    so changes made on another device appear immediately without a full reload
 * 3. On manual save or dashboard navigation
 */
export function useSyncManager() {
  useEffect(() => {
    if (typeof window === 'undefined') return

    let lastForegroundSync = 0

    const flushUnsynced = () => {
      const state = useEditorStore.getState()
      if (!state.user || state.reviewingSuggestionId || state.isSyncing) return
      if (state.projects.some((p) => !p.synced)) {
        void state.syncProjects()
      }
    }

    const pullLatest = () => {
      const state = useEditorStore.getState()
      if (!state.user || state.reviewingSuggestionId || state.isSyncing) return
      const now = Date.now()
      // Throttle rapid focus/visibility bounces to at most once every 5s
      if (now - lastForegroundSync < 5000) return
      lastForegroundSync = now
      void state.syncProjects()
    }

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const state = useEditorStore.getState()
      if (!state.user || state.reviewingSuggestionId) return

      const hasUnsynced = state.projects.some((p) => !p.synced)
      if (hasUnsynced) {
        void state.syncProjects()
        e.preventDefault()
        e.returnValue = ''
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushUnsynced()
      } else if (document.visibilityState === 'visible') {
        pullLatest()
      }
    }

    const handlePageHide = () => {
      flushUnsynced()
    }

    const handleOnline = () => {
      pullLatest()
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    window.addEventListener('pagehide', handlePageHide)
    window.addEventListener('online', handleOnline)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      window.removeEventListener('pagehide', handlePageHide)
      window.removeEventListener('online', handleOnline)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])
}
