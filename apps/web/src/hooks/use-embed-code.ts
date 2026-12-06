import { useState } from 'react'
import type { Project } from '@motionslides/shared'
import { escapeHtmlAttr, escapeMarkdownLabel } from '@/lib/embed-dto'

interface UseEmbedCodeParams {
  project: Project
  embedTheme: 'dark' | 'light'
  autoplay: boolean
  loop: boolean
  controls: boolean
}

const EMBED_FOOTER_HEIGHT_PX = 44

export function useEmbedCode({
  project,
  embedTheme,
  autoplay,
  loop,
  controls,
}: UseEmbedCodeParams) {
  const [activeTab, setActiveTab] = useState<'iframe' | 'markdown'>('iframe')
  const [copied, setCopied] = useState(false)

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://motionslides.app'
  const query = new URLSearchParams({
    theme: embedTheme,
    autoplay: String(autoplay),
    loop: String(loop),
    controls: String(controls),
  })
  const embedUrl = `${origin}/embed/${encodeURIComponent(project.id)}?${query.toString()}`

  const rawTitle = (project.name || 'Presentation').trim()
  const escapedTitle = escapeHtmlAttr(`${rawTitle} — MotionSlides`)
  const escapedUrl = escapeHtmlAttr(embedUrl)
  const borderTone = embedTheme === 'light' ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.08)'
  const surfaceBg = embedTheme === 'light' ? '#f4f4f5' : '#000000'
  const aspectPadding = controls
    ? `calc(56.25% + ${EMBED_FOOTER_HEIGHT_PX}px)`
    : '56.25%'

  const iframeCode = [
    `<div style="position: relative; width: 100%; padding-top: ${aspectPadding}; overflow: hidden; border-radius: 12px; border: 1px solid ${borderTone}; background: ${surfaceBg};">`,
    `  <iframe src="${escapedUrl}" title="${escapedTitle}" loading="lazy" allow="fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" style="position: absolute; inset: 0; width: 100%; height: 100%; border: 0;"></iframe>`,
    `</div>`,
  ].join('\n')

  const markdownLabel = escapeMarkdownLabel(rawTitle)
  const markdownCode = `[View "${markdownLabel}" — Interactive Presentation on MotionSlides](${embedUrl})`

  async function handleCopy() {
    const textToCopy = activeTab === 'iframe' ? iframeCode : markdownCode
    try {
      await navigator.clipboard.writeText(textToCopy)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error('Failed to copy to clipboard', err)
    }
  }

  return {
    activeTab,
    setActiveTab,
    copied,
    handleCopy,
    iframeCode,
    markdownCode,
    embedUrl,
  }
}
