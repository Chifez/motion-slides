import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Play, PenSquare, GitBranch, Film, Sparkles, MoreVertical, Settings, Download, Users, WifiOff, ChevronDown, Search, X, Plus, Loader2, Check, Palette, SlidersHorizontal, Columns2 } from 'lucide-react'
import { useEffect, useState, useRef } from 'react'
import { useEditorStore } from '@/store/editor-store'
import { SettingsDropdown } from './toolbar/settings-dropdown'
import { ExportDropdown } from './toolbar/export-dropdown'
import { ExportProgressToast } from './toolbar/export-progress-toast'
import { Logo } from '@/components/ui/logo'
import { useIsMobile } from '@/hooks/use-media-query'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import { ShareMenu } from './toolbar/share-menu'
import { UserMenu } from '@/components/auth/user-menu'
import { DeckScoreBadge } from './ai/deck-score-badge'
import { BrandKitModal } from './brand-kit-modal'
import { TasteStudioModal } from './ai/taste-studio-modal'
import { recordMaturedPreferenceSignals } from '@/lib/agent/design/preference-signals-client'

import { motion, AnimatePresence } from 'framer-motion'
import { useOnlineStatus } from '@/hooks/use-online-status'
import { usePermissions } from '@/context/permission-context'
import { Button } from '@/components/ui/core/button'
import { Dropdown } from '@/components/ui/core/dropdown'

interface Props { projectId: string }

export function EditorToolbar({ projectId }: Props) {
  const isGitPanelOpen = useEditorStore(state => state.isGitPanelOpen)
  const createBranch = useEditorStore(state => state.createBranch)
  const navigate = useNavigate()

  const [showBranchMenu, setShowBranchMenu] = useState(false)
  const [branchSearch, setBranchSearch] = useState('')
  const [isCreatingBranch, setIsCreatingBranch] = useState(false)
  const branchMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (branchMenuRef.current && !branchMenuRef.current.contains(event.target as Node)) {
        setShowBranchMenu(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const updateProjectName = useEditorStore(state => state.updateProjectName)
  const startPresentation = useEditorStore(state => state.startPresentation)
  const toggleChat = useEditorStore(state => state.toggleChat)
  const syncProjects = useEditorStore(state => state.syncProjects)
  const user = useEditorStore(state => state.user)
  const editorMode = useEditorStore(state => state.editorMode ?? 'design')
  const setEditorMode = useEditorStore(state => state.setEditorMode)
  const { mode, isAuthenticated } = usePermissions()

  const projectName = useEditorStore(state => state.projects.find(projectItem => projectItem.id === projectId)?.name ?? '')
  const project = useEditorStore(state => state.projects.find(projectItem => projectItem.id === projectId))

  const isOnline = useOnlineStatus()

  const projectsList = useEditorStore(state => state.projects)
  const mainProject = project ? (project.forkedFromId ? projectsList.find(p => p.id === project.forkedFromId) || project : project) : null
  const allBranches = mainProject ? projectsList.filter(p => p.id === mainProject.id || p.forkedFromId === mainProject.id) : []

  const filteredBranches = allBranches.filter(b => {
    const isMain = b.id === mainProject?.id
    const displayName = isMain ? 'main' : b.name
    return displayName.toLowerCase().includes(branchSearch.toLowerCase().trim())
  })

  const exactMatchExists = allBranches.some(b => {
    const isMain = b.id === mainProject?.id
    const displayName = isMain ? 'main' : b.name
    return displayName.toLowerCase() === branchSearch.toLowerCase().trim()
  })

  const canCreate = branchSearch.trim().length > 0 && !exactMatchExists

  const handleCreateBranch = async (nameToCreate?: string) => {
    const targetName = (nameToCreate ?? branchSearch).trim()
    if (!targetName || isCreatingBranch || !project) return
    setIsCreatingBranch(true)
    try {
      const res = await createBranch(project.id, targetName)
      if (res && res.id) {
        setBranchSearch('')
        setShowBranchMenu(false)
        navigate({ to: '/p/$projectId', params: { projectId: res.id } })
      }
    } catch (err) {
      console.error('Failed to create branch:', err)
    } finally {
      setIsCreatingBranch(false)
    }
  }

  const isChatOpen = useEditorStore(state => state.isChatOpen)
  const isAgentBusy = useEditorStore(state => state.isAgentBusy)

  const parentProject = project?.forkedFromId ? projectsList.find(p => p.id === project.forkedFromId) : null
  const isBranch = project?.forkedFromId && parentProject && project.ownerId === parentProject.ownerId
  const canShare = project ? (isAuthenticated && project.ownerId === user?.id && !isBranch) : false

  const [mobileMoreOpen, setMobileMoreOpen] = useState(false)
  const [brandKitOpen, setBrandKitOpen] = useState(false)
  const [tasteStudioOpen, setTasteStudioOpen] = useState(false)
  const mobileMoreRef = useRef<HTMLDivElement>(null)
  const isMobile = useIsMobile()

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as HTMLElement | null
      if (target?.closest('[data-mobile-toolbar-portal="true"]')) {
        return
      }
      if (mobileMoreRef.current && !mobileMoreRef.current.contains(event.target as Node)) {
        setMobileMoreOpen(false)
      }
    }
    if (mobileMoreOpen) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [mobileMoreOpen])

  if (!project) return null

  return (
    <>
      {brandKitOpen && <BrandKitModal onClose={() => setBrandKitOpen(false)} />}
      {tasteStudioOpen && <TasteStudioModal onClose={() => setTasteStudioOpen(false)} />}
      {!isOnline && (
        <div className="w-full shrink-0 bg-amber-500/90 text-white flex items-center justify-center gap-2 py-1 px-4 text-[11px] md:text-xs font-medium z-[60] shadow-sm">
          <WifiOff size={12} className="shrink-0" />
          <span className="truncate">You are offline. Changes are saved locally and will sync when you reconnect.</span>
        </div>
      )}
      <header className="h-14 shrink-0 flex items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-3 md:px-4 bg-(--ms-bg-surface) border-b border-(--ms-border) z-50 transition-colors">
        {/* Left Zone: Identity & Navigation */}
        <div className="flex items-center gap-1 sm:gap-2 shrink min-w-0">
          <Link
            to="/dashboard"
            onClick={() => syncProjects()}
            className="p-1.5 rounded-lg text-(--ms-text-muted) hover:text-(--ms-text-primary) hover:bg-(--ms-border)/50 transition-colors shrink-0"
            title="Back to Dashboard"
          >
            <ArrowLeft size={16} />
          </Link>

          <Link to="/" onClick={() => syncProjects()} className="items-center no-underline hidden sm:flex shrink-0">
            <Logo expanded={false} size={22} />
          </Link>

          <input
            value={projectName}
            disabled={project.ownerId !== user?.id}
            onChange={(event) => updateProjectName(projectId, event.target.value)}
            onBlur={(event) => { if (!event.target.value.trim()) updateProjectName(projectId, 'Untitled Deck') }}
            spellCheck={false}
            className="bg-transparent border border-transparent hover:border-(--ms-border) focus:border-blue-500 focus:bg-(--ms-bg-base) rounded-lg px-1.5 py-1 text-xs md:text-[13px] text-(--ms-text-primary) font-semibold max-w-[85px] xs:max-w-[110px] sm:max-w-[140px] md:max-w-[170px] focus:outline-none transition truncate disabled:opacity-85 shrink"
          />

          {((!!project.forkedFromId) || (!!project.ownerId && !!user)) && (
            <div className="relative hidden md:flex items-center shrink-0" ref={branchMenuRef}>
              <Button
                variant={showBranchMenu ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => {
                  setShowBranchMenu(!showBranchMenu)
                  if (!showBranchMenu) setBranchSearch('')
                }}
                className={`h-7 px-2 text-xs flex items-center gap-1.5 rounded-lg shrink-0 ${showBranchMenu ? 'border-blue-500/50 text-blue-400 bg-blue-600/5' : ''}`}
              >
                <GitBranch size={12} className="text-blue-500 shrink-0" />
                <span title={project.forkedFromId ? project.name : 'main'} className="max-w-[70px] lg:max-w-[90px] truncate font-medium">
                  {project.forkedFromId ? project.name : 'main'}
                </span>
                <ChevronDown size={11} className={`transition duration-200 shrink-0 ${showBranchMenu ? 'rotate-180' : ''}`} />
              </Button>

              {showBranchMenu && (
                <div className="absolute top-full left-0 mt-2 w-80 bg-(--ms-bg-elevated) border border-(--ms-border) rounded-xl shadow-2xl z-50 overflow-hidden flex flex-col">
                  {/* Header */}
                  <div className="flex items-center justify-between px-3 py-2 border-b border-(--ms-border)">
                    <span className="text-xs font-semibold text-(--ms-text-primary)">
                      Switch branches/tags
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowBranchMenu(false)}
                      className="p-1 rounded text-(--ms-text-muted) hover:text-(--ms-text-primary) hover:bg-(--ms-border) transition-colors border-none bg-transparent cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>

                  {/* Search / Create Input */}
                  <div className="p-2 border-b border-(--ms-border)">
                    <div className="relative flex items-center">
                      <Search size={13} className="absolute left-2.5 text-(--ms-text-muted) pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Find or create a branch..."
                        value={branchSearch}
                        onChange={(e) => setBranchSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            if (canCreate) {
                              handleCreateBranch()
                            } else if (filteredBranches.length > 0) {
                              const target = filteredBranches[0]
                              setShowBranchMenu(false)
                              navigate({ to: '/p/$projectId', params: { projectId: target.id } })
                            }
                          }
                        }}
                        className="w-full bg-(--ms-bg-base) border border-(--ms-border) rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-(--ms-text-primary) focus:outline-none focus:border-blue-500 transition"
                      />
                    </div>
                  </div>

                  {/* Branch List */}
                  <div className="max-h-56 overflow-y-auto custom-scrollbar p-1">
                    {filteredBranches.length > 0 ? (
                      filteredBranches.map(b => {
                        const isMain = b.id === mainProject?.id
                        const isCurrent = b.id === project.id
                        const displayName = isMain ? 'main' : b.name

                        return (
                          <button
                            key={b.id}
                            onClick={() => {
                              setShowBranchMenu(false)
                              if (!isCurrent) {
                                navigate({ to: '/p/$projectId', params: { projectId: b.id } })
                              }
                            }}
                            className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs transition cursor-pointer border-none text-left ${isCurrent
                                ? 'bg-blue-600/10 text-blue-400 font-semibold'
                                : 'text-(--ms-text-secondary) hover:text-(--ms-text-primary) hover:bg-(--ms-border)/50 bg-transparent'
                              }`}
                          >
                            <div className="flex items-center gap-2 truncate">
                              <GitBranch size={13} className={isCurrent ? 'text-blue-500' : 'text-(--ms-text-muted)'} />
                              <span className="truncate">{displayName}</span>
                              {isMain && (
                                <span className="text-[10px] bg-(--ms-border) px-1.5 py-0.2 rounded text-(--ms-text-muted) uppercase tracking-wider">
                                  default
                                </span>
                              )}
                            </div>
                            {isCurrent && <Check size={14} className="text-blue-500 shrink-0" />}
                          </button>
                        )
                      })
                    ) : (
                      <div className="px-3 py-4 text-center text-xs text-(--ms-text-muted)">
                        No branches found
                      </div>
                    )}
                  </div>

                  {/* Footer / Create prompt */}
                  {canCreate && (
                    <div className="p-2 border-t border-(--ms-border) bg-(--ms-bg-base)/50">
                      <button
                        type="button"
                        onClick={() => handleCreateBranch()}
                        disabled={isCreatingBranch}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs bg-blue-600 hover:bg-blue-500 text-white font-medium transition cursor-pointer border-none shadow-sm disabled:opacity-50"
                      >
                        {isCreatingBranch ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Plus size={13} />
                        )}
                        <span className="truncate">Create branch: <strong>{branchSearch.trim()}</strong></span>
                      </button>
                    </div>
                  )}

                  <div className="p-1 border-t border-(--ms-border) bg-(--ms-bg-surface)">
                    <button
                      onClick={() => {
                        setShowBranchMenu(false)
                        useEditorStore.getState().toggleGitPanel()
                      }}
                      className="w-full text-center text-[11px] text-(--ms-text-muted) hover:text-(--ms-text-primary) py-1 rounded hover:bg-(--ms-border)/50 transition bg-transparent border-none cursor-pointer"
                    >
                      View all branches
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Center Zone: Workflow Mode Switcher (Visible on Tablet & Desktop) */}
        {mode === 'edit' && (
          <div className="hidden md:flex items-center bg-(--ms-bg-base)/80 border border-(--ms-border) rounded-xl p-0.5 shadow-xs shrink-0">
            <button
              onClick={() => setEditorMode('design')}
              className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-lg transition cursor-pointer border-none ${editorMode === 'design'
                ? 'bg-(--ms-border-strong) text-(--ms-text-primary) shadow-sm'
                : 'bg-transparent text-(--ms-text-muted) hover:text-(--ms-text-primary)'
                }`}
            >
              <PenSquare size={13} /> {!isMobile && "Design"}
            </button>
            <button
              onClick={() => setEditorMode('prototype')}
              className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-lg transition cursor-pointer border-none ${editorMode === 'prototype'
                ? 'bg-(--ms-border-strong) text-blue-400 shadow-sm'
                : 'bg-transparent text-(--ms-text-muted) hover:text-(--ms-text-primary)'
                }`}
            >
              <GitBranch size={13} /> {!isMobile && "Prototype"}
            </button>
            <button
              onClick={() => setEditorMode('timeline')}
              className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-lg transition cursor-pointer border-none ${editorMode === 'timeline'
                ? 'bg-(--ms-border-strong) text-purple-400 shadow-sm'
                : 'bg-transparent text-(--ms-text-muted) hover:text-(--ms-text-primary)'
                }`}
            >
              <Film size={13} /> {!isMobile && "Timeline"}
            </button>
          </div>
        )}

        {/* Right Zone: High-Value Actions */}
        {isMobile ? (
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <DeckScoreBadge />

            <button
              id="tour-ai-chat-button"
              onClick={() => toggleChat()}
              title="Copilot"
              aria-label="Copilot"
              aria-pressed={isChatOpen}
              className={`relative p-1.5 sm:p-2 rounded-lg transition-colors cursor-pointer border shrink-0 ${isChatOpen ? 'bg-(--ms-bg-elevated) text-(--ms-text-primary) border-(--ms-border-strong)' : 'bg-transparent text-(--ms-text-muted) hover:text-(--ms-text-primary) border-transparent'}`}
            >
              <Sparkles size={16} />
              {isAgentBusy && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-(--ms-accent) animate-pulse" />}
            </button>

            <div className="relative shrink-0" ref={mobileMoreRef}>
              <button
                className="p-1.5 sm:p-2 rounded-lg bg-(--ms-bg-elevated) border border-(--ms-border) text-(--ms-text-muted) hover:text-(--ms-text-primary) transition-colors border-none cursor-pointer shrink-0"
                onClick={() => setMobileMoreOpen(!mobileMoreOpen)}
                title="More options"
                aria-label="More options"
              >
                <MoreVertical size={16} />
              </button>

              <AnimatePresence>
                {mobileMoreOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    className="absolute top-11 right-0 bg-(--ms-bg-elevated) border border-(--ms-border) rounded-xl shadow-2xl z-100 p-2 w-64"
                  >
                    {/* On screens < md, provide mode switcher here */}
                    {mode === 'edit' && (
                      <div className="md:hidden pb-2 mb-2 border-b border-(--ms-border)">
                        <div className="text-[10px] font-semibold text-(--ms-text-muted) uppercase tracking-wider px-1 mb-1.5">
                          Editor Mode
                        </div>
                        <div className="flex items-center bg-(--ms-bg-base) p-0.5 rounded-lg border border-(--ms-border) gap-0.5 w-full">
                          <button
                            type="button"
                            onClick={() => {
                              setEditorMode('design')
                              setMobileMoreOpen(false)
                            }}
                            className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-1 rounded-md text-[11px] font-semibold transition border-none cursor-pointer whitespace-nowrap shrink-0 ${editorMode === 'design'
                                ? 'bg-(--ms-border-strong) text-(--ms-text-primary) shadow-xs'
                                : 'bg-transparent text-(--ms-text-muted) hover:text-(--ms-text-primary)'
                              }`}
                          >
                            <PenSquare size={12} className="shrink-0" />
                            <span>Design</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditorMode('prototype')
                              setMobileMoreOpen(false)
                            }}
                            className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-1 rounded-md text-[11px] font-semibold transition border-none cursor-pointer whitespace-nowrap shrink-0 ${editorMode === 'prototype'
                                ? 'bg-(--ms-border-strong) text-blue-400 shadow-xs'
                                : 'bg-transparent text-(--ms-text-muted) hover:text-(--ms-text-primary)'
                              }`}
                          >
                            <GitBranch size={12} className="shrink-0" />
                            <span>Proto</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditorMode('timeline')
                              setMobileMoreOpen(false)
                            }}
                            className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-1 rounded-md text-[11px] font-semibold transition border-none cursor-pointer whitespace-nowrap shrink-0 ${editorMode === 'timeline'
                                ? 'bg-(--ms-border-strong) text-purple-400 shadow-xs'
                                : 'bg-transparent text-(--ms-text-muted) hover:text-(--ms-text-primary)'
                              }`}
                          >
                            <Film size={12} className="shrink-0" />
                            <span>Time</span>
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="space-y-0.5">
                      {mode === 'edit' && (
                        <button
                          type="button"
                          onClick={() => { setMobileMoreOpen(false); setBrandKitOpen(true) }}
                          className="w-full h-10 flex items-center gap-2.5 px-3 rounded-lg hover:bg-(--ms-border) transition-colors text-left text-sm text-(--ms-text-secondary) border-none bg-transparent cursor-pointer"
                        >
                          <Palette size={16} className="text-(--ms-text-muted)" />
                          <span>Brand Kits</span>
                        </button>
                      )}
                      {mode === 'edit' && (
                        <button
                          type="button"
                          onClick={() => { setMobileMoreOpen(false); setTasteStudioOpen(true) }}
                          className="w-full h-10 flex items-center gap-2.5 px-3 rounded-lg hover:bg-(--ms-border) transition-colors text-left text-sm text-(--ms-text-secondary) border-none bg-transparent cursor-pointer"
                        >
                          <SlidersHorizontal size={16} className="text-(--ms-text-muted)" />
                          <span>AI Taste & Memory</span>
                        </button>
                      )}
                      <div className="relative h-10 w-full flex items-center gap-2.5 px-3 rounded-lg hover:bg-(--ms-border) transition-colors">
                        <Settings size={16} className="text-(--ms-text-muted)" />
                        <span className="text-sm text-(--ms-text-secondary)">Settings</span>
                        <SettingsDropdown isMobile onCloseMobile={() => setMobileMoreOpen(false)} />
                      </div>
                      <div className="relative h-10 w-full flex items-center gap-2.5 px-3 rounded-lg hover:bg-(--ms-border) transition-colors">
                        <Download size={16} className="text-(--ms-text-muted)" />
                        <span className="text-sm text-(--ms-text-secondary)">Export</span>
                        <ExportDropdown isMobile onActionComplete={() => setMobileMoreOpen(false)} />
                      </div>
                      {canShare && (
                        <div className="relative h-10 w-full flex items-center gap-2.5 px-3 rounded-lg hover:bg-(--ms-border) transition-colors">
                          <Users size={16} className="text-(--ms-text-muted)" />
                          <span className="text-sm text-(--ms-text-secondary)">Share</span>
                          <ShareMenu project={project} isMobile onCloseMobile={() => setMobileMoreOpen(false)} />
                        </div>
                      )}
                      {((!!project.forkedFromId) || (!!project.ownerId && !!user)) && (
                        <button
                          onClick={() => {
                            setMobileMoreOpen(false)
                            useEditorStore.getState().toggleGitPanel()
                          }}
                          className="w-full h-10 flex items-center gap-2.5 px-3 rounded-lg hover:bg-(--ms-border) text-sm text-(--ms-text-secondary) hover:text-(--ms-text-primary) transition-colors border-none bg-transparent cursor-pointer text-left"
                        >
                          <GitBranch size={16} className="text-(--ms-text-muted)" />
                          <span>Version Control (Git)</span>
                        </button>
                      )}
                      <div className="w-full h-10 flex items-center justify-between px-3 rounded-lg hover:bg-(--ms-border) text-sm text-(--ms-text-secondary) transition-colors">
                        <span className="flex items-center gap-2.5">
                          <Sparkles size={16} className="text-(--ms-text-muted)" />
                          <span>Appearance</span>
                        </span>
                        <ThemeToggle />
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button
              id="tour-present-button"
              className="inline-flex items-center justify-center gap-1 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-lg transition-colors cursor-pointer border-none shadow-sm shrink-0 active:scale-95"
              onClick={() => { void recordMaturedPreferenceSignals(project).catch(() => {}); startPresentation() }}
              title="Start Presentation"
            >
              <Play size={13} fill="currentColor" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 md:gap-2">
            {/*
              Copilot toggle. Deliberately a sibling of Share / Export (same height, border,
              and neutral ink) rather than a tinted call-to-action: the agent is a tool in the
              bar, not an ad for itself. "Open" is a pressed state; "working" is a single
              accent dot, the only colour this control ever shows.
            */}
            <button
              id="tour-ai-chat-button"
              onClick={() => toggleChat()}
              title="Copilot"
              aria-pressed={isChatOpen}
              className={`relative inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-md transition-colors cursor-pointer border ${isChatOpen
                  ? 'bg-(--ms-bg-elevated) text-(--ms-text-primary) border-(--ms-border-strong)'
                  : 'bg-white/5 hover:bg-white/10 text-(--ms-text-secondary) hover:text-(--ms-text-primary) border-(--ms-border)'
                }`}
            >
              <Sparkles size={13} />
              <span className="hidden lg:inline">Ask AI</span>
              {isAgentBusy && <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-(--ms-accent) ring-2 ring-(--ms-bg-base) animate-pulse" />}
            </button>

            {/* Version Control / Git */}
            {((!!project.forkedFromId) || (!!project.ownerId && !!user)) && (
              <button
                onClick={() => useEditorStore.getState().toggleGitPanel()}
                title="Version Control (Git)"
                className={`inline-flex items-center justify-center p-1.5 rounded-lg transition cursor-pointer border-none ${isGitPanelOpen
                  ? 'bg-blue-600/20 text-blue-400'
                  : 'text-(--ms-text-muted) hover:text-(--ms-text-primary) hover:bg-(--ms-border)/50'
                  }`}
              >
                <GitBranch size={15} />
              </button>
            )}

            {/* Deck Health / Critic Score Badge */}
            <DeckScoreBadge />

            <SettingsDropdown
              onOpenBrandKits={mode === 'edit' ? () => setBrandKitOpen(true) : undefined}
              onOpenTasteStudio={mode === 'edit' ? () => setTasteStudioOpen(true) : undefined}
            />
            <ExportDropdown />
            {canShare && <ShareMenu project={project} />}
            <ThemeToggle />
            <UserMenu />

            {/* Hero CTA: Present split button with Presenter View option */}
            <div id="tour-present-button" className="ml-1 inline-flex items-stretch rounded-lg shadow-sm">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white pl-3 pr-2.5 py-1.5 rounded-l-lg text-xs font-bold transition-colors cursor-pointer border-none active:scale-95"
                onClick={() => { void recordMaturedPreferenceSignals(project).catch(() => {}); startPresentation() }}
                title="Start Presentation (Full Screen)"
              >
                <Play size={12} fill="currentColor" />
                <span>Present</span>
              </button>
              <Dropdown.Root>
                <Dropdown.Trigger asChild>
                  <button
                    type="button"
                    aria-label="Presentation options"
                    title="Presentation options"
                    className="inline-flex items-center justify-center bg-blue-600 hover:bg-blue-500 text-white px-1.5 py-1.5 rounded-r-lg border-y-0 border-r-0 border-l border-blue-500/70 transition-colors cursor-pointer"
                  >
                    <ChevronDown size={12} />
                  </button>
                </Dropdown.Trigger>
                <Dropdown.Content align="end" className="w-56 p-1 mt-1.5 shadow-xl">
                  <Dropdown.Item
                    onSelect={() => {
                      void recordMaturedPreferenceSignals(project).catch(() => {})
                      startPresentation({ mode: 'standard', startSlideIndex: 0 })
                    }}
                  >
                    <Play size={13} className="text-(--ms-text-muted)" />
                    <span>Present from start</span>
                  </Dropdown.Item>
                  <Dropdown.Item
                    onSelect={() => {
                      void recordMaturedPreferenceSignals(project).catch(() => {})
                      startPresentation({
                        mode: 'standard',
                        startSlideIndex: useEditorStore.getState().activeSlideIndex,
                      })
                    }}
                  >
                    <Play size={13} className="text-(--ms-text-muted)" />
                    <span>Present from current slide</span>
                  </Dropdown.Item>
                  <div className="my-1 h-px bg-(--ms-border)" />
                  <Dropdown.Item
                    onSelect={() => {
                      void recordMaturedPreferenceSignals(project).catch(() => {})
                      startPresentation({
                        mode: 'presenter',
                        startSlideIndex: useEditorStore.getState().activeSlideIndex,
                      })
                    }}
                  >
                    <Columns2 size={13} className="text-blue-400" />
                    <span className="flex flex-1 items-center justify-between gap-2">
                      <span>Presenter View</span>
                      <span className="font-mono text-[10px] text-(--ms-text-muted)">P</span>
                    </span>
                  </Dropdown.Item>
                </Dropdown.Content>
              </Dropdown.Root>
            </div>
          </div>
        )}
      </header>
      <ExportProgressToast />
    </>
  )
}
