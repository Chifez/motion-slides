import { Link } from '@tanstack/react-router'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Bot, Cable, Check, GitBranch, ShieldCheck } from 'lucide-react'
import { EASE_OUT, ScrollReveal } from './motion-primitives'

const TOOL_CALLS = [
  { name: 'list_projects', detail: '1 project · revision 7', state: 'complete' },
  { name: 'generateDiagram', detail: '12 nodes · 15 edges', state: 'complete' },
  { name: 'patchDiagram', detail: 'expectedRevision: 7', state: 'ready' },
] as const

const SAFETY_POINTS = [
  {
    icon: ShieldCheck,
    title: 'OAuth 2.1 + scoped access',
    body: 'Connect interactively with PKCE, then grant read, propose, or direct-write access—including project-only credentials.',
  },
  {
    icon: GitBranch,
    title: 'Revision-safe mutations',
    body: 'Every write can assert the revision it read, preventing an external agent from silently overwriting newer edits.',
  },
  {
    icon: Bot,
    title: 'Native, editable output',
    body: 'Agents call the same diagram, chart, code, theme, and audit tools as Copilot—not a flattened image generator.',
  },
] as const

export function LandingMcpFeature() {
  const shouldReduceMotion = useReducedMotion()

  return (
    <section id="mcp" className="max-w-[1120px] mx-auto px-[16px] sm:px-[24px] py-[64px] md:py-[104px]">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-[32px] lg:gap-[48px] items-center">
        <div className="lg:col-span-5">
          <ScrollReveal y={24} scale={1} duration={0.48}>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-500 mb-[12px]">
              03 / REMOTE MCP SERVER
            </p>
          </ScrollReveal>
          <ScrollReveal y={28} scale={1} delay={0.08} duration={0.56}>
            <h2 className="text-[clamp(28px,4vw,44px)] font-semibold tracking-[-0.03em] leading-[1.08] text-white mb-[16px]">
              Let your agent build the deck—not describe it.
            </h2>
          </ScrollReveal>
          <ScrollReveal y={24} scale={1} delay={0.15} duration={0.52}>
            <p className="text-[16px] leading-[1.6] text-zinc-400 mb-[28px]">
              Connect Claude, Cursor, or another MCP client to MotionSlides. Your agent can inspect projects, generate architecture diagrams, patch existing slides, and return a live editor link for review.
            </p>
          </ScrollReveal>

          <div className="flex flex-col gap-[18px] mb-[28px]">
            {SAFETY_POINTS.map((point, idx) => {
              const Icon = point.icon
              return (
                <motion.div
                  key={point.title}
                  initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 28 }}
                  whileInView={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{
                    duration: shouldReduceMotion ? 0.18 : 0.5,
                    delay: shouldReduceMotion ? 0 : idx * 0.1,
                    ease: EASE_OUT,
                  }}
                  className="flex items-start gap-[12px]"
                >
                  <div className="w-[34px] h-[34px] rounded-[9px] bg-[#0C0C0F] border border-white/[0.08] flex items-center justify-center text-zinc-400 shrink-0 mt-[2px]">
                    <Icon size={15} />
                  </div>
                  <div>
                    <p className="text-[13px] font-medium text-zinc-100 m-0">{point.title}</p>
                    <p className="text-[12px] leading-[1.55] text-zinc-400 mt-[3px] m-0">{point.body}</p>
                  </div>
                </motion.div>
              )
            })}
          </div>

          <ScrollReveal y={16} scale={1} delay={0.22} duration={0.45}>
            <Link
              to="/docs"
              hash="remote-mcp-oauth"
              className="inline-flex items-center gap-[6px] text-[13px] font-medium text-blue-400 hover:text-blue-300 no-underline transition-colors duration-150"
            >
              Read the MCP connection guide
              <ArrowRight size={14} />
            </Link>
          </ScrollReveal>
        </div>

        <ScrollReveal y={48} scale={0.95} duration={0.65} delay={0.12} clip className="lg:col-span-7">
          <div className="rounded-[16px] border border-white/[0.08] bg-[#0C0C0F] shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_28px_70px_rgba(0,0,0,0.35)] overflow-hidden">
            <div className="h-[48px] px-[14px] sm:px-[16px] border-b border-white/[0.06] bg-[#09090C] flex items-center justify-between gap-[10px] sm:gap-[12px]">
              <div className="flex items-center gap-[9px] min-w-0">
                <Cable size={14} className="text-blue-400 shrink-0" />
                <span className="text-[12px] font-medium text-zinc-200 truncate">motionslides · remote connector</span>
              </div>
              <div className="inline-flex items-center gap-[6px] rounded-full border border-emerald-400/15 bg-emerald-400/[0.06] px-[9px] py-[4px] shrink-0">
                <span className="w-[6px] h-[6px] rounded-full bg-emerald-400" />
                <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-emerald-300">Connected</span>
              </div>
            </div>

            <div className="p-[14px] sm:p-[24px] flex flex-col gap-[16px] sm:gap-[18px]">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-[6px] sm:gap-[10px]">
                <div className="rounded-[10px] border border-white/[0.08] bg-[#121216] px-[10px] sm:px-[12px] py-[9px] sm:py-[11px] min-w-0">
                  <p className="font-mono text-[8px] sm:text-[9px] uppercase tracking-[0.06em] sm:tracking-[0.1em] text-zinc-600 m-0 truncate">MCP client</p>
                  <p className="text-[11px] sm:text-[12px] font-medium text-zinc-200 mt-[3px] mb-0 truncate">Claude / Cursor</p>
                </div>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 64 16"
                  className="w-[32px] sm:w-[56px] h-[16px] shrink-0 overflow-visible text-zinc-600"
                >
                  <motion.path
                    d="M 2 8 L 58 8"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.25"
                    strokeLinecap="round"
                    initial={shouldReduceMotion ? { pathLength: 1 } : { pathLength: 0 }}
                    whileInView={{ pathLength: 1 }}
                    viewport={{ once: true, amount: 0.5 }}
                    transition={{ duration: shouldReduceMotion ? 0.01 : 0.45, ease: EASE_OUT }}
                  />
                  <motion.path
                    d="M 53 3.5 L 58.5 8 L 53 12.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.25"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={shouldReduceMotion ? { pathLength: 1 } : { pathLength: 0 }}
                    whileInView={{ pathLength: 1 }}
                    viewport={{ once: true, amount: 0.5 }}
                    transition={{
                      duration: shouldReduceMotion ? 0.01 : 0.25,
                      delay: shouldReduceMotion ? 0 : 0.3,
                      ease: EASE_OUT,
                    }}
                  />
                  {!shouldReduceMotion && (
                    <motion.circle
                      r="2.25"
                      cy="8"
                      fill="#60a5fa"
                      initial={{ cx: 4, opacity: 0 }}
                      animate={{ cx: [4, 56], opacity: [0, 0.9, 0.9, 0] }}
                      transition={{
                        duration: 2.2,
                        repeat: Infinity,
                        repeatDelay: 0.8,
                        ease: 'easeInOut',
                      }}
                    />
                  )}
                </svg>
                <div className="rounded-[10px] border border-blue-400/20 bg-blue-400/[0.06] px-[10px] sm:px-[12px] py-[9px] sm:py-[11px] min-w-0">
                  <p className="font-mono text-[8px] sm:text-[9px] uppercase tracking-[0.06em] sm:tracking-[0.1em] text-blue-400 m-0 truncate">Streamable HTTP</p>
                  <p className="text-[11px] sm:text-[12px] font-medium text-zinc-100 mt-[3px] mb-0 truncate">/api/mcp</p>
                </div>
              </div>

              <div className="rounded-[12px] border border-white/[0.07] bg-[#070709] overflow-hidden">
                <div className="px-[13px] py-[9px] border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-x-[12px] gap-y-[4px]">
                  <span className="font-mono text-[10px] text-zinc-500">Agent activity</span>
                  <span className="font-mono text-[9px] text-zinc-600">OAuth 2.1 · write scope</span>
                </div>
                <div className="p-[8px] flex flex-col gap-[4px]">
                  {TOOL_CALLS.map((tool, idx) => (
                    <motion.div
                      key={tool.name}
                      initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.5 }}
                      transition={{
                        duration: shouldReduceMotion ? 0.01 : 0.32,
                        delay: shouldReduceMotion ? 0 : idx * 0.08,
                        ease: EASE_OUT,
                      }}
                      className="grid grid-cols-[20px_minmax(0,1fr)] sm:grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-[8px] rounded-[8px] px-[8px] py-[8px] hover:bg-white/[0.025] transition-colors duration-150"
                    >
                      <span className={`w-[20px] h-[20px] rounded-full flex items-center justify-center ${
                        tool.state === 'complete'
                          ? 'bg-emerald-400/10 text-emerald-400'
                          : 'bg-blue-400/10 text-blue-400'
                      }`}>
                        {tool.state === 'complete' ? <Check size={11} strokeWidth={2.5} /> : <span className="w-[5px] h-[5px] rounded-full bg-current" />}
                      </span>
                      <code className="font-mono text-[11px] text-zinc-200 truncate">{tool.name}</code>
                      <span className="font-mono text-[9px] text-zinc-600 col-start-2 sm:col-start-auto truncate">{tool.detail}</span>
                    </motion.div>
                  ))}
                </div>
              </div>

              <div className="rounded-[10px] border border-white/[0.08] bg-[#121216] px-[13px] py-[11px] flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-[12px] gap-y-[6px]">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-zinc-200 m-0 truncate">Architecture walkthrough updated</p>
                  <p className="font-mono text-[9px] text-zinc-600 mt-[3px] mb-0 truncate">revision 8 · editable native elements</p>
                </div>
                <span className="font-mono text-[10px] text-blue-400 shrink-0">Open deck ↗</span>
              </div>
            </div>
          </div>

          <p className="font-mono text-[10px] leading-[1.6] text-zinc-600 mt-[12px] px-[4px]">
            Optimistic revision checks reject stale writes instead of overwriting newer work.
          </p>
        </ScrollReveal>
      </div>
    </section>
  )
}
