import { useEditorStore } from '@/store/editor-store'
import { motion, AnimatePresence } from 'framer-motion'
import { CloudCheck, RefreshCw } from 'lucide-react'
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
  const syncProjects = useEditorStore((s) => s.syncProjects)
  const user = useEditorStore((s) => s.user)
  const isChatOpen = useEditorStore((s) => s.isChatOpen)
  const chatPanelWidth = useEditorStore((s) => s.chatPanelWidth)
  const isMobile = useIsMobile()
  const isOnline = useOnlineStatus()
  const location = useLocation()

  const isProject = location.pathname.startsWith('/p')

  if (!user || location.pathname === '/' || location.pathname.startsWith('/embed')) return null

  // The Copilot docks to the right edge on desktop; keep status clear of its composer.
  const isChatDocked = isProject && isChatOpen && !isMobile

  return (
    <div
      style={isChatDocked ? { right: chatPanelWidth + 16 } : undefined}
      className={`fixed bottom-4 ${isChatDocked ? '' : isProject ? 'right-[4.5rem]' : 'right-4'} z-[999] pointer-events-none`}
    >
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
