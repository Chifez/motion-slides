import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'

export function ExportProgressToast() {
  const progress = useEditorStore((s) => s.exportProgress)
  const formatLabel = useEditorStore((s) => s.exportFormatLabel)
  const isExporting = useEditorStore((s) => s.isExporting)
  const cancelEditorExport = useEditorStore((s) => s.cancelEditorExport)
  const dismissExportProgress = useEditorStore((s) => s.dismissExportProgress)
  const shouldReduceMotion = useReducedMotion()

  const isDone = progress?.stage === 'done'
  const isError = progress?.stage === 'error'
  const isActive = Boolean(progress && isExporting && !isDone && !isError)
  const percent = Math.max(0, Math.min(100, Math.round(progress?.percent ?? 0)))

  return (
    <AnimatePresence>
      {progress && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.96 }}
          animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.96 }}
          transition={{ duration: shouldReduceMotion ? 0.12 : 0.22, ease: [0.23, 1, 0.32, 1] }}
          className="fixed bottom-24 sm:bottom-20 left-1/2 -translate-x-1/2 z-[150] w-[calc(100vw-2rem)] max-w-[420px] rounded-2xl border border-(--ms-border-strong) bg-(--ms-bg-surface)/95 backdrop-blur-xl px-4 py-3 shadow-[0_20px_60px_rgba(0,0,0,0.55)]"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <div className="mt-0.5 shrink-0">
                {isDone ? (
                  <CheckCircle2 size={16} className="text-emerald-400" />
                ) : isError ? (
                  <AlertCircle size={16} className="text-rose-400" />
                ) : (
                  <Loader2 size={16} className="text-blue-400 animate-spin" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs font-semibold truncate ${
                      isDone
                        ? 'text-emerald-300'
                        : isError
                          ? 'text-rose-300'
                          : 'text-(--ms-text-primary)'
                    }`}
                  >
                    {isDone
                      ? `${formatLabel ?? 'Export'} ready`
                      : isError
                        ? progress.message === 'Export cancelled.'
                          ? 'Export cancelled'
                          : 'Export failed'
                        : `Exporting ${formatLabel ?? 'deck'}…`}
                  </span>
                  {isActive && (
                    <span className="font-mono text-[10px] tabular-nums text-blue-400 shrink-0">
                      {percent}%
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-(--ms-text-muted) leading-snug mt-0.5 mb-0 break-words">
                  {progress.message}
                </p>
              </div>
            </div>

            {isActive ? (
              <button
                type="button"
                onClick={cancelEditorExport}
                className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-2.5 py-1 text-[11px] font-medium text-rose-300 transition-colors cursor-pointer active:scale-[0.97]"
              >
                <X size={12} />
                <span>Cancel</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={dismissExportProgress}
                aria-label="Dismiss export status"
                className="shrink-0 p-1 rounded-md text-(--ms-text-muted) hover:text-(--ms-text-primary) hover:bg-(--ms-border) transition-colors border-none bg-transparent cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {isActive && (
            <div className="mt-2.5 w-full bg-white/[0.08] rounded-full h-1.5 overflow-hidden">
              {progress.stage === 'preparing' && percent <= 10 ? (
                <motion.div
                  className="h-full w-1/3 rounded-full bg-blue-500"
                  animate={shouldReduceMotion ? { x: '100%' } : { x: ['-100%', '300%'] }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0.01 }
                      : { duration: 1.3, repeat: Infinity, ease: 'easeInOut' }
                  }
                />
              ) : (
                <div
                  className="bg-blue-500 h-full rounded-full transition-[width] duration-300 ease-out"
                  style={{ width: `${Math.max(6, percent)}%` }}
                />
              )}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
