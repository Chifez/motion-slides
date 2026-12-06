import { useState } from 'react'
import { useEditorStore } from '@/store/editor-store'
import { DEFAULT_PLAYBACK_SETTINGS } from '@/constants/export'
import type { PlaybackSettings, Project } from '@motionslides/shared'

interface UseEmbedProjectParams {
  projectId?: string
  propProject?: Project | null
  loaderProject?: Project | null
}

interface EmbedSlideState {
  projectId: string | undefined
  activeSlideIndex: number
  previousSlideIndex: number | null
}

/**
 * Instance-local state hook for embedded presentation players.
 * Never mutates global `useEditorStore` (`importProject`, `loadProject`, `setActiveSlide`),
 * ensuring previews and multiple simultaneous embeds remain completely isolated.
 */
export function useEmbedProject({
  projectId,
  propProject,
  loaderProject,
}: UseEmbedProjectParams) {
  const hasExplicitSource = propProject !== undefined || loaderProject !== undefined
  const storeProject = useEditorStore((state) =>
    hasExplicitSource || !projectId
      ? undefined
      : state.projects.find((p) => p.id === projectId),
  )

  const project: Project | null =
    propProject !== undefined
      ? propProject
      : loaderProject !== undefined
        ? loaderProject
        : (storeProject ?? null)

  const [slideState, setSlideState] = useState<EmbedSlideState>(() => ({
    projectId: project?.id,
    activeSlideIndex: 0,
    previousSlideIndex: null,
  }))

  const isSameProject = slideState.projectId === project?.id
  const slideCount = project?.slides.length ?? 0
  const rawActiveIndex = isSameProject ? slideState.activeSlideIndex : 0
  const activeSlideIndex = slideCount > 0 ? Math.min(rawActiveIndex, slideCount - 1) : 0
  const previousSlideIndex =
    isSameProject && slideState.previousSlideIndex !== null && slideState.previousSlideIndex < slideCount
      ? slideState.previousSlideIndex
      : null

  const playbackSettings: PlaybackSettings = project?.playbackSettings ?? DEFAULT_PLAYBACK_SETTINGS

  function setActiveSlide(nextIndex: number) {
    if (!project || project.slides.length === 0) return
    const clamped = Math.max(0, Math.min(project.slides.length - 1, nextIndex))
    setSlideState((prev) => {
      const currentIdx =
        prev.projectId === project.id
          ? Math.min(prev.activeSlideIndex, project.slides.length - 1)
          : 0
      if (prev.projectId === project.id && clamped === currentIdx) {
        return prev
      }
      return {
        projectId: project.id,
        activeSlideIndex: clamped,
        previousSlideIndex: currentIdx,
      }
    })
  }

  function clearPreviousSlide() {
    setSlideState((prev) =>
      prev.previousSlideIndex === null ? prev : { ...prev, previousSlideIndex: null },
    )
  }

  return {
    project,
    activeSlideIndex,
    previousSlideIndex,
    playbackSettings,
    setActiveSlide,
    clearPreviousSlide,
  }
}
