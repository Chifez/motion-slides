import { useState, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Download, Film, FileText, Share2, X, Presentation } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { useClickOutside } from '@/hooks/use-click-outside'
import { downloadBlob } from '@/lib/export-engine'
import { SOCIAL_PRESETS, type SocialPreset } from '@/lib/social-export'
import { useIsMobile } from '@/hooks/use-media-query'
import { recordMaturedPreferenceSignals } from '@/lib/agent/design/preference-signals-client'

const btnBase = "inline-flex items-center gap-1.5 text-xs font-medium px-2 md:px-2.5 py-1.5 rounded-md transition-colors cursor-pointer border border-(--ms-border) bg-(--ms-bg-elevated) text-(--ms-text-secondary) hover:text-(--ms-text-primary) hover:bg-(--ms-border)"

/** Inline SVG platform logos */
function PlatformIcon({ id }: { id: string }) {
  const size = 16
  switch (id) {
    case 'tiktok':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 00-.79-.05A6.34 6.34 0 003.15 15.3a6.34 6.34 0 0010.7 4.58V13.4a8.27 8.27 0 005.74 2.31V12.3a4.85 4.85 0 01-3.77-1.85V6.69h3.77z" fill="currentColor"/>
        </svg>
      )
    case 'instagram-reels':
    case 'instagram-post':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <rect x="2" y="2" width="20" height="20" rx="5" stroke="url(#ig-grad)" strokeWidth="2" fill="none"/>
          <circle cx="12" cy="12" r="5" stroke="url(#ig-grad)" strokeWidth="2" fill="none"/>
          <circle cx="17.5" cy="6.5" r="1.5" fill="url(#ig-grad)"/>
          <defs>
            <linearGradient id="ig-grad" x1="2" y1="22" x2="22" y2="2">
              <stop stopColor="#F58529"/><stop offset="0.5" stopColor="#DD2A7B"/><stop offset="1" stopColor="#8134AF"/>
            </linearGradient>
          </defs>
        </svg>
      )
    case 'twitter':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
        </svg>
      )
    case 'youtube':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path d="M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z" fill="#FF0000"/>
          <path d="M9.545 15.568V8.432L15.818 12l-6.273 3.568z" fill="#fff"/>
        </svg>
      )
    case 'linkedin':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="#0A66C2">
          <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/>
        </svg>
      )
    default:
      return <Share2 size={14} />
  }
}

export function ExportDropdown({
  isMobile,
  onActionComplete,
}: {
  isMobile?: boolean
  onActionComplete?: () => void
}) {
  const [open, setOpen] = useState(false)
  const isViewportMobile = useIsMobile()
  const startEditorExport = useEditorStore((s) => s.startEditorExport)
  const startPptxExport = useEditorStore((s) => s.startPptxExport)
  const ref = useRef<HTMLDivElement>(null)
  useClickOutside(ref, () => {
    if (!isMobile) setOpen(false)
  })

  const closeMobileModal = () => {
    setOpen(false)
    onActionComplete?.()
  }

  const handleExportJSON = () => {
    const proj = useEditorStore.getState().activeProject()
    if (!proj) return
    const blob = new Blob([JSON.stringify(proj, null, 2)], { type: 'application/json' })
    downloadBlob(blob, `${proj.name.replace(/\s+/g, '_')}.motionslides.json`)
    setOpen(false)
    onActionComplete?.()
  }

  const handleExportPPTX = () => {
    setOpen(false)
    onActionComplete?.()
    const project = useEditorStore.getState().activeProject()
    if (project) void recordMaturedPreferenceSignals(project).catch(() => {})
    void startPptxExport()
  }

  const handleExportFormat = async (format: 'mp4' | 'webm' | 'gif' | 'pdf') => {
    setOpen(false)
    onActionComplete?.()
    const project = useEditorStore.getState().activeProject()
    if (project) void recordMaturedPreferenceSignals(project).catch(() => {})
    void startEditorExport(format, format.toUpperCase())
  }

  const handleSocialExport = async (preset: SocialPreset) => {
    useEditorStore.getState().updatePlaybackSettings({
      aspectRatio: preset.aspectRatio,
      exportResolution: { ...preset.resolution },
    })

    setOpen(false)
    onActionComplete?.()

    await new Promise((r) => setTimeout(r, 300))
    void startEditorExport('mp4', `${preset.name} MP4`)
  }

  const menuContent = (
    <div
      className={
        isMobile
          ? 'w-full max-w-sm bg-(--ms-bg-elevated) border border-(--ms-border-strong) rounded-xl shadow-2xl p-4 max-h-[80vh] overflow-y-auto transition-colors'
          : 'absolute right-0 top-full mt-1.5 bg-(--ms-bg-elevated) border border-(--ms-border) rounded-lg shadow-2xl z-999 p-3 w-64 transition-colors'
      }
      onClick={isMobile ? (e) => e.stopPropagation() : undefined}
    >
      {isMobile && (
        <div className="flex items-center justify-between mb-3 pb-2 border-b border-(--ms-border)">
          <span className="text-xs font-semibold text-(--ms-text-primary)">Export Deck</span>
          <button
            type="button"
            onClick={closeMobileModal}
            aria-label="Close export menu"
            className="p-1 rounded-md text-(--ms-text-muted) hover:text-(--ms-text-primary) bg-transparent border-none cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className="space-y-1 mb-3">
        <button
          type="button"
          onClick={() => handleExportFormat('mp4')}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[12px] text-(--ms-text-secondary) hover:text-(--ms-text-primary) hover:bg-(--ms-border) transition-colors cursor-pointer border-none bg-transparent text-left"
        >
          <Film size={14} className="text-blue-400" />
          <div>
            <div className="font-medium">Video (MP4)</div>
            <div className="text-[10px] text-(--ms-text-muted)">Standard compatibility</div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => handleExportFormat('gif')}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[12px] text-(--ms-text-secondary) hover:text-(--ms-text-primary) hover:bg-(--ms-border) transition-colors cursor-pointer border-none bg-transparent text-left"
        >
          <Film size={14} className="text-purple-400" />
          <div>
            <div className="font-medium">Animated GIF</div>
            <div className="text-[10px] text-(--ms-text-muted)">Looping image</div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => handleExportFormat('pdf')}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[12px] text-(--ms-text-secondary) hover:text-(--ms-text-primary) hover:bg-(--ms-border) transition-colors cursor-pointer border-none bg-transparent text-left"
        >
          <FileText size={14} className="text-red-400" />
          <div>
            <div className="font-medium">PDF Document</div>
            <div className="text-[10px] text-(--ms-text-muted)">Static slide deck</div>
          </div>
        </button>
        <button
          type="button"
          onClick={handleExportPPTX}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[12px] text-(--ms-text-secondary) hover:text-(--ms-text-primary) hover:bg-(--ms-border) transition-colors cursor-pointer border-none bg-transparent text-left"
        >
          <Presentation size={14} className="text-amber-400" />
          <div>
            <div className="font-medium">PowerPoint (.pptx)</div>
            <div className="text-[10px] text-(--ms-text-muted)">Editable in Google Slides &amp; PPT</div>
          </div>
        </button>
        <button
          type="button"
          onClick={handleExportJSON}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[12px] text-(--ms-text-secondary) hover:text-(--ms-text-primary) hover:bg-(--ms-border) transition-colors cursor-pointer border-none bg-transparent text-left"
        >
          <FileText size={14} className="text-emerald-400" />
          <div>
            <div className="font-medium">Project (JSON)</div>
            <div className="text-[10px] text-(--ms-text-muted)">Backup / import</div>
          </div>
        </button>
      </div>

      <div className="border-t border-(--ms-border) pt-2.5">
        <span className="text-[10px] font-semibold text-(--ms-text-muted) uppercase tracking-wider block mb-2">Export for Social</span>
        <div className="grid grid-cols-3 gap-1.5">
          {SOCIAL_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSocialExport(preset)}
              className="flex flex-col items-center gap-1 px-1.5 py-2 rounded-md hover:bg-(--ms-border) transition-colors cursor-pointer border-none bg-transparent group"
              title={`${preset.resolution.width}×${preset.resolution.height}${preset.maxDurationHint ? ` • max ${preset.maxDurationHint}` : ''}`}
            >
              <PlatformIcon id={preset.id} />
              <span className="text-[9px] text-(--ms-text-muted) group-hover:text-(--ms-text-primary) transition-colors leading-tight text-center">
                {preset.name}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )

  return (
    <div className={isMobile ? 'absolute inset-0' : 'relative'} ref={ref}>
      <button
        type="button"
        className={isMobile ? 'absolute inset-0 w-full h-full opacity-0 cursor-pointer' : btnBase}
        onClick={() => setOpen((prev) => !prev)}
        title="Export"
        aria-label="Export"
      >
        {!isMobile && <Download size={13} />}
        {!isMobile && !isViewportMobile && 'Export'}
      </button>
      {open &&
        (isMobile && typeof document !== 'undefined'
          ? createPortal(
              <div
                data-mobile-toolbar-portal="true"
                className="fixed inset-0 z-[140] bg-black/50 backdrop-blur-[2px] flex items-start justify-center pt-16 px-4"
                onClick={closeMobileModal}
              >
                {menuContent}
              </div>,
              document.body,
            )
          : menuContent)}
    </div>
  )
}
