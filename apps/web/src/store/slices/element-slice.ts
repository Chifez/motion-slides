import type { StateCreator } from 'zustand'
import type { SceneElement, LineContent } from '@motionslides/shared'
import type { EditorState } from '@/store/editor-store'
import { updateActiveSlideElements } from '@/store/store-helpers'
import { getConnectionPos, recalcLinesOnSlide } from '@/lib/connection-geometry'

export { getConnectionPos }

export interface ElementSlice {
  selectedElementIds: string[]
  setSelectedElement: (id: string | null, multi?: boolean) => void
  setSelectedElements: (ids: string[]) => void
  addElement: (element: SceneElement) => void
  updateElement: (id: string, updates: Partial<SceneElement>) => void
  updateElements: (ids: string[], updates: Partial<SceneElement>) => void
  updateElementsBatch: (
    updates: { id: string; changes: Partial<SceneElement> }[],
    options?: { silent?: boolean }
  ) => void
  deleteElement: (id: string) => void
  toggleElementLock: (id: string) => void
  duplicateElement: (id: string) => void
  groupElements: (ids: string[]) => void
  ungroupElements: (groupId: string) => void
  addSection: () => void
  recalculateLines: (targetSlideIndex?: number) => void
}

function cleanupConnectionsForDeletedElement(
  elements: SceneElement[],
  deletedId: string,
): SceneElement[] {
  return elements.map((el) => {
    if (el.type !== 'line') return el

    const content = el.content as LineContent
    const startDangling = content.startConnection?.elementId === deletedId
    const endDangling = content.endConnection?.elementId === deletedId
    
    let branchesChanged = false
    const nextBranches = content.branches?.map(b => {
      if (b.connection?.elementId === deletedId) {
        branchesChanged = true
        return { ...b, connection: undefined }
      }
      return b
    })

    if (!startDangling && !endDangling && !branchesChanged) return el

    return {
      ...el,
      content: {
        ...content,
        ...(startDangling ? { startConnection: undefined } : {}),
        ...(endDangling ? { endConnection: undefined } : {}),
        branches: nextBranches,
      } as LineContent,
    }
  })
}

export const createElementSlice: StateCreator<EditorState, [], [], ElementSlice> = (set, get) => ({
  selectedElementIds: [],

  setSelectedElement: (id, multi = false) => {
    set((s) => {
      if (id === null) return { selectedElementIds: [] }
      if (multi) {
        return s.selectedElementIds.includes(id)
          ? { selectedElementIds: s.selectedElementIds.filter((x) => x !== id) }
          : { selectedElementIds: [...s.selectedElementIds, id] }
      }
      return { selectedElementIds: [id] }
    })
  },

  setSelectedElements: (ids) => set({ selectedElementIds: ids }),

  /**
   * Safe to call after deletions too — cleanupConnectionsForDeletedElement 
   * already strips dangling refs before this runs.
   */
  recalculateLines: (targetSlideIndex?: number) => {
    const { activeProjectId, activeSlideIndex } = get()
    if (!activeProjectId) return
    const slideIdx = targetSlideIndex ?? activeSlideIndex

    set((state) => ({
      projects: state.projects.map((p) => {
        if (p.id !== activeProjectId) return p
        return {
          ...p,
          slides: p.slides.map((sl, i) => {
            if (i !== slideIdx) return sl
            const next = recalcLinesOnSlide(sl.elements)
            return next === sl.elements ? sl : { ...sl, elements: next }
          }),
        }
      }),
    }))
  },

  addElement: (element) => {
    if (!get().activeProjectId) return
    set((s) => updateActiveSlideElements(s, (elements) => [...elements, element]))
  },

  updateElement: (id, updates) => {
    if (!get().activeProjectId) return
    set((s) => updateActiveSlideElements(s, (elements) =>
      elements.map((el) => el.id === id ? ({ ...el, ...updates } as SceneElement) : el)
    ))
    
    // Only propagate when a shape moves — line updates already carry their own
    // final geometry, so calling recalculateLines here would cause a redundant render.
    const project = get().projects.find((p) => p.id === get().activeProjectId)
    const updatedEl = project?.slides[get().activeSlideIndex]?.elements.find((e) => e.id === id)
    if (updatedEl?.type !== 'line') get().recalculateLines()
  },

  updateElements: (ids, updates) => {
    if (!get().activeProjectId || ids.length === 0) return
    set((s) => updateActiveSlideElements(s, (elements) =>
      elements.map((el) => ids.includes(el.id) ? ({ ...el, ...updates } as SceneElement) : el)
    ))
    get().recalculateLines()
  },

  updateElementsBatch: (updates, options = {}) => {
    if (!get().activeProjectId || updates.length === 0) return

    const updateMap = new Map(updates.map(u => [u.id, u.changes]))

    set((s) => updateActiveSlideElements(
      s,
      (elements) => elements.map((el) => {
        const changes = updateMap.get(el.id)
        return changes ? ({ ...el, ...changes } as SceneElement) : el
      }),
      { silent: options.silent },
    ))

    // Line recalculation is expensive; only run if not silent or specifically needed
    if (!options.silent) {
      get().recalculateLines()
    }
  },

  deleteElement: (id) => {
    if (!get().activeProjectId) return
    set((s) => ({
      ...updateActiveSlideElements(s, (elements) => {
        const withoutDeleted = elements.filter((el) => el.id !== id)
        return cleanupConnectionsForDeletedElement(withoutDeleted, id)
      }),
      selectedElementIds: s.selectedElementIds.filter((x) => x !== id),
    }))
    get().recalculateLines()
  },

  toggleElementLock: (id) => {
    if (!get().activeProjectId) return
    set((s) => updateActiveSlideElements(s, (elements) =>
      elements.map((el) => el.id === id ? { ...el, locked: !el.locked } : el)
    ))
  },

  duplicateElement: (id) => {
    const { activeProjectId, activeSlideIndex } = get()
    if (!activeProjectId) return
    const project = get().projects.find((p) => p.id === activeProjectId)
    const element = project?.slides[activeSlideIndex]?.elements.find((el) => el.id === id)
    if (!element) return

    // Strip connection refs from duplicated lines so two lines don't
    // simultaneously claim ownership of the same shape anchor.
    const dupContent =
      element.type === 'line'
        ? {
            ...(element.content as LineContent),
            startConnection: undefined,
            endConnection: undefined,
            branches: (element.content as LineContent).branches?.map((b) => ({
              ...b,
              connection: undefined,
            })),
          }
        : element.content

    const newElement: SceneElement = {
      ...element,
      id: `el-${Math.random().toString(36).substr(2, 9)}`,
      position: { x: element.position.x + 20, y: element.position.y + 20 },
      zIndex: element.zIndex + 1,
      content: dupContent,
    }
    get().addElement(newElement)
    get().setSelectedElement(newElement.id)
  },

  groupElements: (ids) => {
    if (!get().activeProjectId || ids.length < 2) return
    const groupId = `group-${Math.random().toString(36).substr(2, 9)}`
    set((s) => ({
      ...updateActiveSlideElements(s, (elements) =>
        elements.map((el) => ids.includes(el.id) ? { ...el, groupId } : el)
      ),
      selectedElementIds: ids,
    }))
  },

  ungroupElements: (groupId) => {
    if (!get().activeProjectId) return
    set((s) => updateActiveSlideElements(s, (elements) =>
      elements.map((el) => {
        if (el.groupId !== groupId) return el
        const { groupId: _, ...rest } = el
        return rest as SceneElement
      })
    ))
  },

  addSection: () => {
    const { activeProjectId, activeSlideIndex, selectedElementIds, activeProject, setEditingId, setSelectedElement } = get()
    if (!activeProjectId) return
    const project = activeProject()
    if (!project) return
    const slide = project.slides[activeSlideIndex]
    if (!slide) return

    let x, y, width, height
    const PADDING = 30

    if (selectedElementIds.length > 0) {
      // Pattern: Magic Wrap
      const selectedElements = slide.elements.filter(el => selectedElementIds.includes(el.id))
      const minX = Math.min(...selectedElements.map(el => el.position.x))
      const minY = Math.min(...selectedElements.map(el => el.position.y))
      const maxX = Math.max(...selectedElements.map(el => el.position.x + el.size.width))
      const maxY = Math.max(...selectedElements.map(el => el.position.y + el.size.height))

      x = minX - PADDING
      y = minY - PADDING
      width = (maxX - minX) + (PADDING * 2)
      height = (maxY - minY) + (PADDING * 2)
    } else {
      // Pattern: Viewport Drop (using slide center as proxy for now)
      width = 400
      height = 300
      x = 1280 / 2 - width / 2
      y = 720 / 2 - height / 2
    }

    const newSection: SceneElement = {
      id: `section-${Math.random().toString(36).substr(2, 9)}`,
      type: 'section',
      position: { x, y },
      size: { width, height },
      rotation: 0,
      opacity: 1,
      zIndex: 1, // Sections always stay at the bottom
      animation: 'fade-in',
      animationDelay: 0,
      content: {
        label: 'Section',
        backgroundColor: 'color-mix(in srgb, var(--ms-accent), transparent 95%)',
        borderColor: 'color-mix(in srgb, var(--ms-accent), transparent 70%)',
        borderStyle: 'dashed',
        borderWidth: 2,
        cornerRadius: 12,
      } as any
    }

    set((s) => ({
      projects: s.projects.map((p) => {
        if (p.id !== activeProjectId) return p
        return {
          ...p,
          slides: p.slides.map((sl, i) =>
            i !== activeSlideIndex
              ? sl
              : { ...sl, elements: [newSection, ...sl.elements] } // Section inserted at the bottom (index 0)
          ),
          updatedAt: Date.now(),
          synced: false
        }
      }),
      activeTool: 'select' // Reset tool after use
    }))

    // Immediate focus for labeling
    setSelectedElement(newSection.id)
    setEditingId(newSection.id)
  },
})
