import type { StateCreator } from 'zustand'
import type { EditorState } from '../editor-store'
import { getStorageItem, setStorageItem } from '@/lib/safe-storage'

export interface TourStep {
  selector: string | null
  title: string
  content: string
}

export type TourType = 'dashboard' | 'editor'

export interface OnboardingSlice {
  isOnboardingActive: boolean
  onboardingStep: number
  onboardingTourType: TourType | null
  startOnboarding: (type: TourType) => void
  nextOnboardingStep: () => void
  prevOnboardingStep: () => void
  completeOnboarding: () => void
  isTourCompleted: (userId: string, type: TourType) => boolean
}

export const DASHBOARD_STEPS: TourStep[] = [
  {
    selector: null,
    title: "Welcome to MotionSlides! ✦",
    content: "Let's take a quick 1-minute tour to help you get the most out of our motion-first presentation engine."
  },
  {
    selector: "#tour-templates-section",
    title: "Start From a Curated Template",
    content: "Pick from pitch decks, architecture reviews, product launches, and QBRs — preview every slide and start editing with zero AI tokens."
  },
  {
    selector: "#tour-new-project",
    title: "Or Create a Blank Deck",
    content: "Click here anytime to start from a clean canvas. Everything works local-first and syncs to the cloud automatically."
  }
]

export const EDITOR_STEPS: TourStep[] = [
  {
    selector: null,
    title: "Meet the Workspace 🎨",
    content: "Welcome to the slide editor! Let's walk through the core parts of the interface so you can build slides that move."
  },
  {
    selector: "#tour-slide-panel",
    title: "Slides & States Panel",
    content: "Slides are scene states, not static pages. When you change elements from one slide to another, they morph smoothly."
  },
  {
    selector: "#tour-canvas-stage",
    title: "The Canvas Stage",
    content: "Drag and position shapes, double-click to edit text, or connect shapes to create architecture flowcharts."
  },
  {
    selector: "#tour-inspector-panel",
    title: "Inspector Panel",
    content: "Use this panel to customize colors, font sizes, transitions, code blocks, and layout properties for the selected elements."
  },
  {
    selector: "#tour-ai-chat-button",
    title: "AI Chat Assistant",
    content: "Need help structuring content or generating shapes? Ask the AI to build slides, format code, or design flowcharts for you."
  },
  {
    selector: "#tour-present-button",
    title: "Present & Presenter View",
    content: "Ready to present? Hit Present for full-screen Magic Move playback, or open Presenter View for speaker notes, next-slide preview, and a live timer."
  }
]

export const createOnboardingSlice: StateCreator<
  EditorState,
  [],
  [],
  OnboardingSlice
> = (set, get) => ({
  isOnboardingActive: false,
  onboardingStep: 0,
  onboardingTourType: null,

  startOnboarding: (type) => {
    set({
      isOnboardingActive: true,
      onboardingStep: 0,
      onboardingTourType: type
    })
  },

  nextOnboardingStep: () => {
    const { onboardingStep, onboardingTourType } = get()
    if (!onboardingTourType) return
    const maxSteps = onboardingTourType === 'dashboard' ? DASHBOARD_STEPS.length : EDITOR_STEPS.length
    if (onboardingStep < maxSteps - 1) {
      const nextStep = onboardingStep + 1
      set({ onboardingStep: nextStep })
    } else {
      get().completeOnboarding()
    }
  },

  prevOnboardingStep: () => {
    const { onboardingStep, onboardingTourType } = get()
    if (onboardingStep > 0) {
      const prevStep = onboardingStep - 1
      set({ onboardingStep: prevStep })
    }
  },

  completeOnboarding: () => {
    const { user, onboardingTourType } = get()
    if (onboardingTourType) {
      // 1. Device-wide flag: never show again on this browser once completed or dismissed
      setStorageItem(`ms-onboarded-${onboardingTourType}`, 'true')
      setStorageItem(`ms-onboarded-guest-${onboardingTourType}`, 'true')
      
      // 2. User-specific flag if authenticated
      if (user?.id) {
        setStorageItem(`ms-onboarded-${user.id}-${onboardingTourType}`, 'true')
      }
      
      if (typeof window !== 'undefined') {
        sessionStorage.setItem(`ms-dismissed-${onboardingTourType}`, 'true')
      }
    }

    set({
      isOnboardingActive: false,
      onboardingStep: 0,
      onboardingTourType: null
    })
  },

  isTourCompleted: (userId, type) => {
    // 1. Check device-level completion first
    if (getStorageItem(`ms-onboarded-${type}`) === 'true') return true
    if (getStorageItem(`ms-onboarded-guest-${type}`) === 'true') return true
    // 2. Check user-specific key
    if (userId && getStorageItem(`ms-onboarded-${userId}-${type}`) === 'true') return true
    return false
  }
})
