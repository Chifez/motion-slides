import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { usePermissions } from '@/context/permission-context'
import { getProjectSyncHeadAction, getRemoteProjectAction } from '@/lib/actions/project'
import { useEditorStore } from '@/store/editor-store'

export interface RemoteProjectHead {
  revision: number
  updatedAt: number
  headCommitId: string | null
  pendingSuggestionsCount: number
  latestCommitAuthor?: string
  latestCommitMessage?: string
}

export function useExternalAgentSync({ projectId, shareKey }: { projectId: string; shareKey?: string }) {
  const queryClient = useQueryClient()
  const { mode } = usePermissions()
  const userId = useEditorStore(state => state.user?.id)
  const hasLocalProject = useEditorStore(state => state.projects.some(project => project.id === projectId))
  const localRevision = useEditorStore(state => state.projects.find(project => project.id === projectId)?.revision ?? 1)
  const localSynced = useEditorStore(state => state.projects.find(project => project.id === projectId)?.synced)
  const isReviewingSuggestion = useEditorStore(state => Boolean(state.reviewingSuggestionId))
  const [dismissedRevision, setDismissedRevision] = useState<number | null>(null)
  const [isPulling, setIsPulling] = useState(false)
  const [pullError, setPullError] = useState<string | null>(null)
  const prevSuggestionsRef = useRef<number | null>(null)

  const { data: remoteHead = null } = useQuery<RemoteProjectHead>({
    queryKey: ['project-sync-head', projectId, shareKey ?? null],
    queryFn: async () => {
      const head = await getProjectSyncHeadAction({ data: { projectId, shareKey } })
      const prevCount = prevSuggestionsRef.current
      if (prevCount !== head.pendingSuggestionsCount && (prevCount !== null || head.pendingSuggestionsCount > 0)) {
        void queryClient.invalidateQueries({ queryKey: ['suggestions', projectId] })
      }
      prevSuggestionsRef.current = head.pendingSuggestionsCount
      return head
    },
    enabled: mode === 'edit' && Boolean(userId) && hasLocalProject,
    // Poll conservatively (60s) to avoid hammering Cloudflare Workers & Postgres when idle;
    // window focus still checks immediately when returning from an external MCP client.
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  })

  const hasNewerRevision = !!remoteHead && remoteHead.revision > localRevision
  const hasRemoteUpdate = hasNewerRevision && dismissedRevision !== remoteHead?.revision
  const hasLocalConflict = hasRemoteUpdate && localSynced === false && !isReviewingSuggestion

  const syncNow = async () => {
    setIsPulling(true)
    setPullError(null)
    try {
      const remote = await getRemoteProjectAction({ data: { projectId, shareKey } })
      if (!remote) throw new Error('Remote project no longer exists.')
      const store = useEditorStore.getState()
      store.pushSnapshot()
      store.updateProject(projectId, {
        name: remote.name,
        description: remote.description,
        slides: remote.slides,
        transitions: remote.transitions,
        prototypeLayout: remote.prototypeLayout,
        playbackSettings: remote.playbackSettings,
        captions: remote.captions,
        revision: remote.revision ?? remoteHead?.revision ?? localRevision,
        headCommitId: remote.headCommitId ?? undefined,
        updatedAt: remote.updatedAt,
        synced: true,
      })
      const maxSlideIndex = Math.max(0, remote.slides.length - 1)
      if (store.activeSlideIndex > maxSlideIndex) {
        store.setActiveSlide(maxSlideIndex)
      }
      store.clearSyncError()
      setDismissedRevision(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['suggestions', projectId] }),
        queryClient.invalidateQueries({ queryKey: ['project-sync-head', projectId] }),
      ])
    } catch (error) {
      setPullError(error instanceof Error ? error.message : 'Failed to pull external project updates.')
    } finally {
      setIsPulling(false)
    }
  }

  return {
    remoteHead,
    pendingSuggestionsCount: remoteHead?.pendingSuggestionsCount ?? 0,
    hasRemoteUpdate,
    hasLocalConflict,
    isPulling,
    pullError,
    syncNow,
    dismissBanner: () => setDismissedRevision(remoteHead?.revision ?? null),
  }
}
