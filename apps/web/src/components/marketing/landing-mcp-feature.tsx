import { Link } from '@tanstack/react-router'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Bot, Cable, Check, GitBranch, ShieldCheck } from 'lucide-react'

const EASE_OUT = [0.23, 1, 0.32, 1] as const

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
    <section id="mcp" className="max-w-[1120px] mx-auto px-[24px] py-[104px]">
      <motion.div
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-60px' }}
        transition={{ duration: 0.45, ease: EASE_OUT }}
        className="grid grid-cols-1 lg:grid-cols-12 gap-[48px] items-center"
      >
        <div className="lg:col-span-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-500 mb-[12px]">
            03 / REMOTE MCP SERVER
          </p>
          <h2 className="text-[clamp(28px,4vw,44px)] font-semibold tracking-[-0.03em] leading-[1.08] text-white mb-[16px]">
            Let your agent build the deck—not describe it.
          </h2>
          <p className="text-[16px] leading-[1.6] text-zinc-400 mb-[28px]">
            Connect Claude, Cursor, or another MCP client to MotionSlides. Your agent can inspect projects, generate architecture diagrams, patch existing slides, and return a live editor link for review.
          </p>

          <div className="flex flex-col gap-[18px] mb-[28px]">
            {SAFETY_POINTS.map((point) => {
              const Icon = point.icon
              return (
                <div key={point.title} className="flex items-start gap-[12px]">
                  <div className="w-[34px] h-[34px] rounded-[9px] bg-[#0C0C0F] border border-white/[0.08] flex items-center justify-center text-zinc-400 shrink-0 mt-[2px]">
                    <Icon size={15} />
                  </div>
                  <div>
                    <p className="text-[13px] font-medium text-zinc-100 m-0">{point.title}</p>
                    <p className="text-[12px] leading-[1.55] text-zinc-400 mt-[3px] m-0">{point.body}</p>
                  </div>
                </div>
              )
            })}
          </div>

          <Link
            to="/docs"
            hash="remote-mcp-oauth"
            className="inline-flex items-center gap-[6px] text-[13px] font-medium text-blue-400 hover:text-blue-300 no-underline transition-colors duration-150"
          >
            Read the MCP connection guide
            <ArrowRight size={14} />
          </Link>
        </div>

        <div className="lg:col-span-7">
          <div className="rounded-[16px] border border-white/[0.08] bg-[#0C0C0F] shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_28px_70px_rgba(0,0,0,0.35)] overflow-hidden">
            <div className="h-[48px] px-[16px] border-b border-white/[0.06] bg-[#09090C] flex items-center justify-between gap-[12px]">
              <div className="flex items-center gap-[9px] min-w-0">
                <Cable size={14} className="text-blue-400 shrink-0" />
                <span className="text-[12px] font-medium text-zinc-200 truncate">motionslides · remote connector</span>
              </div>
              <div className="inline-flex items-center gap-[6px] rounded-full border border-emerald-400/15 bg-emerald-400/[0.06] px-[9px] py-[4px]">
                <span className="w-[6px] h-[6px] rounded-full bg-emerald-400" />
                <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-emerald-300">Connected</span>
              </div>
            </div>

            <div className="p-[20px] sm:p-[24px] flex flex-col gap-[18px]">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-[10px]">
                <div className="rounded-[10px] border border-white/[0.08] bg-[#121216] px-[12px] py-[11px] min-w-0">
                  <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-zinc-600 m-0">MCP client</p>
                  <p className="text-[12px] font-medium text-zinc-200 mt-[3px] mb-0 truncate">Claude / Cursor</p>
                </div>
                <div className="flex items-center gap-[5px] text-zinc-600" aria-hidden="true">
                  <span className="w-[18px] h-px bg-zinc-700" />
                  <ArrowRight size={12} />
                  <span className="w-[18px] h-px bg-zinc-700" />
                </div>
                <div className="rounded-[10px] border border-blue-400/20 bg-blue-400/[0.06] px-[12px] py-[11px] min-w-0">
                  <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-blue-400 m-0">Streamable HTTP</p>
                  <p className="text-[12px] font-medium text-zinc-100 mt-[3px] mb-0 truncate">/api/mcp</p>
                </div>
              </div>

              <div className="rounded-[12px] border border-white/[0.07] bg-[#070709] overflow-hidden">
                <div className="px-[13px] py-[9px] border-b border-white/[0.06] flex items-center justify-between gap-[12px]">
                  <span className="font-mono text-[10px] text-zinc-500">Agent activity</span>
                  <span className="font-mono text-[9px] text-zinc-600">OAuth 2.1 · write scope</span>
                </div>
                <div className="p-[8px] flex flex-col gap-[4px]">
                  {TOOL_CALLS.map((tool) => (
                    <div key={tool.name} className="grid grid-cols-[20px_minmax(0,1fr)] sm:grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-[8px] rounded-[8px] px-[8px] py-[8px] hover:bg-white/[0.025] transition-colors duration-150">
                      <span className={`w-[20px] h-[20px] rounded-full flex items-center justify-center ${
                        tool.state === 'complete'
                          ? 'bg-emerald-400/10 text-emerald-400'
                          : 'bg-blue-400/10 text-blue-400'
                      }`}>
                        {tool.state === 'complete' ? <Check size={11} strokeWidth={2.5} /> : <span className="w-[5px] h-[5px] rounded-full bg-current" />}
                      </span>
                      <code className="font-mono text-[11px] text-zinc-200 truncate">{tool.name}</code>
                      <span className="font-mono text-[9px] text-zinc-600 col-start-2 sm:col-start-auto truncate">{tool.detail}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-[10px] border border-white/[0.08] bg-[#121216] px-[13px] py-[11px] flex items-center justify-between gap-[12px]">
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
        </div>
      </motion.div>
    </section>
  )
}
