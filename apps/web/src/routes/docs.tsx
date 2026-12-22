import { useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import {
  ArrowRight,
  Check,
  ChevronRight,
  Clipboard,
  ExternalLink,
  Github,
  Search,
  Terminal,
} from 'lucide-react'
import { Logo } from '@/components/ui/logo'

interface DocBlock {
  heading: string
  body: string
  bullets?: string[]
  code?: string
  language?: string
}

interface DocModule {
  id: string
  number: string
  title: string
  summary: string
  blocks: DocBlock[]
}

const DOC_MODULES: DocModule[] = [
  {
    id: 'getting-started',
    number: '01',
    title: 'Getting started',
    summary: 'Open a local-first workspace, create a project, and learn the shape of a MotionSlides deck.',
    blocks: [
      {
        heading: 'Your first deck',
        body: 'MotionSlides runs in the browser and persists work locally before cloud sync is involved. Open the editor, create a project, and add slides from the filmstrip. Every slide uses a fixed 1280×720 stage so presentation and export output remain deterministic.',
        bullets: [
          'Create and edit without a mandatory account; local projects live in IndexedDB.',
          'Sign in when you want cloud sync, sharing, remote agents, or multi-device access.',
          'Use the command palette and keyboard shortcuts for fast authoring.',
        ],
      },
      {
        heading: 'Project model',
        body: 'A project contains ordered slides, transitions, prototype layout, playback settings, and captions. Elements use stable IDs, absolute stage coordinates, and native content types so they can animate, diff, and export consistently.',
        code: `type Project = {
  slides: Slide[]
  transitions: SlideTransition[]
  revision: number
  headCommitId?: string
}`,
        language: 'TypeScript',
      },
    ],
  },
  {
    id: 'canvas-elements',
    number: '02',
    title: 'Canvas & elements',
    summary: 'Compose a technical story with native text, shapes, diagrams, charts, tables, media, and code.',
    blocks: [
      {
        heading: 'Native primitives',
        body: 'Select an element to position, resize, rotate, style, layer, and animate it. MotionSlides keeps charts, tables, code, and connectors semantic instead of flattening them into screenshots.',
        bullets: [
          'Text supports precise typography, tracked kickers, gradients, lists, and inline editing.',
          'Shapes support semantic cloud icons, glass surfaces, accent bars, and custom corner radii.',
          'Charts, tables, and code blocks remain structured and editable after generation.',
          'Connectors attach to shape handles or stable table-row ports and follow their targets.',
        ],
      },
      {
        heading: 'Architecture diagrams',
        body: 'The diagram engine uses hierarchical ELK layout. Give nodes meaningful IDs and nested layer paths; the engine sizes labels, allocates container padding, spreads high-fan-in ports, and stores obstacle-aware orthogonal waypoints.',
        code: `{
  "nodes": [
    { "id": "api", "shapeType": "server", "label": "Upload API", "layer": "AWS / VPC / Public" },
    { "id": "db", "shapeType": "database", "label": "Postgres", "layer": "AWS / VPC / Private" }
  ],
  "edges": [{ "from": "api", "to": "db", "label": "write" }]
}`,
        language: 'JSON',
      },
    ],
  },
  {
    id: 'motion-magic-move',
    number: '03',
    title: 'Motion & Magic Move',
    summary: 'Direct attention with entrance choreography, transitions, directional flow, and identity-based morphing.',
    blocks: [
      {
        heading: 'Animate with intent',
        body: 'Entrance animations belong to elements; transitions belong between slides. Use short, causal sequences that explain a system rather than animating every object simply because it is available.',
        bullets: [
          'Fade and slide for hierarchy; pop for compact callouts; draw for connectors.',
          'Directional connector flow supports forward, reverse, packet, and dash-and-packet modes.',
          'Presentation timing can be click-driven or automated for recorded walkthroughs.',
        ],
      },
      {
        heading: 'Magic Move identity',
        body: 'Magic Move matches the same element ID across adjacent slides. Duplicate a slide, preserve IDs, then change position, size, style, table row order, or code emphasis. MotionSlides interpolates the shared objects while unmatched objects enter or leave.',
        code: `// Keep this ID on both slides.
{
  "id": "service-auth",
  "type": "shape",
  "position": { "x": 220, "y": 280 }
}`,
        language: 'JSON',
      },
    ],
  },
  {
    id: 'git-version-control',
    number: '04',
    title: 'Git version control',
    summary: 'Commit presentation state, branch an idea, compare revisions, and merge with a visual review.',
    blocks: [
      {
        heading: 'Commits and branches',
        body: 'A commit captures the deck’s slides, transitions, and prototype state. Create an exploratory branch before a structural rewrite, then switch between directions without copying entire projects.',
        bullets: [
          'Commit at coherent narrative milestones rather than after every pixel adjustment.',
          'Branch for alternate messaging, visual systems, or architecture proposals.',
          'Cloud-backed revisions use optimistic concurrency to prevent silent overwrites.',
        ],
      },
      {
        heading: 'Merge review',
        body: 'The review view compares the source and target histories, summarizes slide-level changes, and keeps acceptance a human decision. Agent-created proposals use the same reviewable boundary.',
        code: `main
├── product-launch
└── event-driven-architecture
    ├── revise topology
    └── add migration roadmap`,
        language: 'Branch history',
      },
    ],
  },
  {
    id: 'ai-copilot',
    number: '05',
    title: 'In-app AI Copilot',
    summary: 'Build and refine decks through a state-aware, native-element tool engine inside the editor.',
    blocks: [
      {
        heading: 'From prompt to editable slide',
        body: 'The Copilot reads the current project context, chooses scoped tools, and produces the same native elements you can edit by hand. It can synthesize a document, generate diagrams, restructure code walkthroughs, apply a theme, choreograph flow, and audit the result.',
        bullets: [
          'Ask for one communication outcome per slide: a claim, diagram, comparison, metric, or action.',
          'Use exact figures for charts; label invented example data as illustrative.',
          'Patch an existing diagram to preserve stable IDs and motion continuity.',
        ],
      },
      {
        heading: 'Design language',
        body: 'Generated decks use asymmetric archetypes and a 60–30–10 palette. Titles carry high contrast, kickers stay compact, structural cards remain quiet, and accent color is reserved for the focal 10 percent.',
        code: `Create a 5-slide engineering review:
1. hero-title — the decision
2. architecture-diagram — current flow
3. kpi-spotlight — measured impact
4. code-deepdive — implementation
5. action-roadmap — owners and dates`,
        language: 'Prompt',
      },
    ],
  },
  {
    id: 'remote-mcp-oauth',
    number: '06',
    title: 'Remote MCP & OAuth 2.1',
    summary: 'Connect Claude, Cursor, or another MCP client with scoped tokens, revision safety, and direct deck links.',
    blocks: [
      {
        heading: 'Connect an external agent',
        body: 'The Streamable HTTP endpoint exposes tools, project resources, and the MotionSlides art-direction prompt. OAuth 2.1 discovery and PKCE support interactive clients; personal access tokens support controlled automation.',
        code: `{
  "mcpServers": {
    "motionslides": {
      "url": "https://motionslides.app/api/mcp"
    }
  }
}`,
        language: 'MCP client configuration',
      },
      {
        heading: 'Safe writes',
        body: 'Read the project outline first, then pass its revision with every mutation. Use write mode for a direct commit or propose mode for a reviewable suggestion. Project-scoped credentials cannot escape their allowlist.',
        bullets: [
          'Scopes are read, propose, and write; the server enforces the minimum for each tool.',
          'Batch operations commit atomically and append a quality audit.',
          'Successful deck writes return projectUrl and embedUrl for immediate handoff.',
        ],
        code: `{
  "projectId": "project-id",
  "expectedRevision": 7,
  "deliveryMode": "propose",
  "operations": [
    { "tool": "applyDeckTheme", "args": { "theme": "linear-obsidian" } }
  ]
}`,
        language: 'batch_operations',
      },
    ],
  },
  {
    id: 'headless-export',
    number: '07',
    title: 'Headless video export',
    summary: 'Deliver live, embedded, or rendered presentations without changing the authoring model.',
    blocks: [
      {
        heading: 'Delivery modes',
        body: 'Present directly in the browser, share an embed, or export deterministic output from the same 1280×720 scene graph. Speaker notes, slide timing, captions, animations, and transitions remain part of the project.',
        bullets: [
          'PDF for static review and archival.',
          'GIF for compact motion previews.',
          'MP4 for narrated or autonomous playback.',
          'Embed routes for product docs, launch posts, and internal portals.',
        ],
      },
      {
        heading: 'Export checklist',
        body: 'Audit contrast and density, resolve orphaned connectors, preview reduced-motion behavior, verify timing, then run the export. Headless rendering uses the same presentation route so gradient, typography, and routed-line output stay aligned with the editor.',
        code: `1. Audit presentation quality
2. Preview the full timeline
3. Verify fonts and media
4. Export MP4, GIF, or PDF
5. Open the rendered artifact`,
        language: 'Checklist',
      },
    ],
  },
]

export const Route = createFileRoute('/docs')({
  head: () => ({
    meta: [
      { title: 'Documentation — MotionSlides' },
      { name: 'description', content: 'Build, animate, version, automate, and export technical presentations with MotionSlides.' },
    ],
  }),
  component: DocsPage,
})

function CopyCodeButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)

  async function copyCode() {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return
    await navigator.clipboard.writeText(code)
    setCopied(true)
  }

  return (
    <button
      type="button"
      onClick={copyCode}
      className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 font-mono text-[10px] text-zinc-400 transition-colors hover:border-white/[0.15] hover:text-white"
    >
      {copied ? <Check size={12} /> : <Clipboard size={12} />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

function CodeBlock({ code, language }: { code: string; language?: string }) {
  return (
    <div className="mt-5 overflow-hidden rounded-xl border border-white/[0.08] bg-[#09090c] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2.5">
        <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-600">{language ?? 'Example'}</span>
        <CopyCodeButton code={code} />
      </div>
      <pre className="m-0 overflow-x-auto p-5 font-mono text-[12px] leading-6 text-zinc-300"><code>{code}</code></pre>
    </div>
  )
}

function DocsPage() {
  const [query, setQuery] = useState('')
  const normalizedQuery = query.trim().toLowerCase()
  const visibleModules = normalizedQuery
    ? DOC_MODULES.filter(module => [module.title, module.summary, ...module.blocks.flatMap(block => [block.heading, block.body, ...(block.bullets ?? [])])].join(' ').toLowerCase().includes(normalizedQuery))
    : DOC_MODULES

  return (
    <div className="min-h-screen bg-[#070709] text-zinc-100 selection:bg-indigo-500/30 selection:text-white">
      <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#070709]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-5 px-5 lg:px-8">
          <Link to="/" className="shrink-0 no-underline"><Logo expanded size={25} /></Link>
          <span className="hidden h-5 w-px bg-white/[0.08] sm:block" />
          <span className="hidden font-mono text-[11px] uppercase tracking-[0.14em] text-zinc-500 sm:block">Documentation</span>
          <label className="relative ml-auto w-full max-w-[360px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600" size={14} />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Search documentation"
              aria-label="Search documentation"
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] pl-9 pr-3 text-[12px] text-zinc-200 outline-none transition-colors placeholder:text-zinc-600 focus:border-indigo-400/50"
            />
          </label>
          <a href="https://github.com/Chifez/motion-slides" target="_blank" rel="noreferrer" aria-label="GitHub" className="hidden text-zinc-500 transition-colors hover:text-white sm:block"><Github size={17} /></a>
          <Link to="/dashboard" className="hidden items-center gap-1.5 rounded-full bg-zinc-100 px-4 py-2 text-[12px] font-semibold text-zinc-950 no-underline hover:bg-white md:inline-flex">Open editor <ArrowRight size={13} /></Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1440px] grid-cols-1 lg:grid-cols-[240px_minmax(0,760px)] xl:grid-cols-[240px_minmax(0,760px)_210px] lg:gap-12 xl:gap-16 px-5 lg:px-8">
        <aside className="hidden border-r border-white/[0.06] py-10 pr-7 lg:block">
          <nav aria-label="Documentation sections" className="sticky top-[104px]">
            <p className="mb-4 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-600">Guides</p>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {visibleModules.map(module => (
                <li key={module.id}>
                  <a href={`#${module.id}`} className="group flex items-center gap-2 rounded-md px-2 py-2 text-[12px] text-zinc-500 no-underline transition-colors hover:bg-white/[0.03] hover:text-zinc-100">
                    <span className="font-mono text-[9px] text-zinc-700 group-hover:text-indigo-400">{module.number}</span>
                    {module.title}
                  </a>
                </li>
              ))}
            </ul>
            <div className="mt-8 rounded-xl border border-indigo-400/15 bg-indigo-400/[0.05] p-4">
              <Terminal size={15} className="mb-3 text-indigo-300" />
              <p className="m-0 text-[12px] font-medium text-zinc-200">Building an integration?</p>
              <p className="mb-3 mt-1 text-[11px] leading-5 text-zinc-500">Connect an MCP client with OAuth 2.1 or a scoped PAT.</p>
              <a href="#remote-mcp-oauth" className="inline-flex items-center gap-1 text-[11px] text-indigo-300 no-underline hover:text-indigo-200">Read the guide <ChevronRight size={11} /></a>
            </div>
          </nav>
        </aside>

        <main className="min-w-0 py-14 lg:py-18">
          <section className="mb-20 border-b border-white/[0.06] pb-14">
            <div className="mb-5 inline-flex items-center rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">Motion-first technical storytelling</div>
            <h1 className="m-0 max-w-[720px] text-[clamp(38px,7vw,64px)] font-semibold leading-[1.02] tracking-[-0.04em] text-white">Build the system. Explain the system.</h1>
            <p className="mb-0 mt-6 max-w-[650px] text-[16px] leading-7 text-zinc-400">Everything you need to compose, animate, version, automate, and deliver a technical presentation—from the first native element to a remote MCP workflow.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/dashboard" className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-[13px] font-semibold text-black no-underline hover:bg-zinc-200">Start building <ArrowRight size={14} /></Link>
              <a href="https://github.com/Chifez/motion-slides" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.03] px-5 py-2.5 text-[13px] text-zinc-300 no-underline hover:border-white/[0.18] hover:text-white"><Github size={14} /> Browse source <ExternalLink size={11} /></a>
            </div>
          </section>

          {visibleModules.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-8 text-center">
              <p className="m-0 text-[14px] text-zinc-300">No guide matched “{query}”.</p>
              <button type="button" onClick={() => setQuery('')} className="mt-3 border-0 bg-transparent text-[12px] text-indigo-300 hover:text-indigo-200">Clear search</button>
            </div>
          ) : visibleModules.map(module => (
            <section key={module.id} id={module.id} className="scroll-mt-24 border-b border-white/[0.06] py-14 first:pt-0 last:border-b-0">
              <div className="mb-10 grid gap-4 sm:grid-cols-[48px_1fr]">
                <span className="font-mono text-[11px] text-indigo-400">{module.number}</span>
                <div>
                  <h2 className="m-0 text-[30px] font-semibold tracking-[-0.025em] text-white">{module.title}</h2>
                  <p className="mb-0 mt-3 text-[15px] leading-7 text-zinc-400">{module.summary}</p>
                </div>
              </div>
              <div className="space-y-12 sm:pl-[64px]">
                {module.blocks.map(block => (
                  <article key={block.heading}>
                    <h3 className="m-0 text-[17px] font-semibold tracking-[-0.01em] text-zinc-100">{block.heading}</h3>
                    <p className="mb-0 mt-3 text-[14px] leading-7 text-zinc-400">{block.body}</p>
                    {block.bullets ? (
                      <ul className="mb-0 mt-4 space-y-2.5 pl-5 text-[13px] leading-6 text-zinc-400 marker:text-indigo-400">
                        {block.bullets.map(bullet => <li key={bullet}>{bullet}</li>)}
                      </ul>
                    ) : null}
                    {block.code ? <CodeBlock code={block.code} language={block.language} /> : null}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </main>

        <aside className="hidden py-14 xl:block">
          <div className="sticky top-[104px]">
            <p className="mb-4 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-600">On this page</p>
            <ul className="m-0 flex list-none flex-col gap-2.5 border-l border-white/[0.07] p-0 pl-4">
              {visibleModules.map(module => <li key={module.id}><a href={`#${module.id}`} className="text-[11px] leading-5 text-zinc-600 no-underline transition-colors hover:text-zinc-200">{module.title}</a></li>)}
            </ul>
          </div>
        </aside>
      </div>

      <footer className="border-t border-white/[0.06] px-5 py-8">
        <div className="mx-auto flex max-w-[1280px] flex-col items-center justify-between gap-4 text-[11px] text-zinc-600 sm:flex-row">
          <span>© {new Date().getFullYear()} MotionSlides · Open source under MIT</span>
          <div className="flex items-center gap-5"><Link to="/privacy" className="text-zinc-600 no-underline hover:text-zinc-300">Privacy</Link><Link to="/terms" className="text-zinc-600 no-underline hover:text-zinc-300">Terms</Link><a href="https://github.com/Chifez/motion-slides/issues" target="_blank" rel="noreferrer" className="text-zinc-600 no-underline hover:text-zinc-300">Report an issue</a></div>
        </div>
      </footer>
    </div>
  )
}
