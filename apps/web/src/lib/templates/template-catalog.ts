import type { Project, Slide } from '@motionslides/shared'
import type { DesignDirectionId } from '@/lib/agent/design/directions'
import { uuid } from '@/lib/uuid'

export type TemplateCategory =
  | 'Pitch & Strategy'
  | 'Product & Launch'
  | 'Engineering & Systems'
  | 'Business & Ops'

export const TEMPLATE_CATEGORIES: readonly TemplateCategory[] = [
  'Pitch & Strategy',
  'Product & Launch',
  'Engineering & Systems',
  'Business & Ops',
] as const

export interface DeckTemplateMeta {
  id: string
  title: string
  subtitle: string
  description: string
  category: TemplateCategory
  direction: DesignDirectionId
  slideCount: number
  tags: string[]
  featured?: boolean
}

type ComposeDeckSpec = Record<string, unknown>

export const DECK_TEMPLATES: readonly DeckTemplateMeta[] = [
  {
    id: 'seed-pitch-deck',
    title: 'Seed & Series A Pitch',
    subtitle: 'Editorial narrative deck for fundraising',
    description: 'Warm Pitch-style editorial deck structured around the classic Sequoia arc: hook, problem vs. solution, comparison, traction KPIs, competitive matrix, and the ask.',
    category: 'Pitch & Strategy',
    direction: 'editorial',
    slideCount: 6,
    tags: ['Editorial', 'Metrics', 'Comparison'],
    featured: true,
  },
  {
    id: 'system-architecture-review',
    title: 'System Architecture Review',
    subtitle: 'Dark technical blueprint with ELK diagram & code',
    description: 'Obsidian technical deck built for CTO & RFC reviews: live auto-laid-out architecture topology, syntax-highlighted handler code, SLA metrics, and risk trade-offs.',
    category: 'Engineering & Systems',
    direction: 'technical',
    slideCount: 5,
    tags: ['ELK Diagram', 'Code', 'Magic Move'],
    featured: true,
  },
  {
    id: 'product-feature-launch',
    title: 'Product Feature Launch',
    subtitle: 'Bold announcement deck with workflow steps & chart',
    description: 'High-energy launch presentation combining bento capability pillars, a 4-stage rollout flow, adoption bar chart, and clear next steps.',
    category: 'Product & Launch',
    direction: 'vibrant',
    slideCount: 5,
    tags: ['Bento', 'Workflow', 'Chart'],
    featured: true,
  },
  {
    id: 'quarterly-business-review',
    title: 'Quarterly Business Review',
    subtitle: 'Minimal executive QBR with KPIs & roadmap',
    description: 'Crisp white-and-cobalt executive deck highlighting quarterly KPIs, revenue trajectory, four-phase roadmap, and decisions required from leadership.',
    category: 'Business & Ops',
    direction: 'minimal',
    slideCount: 5,
    tags: ['KPIs', 'Chart', 'Roadmap'],
    featured: true,
  },
  {
    id: 'executive-keynote',
    title: 'Executive Keynote',
    subtitle: 'Cinematic midnight story with one idea per slide',
    description: 'Apple-inspired dark studio deck with bold opening statements, a single massive hero metric, three strategic pillars, and a high-contrast closing.',
    category: 'Product & Launch',
    direction: 'studio',
    slideCount: 5,
    tags: ['Keynote', 'Hero Stat', 'Dark'],
  },
  {
    id: 'sales-proposal',
    title: 'Sales Proposal & Pricing',
    subtitle: 'Client-ready proposal with rollout & pricing tiers',
    description: 'Structured deal deck tailored for B2B buyers: current bottlenecks vs. outcomes, 30-60-90 day onboarding steps, three pricing tiers, and next actions.',
    category: 'Pitch & Strategy',
    direction: 'editorial',
    slideCount: 5,
    tags: ['Pricing Tiers', 'Rollout', 'B2B'],
  },
  {
    id: 'api-code-walkthrough',
    title: 'API & SDK Walkthrough',
    subtitle: 'Developer onboarding with diagrams, code & limits',
    description: 'Developer-focused walkthrough covering request lifecycle architecture, SDK authentication setup, streaming error handling, and rate-limit tiers.',
    category: 'Engineering & Systems',
    direction: 'technical',
    slideCount: 5,
    tags: ['Diagram', 'TypeScript', 'Table'],
  },
  {
    id: 'team-strategy-offsite',
    title: 'Team Strategy & Offsite',
    subtitle: 'Calm botanical deck for annual planning & culture',
    description: 'Warm sage-and-forest editorial deck for leadership offsites: guiding thesis, three annual focus areas, quarterly milestones, and shared commitments.',
    category: 'Business & Ops',
    direction: 'botanical',
    slideCount: 5,
    tags: ['Strategy', 'Bento', 'Roadmap'],
  },
] as const

function buildTemplateSpec(templateId: string): ComposeDeckSpec {
  switch (templateId) {
    case 'seed-pitch-deck':
      return {
        documentTitle: 'Series A Pitch Deck',
        brief: {
          direction: 'editorial',
          audience: 'Venture investors and board partners',
          purpose: 'Present the problem, product edge, traction, and Series A milestones',
          tone: 'Confident, clear, evidence-led',
          rationale: 'Warm paper canvas with Playfair serif headlines and terracotta emphasis blocks mirrors top editorial pitch decks.',
        },
        transitions: 'magic-move',
        slides: [
          {
            id: 'pitch-hero',
            layout: 'hero',
            kicker: 'SERIES A · 2026',
            title: 'Infrastructure that turns raw data into live decisions.',
            subtitle: 'Real-time operational analytics built for modern product and revenue teams.',
            speakerNotes: 'Open with the one-sentence thesis: what we build, who it is for, and why now.',
          },
          {
            id: 'pitch-split',
            layout: 'split',
            kicker: 'THE SHIFT',
            title: 'Legacy BI was built for weekly reports, not live products',
            items: [
              {
                heading: 'The status quo breaks at scale',
                body: 'Teams wait hours for warehouse batch jobs while customers churn in real time.',
              },
              {
                heading: 'Continuous streaming by default',
                body: 'Sub-second pipelines turn every product event into an actionable metric without SQL glue.',
              },
            ],
            speakerNotes: 'Contrast the painful batch workflow against the streaming alternative.',
          },
          {
            id: 'pitch-vs',
            layout: 'blocks',
            kicker: 'WHY WE WIN',
            title: 'Built for speed without sacrificing governance',
            blocks: {
              direction: 'column',
              gap: 'md',
              children: [
                {
                  kind: 'vs-comparison',
                  id: 'pitch-compare',
                  leftTitle: 'Our Platform',
                  leftPoints: [
                    'Sub-second event ingestion with zero ETL maintenance',
                    'Version-controlled metric definitions shared across teams',
                    'Deploys inside your cloud VPC in under 15 minutes',
                  ],
                  rightTitle: 'Traditional BI Stack',
                  rightPoints: [
                    'Fragile overnight DAGs and stale morning dashboards',
                    'Siloed SQL queries with conflicting KPI definitions',
                    'Months of consulting to integrate new data sources',
                  ],
                  leftTone: 'accent',
                  rightTone: 'muted',
                },
              ],
            },
            speakerNotes: 'Highlight the three clearest operational differences buyers validate in pilots.',
          },
          {
            id: 'pitch-traction',
            layout: 'multi-metric',
            kicker: 'TRACTION',
            title: 'Compounding growth with enterprise retention',
            items: [
              { value: '$2.4M', heading: 'Annual Recurring Revenue', body: 'Up 3.2× year over year across 48 paying teams.', featured: true },
              { value: '142%', heading: 'Net Dollar Retention', body: 'Organic seat and volume expansion after month three.' },
              { value: '4.2 mo', heading: 'CAC Payback', body: 'Product-led inbound drives 74% of closed pipeline.' },
            ],
            source: 'Source: Company financial ledger (illustrative template figures).',
            speakerNotes: 'Walk through headline ARR, expansion dynamics, and capital efficiency.',
          },
          {
            id: 'pitch-matrix',
            layout: 'table',
            title: 'Competitive landscape at a glance',
            subtitle: 'Only platform combining sub-second latency with zero-copy VPC deployment.',
            tables: [
              {
                id: 'comp-table',
                title: 'Capability Comparison',
                variant: 'striped',
                columns: [
                  { id: 'vendor', header: 'Platform' },
                  { id: 'latency', header: 'Latency' },
                  { id: 'deploy', header: 'VPC Deploy' },
                  { id: 'setup', header: 'Time to Value' },
                ],
                rows: [
                  { id: 'us', cells: ['Our Platform', 'Sub-second', 'Native', '15 minutes'] },
                  { id: 'bi', cells: ['Legacy BI', '4–12 hours', 'Limited', '6–8 weeks'] },
                  { id: 'diy', cells: ['In-House', 'Minutes', 'Custom', '3–6 months'] },
                ],
              },
            ],
            speakerNotes: 'Position cleanly against both legacy BI vendors and DIY engineering builds.',
          },
          {
            id: 'pitch-closing',
            layout: 'closing',
            kicker: 'THE ASK',
            title: 'Raising $12M Series A to scale enterprise adoption',
            subtitle: '18-month runway to $8M ARR, SOC 2 Type II, and global edge regions.',
            speakerNotes: 'Close with exact raise size, use of funds, and target milestones.',
          },
        ],
      }

    case 'system-architecture-review':
      return {
        documentTitle: 'System Architecture Review',
        brief: {
          direction: 'technical',
          audience: 'Engineering leadership and staff engineers',
          purpose: 'Review event-driven sync topology, critical handler code, SLA targets, and operational trade-offs',
          tone: 'Precise, architectural, candid',
          rationale: 'Obsidian dot-grid canvas with restrained cobalt focus and native ELK + Shiki elements.',
        },
        transitions: 'magic-move',
        slides: [
          {
            id: 'arch-hero',
            layout: 'hero',
            kicker: 'RFC-042 · ARCHITECTURE REVIEW',
            title: 'Decoupled Event Ingestion & Cache Pipeline',
            subtitle: 'Eliminating synchronous write bottlenecks while preserving strict ordering per tenant.',
            speakerNotes: 'Frame the architectural goal and the production bottleneck we are solving.',
          },
          {
            id: 'arch-diagram',
            layout: 'architecture',
            title: 'End-to-end request & replication topology',
            subtitle: 'Edge authentication feeds stateless workers, durable Kafka partitions, and read-through Redis.',
            sections: [
              { layer: 'Edge', label: 'Edge Ingress' },
              { layer: 'Compute', label: 'Core Services' },
              { layer: 'Data', label: 'Durable Storage' },
            ],
            nodes: [
              { id: 'client', shapeType: 'client', label: 'Web Client', layer: 'Edge' },
              { id: 'gateway', shapeType: 'cloud', label: 'API Gateway', layer: 'Edge' },
              { id: 'ingest', shapeType: 'server', label: 'Ingest Worker', layer: 'Compute' },
              { id: 'queue', shapeType: 'queue', label: 'Event Stream', layer: 'Compute' },
              { id: 'cache', shapeType: 'database', label: 'Redis Cache', layer: 'Data' },
              { id: 'pg', shapeType: 'database', label: 'Primary Postgres', layer: 'Data' },
            ],
            edges: [
              { from: 'client', to: 'gateway', label: 'HTTPS / JWT', flowAnimation: 'packet' },
              { from: 'gateway', to: 'ingest', label: 'Validated', flowAnimation: 'packet' },
              { from: 'ingest', to: 'cache', label: 'Cache Lookup', style: 'dashed' },
              { from: 'ingest', to: 'queue', label: 'Publish', flowAnimation: 'forward' },
              { from: 'queue', to: 'pg', label: 'Batch Commit', flowAnimation: 'forward' },
            ],
            speakerNotes: 'Trace the hot path from edge JWT verification through asynchronous Kafka persistence.',
          },
          {
            id: 'arch-code',
            layout: 'code',
            title: 'Idempotent ingest handler with cache short-circuit',
            subtitle: 'Deduplicates retries before publishing to the partitioned event log.',
            codeBlocks: [
              {
                id: 'ingest-ts',
                title: 'ingest-handler.ts',
                language: 'typescript',
                value: [
                  'export async function handleIngest(req: IngestEvent) {',
                  '  const cached = await redis.get(`evt:${req.idempotencyKey}`)',
                  '  if (cached) return { status: "duplicate", id: cached }',
                  '',
                  '  await eventStream.publish({',
                  '    partitionKey: req.tenantId,',
                  '    payload: req.body,',
                  '  })',
                  '  await redis.set(`evt:${req.idempotencyKey}`, req.id, { ex: 3600 })',
                  '  return { status: "accepted", id: req.id }',
                  '}',
                ].join('\n'),
                highlightLines: [2, 3, 5, 6],
                dimUnfocusedLines: true,
              },
            ],
            speakerNotes: 'Call out the idempotency check and tenant partition key guaranteeing per-tenant order.',
          },
          {
            id: 'arch-metrics',
            layout: 'multi-metric',
            kicker: 'LOAD TEST BENCHMARKS',
            title: 'Measured headroom under 5× peak traffic',
            items: [
              { value: '42 ms', heading: 'p99 Ingest Latency', body: 'Down from 380 ms under synchronous DB writes.', featured: true },
              { value: '45k RPS', heading: 'Sustained Throughput', body: 'Verified across 6 stateless worker instances.' },
              { value: '99.99%', heading: 'Availability Target', body: 'Zero data loss during simulated primary failover.' },
            ],
            source: 'Source: Staging k6 load test (illustrative template figures).',
            speakerNotes: 'Review the latency drop and throughput margin against projected 12-month growth.',
          },
          {
            id: 'arch-risks',
            layout: 'table',
            title: 'Key trade-offs & operational mitigations',
            subtitle: 'Explicit failure modes verified before production cutover.',
            tables: [
              {
                id: 'risk-table',
                title: 'Failure Mode Matrix',
                variant: 'striped',
                columns: [
                  { id: 'risk', header: 'Scenario' },
                  { id: 'impact', header: 'Blast Radius' },
                  { id: 'mitigation', header: 'Mitigation' },
                ],
                rows: [
                  { id: 'r1', cells: ['Redis eviction', 'Duplicate check miss', 'DB unique key guard'] },
                  { id: 'r2', cells: ['Consumer lag', 'Delayed read views', 'Autoscale + DLQ alert'] },
                  { id: 'r3', cells: ['Hot tenant', 'Partition skew', 'Per-tenant rate cap'] },
                ],
              },
            ],
            speakerNotes: 'Close by confirming every failure mode has an automated guardrail.',
          },
        ],
      }

    case 'product-feature-launch':
      return {
        documentTitle: 'Product Feature Launch',
        brief: {
          direction: 'vibrant',
          audience: 'Customers, GTM teams, and product stakeholders',
          purpose: 'Launch v2.0 capabilities, workflow experience, and early adoption signals',
          tone: 'Energetic, crisp, benefit-first',
          rationale: 'Warm cream canvas with electric violet and citrus accents brings unmistakable launch energy.',
        },
        transitions: 'magic-move',
        slides: [
          {
            id: 'launch-hero',
            layout: 'hero',
            kicker: 'RELEASE 2.0 · GENERAL AVAILABILITY',
            title: 'Automate every handoff from draft to ship.',
            subtitle: 'Introducing Smart Workflows — faster reviews, instant previews, and zero busywork.',
            speakerNotes: 'Introduce the release headline and the core customer benefit.',
          },
          {
            id: 'launch-bento',
            layout: 'bento',
            kicker: 'WHAT IS NEW',
            title: 'Three upgrades built directly from customer feedback',
            items: [
              {
                heading: 'One-click live previews',
                body: 'Share interactive links with stakeholders in seconds without exporting static files or waiting on builds.',
              },
              {
                heading: 'Smart approval gates',
                body: 'Route drafts automatically to the right reviewer with inline comments and clear status.',
              },
              {
                heading: 'Zero-config templates',
                body: 'Start every project on-brand with locked typography, colors, and reusable sections.',
              },
            ],
            speakerNotes: 'Lead with the featured capability on the left, then cover the two supporting upgrades.',
          },
          {
            id: 'launch-steps',
            layout: 'blocks',
            kicker: 'HOW IT WORKS',
            title: 'From raw idea to published release in four steps',
            blocks: {
              direction: 'column',
              gap: 'md',
              children: [
                {
                  kind: 'chevron-steps',
                  id: 'launch-flow',
                  steps: [
                    { label: '01 · Pick a template', detail: 'Start from a curated layout' },
                    { label: '02 · Collaborate live', detail: 'Refine copy and visuals together' },
                    { label: '03 · Approve in place', detail: 'Resolve feedback in one click' },
                    { label: '04 · Ship everywhere', detail: 'Publish link, embed, or export' },
                  ],
                },
                {
                  kind: 'callout',
                  id: 'launch-callout',
                  badge: 'BETA RESULT',
                  heading: 'Teams cut review cycles from 4 days to under 3 hours',
                  body: 'Measured across 120 design-partner workspaces during the six-week private beta.',
                  tone: 'accent',
                },
              ],
            },
            speakerNotes: 'Walk through the end-to-end user journey and anchor it with beta time savings.',
          },
          {
            id: 'launch-chart',
            layout: 'chart',
            title: 'Weekly active workflows tripled during private beta',
            subtitle: 'Organic adoption across invited teams with zero paid promotion.',
            charts: [
              {
                id: 'beta-adoption',
                title: 'Weekly Published Workflows',
                unit: 'runs',
                chartType: 'bar',
                data: [
                  { label: 'Week 1', value: 420 },
                  { label: 'Week 2', value: 680 },
                  { label: 'Week 3', value: 940 },
                  { label: 'Week 4', value: 1310 },
                  { label: 'Week 5', value: 1690 },
                  { label: 'Week 6', value: 2140 },
                ],
              },
            ],
            source: 'Source: Private beta telemetry (illustrative template figures).',
            speakerNotes: 'Show the steep week-over-week pull from early adopters.',
          },
          {
            id: 'launch-closing',
            layout: 'closing',
            kicker: 'AVAILABLE TODAY',
            title: 'Enable Smart Workflows in every workspace today',
            subtitle: 'Included on all Pro and Business plans — no migration required.',
            speakerNotes: 'End with clear availability and a single call to action.',
          },
        ],
      }

    case 'quarterly-business-review':
      return {
        documentTitle: 'Quarterly Business Review',
        brief: {
          direction: 'minimal',
          audience: 'Executive leadership and department heads',
          purpose: 'Summarize Q4 performance, revenue momentum, and Q1 priorities',
          tone: 'Analytical, concise, executive',
          rationale: 'Crisp white canvas with royal cobalt focus keeps metrics and roadmaps effortless to scan.',
        },
        transitions: 'magic-move',
        slides: [
          {
            id: 'qbr-hero',
            layout: 'hero',
            kicker: 'Q4 EXECUTIVE REVIEW',
            title: 'Strong finish to the year with accelerating enterprise mix.',
            subtitle: 'Revenue, retention, and operational priorities heading into Q1.',
            speakerNotes: 'Set the headline takeaway upfront so executives immediately know where we stand.',
          },
          {
            id: 'qbr-kpis',
            layout: 'multi-metric',
            kicker: 'HEADLINE METRICS',
            title: 'Exceeded plan on revenue, retention, and customer advocacy',
            items: [
              { value: '$8.6M', heading: 'Quarterly Revenue', body: '108% of Q4 target (+38% YoY).', featured: true },
              { value: '94.2%', heading: 'Gross Retention', body: 'Up 2.4 pts following onboarding overhaul.' },
              { value: '68', heading: 'Customer NPS', body: 'Highest quarterly score on record.' },
              { value: '19 days', heading: 'Median Sales Cycle', body: '6 days faster than Q3 baseline.' },
            ],
            source: 'Source: Finance & RevOps Q4 close (illustrative template figures).',
            speakerNotes: 'Highlight beat-to-plan and the onboarding impact on retention.',
          },
          {
            id: 'qbr-chart',
            layout: 'chart',
            title: 'Four consecutive quarters of compounding net-new ARR',
            subtitle: 'Enterprise tier grew from 28% to 46% of total bookings.',
            charts: [
              {
                id: 'qbr-rev-chart',
                title: 'Quarterly Revenue ($M)',
                unit: '$M',
                chartType: 'bar',
                data: [
                  { label: 'Q1', value: 5.4 },
                  { label: 'Q2', value: 6.3 },
                  { label: 'Q3', value: 7.4 },
                  { label: 'Q4', value: 8.6 },
                ],
              },
            ],
            source: 'Source: Consolidated revenue ledger (illustrative template figures).',
            speakerNotes: 'Emphasize the consistent quarterly step-up and enterprise mix shift.',
          },
          {
            id: 'qbr-roadmap',
            layout: 'roadmap',
            kicker: 'Q1 EXECUTION PLAN',
            title: 'Four operational priorities for next quarter',
            items: [
              { heading: 'Enterprise SSO', body: 'Ship SAML & SCIM provisioning for top 25 accounts.' },
              { heading: 'Self-Serve Billing', body: 'Launch annual seat expansion directly in app.' },
              { heading: 'EU Data Region', body: 'Complete Frankfurt cluster cutover in February.' },
              { heading: 'Partner Enablement', body: 'Certify first 10 implementation partners.' },
            ],
            speakerNotes: 'Review ownership and sequencing for each Q1 deliverable.',
          },
          {
            id: 'qbr-closing',
            layout: 'closing',
            kicker: 'DECISIONS NEEDED',
            title: 'Approve Q1 hiring plan and EU infrastructure budget',
            subtitle: 'Two sign-offs required today to keep February milestones on track.',
            speakerNotes: 'End with explicit leadership decisions rather than an open-ended wrap.',
          },
        ],
      }

    case 'executive-keynote':
      return {
        documentTitle: 'Executive Keynote',
        brief: {
          direction: 'studio',
          audience: 'Company all-hands, customers, or conference keynote',
          purpose: 'Deliver a cinematic, high-impact narrative with one clear idea per slide',
          tone: 'Bold, memorable, Apple Keynote restraint',
          rationale: 'Midnight studio palette with coral and lavender accents creates stage presence without clutter.',
        },
        transitions: 'magic-move',
        slides: [
          {
            id: 'keynote-hero',
            layout: 'hero',
            kicker: 'KEYNOTE 2026',
            title: 'The tools we build shape how fast teams think.',
            subtitle: 'Why the next decade belongs to software that moves at the speed of conversation.',
            speakerNotes: 'Pause on this opener and let the headline land before advancing.',
          },
          {
            id: 'keynote-statement',
            layout: 'statement',
            kicker: 'THE THESIS',
            title: 'Complexity is not a feature. Clarity is.',
            subtitle: 'Every unnecessary step between an idea and a finished result taxes your best work.',
            speakerNotes: 'Deliver the core philosophical statement cleanly — no bullets, no clutter.',
          },
          {
            id: 'keynote-metric',
            layout: 'metric',
            kicker: 'THE IMPACT',
            title: 'What happens when friction disappears',
            items: [
              {
                value: '10×',
                heading: 'Faster from first draft to final room',
                body: 'Teams spend their energy sharpening the argument instead of nudging boxes across a canvas.',
              },
            ],
            source: 'Source: Internal customer benchmark (illustrative template figure).',
            speakerNotes: 'Anchor the story around one unforgettable number.',
          },
          {
            id: 'keynote-bento',
            layout: 'bento',
            kicker: 'THREE PILLARS',
            title: 'How we are building the next chapter',
            items: [
              {
                heading: 'Craft built into the defaults',
                body: 'Typography, spacing, and motion physics feel deliberate before you tweak a single pixel.',
              },
              {
                heading: 'Multiplayer by nature',
                body: 'Humans and AI work on the same canvas with transparent history and instant rollback.',
              },
              {
                heading: 'Open & portable',
                body: 'Own your work locally and publish cleanly to web, video, or slides.',
              },
            ],
            speakerNotes: 'Unpack the three strategic pillars that guide every product decision this year.',
          },
          {
            id: 'keynote-closing',
            layout: 'closing',
            kicker: 'ONE MORE THING',
            title: 'Start building what comes next.',
            subtitle: 'Everything shown today is live and ready to explore right now.',
            speakerNotes: 'Finish crisp and direct.',
          },
        ],
      }

    case 'sales-proposal':
      return {
        documentTitle: 'Enterprise Sales Proposal',
        brief: {
          direction: 'editorial',
          audience: 'VP of Operations and procurement stakeholders',
          purpose: 'Present tailored ROI, 90-day rollout plan, and transparent pricing options',
          tone: 'Consultative, trustworthy, structured',
          rationale: 'Editorial light styling reads like a bespoke consultancy proposal rather than a generic slide deck.',
        },
        transitions: 'magic-move',
        slides: [
          {
            id: 'sales-hero',
            layout: 'blocks',
            kicker: 'ENTERPRISE PROPOSAL · ACME CORP',
            title: 'Modernizing team workflows in 90 days.',
            subtitle: 'Tailored rollout plan, projected impact, and transparent partnership tiers.',
            blocks: {
              direction: 'row',
              gap: 'md',
              children: [
                {
                  kind: 'card',
                  id: 'sales-cover-left',
                  weight: 5,
                  variant: 'accent',
                  padding: 'lg',
                  children: [
                    { kind: 'badge', id: 'sales-b1', text: 'PROPOSED OUTCOME', tone: 'neutral' },
                    { kind: 'heading', id: 'sales-h1', text: '70% faster weekly ops reporting', size: 'h1' },
                    { kind: 'text', id: 'sales-t1', text: 'Unify 4 disconnected reporting tools into one live executive workspace with zero migration downtime.', size: 'md' },
                  ],
                },
                {
                  kind: 'stack',
                  id: 'sales-cover-right',
                  weight: 7,
                  direction: 'column',
                  gap: 'sm',
                  children: [
                    { kind: 'icon-item', id: 'sales-i1', icon: 'layers', heading: '30-60-90 Day Rollout', body: 'Phased launch starting with 15 team champions in month one.' },
                    { kind: 'icon-item', id: 'sales-i2', icon: 'shield', heading: 'Enterprise Governance', body: 'SAML SSO, audit logs, and dedicated solutions architect.' },
                    { kind: 'icon-item', id: 'sales-i3', icon: 'zap', heading: 'Fast Time to Value', body: 'Sandbox live within 24 hours of security review sign-off.' },
                  ],
                },
              ],
            },
            speakerNotes: 'Customize the kicker and title for the prospect before sending.',
          },
          {
            id: 'sales-split',
            layout: 'split',
            kicker: 'DISCOVERY RECAP',
            title: 'Where your team loses hours every week — and how we fix it',
            items: [
              {
                heading: 'Current bottlenecks',
                body: 'Manual reporting across 4 disconnected tools costs 14 hours per manager each week.',
              },
              {
                heading: 'Target state with our platform',
                body: 'Automated live workspaces cut prep time by 70% with full executive visibility.',
              },
            ],
            speakerNotes: 'Mirror the prospect’s exact discovery language before presenting the solution.',
          },
          {
            id: 'sales-rollout',
            layout: 'blocks',
            kicker: 'IMPLEMENTATION PLAN',
            title: 'Zero-disruption 30-60-90 day rollout',
            blocks: {
              direction: 'column',
              gap: 'md',
              children: [
                {
                  kind: 'chevron-steps',
                  id: 'sales-steps',
                  steps: [
                    { label: 'Days 1–30 · Pilot', detail: 'Connect data & train 15 champions' },
                    { label: 'Days 31–60 · Expand', detail: 'Roll out across 3 core departments' },
                    { label: 'Days 61–90 · Scale', detail: 'Enable SSO, governance & QBR metrics' },
                  ],
                },
                {
                  kind: 'callout',
                  id: 'sales-guarantee',
                  badge: 'DEDICATED SUPPORT',
                  heading: 'White-glove onboarding included at no extra fee',
                  body: 'Assigned solutions architect, custom template migration, and live team workshops.',
                  tone: 'neutral',
                },
              ],
            },
            speakerNotes: 'De-risk the buying decision by showing a concrete, low-friction timeline.',
          },
          {
            id: 'sales-pricing',
            layout: 'pricing-tiers',
            kicker: 'INVESTMENT OPTIONS',
            title: 'Simple annual plans that scale with your rollout',
            items: [
              {
                value: '$18k/yr',
                heading: 'Starter',
                body: 'Up to 25 seats\nCore integrations & templates\nStandard email support',
              },
              {
                value: '$42k/yr',
                heading: 'Growth',
                body: 'Up to 100 seats\nSAML SSO & brand controls\nDedicated onboarding architect',
                featured: true,
              },
              {
                value: 'Custom',
                heading: 'Enterprise',
                body: 'Unlimited workspaces\nDedicated VPC & custom SLA\n24/7 priority engineering',
              },
            ],
            speakerNotes: 'Anchor on the Growth tier as the recommended fit for their team size.',
          },
          {
            id: 'sales-closing',
            layout: 'closing',
            kicker: 'NEXT STEPS',
            title: 'Kick off the 30-day pilot next Monday',
            subtitle: 'Security review packet ready today — sign-off unlocks sandbox provisioning in 24 hours.',
            speakerNotes: 'Propose an exact start date and confirm who handles security review.',
          },
        ],
      }

    case 'api-code-walkthrough':
      return {
        documentTitle: 'API & SDK Walkthrough',
        brief: {
          direction: 'technical',
          audience: 'External developers and integration engineers',
          purpose: 'Explain authentication lifecycle, SDK quickstart, streaming responses, and rate limits',
          tone: 'Clear, pragmatic, code-first',
          rationale: 'Obsidian technical style keeps diagrams, syntax-highlighted TypeScript, and tables razor sharp.',
        },
        transitions: 'magic-move',
        slides: [
          {
            id: 'api-hero',
            layout: 'blocks',
            kicker: 'DEVELOPER GUIDE · SDK v3',
            title: 'Ship your first streaming integration in five minutes.',
            subtitle: 'Typed TypeScript client, edge auth verification, and predictable rate limits.',
            blocks: {
              direction: 'row',
              gap: 'md',
              children: [
                {
                  kind: 'stack',
                  id: 'api-cover-left',
                  weight: 5,
                  direction: 'column',
                  gap: 'sm',
                  children: [
                    { kind: 'badge', id: 'api-b1', text: 'TYPESCRIPT · ZERO DEPS', tone: 'accent' },
                    { kind: 'icon-item', id: 'api-i1', icon: 'shield', heading: 'Edge Bearer Auth', body: 'Scoped JWT validation at the nearest PoP.' },
                    { kind: 'icon-item', id: 'api-i2', icon: 'activity', heading: 'Async Stream API', body: 'Backpressure-safe iterators with typed chunks.' },
                    { kind: 'icon-item', id: 'api-i3', icon: 'gauge', heading: 'Predictable Quotas', body: 'Built-in retries and Retry-After handling.' },
                  ],
                },
                {
                  kind: 'code',
                  id: 'api-cover-code',
                  weight: 7,
                  code: {
                    id: 'api-cover-snippet',
                    title: 'quickstart.ts',
                    language: 'typescript',
                    value: [
                      'import { createClient } from "@acme/sdk"',
                      '',
                      'const api = createClient({',
                      '  apiKey: process.env.ACME_API_KEY!,',
                      '})',
                      '',
                      'for await (const ev of api.stream("job_1")) {',
                      '  console.log(ev.type, ev.payload)',
                      '}',
                    ].join('\n'),
                    highlightLines: [7, 8],
                  },
                },
              ],
            },
            speakerNotes: 'Orient developers on what they will build in this walkthrough.',
          },
          {
            id: 'api-arch',
            layout: 'architecture',
            title: 'Authenticated request lifecycle',
            subtitle: 'Scoped bearer tokens validate at the edge before streaming from regional workers.',
            sections: [
              { layer: 'Caller', label: 'Your App' },
              { layer: 'Platform', label: 'API Edge & Core' },
            ],
            nodes: [
              { id: 'sdk', shapeType: 'client', label: 'TypeScript SDK', layer: 'Caller' },
              { id: 'auth', shapeType: 'cloud', label: 'Edge Auth', layer: 'Platform' },
              { id: 'router', shapeType: 'server', label: 'Stream Worker', layer: 'Platform' },
              { id: 'store', shapeType: 'database', label: 'State Store', layer: 'Platform' },
            ],
            edges: [
              { from: 'sdk', to: 'auth', label: 'Bearer Token', flowAnimation: 'packet' },
              { from: 'auth', to: 'router', label: 'Scoped Claims', flowAnimation: 'packet' },
              { from: 'router', to: 'store', label: 'Read / Write', style: 'dashed' },
            ],
            speakerNotes: 'Explain how tokens are verified at the edge with minimal round-trip latency.',
          },
          {
            id: 'api-code-1',
            layout: 'code',
            title: 'Step 1 — Initialize the typed client',
            subtitle: 'Configure your scoped API key once and reuse the client across requests.',
            codeBlocks: [
              {
                id: 'sdk-init',
                title: 'client.ts',
                language: 'typescript',
                value: [
                  'import { createPlatformClient } from "@acme/sdk"',
                  '',
                  'export const client = createPlatformClient({',
                  '  apiKey: process.env.ACME_API_KEY!,',
                  '  region: "us-east",',
                  '  maxRetries: 3,',
                  '})',
                ].join('\n'),
                highlightLines: [3, 4],
              },
            ],
            speakerNotes: 'Point out built-in retry handling and region pinning.',
          },
          {
            id: 'api-code-2',
            layout: 'code',
            title: 'Step 2 — Consume real-time streamed events',
            subtitle: 'Async iterators handle backpressure and structured error recovery cleanly.',
            codeBlocks: [
              {
                id: 'sdk-stream',
                title: 'stream.ts',
                language: 'typescript',
                value: [
                  'const stream = await client.jobs.stream({',
                  '  projectId: "proj_94a1",',
                  '  mode: "incremental",',
                  '})',
                  '',
                  'for await (const chunk of stream) {',
                  '  if (chunk.type === "delta") render(chunk.payload)',
                  '  if (chunk.type === "done") await save(chunk.revision)',
                  '}',
                ].join('\n'),
                highlightLines: [6, 7, 8],
              },
            ],
            speakerNotes: 'Highlight the typed discriminated union on every streamed chunk.',
          },
          {
            id: 'api-limits',
            layout: 'table',
            title: 'Rate limits & tier quotas',
            subtitle: 'Automatic Retry-After headers included on all 429 responses.',
            tables: [
              {
                id: 'rate-table',
                title: 'API Quotas',
                variant: 'striped',
                columns: [
                  { id: 'tier', header: 'Plan' },
                  { id: 'rpm', header: 'Requests / min' },
                  { id: 'burst', header: 'Concurrent Streams' },
                ],
                rows: [
                  { id: 'free', cells: ['Free', '60 RPM', '5'] },
                  { id: 'pro', cells: ['Pro', '600 RPM', '50'] },
                  { id: 'ent', cells: ['Enterprise', '5,000+ RPM', 'Custom'] },
                ],
              },
            ],
            speakerNotes: 'Clarify limits and how burst concurrency scales per plan.',
          },
        ],
      }

    case 'team-strategy-offsite':
    default:
      return {
        documentTitle: 'Annual Team Strategy',
        brief: {
          direction: 'botanical',
          audience: 'Company team and department leads',
          purpose: 'Align the team on annual principles, focus areas, and quarterly milestones',
          tone: 'Thoughtful, grounded, inspiring',
          rationale: 'Botanical sage-and-forest palette feels calm, human, and distinct from generic corporate slides.',
        },
        transitions: 'magic-move',
        slides: [
          {
            id: 'offsite-hero',
            layout: 'hero',
            kicker: 'ANNUAL OFFSITE · 2026',
            title: 'Building durable craft at sustainable speed.',
            subtitle: 'Our shared priorities, operating rhythm, and commitments for the year ahead.',
            speakerNotes: 'Welcome everyone and set a calm, focused tone for the planning session.',
          },
          {
            id: 'offsite-statement',
            layout: 'statement',
            kicker: 'GUIDING PRINCIPLE',
            title: 'Fewer bets, finished to a higher standard.',
            subtitle: 'Saying no to good ideas gives us the space to deliver extraordinary ones.',
            speakerNotes: 'Align the room around focus over sheer volume of initiatives.',
          },
          {
            id: 'offsite-bento',
            layout: 'bento',
            kicker: 'THREE FOCUS AREAS',
            title: 'Where we are investing our energy this year',
            items: [
              {
                heading: 'Customer craft & reliability',
                body: 'Eliminate rough edges in daily workflows so every release feels noticeably calmer and faster.',
              },
              {
                heading: 'Clear ownership',
                body: 'Small autonomous squads own outcomes end to end with weekly written check-ins.',
              },
              {
                heading: 'Sustainable pace',
                body: 'Protect deep-work blocks and ship in steady six-week cycles with deliberate cooldowns.',
              },
            ],
            speakerNotes: 'Walk through our three pillars and how they reinforce each other.',
          },
          {
            id: 'offsite-roadmap',
            layout: 'roadmap',
            kicker: 'YEARLY CADENCE',
            title: 'Key milestones across the four quarters',
            items: [
              { heading: 'Q1 · Foundation', body: 'Reliability hardening and customer onboarding refresh.' },
              { heading: 'Q2 · Expansion', body: 'Launch collaborative workspaces and shared libraries.' },
              { heading: 'Q3 · Ecosystem', body: 'Open partner integrations and developer API v2.' },
              { heading: 'Q4 · Scale', body: 'Global regions, enterprise compliance, and annual summit.' },
            ],
            speakerNotes: 'Give every team clear visibility into how the quarters build on each other.',
          },
          {
            id: 'offsite-closing',
            layout: 'closing',
            kicker: 'NEXT IN THE ROOM',
            title: 'Break into squads to lock Q1 commitments',
            subtitle: 'Return at 3:00 PM with two concrete outcomes and one risk per team.',
            speakerNotes: 'Transition directly into the working breakout session.',
          },
        ],
      }
  }
}

const compiledDeckCache = new Map<string, Project>()
const compiledCoverCache = new Map<string, Slide>()

/**
 * Compiles only Slide 1 of a template on demand so the Templates Gallery can paint
 * crisp pixel-accurate cover thumbnails without running ELK or bundling compiler code into SSR.
 */
export async function compileTemplateCover(templateId: string): Promise<Slide | null> {
  const cached = compiledCoverCache.get(templateId)
  if (cached) return cached

  const fullCached = compiledDeckCache.get(templateId)
  if (fullCached?.slides[0]) {
    compiledCoverCache.set(templateId, fullCached.slides[0])
    return fullCached.slides[0]
  }

  const meta = DECK_TEMPLATES.find((t) => t.id === templateId)
  if (!meta) return null

  const spec = buildTemplateSpec(templateId)
  const slides = Array.isArray(spec.slides) ? spec.slides : []
  if (slides.length === 0) return null

  const [{ applyAgentTool }, { createDefaultProject }] = await Promise.all([
    import('@/lib/agent/tools'),
    import('@/store/defaults'),
  ])

  const seed = createDefaultProject(meta.title, false)
  const outcome = await applyAgentTool(
    { project: seed, activeSlideIndex: 0 },
    'composeDeck',
    {
      ...spec,
      slides: [slides[0]],
    },
  )

  if (!outcome.result.success || !outcome.project.slides[0]) {
    return null
  }
  const cover = outcome.project.slides[0]
  compiledCoverCache.set(templateId, cover)
  return cover
}

/**
 * Compiles the full multi-slide deck for a starter template, cached in memory.
 * Returns a fresh clone with new project/slide/transition IDs when `freshClone` is true.
 */
export async function compileTemplateDeck(
  templateId: string,
  options?: { freshClone?: boolean; ownerId?: string; localAuthorId?: string },
): Promise<Project> {
  const meta = DECK_TEMPLATES.find((t) => t.id === templateId)
  if (!meta) {
    throw new Error(`Unknown template: ${templateId}`)
  }

  let base = compiledDeckCache.get(templateId)
  if (!base) {
    const [{ applyAgentTool }, { createDefaultProject }] = await Promise.all([
      import('@/lib/agent/tools'),
      import('@/store/defaults'),
    ])
    const seed = createDefaultProject(meta.title, false)
    const outcome = await applyAgentTool(
      { project: seed, activeSlideIndex: 0 },
      'composeDeck',
      buildTemplateSpec(templateId),
    )
    if (!outcome.result.success) {
      throw new Error(`Template "${templateId}" failed to compile: ${outcome.result.error ?? 'unknown error'}`)
    }
    base = outcome.project
    compiledDeckCache.set(templateId, base)
    if (base.slides[0]) {
      compiledCoverCache.set(templateId, base.slides[0])
    }
  }

  if (!options?.freshClone) {
    return base
  }

  const now = Date.now()
  const cloned = structuredClone(base)
  return {
    ...cloned,
    id: uuid(),
    shareKey: uuid(),
    ownerId: options.ownerId,
    localAuthorId: options.localAuthorId,
    visibility: 'private',
    createdAt: now,
    updatedAt: now,
    synced: false,
    revision: 1,
  }
}
