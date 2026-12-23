import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Eye, Settings, AlertTriangle, Globe, Loader2 } from 'lucide-react'
import type { Project } from '@motionslides/shared'
import { useEmbedCode } from '@/hooks/use-embed-code'
import { useShareMenu } from '@/hooks/use-share-menu'
import { ThemeSelector } from './theme-selector'
import { EmbedToggle } from './embed-toggle'
import { CodeOutputPanel } from './code-output-panel'
import { EmbedContainer } from './embed-container'

interface Props {
  isOpen: boolean
  onClose: () => void
  project: Project
}

export function EmbedCodeModal({ isOpen, onClose, project }: Props) {
  const [embedTheme, setEmbedTheme] = useState<'dark' | 'light'>('dark')
  const [autoplay, setAutoplay] = useState(false)
  const [loop, setLoop] = useState(true)
  const [controls, setControls] = useState(true)
  const { shareState, makePublic } = useShareMenu(project)

  const {
    activeTab,
    setActiveTab,
    copied,
    handleCopy,
    iframeCode,
    markdownCode,
  } = useEmbedCode({
    project,
    embedTheme,
    autoplay,
    loop,
    controls,
  })

  if (!isOpen) return null

  const isPublic = project.visibility === 'public'

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/60 backdrop-blur-xs"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="relative w-full max-w-2xl bg-(--ms-bg-elevated) border border-(--ms-border) rounded-2xl shadow-2xl flex flex-col overflow-hidden max-h-[90vh]"
        >
          <div className="flex items-center justify-between px-6 py-4 border-b border-(--ms-border)">
            <div>
              <h3 className="text-base font-bold text-(--ms-text-primary)">Embed Presentation</h3>
              <p className="text-[11px] text-(--ms-text-muted) mt-0.5">
                Configure and copy responsive embed code for your presentation.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close embed modal"
              className="p-1 rounded-md text-(--ms-text-muted) hover:text-(--ms-text-primary) hover:bg-white/5 transition-colors cursor-pointer border-none bg-transparent active:scale-[0.97]"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {!isPublic ? (
              <div
                role="note"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-400" />
                  <div>
                    <span className="font-semibold text-amber-100">Deck visibility is currently {project.visibility}.</span>{' '}
                    External websites cannot view this embed until visibility is set to <span className="font-semibold text-amber-100">Public</span>.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void makePublic()}
                  disabled={shareState.status === 'syncing'}
                  className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 font-semibold text-xs px-3 py-1.5 border-none cursor-pointer transition-colors disabled:opacity-60 active:scale-[0.97]"
                >
                  {shareState.status === 'syncing' ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <Globe size={12} />
                  )}
                  <span>Make Public</span>
                </button>
              </div>
            ) : (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200"
              >
                <Globe size={14} className="shrink-0 text-emerald-400" />
                <span>
                  <span className="font-semibold text-emerald-100">Public embed active.</span> Any external website can render this iframe.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
              <div className="md:col-span-2 space-y-5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-(--ms-text-muted)">
                  <Settings size={12} />
                  <span>Configurations</span>
                </div>

                <ThemeSelector theme={embedTheme} onChange={setEmbedTheme} />

                <div className="space-y-3 bg-(--ms-bg-base)/65 p-4 rounded-xl border border-(--ms-border)/80">
                  <EmbedToggle
                    label="Autoplay slides"
                    description="Advance automatically when visible"
                    checked={autoplay}
                    onChange={setAutoplay}
                  />
                  <EmbedToggle
                    label="Loop slideshow"
                    description="Restart after the final slide"
                    checked={loop}
                    onChange={setLoop}
                  />
                  <EmbedToggle
                    label="Show player controls"
                    description="Display navigation bar & fullscreen"
                    checked={controls}
                    onChange={setControls}
                  />
                </div>
              </div>

              <div className="md:col-span-3 space-y-3">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-(--ms-text-muted)">
                  <Eye size={12} />
                  <span>Live Preview</span>
                </div>
                <div
                  className={`aspect-video w-full rounded-xl overflow-hidden shadow-lg border relative flex items-center justify-center ${
                    embedTheme === 'light' ? 'bg-zinc-100 border-zinc-200' : 'bg-black border-zinc-900'
                  }`}
                >
                  <EmbedContainer
                    project={project}
                    isPreview={true}
                    previewSettings={{
                      theme: embedTheme,
                      autoplay,
                      loop,
                      controls,
                    }}
                  />
                </div>
              </div>
            </div>

            <CodeOutputPanel
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              copied={copied}
              handleCopy={handleCopy}
              iframeCode={iframeCode}
              markdownCode={markdownCode}
            />
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
