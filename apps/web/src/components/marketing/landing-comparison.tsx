import { motion, useReducedMotion } from 'framer-motion'
import { Check, X, Minus } from 'lucide-react'
import { EASE_OUT, ScrollReveal } from './motion-primitives'

type CellValue = true | false | 'partial'

interface Feature {
  name: string
  motionslides: CellValue
  keynote: CellValue
  gamma: CellValue
  slidev: CellValue
}

const FEATURES: Feature[] = [
  { name: 'Identity-based Magic Move & spring physics', motionslides: true, keynote: 'partial', gamma: false, slidev: false },
  { name: 'Syntax-token code diff morphing (Shiki)', motionslides: true, keynote: false, gamma: false, slidev: 'partial' },
  { name: 'Architecture diagrams, VPC sections & auto-routing', motionslides: true, keynote: 'partial', gamma: false, slidev: false },
  { name: 'Native Git branching, commits & visual diffs', motionslides: true, keynote: false, gamma: false, slidev: 'partial' },
  { name: 'Tool-calling AI Copilot with 1-click deck undo', motionslides: true, keynote: false, gamma: 'partial', slidev: false },
  { name: 'Multi-track voiceover (Mic, AI & ElevenLabs BYOK) & captions', motionslides: true, keynote: 'partial', gamma: false, slidev: false },
  { name: 'Headless MP4 / GIF / Social video + PDF export', motionslides: true, keynote: 'partial', gamma: 'partial', slidev: 'partial' },
  { name: 'Local-first offline editing (no signup required)', motionslides: true, keynote: true, gamma: false, slidev: true },
]

const COLUMNS = [
  { key: 'motionslides', label: 'MotionSlides', highlight: true },
  { key: 'keynote', label: 'Keynote / PPT', highlight: false },
  { key: 'gamma', label: 'Gamma / Canva', highlight: false },
  { key: 'slidev', label: 'Slidev / Marp', highlight: false },
] as const

function Cell({ value, highlight }: { value: CellValue; highlight: boolean }) {
  if (value === true) {
    return (
      <div className="flex justify-center">
        <div
          className={`w-[20px] h-[20px] rounded-full flex items-center justify-center ${
            highlight
              ? 'bg-blue-500/20 border border-blue-500/40'
              : 'bg-emerald-500/10 border border-emerald-500/20'
          }`}
        >
          <Check size={11} className={highlight ? 'text-blue-400' : 'text-emerald-400'} />
        </div>
      </div>
    )
  }
  if (value === 'partial') {
    return (
      <div className="flex justify-center">
        <div className="w-[20px] h-[20px] rounded-full flex items-center justify-center bg-amber-500/10 border border-amber-500/20">
          <Minus size={11} className="text-amber-400" />
        </div>
      </div>
    )
  }
  return (
    <div className="flex justify-center">
      <div className="w-[20px] h-[20px] rounded-full flex items-center justify-center bg-white/[0.03] border border-white/[0.06]">
        <X size={10} className="text-zinc-600" />
      </div>
    </div>
  )
}

export function LandingComparison() {
  const shouldReduceMotion = useReducedMotion()

  return (
    <section id="compare" className="max-w-[1120px] mx-auto px-[16px] sm:px-[24px] py-[64px] md:py-[104px]">
      <div>
        {/* Header */}
        <div className="max-w-[640px] mb-[28px] sm:mb-[40px]">
          <ScrollReveal y={24} scale={1} duration={0.48}>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-500 mb-[12px]">
              06 / COMPARE
            </p>
          </ScrollReveal>
          <ScrollReveal y={28} scale={1} delay={0.07} duration={0.56}>
            <h2 className="text-[clamp(28px,4vw,44px)] font-semibold tracking-[-0.03em] leading-[1.08] text-white mb-[14px]">
              Built for technical depth, not slide templates.
            </h2>
          </ScrollReveal>
          <ScrollReveal y={22} scale={1} delay={0.14} duration={0.52}>
            <p className="text-[16px] leading-[1.6] text-zinc-400">
              Why engineering and design teams switch from general-purpose slide tools.
            </p>
          </ScrollReveal>
        </div>

        <p className="md:hidden font-mono text-[10px] uppercase tracking-[0.08em] text-zinc-500 mb-[10px] text-right">
          Swipe to compare →
        </p>

        {/* Table */}
        <ScrollReveal y={40} scale={0.97} duration={0.6} amount={0.15}>
          <div className="rounded-[16px] border border-white/[0.08] bg-[#0C0C0F] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] overflow-x-auto">
            <div className="min-w-[540px] md:min-w-[640px]">
              {/* Column headers */}
              <div className="grid grid-cols-[minmax(172px,1fr)_repeat(4,92px)] md:grid-cols-[1fr_repeat(4,128px)] border-b border-white/[0.08] bg-[#09090C]">
                <div className="sticky left-0 z-10 bg-[#09090C] border-r border-white/[0.06] md:border-r-0 px-[14px] sm:px-[20px] py-[14px] sm:py-[16px] flex items-center">
                  <span className="font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.08em] text-zinc-500">
                    Capability
                  </span>
                </div>
                {COLUMNS.map((col) => (
                  <div
                    key={col.key}
                    className={`px-[8px] sm:px-[12px] py-[14px] sm:py-[16px] text-center flex items-center justify-center ${
                      col.highlight ? 'bg-blue-500/[0.06] border-l border-r border-blue-500/20' : ''
                    }`}
                  >
                    <span
                      className={`text-[11px] sm:text-[12px] font-semibold leading-tight ${
                        col.highlight ? 'text-blue-400' : 'text-zinc-400'
                      }`}
                    >
                      {col.label}
                    </span>
                  </div>
                ))}
              </div>

              {/* Feature rows */}
              {FEATURES.map((feature, i) => (
                <motion.div
                  key={feature.name}
                  initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
                  whileInView={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.25 }}
                  transition={{
                    duration: shouldReduceMotion ? 0.18 : 0.42,
                    delay: shouldReduceMotion ? 0 : i * 0.055,
                    ease: EASE_OUT,
                  }}
                  className={`grid grid-cols-[minmax(172px,1fr)_repeat(4,92px)] md:grid-cols-[1fr_repeat(4,128px)] items-center border-b border-white/[0.05] last:border-b-0 ${
                    i % 2 === 0 ? '' : 'bg-white/[0.015]'
                  }`}
                >
                  <div
                    className={`sticky left-0 z-10 border-r border-white/[0.06] md:border-r-0 px-[14px] sm:px-[20px] py-[12px] sm:py-[14px] ${
                      i % 2 === 0 ? 'bg-[#0C0C0F]' : 'bg-[#101014]'
                    }`}
                  >
                    <span className="text-[12px] sm:text-[13px] leading-[1.4] text-zinc-300">{feature.name}</span>
                  </div>
                  {COLUMNS.map((col) => (
                    <div
                      key={col.key}
                      className={`px-[8px] sm:px-[12px] py-[12px] sm:py-[14px] ${
                        col.highlight ? 'bg-blue-500/[0.04] border-l border-r border-blue-500/15' : ''
                      }`}
                    >
                      <Cell value={feature[col.key]} highlight={col.highlight} />
                    </div>
                  ))}
                </motion.div>
              ))}
            </div>
          </div>
        </ScrollReveal>

        {/* Legend */}
        <ScrollReveal y={16} scale={1} delay={0.18} duration={0.45}>
          <div className="flex flex-wrap items-center justify-start sm:justify-end gap-x-[16px] sm:gap-x-[20px] gap-y-[8px] mt-[16px]">
            {[
              { color: 'text-blue-400', bg: 'bg-blue-500/20 border-blue-500/40', icon: <Check size={10} />, label: 'Full support' },
              { color: 'text-amber-400', bg: 'bg-amber-500/10 border-amber-500/20', icon: <Minus size={10} />, label: 'Partial / plugin' },
              { color: 'text-zinc-600', bg: 'bg-white/[0.03] border-white/[0.06]', icon: <X size={9} />, label: 'Not supported' },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-[6px]">
                <div className={`w-[16px] h-[16px] rounded-full flex items-center justify-center border ${item.bg} ${item.color}`}>
                  {item.icon}
                </div>
                <span className="font-mono text-[11px] text-zinc-500">{item.label}</span>
              </div>
            ))}
          </div>
        </ScrollReveal>
      </div>
    </section>
  )
}
