import { useState, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Share2, Copy, Lock, Check, Link as LinkIcon, Eye, Unlock, Code, Globe, X } from 'lucide-react'
import type { Project } from '@motionslides/shared'
import { useClickOutside } from '@/hooks/use-click-outside'
import { motion } from 'framer-motion'
import { useShareMenu } from '@/hooks/use-share-menu'
import { EmbedCodeModal } from '../embed/embed-code-modal'
import { UI_SPRING } from '@/lib/motion-engine'

interface Props {
  project: Project
  isMobile?: boolean
  onCloseMobile?: () => void
}

export function ShareMenu({ project, isMobile, onCloseMobile }: Props) {
  const [isOpen, setIsOpen] = useState(false)
  const [copiedType, setCopiedType] = useState<'edit' | 'view' | null>(null)
  const [embedOpen, setEmbedOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  const {
    shareState,
    copyLink,
    toggleSharing,
    togglePublic,
    toggleCollaborative,
    rotateKey
  } = useShareMenu(project)

  useClickOutside(ref, () => {
    if (!isMobile) setIsOpen(false)
  })

  const closeShare = () => {
    setIsOpen(false)
    if (isMobile) onCloseMobile?.()
  }

  const handleCopy = async (type: 'edit' | 'view') => {
    await copyLink(type)
    setCopiedType(type)
    setTimeout(() => setCopiedType(null), 2000)
  }

  const isShared = project.visibility !== 'private'
  const isPublic = project.visibility === 'public'
  const isCollaborative = project.visibility === 'collaborative'

  const panelContent = (
    <div
      className={
        isMobile
          ? 'w-full max-w-sm bg-(--ms-bg-elevated) border border-(--ms-border-strong) rounded-xl shadow-2xl p-4 max-h-[80vh] overflow-y-auto'
          : 'absolute right-0 top-full mt-2 w-80 bg-(--ms-bg-elevated) border border-(--ms-border) rounded-xl shadow-2xl z-100 p-4 animate-in fade-in slide-in-from-top-2 duration-200'
      }
      onClick={isMobile ? (e) => e.stopPropagation() : undefined}
    >
      {isMobile && (
        <div className="flex items-center justify-between mb-3 pb-2 border-b border-(--ms-border)">
          <span className="text-xs font-semibold text-(--ms-text-primary)">Share Deck</span>
          <button
            type="button"
            onClick={closeShare}
            aria-label="Close share menu"
            className="p-1 rounded-md text-(--ms-text-muted) hover:text-(--ms-text-primary) bg-transparent border-none cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-blue-600/20 flex items-center justify-center text-blue-400">
                {isShared ? <Unlock size={16} /> : <Lock size={16} />}
              </div>
              <div>
                <div className="text-sm font-semibold text-(--ms-text-primary)">Link Sharing</div>
                <div className="text-[10px] text-(--ms-text-muted)">
                  {isShared ? 'Anyone with the link' : 'Only you can access'}
                </div>
              </div>
            </div>

            <button
              onClick={toggleSharing}
              className={`relative w-9 h-5 rounded-full transition-colors border-none cursor-pointer outline-none ${isShared ? 'bg-blue-600' : 'bg-neutral-800'}`}
            >
              <motion.div
                animate={{ x: isShared ? 18 : 2 }}
                initial={false}
                transition={UI_SPRING}
                className="absolute top-1 left-0 w-3 h-3 bg-white rounded-full shadow-sm"
              />
            </button>
          </div>

          <div className="space-y-4">

            <div className={`space-y-1.5 transition-opacity duration-300 ${isShared ? 'opacity-100' : 'opacity-40 pointer-events-none'}`}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-(--ms-text-secondary) flex items-center gap-1">
                  <Eye size={10} /> View Only
                </span>
                <button
                  onClick={rotateKey}
                  disabled={!isShared || shareState.status === 'syncing'}
                  className="text-[9px] text-blue-400 hover:text-blue-300 transition-colors bg-transparent border-none cursor-pointer disabled:opacity-0"
                >
                  {shareState.status === 'syncing' ? 'Syncing...' : 'Revoke & Rotate Link'}
                </button>
              </div>
              <button
                onClick={() => handleCopy('view')}
                disabled={!isShared}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-(--ms-bg-base) border border-(--ms-border) hover:border-blue-500/50 transition cursor-pointer text-left group disabled:cursor-not-allowed"
              >
                <div className="flex items-center gap-2 overflow-hidden">
                  <LinkIcon size={12} className="text-blue-400 shrink-0" />
                  <span className="text-xs text-(--ms-text-muted) truncate">/p/{project.id.slice(0, 8)}...</span>
                </div>
                {copiedType === 'view' ? (
                  <Check size={12} className="text-emerald-400 shrink-0" />
                ) : (
                  <Copy size={12} className="text-(--ms-text-muted) group-hover:text-blue-400 transition-colors shrink-0" />
                )}
              </button>
              <button
                onClick={() => setEmbedOpen(true)}
                disabled={!isShared}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600/10 hover:bg-blue-600/20 text-blue-400 border border-blue-500/20 hover:border-blue-500/40 transition cursor-pointer text-xs font-semibold disabled:cursor-not-allowed border-dashed"
              >
                <Code size={12} />
                <span>Embed Options</span>
              </button>
            </div>


            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className={`text-[11px] font-medium text-(--ms-text-secondary) flex items-center gap-1 transition-opacity duration-300 ${isShared ? 'opacity-100' : 'opacity-40'}`}>
                  <Globe size={10} className={isPublic ? 'text-emerald-400' : ''} /> Public (Allow Embeds)
                </span>
                <button
                  type="button"
                  onClick={togglePublic}
                  disabled={!isShared || shareState.status === 'syncing'}
                  aria-label="Toggle public embed access"
                  className={`relative w-7 h-4 rounded-full transition-colors border-none cursor-pointer outline-none disabled:cursor-not-allowed ${isPublic ? 'bg-emerald-500' : 'bg-neutral-800'}`}
                >
                  <motion.div
                    animate={{ x: isPublic ? 14 : 2 }}
                    initial={false}
                    className="absolute top-0.5 left-0 w-3 h-3 bg-white rounded-full shadow-sm"
                  />
                </button>
              </div>
              <div className="text-[9px] text-(--ms-text-muted) pl-1">
                {isPublic
                  ? 'Anyone can view this deck via iframe embeds on external websites.'
                  : isShared ? 'Enable public access so external websites can render this embed.' : 'Enable link sharing first to allow public embeds.'}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className={`text-[11px] font-medium text-(--ms-text-secondary) flex items-center gap-1 transition-opacity duration-300 ${isShared ? 'opacity-100' : 'opacity-40'}`}>
                  <Unlock size={10} className={isCollaborative ? 'text-orange-400' : ''} /> Collaborative Edit
                </span>
                <button
                  onClick={toggleCollaborative}
                  disabled={!isShared}
                  className={`relative w-7 h-4 rounded-full transition-colors border-none cursor-pointer outline-none disabled:cursor-not-allowed ${isCollaborative ? 'bg-orange-500' : 'bg-neutral-800'}`}
                >
                  <motion.div
                    animate={{ x: isCollaborative ? 14 : 2 }}
                    initial={false}
                    className="absolute top-0.5 left-0 w-3 h-3 bg-white rounded-full shadow-sm"
                  />
                </button>
              </div>
              <div className={`transition-opacity duration-300 ${isCollaborative ? 'opacity-100' : 'opacity-40 pointer-events-none'}`}>
                <button
                  onClick={() => handleCopy('edit')}
                  disabled={!isCollaborative}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-(--ms-bg-base) border border-(--ms-border) hover:border-blue-500/50 transition cursor-pointer text-left group disabled:cursor-not-allowed"
                >
                  <div className="flex items-center gap-2 overflow-hidden">
                    <LinkIcon size={12} className="text-orange-400 shrink-0" />
                    <span className="text-xs text-(--ms-text-muted) truncate">/p/{project.id.slice(0, 8)}...</span>
                  </div>
                  {copiedType === 'edit' ? (
                    <Check size={12} className="text-emerald-400 shrink-0" />
                  ) : (
                    <Copy size={12} className="text-(--ms-text-muted) group-hover:text-blue-400 transition-colors shrink-0" />
                  )}
                </button>
              </div>
              <div className="text-[9px] text-(--ms-text-muted) pl-1">
                {isCollaborative
                  ? "⚠️ Anyone with the link can edit the original."
                  : isShared ? "Enable collaborative mode to allow others to edit." : "Sharing must be enabled to use this."}
              </div>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-(--ms-border)">
            <div className="text-[10px] text-(--ms-text-muted) leading-relaxed">
              {shareState.status === 'syncing'
                ? "Syncing changes... Guests might see a slightly older version for a few seconds."
                : isShared
                  ? "Link sharing is active. You can revoke access anytime by rotating the link."
                  : "Enable link sharing to allow others to view this presentation."}
            </div>
          </div>
        </div>
  )

  return (
    <div className={isMobile ? 'absolute inset-0' : 'relative'} ref={ref}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={isMobile ? 'absolute inset-0 w-full h-full opacity-0 cursor-pointer' : 'inline-flex items-center gap-1.5 bg-white/5 hover:bg-white/10 text-(--ms-text-secondary) hover:text-(--ms-text-primary) text-xs font-medium px-3 py-1.5 rounded-md transition border border-(--ms-border) cursor-pointer'}
        title="Share Project"
        aria-label="Share Project"
      >
        {!isMobile && <Share2 size={13} />}
        {!isMobile && <span className="hidden md:inline">Share</span>}
      </button>

      {isOpen &&
        (isMobile && typeof document !== 'undefined'
          ? createPortal(
              <div
                data-mobile-toolbar-portal="true"
                className="fixed inset-0 z-[140] bg-black/50 backdrop-blur-[2px] flex items-start justify-center pt-16 px-4"
                onClick={closeShare}
              >
                {panelContent}
              </div>,
              document.body,
            )
          : panelContent)}

      <EmbedCodeModal
        isOpen={embedOpen}
        onClose={() => setEmbedOpen(false)}
        project={project}
      />
    </div>
  )
}
