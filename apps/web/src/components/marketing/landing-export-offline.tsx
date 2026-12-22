import { useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { Database, Film, FileText, Share2, Lock, Smartphone } from 'lucide-react'
import { EASE_OUT, ScrollReveal, TAB_SPRING } from './motion-primitives'

interface DeliveryTab {
  id: 'video' | 'social' | 'docs' | 'share'
  label: string
  badge: string
  title: string
  meta: string
  rows: Array<{ name: string; spec: string }>
}

const DELIVERY_TABS: DeliveryTab[] = [
  {
    id: 'video',
    label: 'MP4 & GIF',
    badge: 'Headless Render Pipeline',
    title: 'Deterministic frame capture',
    meta: 'BullMQ + Chromium Virtual Clock + FFmpeg stdin pipe',
    rows: [
      { name: 'Video (MP4)', spec: '1920×1080 · H.264 + Voiceover & BGM' },
      { name: 'Animated GIF', spec: 'Looping high-palette clip' },
      { name: 'Frame Sync', spec: 'Zero dropped frames via virtual clock' },
    ],
  },
  {
    id: 'social',
    label: 'Social Presets',
    badge: 'Aspect-Aware Reframing',
    title: 'Multi-platform delivery ratios',
    meta: 'Automatic resolution & duration presets before export',
    rows: [
      { name: 'TikTok & IG Reels', spec: '9:16 · 1080×1920 (60s–90s)' },
      { name: 'Instagram Post', spec: '1:1 · 1080×1080 Square' },
      { name: 'YouTube, X & LinkedIn', spec: '16:9 · 1920×1080 Full HD' },
    ],
  },
  {
    id: 'docs',
    label: 'PDF & JSON',
    badge: 'Portable Artifacts',
    title: 'Print-ready decks & portable backups',
    meta: 'Lossless deck snapshots for handouts and versioning',
    rows: [
      { name: 'PDF Document', spec: 'Static multi-page vector handout' },
      { name: 'Project (.motionslides.json)', spec: 'Complete local portable backup' },
      { name: 'IndexedDB Persistence', spec: 'Works 100% offline in the browser' },
    ],
  },
  {
    id: 'share',
    label: 'Share & Embed',
    badge: 'Access Control',
    title: 'Scoped links & iframe embeds',
    meta: 'Cryptographic keys with instant revocation and rotation',
    rows: [
      { name: 'View-Only Link', spec: 'Presenter / viewer overlay + captions' },
      { name: 'Collaborative Edit', spec: 'Opt-in edit link with key rotation' },
      { name: 'Iframe Embed (/embed)', spec: 'Responsive 16:9 player with autoplay' },
    ],
  },
]

const DELIVERY_HIGHLIGHTS = [
  {
    icon: Film,
    label: 'MP4 & Looping GIF',
    desc: 'Frame-accurate headless Chromium capture piped straight to FFmpeg with mixed voiceover.',
  },
  {
    icon: Smartphone,
    label: 'One-Click Social Presets',
    desc: 'Export tailored 9:16, 1:1, and 16:9 cuts for TikTok, Reels, YouTube, X, and LinkedIn.',
  },
  {
    icon: FileText,
    label: 'PDF & Portable JSON',
    desc: 'Generate clean slide PDFs or export your full project schema for offline archiving.',
  },
  {
    icon: Share2,
    label: 'Link Sharing & Iframe Embeds',
    desc: 'Toggle view-only or collaborative links, rotate keys anytime, or embed live decks.',
  },
] as const

export function LandingExportOffline() {
  const [activeTab, setActiveTab] = useState<DeliveryTab['id']>('video')
  const shouldReduceMotion = useReducedMotion()

  const active = DELIVERY_TABS.find((t) => t.id === activeTab) ?? DELIVERY_TABS[0]

  return (
    <section id="export" className="max-w-[1120px] mx-auto px-[16px] sm:px-[24px] py-[64px] md:py-[104px]">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[32px] lg:gap-[48px] items-center">
        {/* Left: Interactive Export & Delivery Inspector */}
        <div className="order-2 lg:order-1 flex flex-col gap-[14px]">
          <ScrollReveal y={48} scale={0.95} duration={0.62} clip>
          <div className="rounded-[16px] border border-white/[0.08] bg-[#0C0C0F] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] overflow-hidden">
            {/* Inspector Tabs */}
            <div className="flex items-center gap-[4px] px-[12px] py-[10px] border-b border-white/[0.06] bg-[#09090C] overflow-x-auto">
              {DELIVERY_TABS.map((tab) => {
                const selected = tab.id === activeTab
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative px-[10px] py-[6px] rounded-[7px] text-[11px] font-medium border-none bg-transparent cursor-pointer transition-[transform,color] duration-150 active:scale-[0.97] whitespace-nowrap ${
                      selected
                        ? 'text-white'
                        : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="delivery-tab-pill"
                        transition={shouldReduceMotion ? { duration: 0.01 } : TAB_SPRING}
                        className="absolute inset-0 rounded-[7px] bg-white/[0.09]"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                )
              })}
            </div>

            {/* Inspector Body */}
            <div className="p-[16px] sm:p-[22px] min-h-[236px] flex flex-col justify-between">
              <AnimatePresence mode="wait">
                <motion.div
                  key={active.id}
                  initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.16, ease: EASE_OUT }}
                  className="flex flex-col gap-[16px]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-[8px] mb-[6px]">
                      <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-blue-400">
                        {active.badge}
                      </span>
                      <span className="w-[6px] h-[6px] rounded-full bg-emerald-500 shrink-0" />
                    </div>
                    <h3 className="text-[16px] font-semibold text-zinc-100 m-0">
                      {active.title}
                    </h3>
                    <p className="font-mono text-[11px] text-zinc-500 mt-[4px] m-0">
                      {active.meta}
                    </p>
                  </div>

                  <div className="flex flex-col gap-[8px]">
                    {active.rows.map((row) => (
                      <div
                        key={row.name}
                        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-[3px] sm:gap-[12px] rounded-[8px] border border-white/[0.06] bg-[#121216] px-[12px] py-[10px]"
                      >
                        <span className="text-[12px] font-medium text-zinc-200">
                          {row.name}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-400 sm:shrink-0 sm:text-right">
                          {row.spec}
                        </span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
          </ScrollReveal>

          {/* Local-first status row */}
          <ScrollReveal y={28} scale={1} delay={0.14} duration={0.5} amount={0.3}>
          <div className="rounded-[12px] border border-white/[0.08] bg-[#0C0C0F] px-[14px] sm:px-[16px] py-[12px] flex items-center justify-between gap-[12px]">
            <div className="flex items-center gap-[10px] min-w-0">
              <div className="w-[30px] h-[30px] rounded-[8px] border border-white/[0.08] bg-[#121216] flex items-center justify-center shrink-0 text-zinc-400">
                <Database size={13} />
              </div>
              <div className="min-w-0">
                <p className="text-[12px] font-medium text-zinc-200 m-0">
                  IndexedDB + Optional Cloud Sync
                </p>
                <p className="font-mono text-[10px] leading-[1.45] text-zinc-500 m-0">
                  Edit offline anytime · Syncs to PostgreSQL on sign-in
                </p>
              </div>
            </div>
            <Lock size={13} className="text-zinc-600 shrink-0" />
          </div>
          </ScrollReveal>
        </div>

        {/* Right: Narrative */}
        <div className="order-1 lg:order-2">
          <ScrollReveal y={24} scale={1} duration={0.48}>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-500 mb-[12px]">
              05 / DELIVERY &amp; EXPORT
            </p>
          </ScrollReveal>
          <ScrollReveal y={28} scale={1} delay={0.08} duration={0.56}>
            <h2 className="text-[clamp(28px,4vw,44px)] font-semibold tracking-[-0.03em] leading-[1.08] text-white mb-[16px]">
              Local-first editing. Frame-accurate video export.
            </h2>
          </ScrollReveal>
          <ScrollReveal y={24} scale={1} delay={0.15} duration={0.52}>
            <p className="text-[16px] leading-[1.6] text-zinc-400 mb-[28px]">
              Start immediately with zero signup—projects save locally in IndexedDB and sync to PostgreSQL when you sign in. Share live links, embed anywhere, or render deterministic video via headless Chromium and FFmpeg.
            </p>
          </ScrollReveal>

          <div className="grid grid-cols-1 gap-[14px]">
            {DELIVERY_HIGHLIGHTS.map((item, idx) => {
              const Icon = item.icon
              return (
                <motion.div
                  key={item.label}
                  initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 24 }}
                  whileInView={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{
                    duration: shouldReduceMotion ? 0.18 : 0.48,
                    delay: shouldReduceMotion ? 0 : idx * 0.09,
                    ease: EASE_OUT,
                  }}
                  className="flex items-start gap-[12px]"
                >
                  <div className="w-[32px] h-[32px] rounded-[8px] bg-[#0C0C0F] border border-white/[0.08] flex items-center justify-center text-zinc-400 shrink-0 mt-[2px]">
                    <Icon size={14} />
                  </div>
                  <div>
                    <p className="text-[13px] font-medium text-zinc-100 m-0">
                      {item.label}
                    </p>
                    <p className="text-[12px] leading-[1.5] text-zinc-400 mt-[2px] m-0">
                      {item.desc}
                    </p>
                  </div>
                </motion.div>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
