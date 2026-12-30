import { useState } from 'react'
import { useEditorStore } from '@/store/editor-store'
import { motion, AnimatePresence } from 'framer-motion'
import { CloudCheck, CloudDownload, RefreshCw, Upload, X } from 'lucide-react'
import { useLocation } from '@tanstack/react-router'
import { useIsMobile } from '@/hooks/use-media-query'
import { useOnlineStatus } from '@/hooks/use-online-status'

/**
 * SyncFooter — Minimalist status bar for background synchronization.
 * Uses MS design system tokens for theme flexibility.
 */
export function SyncFooter() {
  const isSyncing = useEditorStore((s) => s.isSyncing)
  const syncError = useEditorStore((s) => s.syncError)
  const syncConflicts = useEditorStore((s) => s.syncConflicts)
  const syncProjects = useEditorStore((s) => s.syncProjects)
  const resolveSyncConflict = useEditorStore((s) => s.resolveSyncConflict)
  const user = useEditorStore((s) => s.user)
  const isChatOpen = useEditorStore((s) => s.isChatOpen)
  const chatPanelWidth = useEditorStore((s) => s.chatPanelWidth)
  const isMobile = useIsMobile()
  const isOnline = useOnlineStatus()
  const location = useLocation()
  const [showConflictPanel, setShowConflictPanel] = useState(false)

  const isProject = location.pathname.startsWith('/p')

  if (!user || location.pathname === '/' || location.pathname.startsWith('/embed')) return null

  const hasConflicts = syncConflicts.length > 0
  // The Copilot docks to the right edge on desktop; keep status clear of its composer.
  const isChatDocked = isProject && isChatOpen && !isMobile

  return (
    <div
      style={isChatDocked ? { right: chatPanelWidth + 16 } : undefined}
      className={`fixed bottom-4 ${isChatDocked ? '' : isProject ? 'right-[4.5rem]' : 'right-4'} z-[999] pointer-events-none flex flex-col items-end gap-2`}
    >
      <AnimatePresence>
        {showConflictPanel && hasConflicts && (
          <motion.div
            key="conflict-popover"
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            className="pointer-events-auto w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-(--ms-border-strong) bg-(--ms-bg-elevated) p-3 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-(--ms-text-primary)">
                  {syncConflicts.length === 1 ? 'Sync conflict' : `${syncConflicts.length} sync conflicts`}
                </p>
                <p className="mt-0.5 text-[11px] leading-4 text-(--ms-text-muted)">
                  A newer revision exists on the server. Choose which version to keep:
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowConflictPanel(false)}
                aria-label="Close sync conflict panel"
                className="cursor-pointer rounded p-1 text-(--ms-text-muted) hover:bg-(--ms-bg-surface) hover:text-(--ms-text-primary)"
              >
                <X size={13} />
              </button>
            </div>

            <div className="mt-2.5 space-y-2">
              {syncConflicts.map((conflict) => (
                <div
                  key={conflict.id}
                  className="rounded-lg border border-(--ms-border) bg-(--ms-bg-surface)/70 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-(--ms-text-primary)" title={conflict.name}>
                      {conflict.name}
                    </span>
                    <span className="shrink-0 text-[10px] text-(--ms-text-muted) tabular-nums">
                      rev #{conflict.serverRevision}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => void resolveSyncConflict(conflict.id, 'accept-remote')}
                      className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border border-blue-400/30 bg-blue-500/15 px-2 py-1 text-[11px] font-medium text-blue-300 transition-colors hover:bg-blue-500/25 disabled:opacity-50"
                    >
                      <CloudDownload size={11} />
                      Use server
                    </button>
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => void resolveSyncConflict(conflict.id, 'keep-local')}
                      className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border border-(--ms-border-strong) bg-(--ms-bg-elevated) px-2 py-1 text-[11px] font-medium text-(--ms-text-secondary) transition-colors hover:text-(--ms-text-primary) disabled:opacity-50"
                    >
                      <Upload size={11} />
                      Keep mine
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait">
        {isSyncing ? (
          <motion.div
            key="syncing"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="flex items-center gap-2 text-[10px] text-blue-500 font-medium bg-(--ms-bg-surface) border border-(--ms-border) rounded-full px-3 py-1.5 shadow-lg"
          >
            <RefreshCw size={10} className="animate-spin" />
            <span>Syncing database...</span>
          </motion.div>
        ) : hasConflicts ? (
          <motion.button
            type="button"
            key="conflict"
            onClick={() => setShowConflictPanel((open) => !open)}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            title={`${syncError ?? 'Sync conflict'} — click to resolve`}
            className="pointer-events-auto flex items-center gap-2 text-[10px] text-amber-400 font-semibold bg-(--ms-bg-surface) border border-amber-500/40 rounded-full px-3 py-1.5 shadow-lg cursor-pointer hover:border-amber-400/70 transition-colors"
          >
            <div className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
            <span>
              {syncConflicts.length === 1 ? '1 sync conflict · Resolve' : `${syncConflicts.length} sync conflicts · Resolve`}
            </span>
          </motion.button>
        ) : syncError ? (
          <motion.button
            type="button"
            key="error"
            onClick={() => void syncProjects()}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            title={`${syncError} — click to retry`}
            className="pointer-events-auto flex items-center gap-2 text-[10px] text-red-400 font-semibold bg-(--ms-bg-surface) border border-(--ms-border) rounded-full px-3 py-1.5 shadow-lg cursor-pointer hover:border-red-400/50 transition-colors"
          >
            <div className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
            <span>
              {syncError.includes('schema is out of date')
                ? 'Database update required'
                : isOnline ? 'Sync failed · Tap to retry' : 'Sync failed (Offline)'}
            </span>
          </motion.button>
        ) : (
          <motion.div
            key="synced"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="hidden md:flex items-center gap-2 text-[10px] text-(--ms-text-muted) bg-(--ms-bg-surface) border border-(--ms-border) rounded-full px-3 py-1.5 shadow-lg"
          >
            <CloudCheck size={10} />
            <span>{isProject ? 'synced' : 'All projects synced'}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
