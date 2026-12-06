import type { Project, Slide } from '@motionslides/shared'

/**
 * Escapes arbitrary strings for safe interpolation inside HTML double-quoted attributes.
 */
export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * Escapes Markdown bracket/backslash characters for link labels.
 */
export function escapeMarkdownLabel(value: string): string {
  return value.replace(/[[\]\\]/g, '\\$&')
}

function sanitizeEmbedSlide(slide: Slide): Slide {
  return {
    id: slide.id,
    name: slide.name,
    background: slide.background,
    elements: slide.elements,
    ...(slide.customWidth !== undefined ? { customWidth: slide.customWidth } : {}),
    ...(slide.customHeight !== undefined ? { customHeight: slide.customHeight } : {}),
    ...(slide.audio ? { audio: slide.audio } : {}),
  }
}

/**
 * Allowlist serializer for read-only embedded presentations (Plan §9.2 & §9.4).
 * Excludes owner IDs, collaborative share keys, local commits, prototype positions,
 * and presenter speaker notes so private editor metadata never ships to public embeds.
 */
export function toPublicEmbedProject(raw: Project): Project {
  return {
    id: raw.id,
    name: raw.name,
    description: raw.description ?? '',
    slides: (raw.slides ?? []).map(sanitizeEmbedSlide),
    transitions: raw.transitions ?? [],
    prototypeLayout: {},
    ...(raw.playbackSettings ? { playbackSettings: raw.playbackSettings } : {}),
    ...(raw.captions ? { captions: raw.captions } : {}),
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    synced: true,
    shareKey: '',
    visibility: raw.visibility,
  }
}
