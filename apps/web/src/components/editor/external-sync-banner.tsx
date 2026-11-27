import { CloudDownload, GitPullRequest, X } from 'lucide-react'
import { useExternalAgentSync } from '@/hooks/use-external-agent-sync'
import { useEditorStore } from '@/store/editor-store'

export function ExternalSyncBanner({ projectId }: { projectId: string }) {
  const shareKey = useEditorStore(state => state.projects.find(project => project.id === projectId)?.shareKey)
  const sync = useExternalAgentSync({ projectId, shareKey })

  if (!sync.hasRemoteUpdate && sync.pendingSuggestionsCount === 0 && !sync.pullError) return null

  return (
    <div className="z-50 flex min-h-10 items-center justify-between gap-3 border-b border-blue-400/25 bg-blue-500/10 px-4 py-2 text-xs text-blue-100">
      <div className="flex flex-wrap items-center gap-2">
        {sync.hasRemoteUpdate ? <CloudDownload size={15} className="text-blue-300" /> : <GitPullRequest size={15} className="text-violet-300" />}
        {sync.hasRemoteUpdate && sync.remoteHead ? (
          <span>
            {sync.hasLocalConflict
              ? `External update (rev #${sync.remoteHead.revision}) conflicts with local unsaved edits.`
              : `Updated to rev #${sync.remoteHead.revision} by ${sync.remoteHead.latestCommitAuthor ?? 'External Agent'}.`}
          </span>
        ) : null}
        {sync.pendingSuggestionsCount > 0 ? (
          <span className="flex items-center gap-2">
            <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-violet-200">
              {sync.pendingSuggestionsCount} pending {sync.pendingSuggestionsCount === 1 ? 'suggestion' : 'suggestions'}
            </span>
            <span className="text-violet-200/80">Use Requests in toolbar to review</span>
          </span>
        ) : null}
        {sync.pullError ? <span className="text-red-300">{sync.pullError}</span> : null}
      </div>
      <div className="flex items-center gap-2">
        {sync.hasRemoteUpdate ? (
          <button
            type="button"
            onClick={() => { void sync.syncNow() }}
            disabled={sync.isPulling}
            className="cursor-pointer rounded-md border border-blue-300/30 bg-blue-500/20 px-2.5 py-1 font-medium text-blue-50 hover:bg-blue-500/30 disabled:opacity-50"
          >
            {sync.isPulling ? 'Syncing…' : sync.hasLocalConflict ? 'Accept Remote (Snapshot Saved)' : 'Sync Now'}
          </button>
        ) : null}
        {sync.hasRemoteUpdate ? (
          <button type="button" onClick={sync.dismissBanner} aria-label="Dismiss external update" className="cursor-pointer rounded p-1 text-blue-200 hover:bg-white/10">
            <X size={14} />
          </button>
        ) : null}
      </div>
    </div>
  )
}
