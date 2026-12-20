import { useEffect, useRef, useState } from 'react'
import { motion, useInView, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion'
import { Layers, Mic, GitFork, Sparkles } from 'lucide-react'
import { EASE_OUT, MAGIC_SPRING, ScrollReveal, TAB_SPRING } from './motion-primitives'

function MagicMoveVisual() {
  const [step, setStep] = useState<'01' | '02'>('01')
  const shouldReduceMotion = useReducedMotion()
  const transition = shouldReduceMotion ? { duration: 0.01 } : MAGIC_SPRING

  const nodes =
    step === '01'
      ? [
        { id: 'api', label: 'API', left: '10%', top: '34%' },
        { id: 'worker', label: 'Worker', left: '41%', top: '34%' },
        { id: 'db', label: 'Postgres', left: '72%', top: '34%' },
      ]
      : [
        { id: 'api', label: 'API', left: '12%', top: '16%' },
        { id: 'worker', label: 'Worker', left: '54%', top: '16%' },
        { id: 'db', label: 'Postgres', left: '34%', top: '58%' },
      ]

  const pathOne = step === '01' ? 'M 22 48 L 48 48' : 'M 26 28 L 58 28'
  const pathTwo = step === '01' ? 'M 55 48 L 78 48' : 'M 64 38 L 48 64'

  return (
    <div className="relative h-[208px] w-full rounded-[12px] border border-white/[0.08] bg-[#070709] p-[12px] overflow-hidden flex flex-col justify-between">
      <div className="flex items-center justify-between z-10">
        <span className="font-mono text-[10px] text-zinc-500">layoutId morph</span>
        <div
          role="tablist"
          aria-label="Magic Move slide preview"
          className="inline-flex items-center rounded-[8px] border border-white/[0.08] bg-[#0C0C0F] p-[2px]"
        >
          {(['01', '02'] as const).map((id) => {
            const active = step === id
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStep(id)}
                className={`relative px-[8px] py-[3px] rounded-[6px] font-mono text-[10px] font-medium border-none bg-transparent cursor-pointer transition-[transform,color] duration-150 active:scale-[0.97] ${active ? 'text-blue-400' : 'text-zinc-500 hover:text-zinc-300'
                  }`}
              >
                {active && (
                  <motion.span
                    layoutId="pillar-magic-tab"
                    transition={shouldReduceMotion ? { duration: 0.01 } : TAB_SPRING}
                    className="absolute inset-0 rounded-[6px] bg-blue-500/15"
                  />
                )}
                <span className="relative z-10">Slide {id}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="relative flex-1 w-full">
        {/* Subtle dot matrix */}
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage: 'radial-gradient(circle, #ffffff 1px, transparent 1px)',
            backgroundSize: '16px 16px',
          }}
        />
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <motion.path
            d={pathOne}
            fill="none"
            stroke="rgba(96,165,250,0.45)"
            strokeWidth="1.25"
            strokeDasharray="3 3"
            vectorEffect="non-scaling-stroke"
            initial={{ d: pathOne }}
            animate={{ d: pathOne }}
            transition={shouldReduceMotion ? { duration: 0.01 } : { duration: 0.45, ease: EASE_OUT }}
          />
          <motion.path
            d={pathTwo}
            fill="none"
            stroke="rgba(96,165,250,0.45)"
            strokeWidth="1.25"
            strokeDasharray="3 3"
            vectorEffect="non-scaling-stroke"
            initial={{ d: pathTwo }}
            animate={{ d: pathTwo }}
            transition={shouldReduceMotion ? { duration: 0.01 } : { duration: 0.45, ease: EASE_OUT }}
          />
        </svg>
        {nodes.map((node) => (
          <motion.div
            key={node.id}
            layout
            transition={transition}
            style={{ left: node.left, top: node.top }}
            className="absolute w-[74px] h-[36px] rounded-[8px] border border-white/[0.12] bg-[#121216] flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] z-10"
          >
            <span className="font-mono text-[11px] font-medium text-zinc-200">{node.label}</span>
          </motion.div>
        ))}
      </div>
    </div>
  )
}

function DiagramChartVisual() {
  const shouldReduceMotion = useReducedMotion()
  const [activeBarIndex, setActiveBarIndex] = useState<number | null>(null)
  const bars = [
    { label: 'p50', value: '18ms', height: '38%' },
    { label: 'p90', value: '42ms', height: '58%' },
    { label: 'p95', value: '68ms', height: '74%' },
    { label: 'p99', value: '142ms', height: '92%' },
  ]

  const activeBar = activeBarIndex !== null ? bars[activeBarIndex] : null

  return (
    <div className="relative h-[208px] w-full rounded-[12px] border border-white/[0.08] bg-[#070709] p-[14px] flex items-stretch gap-[12px] overflow-hidden">
      {/* Architecture tier */}
      <div className="flex-1 rounded-[10px] border border-dashed border-white/[0.14] bg-white/[0.02] p-[10px] flex flex-col justify-between">
        <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-zinc-400">
          Processing Tier
        </span>
        <div className="flex items-center justify-center gap-[6px] my-auto">
          {['Gateway', 'Queue', 'Worker'].map((label, i) => (
            <div key={label} className="flex items-center gap-[6px] shrink-0">
              <div className="rounded-[6px] border border-white/[0.1] bg-[#121216] px-[8px] py-[6px] text-center">
                <span className="font-mono text-[10px] text-zinc-200 block leading-none">{label}</span>
              </div>
              {i < 2 && (
                <motion.svg
                  aria-hidden="true"
                  viewBox="0 0 16 10"
                  className="w-[16px] min-w-[16px] h-[10px] text-zinc-500 shrink-0"
                  initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, x: -3 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, amount: 0.4 }}
                  transition={{
                    duration: shouldReduceMotion ? 0.01 : 0.28,
                    delay: shouldReduceMotion ? 0 : i * 0.06,
                    ease: EASE_OUT,
                  }}
                >
                  <path
                    d="M 1 5 L 13 5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.25"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 10 2 L 13.5 5 L 10 8"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.25"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </motion.svg>
              )}
            </div>
          ))}
        </div>
        <span className="font-mono text-[9px] text-zinc-600">Port-snapped · ELK</span>
      </div>

      {/* Native chart card */}
      <div className="w-[116px] shrink-0 rounded-[10px] border border-white/[0.08] bg-[#0C0C0F] p-[10px] flex flex-col justify-between">
        <div className="flex items-center justify-between gap-[4px]">
          <span className="font-mono text-[9px] text-zinc-400">
            {activeBar ? activeBar.label : 'Latency'}
          </span>
          <span className={`font-mono text-[9px] tabular-nums ${activeBar ? 'text-blue-400' : 'text-zinc-600'}`}>
            {activeBar ? activeBar.value : 'ms'}
          </span>
        </div>
        <div className="flex items-end gap-[6px] h-[82px] pt-[8px]">
          {bars.map((bar, idx) => {
            const isHighlighted = activeBarIndex === idx || (activeBarIndex === null && idx === 3)
            return (
              <button
                key={bar.label}
                type="button"
                aria-label={`${bar.label} latency ${bar.value}`}
                onMouseEnter={() => setActiveBarIndex(idx)}
                onMouseLeave={() => setActiveBarIndex(null)}
                onFocus={() => setActiveBarIndex(idx)}
                onBlur={() => setActiveBarIndex(null)}
                className="flex-1 h-full flex flex-col items-center justify-end gap-[4px] bg-transparent border-none p-0 cursor-pointer"
              >
                <motion.div
                  style={{ height: bar.height, transformOrigin: 'bottom' }}
                  initial={shouldReduceMotion ? false : { scaleY: 0 }}
                  whileInView={{ scaleY: 1 }}
                  viewport={{ once: true, amount: 0.5 }}
                  transition={{
                    duration: shouldReduceMotion ? 0.01 : 0.44,
                    delay: shouldReduceMotion ? 0 : idx * 0.06,
                    ease: EASE_OUT,
                  }}
                  className={`w-full rounded-t-[3px] transition-colors duration-150 ${isHighlighted
                    ? 'bg-blue-500/80 border-t border-blue-400/70'
                    : 'bg-zinc-700/80 border-t border-zinc-500/40'
                    }`}
                />
                <span className="font-mono text-[8px] text-zinc-600 leading-none">{bar.label}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function AudioTimelineVisual() {
  const shouldReduceMotion = useReducedMotion()
  const rawPct = useMotionValue(58)
  const smoothPct = useSpring(rawPct, { stiffness: 320, damping: 32 })
  const playheadLeft = useTransform(smoothPct, (v) => `${v}%`)
  const waveform = [24, 52, 38, 76, 44, 68, 86, 48, 62, 30, 74, 58, 42, 82, 54, 36, 66, 40, 56, 32]

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (shouldReduceMotion) return
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width <= 0) return
    const pct = ((e.clientX - rect.left) / rect.width) * 100
    rawPct.set(Math.min(94, Math.max(8, pct)))
  }

  const handlePointerLeave = () => {
    if (shouldReduceMotion) return
    rawPct.set(58)
  }

  return (
    <div className="relative h-[208px] w-full rounded-[12px] border border-white/[0.08] bg-[#070709] p-[14px] flex flex-col justify-between overflow-hidden">
      {/* Ruler */}
      <div className="flex items-center justify-between pl-[84px] pr-[6px] border-b border-white/[0.06] pb-[6px] font-mono text-[9px] text-zinc-600">
        <span>00:00</span>
        <span className="text-zinc-500 hidden sm:inline">Hover to scrub</span>
        <span>00:10</span>
      </div>

      {/* Tracks */}
      <div
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className="relative flex-1 flex flex-col justify-center gap-[10px] py-[6px] cursor-crosshair"
      >
        {/* Playhead */}
        <motion.div
          aria-hidden="true"
          style={{ left: shouldReduceMotion ? '58%' : playheadLeft }}
          className="absolute top-0 bottom-0 w-px bg-blue-500 z-10 pointer-events-none"
        >
          <div className="w-[7px] h-[7px] -ml-[3px] rounded-full bg-blue-500" />
        </motion.div>

        {/* Track 1: Slides */}
        <div className="flex items-center gap-[10px]">
          <span className="w-[74px] shrink-0 font-mono text-[10px] text-zinc-500 truncate">Slides</span>
          <div className="flex-1 grid grid-cols-3 gap-[4px] h-[24px]">
            {['Intro', 'Architecture', 'Metrics'].map((s) => (
              <div
                key={s}
                className="rounded-[5px] border border-white/[0.08] bg-[#121216] px-[6px] flex items-center"
              >
                <span className="font-mono text-[9px] text-zinc-400 truncate">{s}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Track 2: Voiceover */}
        <div className="flex items-center gap-[10px]">
          <span className="w-[74px] shrink-0 font-mono text-[10px] text-zinc-300 truncate">Voiceover</span>
          <div className="flex-1 h-[28px] rounded-[5px] border border-white/[0.1] bg-[#121216] px-[8px] flex items-center gap-[3px]">
            {waveform.map((pct, i) => (
              <span
                key={i}
                style={{ height: `${pct}%` }}
                className="flex-1 rounded-[1px] bg-zinc-400/75"
              />
            ))}
          </div>
        </div>

        {/* Track 3: Captions */}
        <div className="flex items-center gap-[10px]">
          <span className="w-[74px] shrink-0 font-mono text-[10px] text-zinc-500 truncate">Captions</span>
          <div className="flex-1 grid grid-cols-2 gap-[6px] h-[22px]">
            <div className="rounded-[5px] border border-white/[0.06] bg-white/[0.02] px-[6px] flex items-center">
              <span className="font-mono text-[9px] text-zinc-500 truncate">“Traffic enters the edge...”</span>
            </div>
            <div className="rounded-[5px] border border-white/[0.06] bg-white/[0.02] px-[6px] flex items-center">
              <span className="font-mono text-[9px] text-zinc-500 truncate">“Workers scale via queue...”</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function PrototypeFlowVisual() {
  const shouldReduceMotion = useReducedMotion()
  const [focusedNode, setFocusedNode] = useState<'01' | '02' | '03' | '04'>('02')

  const nodes = [
    { id: '01' as const, label: '01 Intro', x: 14, y: 58 },
    { id: '02' as const, label: '02 Arch', x: 118, y: 26 },
    { id: '03' as const, label: '03 Metrics', x: 244, y: 26 },
    { id: '04' as const, label: '04 Deep Dive', x: 244, y: 94 },
  ]

  const activeBranchPath =
    focusedNode === '03'
      ? 'M 198 42 L 244 42'
      : focusedNode === '04'
        ? 'M 198 46 C 222 46, 218 110, 244 110'
        : null

  return (
    <div className="relative h-[208px] w-full rounded-[12px] border border-white/[0.08] bg-[#070709] p-[14px] flex flex-col justify-between overflow-hidden">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] text-zinc-500">Click node to inspect trigger</span>
        <span className="font-mono text-[10px] text-zinc-400">
          {focusedNode === '04' ? 'Hotspot → Slide 04' : `Slide ${focusedNode} active`}
        </span>
      </div>

      <div className="relative flex-1 w-full">
        <svg viewBox="0 0 360 132" className="w-full h-full">
          {/* Connecting paths */}
          <motion.path
            d="M 88 74 C 102 74, 102 42, 118 42"
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.2"
            initial={shouldReduceMotion ? { pathLength: 1 } : { pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true, amount: 0.5 }}
            transition={{ duration: shouldReduceMotion ? 0.01 : 0.5, delay: 0, ease: EASE_OUT }}
          />
          <motion.path
            d="M 198 42 L 244 42"
            fill="none"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.2"
            initial={shouldReduceMotion ? { pathLength: 1 } : { pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true, amount: 0.5 }}
            transition={{ duration: shouldReduceMotion ? 0.01 : 0.5, delay: shouldReduceMotion ? 0 : 0.08, ease: EASE_OUT }}
          />
          <motion.path
            d="M 198 46 C 222 46, 218 110, 244 110"
            fill="none"
            stroke="rgba(255,255,255,0.18)"
            strokeWidth="1.2"
            strokeDasharray="4 3"
            initial={shouldReduceMotion ? { pathLength: 1 } : { pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true, amount: 0.5 }}
            transition={{ duration: shouldReduceMotion ? 0.01 : 0.5, delay: shouldReduceMotion ? 0 : 0.16, ease: EASE_OUT }}
          />
          {activeBranchPath && (
            <motion.path
              key={focusedNode}
              d={activeBranchPath}
              fill="none"
              stroke="#3B82F6"
              strokeWidth="1.6"
              strokeDasharray={focusedNode === '04' ? '4 3' : undefined}
              initial={shouldReduceMotion ? { pathLength: 1 } : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: shouldReduceMotion ? 0.01 : 0.35, ease: EASE_OUT }}
            />
          )}
        </svg>

        {nodes.map((node) => {
          const active = focusedNode === node.id
          return (
            <button
              key={node.id}
              type="button"
              onClick={() => setFocusedNode(node.id)}
              style={{ left: `${(node.x / 360) * 100}%`, top: `${(node.y / 132) * 100}%` }}
              className={`absolute h-[30px] px-[10px] rounded-[7px] font-mono text-[10px] font-medium cursor-pointer transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.97] whitespace-nowrap ${active
                ? 'bg-blue-500/15 border border-blue-500/60 text-blue-300'
                : 'bg-[#121216] border border-white/[0.1] text-zinc-300 hover:border-white/[0.22]'
                }`}
            >
              {node.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

const CAPABILITIES = [
  {
    id: 'magic-move',
    shortLabel: 'Magic Move',
    icon: Sparkles,
    eyebrow: 'Magic Move Motion Engine',
    headline: 'Identity-based transitions, zero keyframes.',
    body: 'Elements carry persistent IDs across slides. MotionSlides computes geometry deltas and springs every node, connector, and frame into place.',
    visual: MagicMoveVisual,
  },
  {
    id: 'diagrams',
    shortLabel: 'Diagrams & Charts',
    icon: Layers,
    eyebrow: 'Architecture, Code & Native Charts',
    headline: 'Diagrams, native charts, and cloud icons.',
    body: 'Compose VPC sections, port-snapped elbow connectors, AWS & GCP icons, Shiki code blocks, and Bar, Line, Area, or Pie charts on a normalized 16:9 canvas.',
    visual: DiagramChartVisual,
  },
  {
    id: 'audio',
    shortLabel: 'Audio & Captions',
    icon: Mic,
    eyebrow: 'Multi-Track Audio, Voiceover & Captions',
    headline: 'Narrate with built-in AI or ElevenLabs BYOK.',
    body: 'Record voiceovers in-browser, generate narration with Cloudflare AI out of the box—or bring your ElevenLabs key—layer ducking background music, and auto-sync captions.',
    visual: AudioTimelineVisual,
  },
  {
    id: 'prototype',
    shortLabel: 'Prototype Flows',
    icon: GitFork,
    eyebrow: 'Prototype Flows & Presenter Mode',
    headline: 'Non-linear flows and live presenter controls.',
    body: 'Link slides and clickable hotspots on the Prototype graph, then present fullscreen with speaker notes, timed captions, and auto-hiding controls.',
    visual: PrototypeFlowVisual,
  },
] as const

interface PillarCardProps {
  card: (typeof CAPABILITIES)[number]
  index: number
  shouldReduceMotion: boolean
  onInView: (index: number) => void
  registerRef: (el: HTMLElement | null) => void
}

function PillarCard({ card, index, shouldReduceMotion, onInView, registerRef }: PillarCardProps) {
  const ref = useRef<HTMLElement>(null)
  const inView = useInView(ref, { margin: '-40% 0px -40% 0px' })
  const Icon = card.icon
  const Visual = card.visual

  useEffect(() => {
    if (inView) onInView(index)
  }, [inView, index, onInView])

  return (
    <motion.article
      ref={(el) => {
        ref.current = el
        registerRef(el)
      }}
      initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 48, scale: 0.96 }}
      whileInView={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: shouldReduceMotion ? 0.2 : 0.62, ease: EASE_OUT }}
      className="rounded-[16px] border border-white/[0.08] bg-[#0C0C0F] p-[28px] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] flex flex-col justify-between gap-[24px]"
    >
      <Visual />

      <div>
        <div className="inline-flex items-center gap-[6px] text-zinc-400 mb-[10px]">
          <Icon size={13} className="text-zinc-500" />
          <span className="font-mono text-[11px] font-medium text-zinc-400">
            {card.eyebrow}
          </span>
        </div>

        <h3 className="text-[20px] font-semibold tracking-[-0.02em] leading-[1.25] text-zinc-100 mb-[8px]">
          {card.headline}
        </h3>
        <p className="text-[14px] leading-[1.6] text-zinc-400">
          {card.body}
        </p>
      </div>
    </motion.article>
  )
}

export function LandingPillars() {
  const shouldReduceMotion = Boolean(useReducedMotion())
  const [activePillarIndex, setActivePillarIndex] = useState(0)
  const cardRefs = useRef<Array<HTMLElement | null>>([])

  const handleIndexClick = (index: number) => {
    setActivePillarIndex(index)
    cardRefs.current[index]?.scrollIntoView({ behavior: shouldReduceMotion ? 'auto' : 'smooth', block: 'center' })
  }

  return (
    <section id="capabilities" className="max-w-[1160px] mx-auto px-[24px] py-[104px]">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-[40px] lg:gap-[56px] items-start">
        {/* Sticky Left Narrative & Index */}
        <div className={`lg:col-span-5 ${shouldReduceMotion ? '' : 'lg:sticky lg:top-[112px]'}`}>
          <ScrollReveal y={24} scale={1} duration={0.5}>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-500 mb-[12px]">
              01 / ENGINE
            </p>
          </ScrollReveal>
          <ScrollReveal y={32} scale={1} delay={0.07} duration={0.58}>
            <h2 className="text-[clamp(28px,4vw,44px)] font-semibold tracking-[-0.03em] leading-[1.08] text-white mb-[14px]">
              Every primitive technical decks actually need.
            </h2>
          </ScrollReveal>
          <ScrollReveal y={24} scale={1} delay={0.14} duration={0.54}>
            <p className="text-[16px] leading-[1.6] text-zinc-400 mb-[32px]">
              No glued-together screenshots or generic dissolves. Motion, diagrams, narration, and flows are native primitives.
            </p>
          </ScrollReveal>

          <nav aria-label="Engine capabilities" className="hidden lg:flex flex-col gap-[2px] border-l border-white/[0.08]">
            {CAPABILITIES.map((card, index) => {
              const isActive = activePillarIndex === index
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => handleIndexClick(index)}
                  className={`relative text-left pl-[18px] py-[10px] border-none bg-transparent cursor-pointer transition-[color,transform] duration-200 active:scale-[0.99] flex items-center gap-[10px] ${
                    isActive ? 'text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="engine-index-indicator"
                      transition={shouldReduceMotion ? { duration: 0.01 } : TAB_SPRING}
                      className="absolute -left-[1.5px] top-[6px] bottom-[6px] w-[2px] rounded-full bg-blue-400"
                    />
                  )}
                  <span className={`font-mono text-[11px] tabular-nums ${isActive ? 'text-blue-400' : 'text-zinc-600'}`}>
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="text-[14px] font-medium">{card.shortLabel}</span>
                </button>
              )
            })}
          </nav>
        </div>

        {/* Scrolling Staggered Cards */}
        <div className="lg:col-span-7 flex flex-col gap-[24px]">
          {CAPABILITIES.map((card, index) => (
            <PillarCard
              key={card.id}
              card={card}
              index={index}
              shouldReduceMotion={shouldReduceMotion}
              onInView={setActivePillarIndex}
              registerRef={(el) => {
                cardRefs.current[index] = el
              }}
            />
          ))}
        </div>
      </div>
    </section>
  )
}
