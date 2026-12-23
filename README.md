<p align="center">
  <img width="1200" height="630" alt="MotionSlides — Presentations engineered for systems, code, and motion." src="apps/web/public/og-image.png" />
</p>

<h1 align="center">MotionSlides</h1>

<p align="center">
  <strong>Presentations engineered for systems, code, and motion.</strong><br />
  Design architecture walkthroughs, animate syntax-aware code diffs, branch decks like Git, collaborate with an embedded AI Copilot or remote MCP agents—then present live, embed anywhere, or export to MP4, GIF, PDF, and editable PowerPoint (.pptx).
</p>

<p align="center">
  <a href="https://motionslides.app"><strong>Launch App</strong></a> ·
  <a href="https://motionslides.app/docs">Documentation</a> ·
  <a href="#remote-mcp-server--oauth-21">MCP Integration</a> ·
  <a href="#getting-started">Self-Hosting & Local Dev</a>
</p>

---

## Table of Contents

1. [Core Capabilities](#core-capabilities)
2. [AI Copilot & Design System](#ai-copilot--design-system)
3. [Remote MCP Server & OAuth 2.1](#remote-mcp-server--oauth-21)
4. [Magic Move & Motion Engine](#magic-move--motion-engine)
5. [Git-Style Version Control](#git-style-version-control)
6. [Sharing, Embeds & Export](#sharing-embeds--export)
7. [Keyboard Shortcuts](#keyboard-shortcuts)
8. [Tech Stack & Architecture](#tech-stack--architecture)
9. [Project Structure](#project-structure)
10. [Getting Started](#getting-started)
11. [License](#license)

---

## Core Capabilities

### Three Focused Workspace Modes
- **Design**: Infinite pan-and-zoom canvas built on a deterministic `1280×720` stage (with 16:9, 4:3, 1:1, 9:16, and custom aspect ratios) and Dark/Light themes.
- **Prototype**: Visualize and connect multi-slide navigation flows on an interactive graph canvas.
- **Timeline**: Sequence slide hold durations, transition timings, narration scripts, and multi-track audio voiceovers with scrubbing and playback preview.

### Native, Semantic Primitives
Elements remain structured and editable—never flattened into static images:
- **Architecture Diagrams**: Hierarchical **ELK** and **Dagre** auto-layout, smart anchor ports, obstacle-aware orthogonal/curved/branching connectors, **Section** boundaries (VPCs, subnets, trust zones), and **800+ cloud & system icons** (AWS, GCP, infrastructure).
- **Syntax-Aware Code Blocks**: Powered by **Shiki**, with line spotlighting, dimming of unfocused lines, and line-level diff tones (`added`, `removed`, `changed`).
- **Native Charts & Tables**: Structured **Recharts** visualizations (`bar`, `line`, `area`, `pie`, multi-series) and styled tables with cell tones, badges, and column weights.
- **Rich Typography & Media**: Optical typography, badges, lists, text gradients, Unsplash/Pexels photography, bundled editorial plates, and custom image/audio uploads.

### Offline-First with Cloud Sync
- Create and edit immediately without signing up—projects persist locally in **IndexedDB** via **Zustand**.
- Sign in for multi-device **PostgreSQL** cloud sync with monotonic Last-Write-Wins (LWW) conflict resolution, automatic sync on tab visibility/reconnect, and offline resilience.

---

## AI Copilot & Design System

MotionSlides embeds a state-aware, tool-calling AI design studio directly inside the editor:
- **Prompt to Native Elements**: Generate full decks, architecture diagrams, code walkthroughs, KPI slides, or tables—or patch existing slides while preserving element IDs for Magic Move continuity.
- **Document Hydration**: Upload or paste Markdown, PDFs, DOCX files, or technical READMEs to synthesize structured presentations.
- **Brand Kits & AI Taste**: Define reusable custom **Brand Kits** (palettes, typography, surfaces) and steer generation preferences via **AI Taste & Memory**.
- **Deck Health / Critic Score**: Automated design auditing for contrast, density, collisions, and hierarchy.
- **Voiceovers & Narration**: Built-in TTS narration via **Cloudflare Workers AI** (`@cf/deepgram/aura-1`) plus per-user **BYOK ElevenLabs** voices.
- **Flexible Model Providers**: Supports **OpenAI**, **Anthropic**, **Groq**, **Cloudflare Workers AI**, and local **Ollama** endpoints.

---

## Remote MCP Server & OAuth 2.1

Connect external agents (**Claude**, **Cursor**, or any MCP client) directly to your MotionSlides workspace over Streamable HTTP (`/api/mcp`):

```json
{
  "mcpServers": {
    "motionslides": {
      "url": "https://motionslides.app/api/mcp"
    }
  }
}
```

- **Auth**: Supports interactive **OAuth 2.1 + PKCE** discovery (`/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource`) as well as scoped **Personal Access Tokens (PATs)**.
- **Safe Mutations**: Enforces granular scopes (`read`, `propose`, `write`), optimistic concurrency via `expectedRevision`, atomic `batch_operations`, and reviewable proposals that return direct `projectUrl` and `embedUrl` links.

---

## Magic Move & Motion Engine

MotionSlides treats every slide as a **scene state** rather than a disconnected frame:
1. **Identity Matching**: Elements sharing an ID across adjacent slides are automatically matched and interpolated via a FLIP diffing engine.
2. **Spring Physics**: Transitions and morphs use physics-based spring dynamics with reduced-motion accessibility support.
3. **Code Morphing**: Shiki token-level diffing slides unchanged syntax tokens smoothly into place while staggering additions and removals.
4. **Directional Flow**: Connectors support animated `forward`, `reverse`, `packet`, and `dash-and-packet` data-flow cues for explaining distributed systems.

---

## Git-Style Version Control

Version technical presentations the same way you version code:
- **Commits & Branches**: Commit narrative milestones, spin up exploratory branches (`main`, `feature/q4-review`, etc.), and switch branches from the toolbar without duplicating projects.
- **Visual Diffs & PR Review**: Compare branches slide-by-slide and review human or AI-proposed changes in the **PR Review Overlay** before merging.
- **Time Travel**: Check out any historical commit in read-only preview mode and return to `HEAD` with one click.

---

## Sharing, Embeds & Export

### Sharing & Live Embeds
- **Granular Visibility**: Switch any synced deck between **Private**, **Link-Shared** (view-only share link with key rotation), **Public (Allow Embeds)**, and **Collaborative Edit**.
- **Responsive Embeds**: Copy ready-to-paste responsive `<iframe>` HTML or Markdown snippets (`/embed/$projectId`) with configurable theme (`dark`/`light`), autoplay, looping, and player controls.

### Multi-Format Export
- **PowerPoint (`.pptx`) — Client-Side**: Instant, offline-capable native OOXML export (`pptxgenjs`) compatible with **Google Slides** and **Microsoft PowerPoint**—preserving editable text, shapes, tables, native charts, styled code frames, lines, and speaker notes.
- **Deterministic Server Export (`apps/export-server`)**:
  - **Video (MP4)** — Frame-perfect capture of Magic Move transitions, entrance animations, and audio tracks.
  - **Animated GIF** — Looping motion previews.
  - **PDF Document** — Crisp **1-page-per-slide** static decks captured once transitions and animations settle.
  - **Social Media Presets** — One-click aspect ratio & resolution presets for TikTok, Instagram Reels/Post, X/Twitter, YouTube, and LinkedIn.
  - **Live Progress & Cancellation** — Real-time SSE progress bar with mid-job cancellation.
- **Project JSON**: Export and re-import complete deck definitions for backup or portability.

---

## Keyboard Shortcuts

### Editor Mode
| Shortcut | Action |
| :--- | :--- |
| `Arrow Keys` | Nudge selected element(s) by `1px` |
| `Shift + Arrow Keys` | Nudge selected element(s) by `10px` |
| `Arrow Up / Down` | Navigate previous / next slide *(when nothing is selected)* |
| `Cmd/Ctrl + D` | Duplicate selected element(s) |
| `Cmd/Ctrl + G` | Group selected elements |
| `Cmd/Ctrl + Shift + G` | Ungroup selected group |
| `Backspace` / `Delete` | Delete selected element(s) |

### Presentation Mode
| Shortcut | Action |
| :--- | :--- |
| `Space` or `Arrow Right` | Next slide / build step |
| `Arrow Left` | Previous slide / build step |
| `Escape` | Exit presentation |

---

## Tech Stack & Architecture

### Web Studio (`apps/web` → Cloudflare Workers)
- **Framework**: [TanStack Start](https://tanstack.com/start) + [React 19](https://react.dev/) + [Vite 8](https://vite.dev/) + [Nitro](https://nitro.build/)
- **Styling & Motion**: [Tailwind CSS v4](https://tailwindcss.com/) + [Framer Motion](https://www.framer.com/motion/) + [Lucide Icons](https://lucide.dev/)
- **State & Persistence**: [Zustand](https://zustand-demo.pmnd.rs/) + IndexedDB (`idb-keyval`)
- **Diagramming, Code & Data**: [@xyflow/react](https://reactflow.dev/), [ELKjs](https://github.com/kieler/elkjs), [Dagre](https://github.com/dagrejs/dagre), [Shiki](https://shiki.style/), [Recharts](https://recharts.org/), [PptxGenJS](https://gitbrent.github.io/PptxGenJS/)
- **Backend, Auth & Storage**: [Better Auth](https://www.better-auth.com/), [Drizzle ORM](https://orm.drizzle.team/) + [Neon PostgreSQL](https://neon.tech/), **Cloudflare R2**, [Resend](https://resend.com/)
- **AI**: [Vercel AI SDK](https://sdk.vercel.ai/) (OpenAI, Anthropic, Groq, Ollama, Cloudflare Workers AI)

### Headless Export Service (`apps/export-server` → Fly.io)
- **Runtime & Queue**: Express, **BullMQ** + **Redis** (`ioredis`), `p-queue`
- **Deterministic Capture**: Puppeteer + injected **VirtualClock** + `Page.captureScreenshot` piped directly into **FFmpeg** (MP4/GIF) and **PDFKit** (1-page-per-slide PDF)
- **Cross-Domain Security**: Short-lived (3-min) audience-scoped, domain-separated HMAC-SHA256 bearer tokens (`EXPORT_INTERNAL_SECRET`) with Redis per-user rate limiting and signed download URLs / R2 caching.

---

## Project Structure

```text
motion-slides/
├── apps/
│   ├── web/            # TanStack Start React 19 studio, API routes, AI Copilot & MCP server
│   └── export-server/  # Headless Chromium + VirtualClock + FFmpeg/PDFKit export worker
├── packages/
│   └── shared/         # Shared scene graph types, canvas constants & schemas
├── launch/             # Remotion launch video workspace
├── scripts/            # Asset manifest & icon indexing scripts
├── docs/               # Architecture decision records (ADRs) & technical docs
├── docker-compose.local.yml
└── fly.toml            # Fly.io deployment config for apps/export-server
```

---

## Getting Started

### Prerequisites
- **Node.js** `v22.12+`
- **npm** (workspaces)
- Optional for full local stack without host installs: **OrbStack** or **Docker**

### Option 1: Local Development (`npm`)
1. Clone the repository and install dependencies:
   ```bash
   git clone https://github.com/Chifez/motion-slides.git
   cd motion-slides
   npm install
   ```
2. Configure environment variables:
   - Copy [`apps/web/.env.example`](apps/web/.env.example) to `apps/web/.env` and fill in your PostgreSQL `DATABASE_URL`, `BETTER_AUTH_SECRET`, `ENCRYPTION_KEY`, `EXPORT_INTERNAL_SECRET`, and desired AI provider key(s).
   - Copy [`apps/export-server/.env.example`](apps/export-server/.env.example) to `apps/export-server/.env` if running video/PDF exports locally.
3. Start the web studio and export server:
   ```bash
   npm run dev
   ```
   Or start only the web studio:
   ```bash
   npm run dev:web
   ```
4. Open [http://localhost:3000](http://localhost:3000) in your browser.

### Option 2: Full Local Stack via OrbStack / Docker Compose
Run PostgreSQL, Redis, Chromium, FFmpeg, the web studio, and the export server in containers without installing system dependencies on your host:

```bash
npm run orbstack:up
```

- **Web Studio**: [http://localhost:3100](http://localhost:3100)
- **Export Server**: `http://localhost:3001`
- **PostgreSQL**: host port `55432` (schema is applied automatically on startup)

Source files are bind-mounted for hot reload, and optional AI provider keys are read from `apps/web/.env`.

```bash
npm run orbstack:logs   # Tail web & export-server logs
npm run orbstack:down   # Stop containers
```

To reset all local container volumes (database + uploaded files):
```bash
docker compose -f docker-compose.local.yml down -v
```

---

## License

This project is licensed under the MIT License.
