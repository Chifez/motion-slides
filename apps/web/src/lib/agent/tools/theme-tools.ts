import { z } from 'zod'
import { tool } from 'ai'
import type { ToolContext, ToolResult, ToolStore } from '../engine/types'
import type { TextContent, ShapeContent, LineContent, SectionContent } from '@motionslides/shared'

const THEMES = {
  'linear-obsidian': {
    bg: 'radial-gradient(circle at 50% 0%, #151828 0%, #070709 65%)',
    cardFill: 'rgba(15, 18, 29, 0.78)', cardStroke: '#6366f1', secondaryAccent: '#818cf8', neutralStroke: '#1e2238',
    cardText: '#f8fafc', titleText: '#ffffff', subtitleText: '#94a3b8', lineColor: '#818cf8',
    sectionFill: 'rgba(255,255,255,0.025)', sectionBorder: 'rgba(148,163,184,0.18)',
  },
  'midnight-indigo': {
    bg: '#0b0c16', cardFill: 'rgba(18,20,38,0.7)', cardStroke: '#38bdf8', secondaryAccent: '#6366f1', neutralStroke: 'rgba(255,255,255,0.08)',
    cardText: '#f8fafc', titleText: '#ffffff', subtitleText: '#cbd5e1', lineColor: '#38bdf8',
    sectionFill: 'rgba(255,255,255,0.025)', sectionBorder: 'rgba(255,255,255,0.1)',
  },
  'editorial-ivory': {
    bg: '#fbfbfd', cardFill: '#ffffff', cardStroke: '#2563eb', secondaryAccent: '#0f172a', neutralStroke: '#e2e8f0',
    cardText: '#0f172a', titleText: '#0f172a', subtitleText: '#475569', lineColor: '#2563eb',
    sectionFill: 'rgba(15,23,42,0.025)', sectionBorder: '#e2e8f0',
  },
  'emerald-telemetry': {
    bg: 'radial-gradient(circle at 50% 0%, #0a241c 0%, #040d0a 68%)', cardFill: 'rgba(4,20,15,0.76)', cardStroke: '#10b981', secondaryAccent: '#34d399', neutralStroke: 'rgba(16,185,129,0.15)',
    cardText: '#ecfdf5', titleText: '#ffffff', subtitleText: '#93c5fd', lineColor: '#34d399',
    sectionFill: 'rgba(16,185,129,0.035)', sectionBorder: 'rgba(16,185,129,0.18)',
  },
  'amber-studio': {
    bg: 'radial-gradient(circle at 50% 0%, #261c0d 0%, #0e0b07 68%)', cardFill: 'rgba(28,20,10,0.78)', cardStroke: '#f59e0b', secondaryAccent: '#fbbf24', neutralStroke: 'rgba(245,158,11,0.15)',
    cardText: '#fffbeb', titleText: '#ffffff', subtitleText: '#d4d4d8', lineColor: '#fbbf24',
    sectionFill: 'rgba(245,158,11,0.03)', sectionBorder: 'rgba(245,158,11,0.18)',
  },
  'nordic-light': {
    bg: '#f8fafc',
    cardFill: '#ffffff',
    cardStroke: '#3b82f6',
    cardText: '#1e293b',
    titleText: '#0f172a',
    subtitleText: '#64748b',
    lineColor: '#3b82f6',
    sectionFill: 'rgba(0, 0, 0, 0.02)',
    sectionBorder: 'rgba(59, 130, 246, 0.2)',
    secondaryAccent: '#0f172a', neutralStroke: '#e2e8f0',
  },
  'obsidian-cyan': {
    bg: '#080c14',
    cardFill: 'rgba(6, 182, 212, 0.08)',
    cardStroke: '#06b6d4',
    cardText: '#cffafe',
    titleText: '#ffffff',
    subtitleText: 'rgba(207, 250, 254, 0.7)',
    lineColor: '#06b6d4',
    sectionFill: 'rgba(255, 255, 255, 0.02)',
    sectionBorder: 'rgba(6, 182, 212, 0.25)',
    secondaryAccent: '#22d3ee', neutralStroke: 'rgba(255,255,255,0.1)',
  },
  'emerald-tech': {
    bg: '#06120e',
    cardFill: 'rgba(16, 185, 129, 0.08)',
    cardStroke: '#10b981',
    cardText: '#d1fae5',
    titleText: '#ffffff',
    subtitleText: 'rgba(209, 250, 229, 0.7)',
    lineColor: '#10b981',
    sectionFill: 'rgba(255, 255, 255, 0.02)',
    sectionBorder: 'rgba(16, 185, 129, 0.25)',
    secondaryAccent: '#34d399', neutralStroke: 'rgba(255,255,255,0.1)',
  },
  'cyberpunk-neon': {
    bg: '#0a0614',
    cardFill: 'rgba(236, 72, 153, 0.08)',
    cardStroke: '#ec4899',
    cardText: '#fce7f3',
    titleText: '#ffffff',
    subtitleText: 'rgba(252, 231, 243, 0.7)',
    lineColor: '#ec4899',
    sectionFill: 'rgba(255, 255, 255, 0.02)',
    sectionBorder: 'rgba(236, 72, 153, 0.25)',
    secondaryAccent: '#a855f7', neutralStroke: 'rgba(255,255,255,0.1)',
  },
}

export const themeToolSchemas = {
  applyDeckTheme: tool({
    description: 'Apply a cohesive color palette, background, and typography theme across the entire presentation deck.',
    inputSchema: z.object({
      theme: z.enum(['linear-obsidian', 'midnight-indigo', 'editorial-ivory', 'emerald-telemetry', 'amber-studio', 'nordic-light', 'obsidian-cyan', 'emerald-tech', 'cyberpunk-neon']).describe('60-30-10 semantic palette to apply'),
      typography: z.enum(['Inter', 'Outfit', 'Roboto Mono', 'Merriweather']).optional().default('Inter').describe('Font family to apply to text elements'),
      customAccentColor: z.string().optional().describe('Optional custom accent color hex code'),
    }),
  }),

  harmonizeSlideStyles: tool({
    description: 'Normalize typographic hierarchy (title, subtitle, body font sizes) and spacing across all slides for consistent visual polish.',
    inputSchema: z.object({
      titleFontSize: z.number().optional().default(36).describe('Standardized title font size (px)'),
      subtitleFontSize: z.number().optional().default(18).describe('Standardized subtitle font size (px)'),
      bodyFontSize: z.number().optional().default(14).describe('Standardized body text font size (px)'),
    }),
  }),
}

export type ThemeToolName = keyof typeof themeToolSchemas

export async function executeThemeTool(ctx: ToolContext, toolName: ThemeToolName,
  args: Record<string, unknown>
): Promise<{ success: boolean; data?: unknown; error?: string }> {
  const store = ctx.store
  const activeProjectId = store.activeProjectId
  const project = store.activeProject()

  if (!activeProjectId || !project) {
    return { success: false, error: 'No active project found.' }
  }

  switch (toolName) {
    case 'applyDeckTheme': {
      const { theme, typography = 'Inter', customAccentColor } = args as {
        theme: keyof typeof THEMES
        typography?: string
        customAccentColor?: string
      }

      const t = THEMES[theme] || THEMES['midnight-indigo']
      const lineColor = customAccentColor || t.lineColor

      ctx.setState((s) => ({
        projects: s.projects.map((p) => {
          if (p.id !== activeProjectId) return p
          return {
            ...p,
            slides: p.slides.map((sl) => ({
              ...sl,
              background: t.bg,
              elements: sl.elements.map((el) => {
                if (el.type === 'text') {
                  const tc = el.content as TextContent
                  const isTitle = (tc.fontSize ?? 16) >= 28
                  return {
                    ...el,
                    content: {
                      ...tc,
                      fontFamily: typography,
                      color: isTitle ? t.titleText : t.subtitleText,
                      lineHeight: isTitle ? 1.08 : 1.45,
                      letterSpacing: isTitle ? '-0.02em' : tc.badge ? '0.12em' : tc.letterSpacing,
                    },
                  }
                }

                if (el.type === 'shape') {
                  const sc = el.content as ShapeContent
                  const label = `${sc.label ?? ''} ${sc.sublabel ?? ''}`.toLowerCase()
                  const isData = ['database', 'bucket', 'queue'].includes(sc.shapeType)
                  const isPrimary = ['server', 'cloud'].includes(sc.shapeType) || /api|gateway|core|service/.test(label)
                  const semanticStroke = customAccentColor || (isData ? t.secondaryAccent : isPrimary ? t.cardStroke : t.neutralStroke)
                  return {
                    ...el,
                    content: {
                      ...sc,
                      fill: t.cardFill,
                      stroke: semanticStroke,
                      textColor: t.cardText,
                      glass: !['aws-icon', 'gcp-icon', 'icon'].includes(sc.shapeType),
                      backdropBlur: 12,
                      accentColor: semanticStroke,
                      shadow: isPrimary ? 'glow' : 'sm',
                    },
                  }
                }

                if (el.type === 'line') {
                  const lc = el.content as LineContent
                  return {
                    ...el,
                    content: {
                      ...lc,
                      color: lineColor,
                    },
                  }
                }

                if (el.type === 'section') {
                  const sec = el.content as SectionContent
                  return {
                    ...el,
                    content: {
                      ...sec,
                      backgroundColor: t.sectionFill,
                      borderColor: t.sectionBorder,
                    },
                  }
                }

                return el
              }),
            })),
            updatedAt: Date.now(),
          }
        }),
      }))

      return {
        success: true,
        data: {
          theme,
          typography,
          slideCount: project.slides.length,
          message: `Applied theme "${theme}" and typography "${typography}" across all ${project.slides.length} slides.`,
        },
      }
    }

    case 'harmonizeSlideStyles': {
      const { titleFontSize = 36, subtitleFontSize = 18, bodyFontSize = 14 } = args as {
        titleFontSize?: number
        subtitleFontSize?: number
        bodyFontSize?: number
      }

      let modifiedCount = 0

      ctx.setState((s) => ({
        projects: s.projects.map((p) => {
          if (p.id !== activeProjectId) return p
          return {
            ...p,
            slides: p.slides.map((sl) => ({
              ...sl,
              elements: sl.elements.map((el) => {
                if (el.type === 'text') {
                  const tc = el.content as TextContent
                  const currentSize = tc.fontSize ?? 16
                  let newSize = bodyFontSize
                  if (currentSize >= 28) newSize = titleFontSize
                  else if (currentSize >= 18) newSize = subtitleFontSize

                  if (newSize !== currentSize) {
                    modifiedCount++
                    return {
                      ...el,
                      content: {
                        ...tc,
                        fontSize: newSize,
                      },
                    }
                  }
                }
                return el
              }),
            })),
            updatedAt: Date.now(),
          }
        }),
      }))

      return {
        success: true,
        data: {
          modifiedElements: modifiedCount,
          message: `Harmonized font sizes across ${project.slides.length} slides (${modifiedCount} text elements standardized).`,
        },
      }
    }

    default:
      return { success: false, error: `Unknown theme tool: ${toolName}` }
  }
}
