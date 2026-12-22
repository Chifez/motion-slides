import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowLeft, FileText, ShieldCheck, KeyRound, Scale, AlertCircle } from 'lucide-react'
import { Logo } from '@/components/ui/logo'

export const Route = createFileRoute('/terms')({
  head: () => ({
    meta: [{ title: 'Terms of Service - MotionSlides' }],
  }),
  component: TermsOfServicePage,
})

export function TermsOfServicePage() {
  const lastUpdated = 'December 22, 2026'

  return (
    <div className="min-h-screen text-zinc-100 bg-[#050507] selection:bg-blue-500/30 selection:text-blue-200">
      <header className="sticky top-0 z-50 backdrop-blur-md bg-[#050507]/80 border-b border-zinc-800/80 px-4 sm:px-6 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
          <Link
            to="/"
            className="flex items-center gap-2 no-underline text-zinc-400 hover:text-white transition-colors text-sm font-medium"
          >
            <ArrowLeft size={16} />
            Back to Home
          </Link>
          <Link to="/" className="flex items-center gap-2 no-underline">
            <Logo expanded size={24} />
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0">
            <FileText size={20} />
          </div>
          <div>
            <span className="text-xs uppercase font-bold tracking-widest text-blue-400">
              Legal &amp; Usage
            </span>
            <p className="text-xs text-zinc-500 m-0">Last updated: {lastUpdated}</p>
          </div>
        </div>

        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white mb-6">
          Terms of Service
        </h1>

        <p className="text-base sm:text-lg text-zinc-400 leading-relaxed mb-12">
          These Terms of Service govern your use of the hosted <strong className="text-zinc-200">MotionSlides</strong> web application at <span className="text-zinc-200">motionslides.app</span>. The MotionSlides source code itself is open-source and licensed separately under the MIT License.
        </p>

        <div className="space-y-8 sm:space-y-10 text-zinc-300 text-sm sm:text-base leading-relaxed">
          <section className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-2.5 text-white font-semibold text-lg">
              <Scale size={18} className="text-blue-400 shrink-0" />
              <h2>1. Your Content &amp; Ownership</h2>
            </div>
            <p className="text-zinc-400">
              You retain full ownership of every presentation, diagram, code snippet, image, audio track, and export you create on MotionSlides. By storing or sharing content through the hosted service, you grant MotionSlides only the limited license needed to store, render, synchronize, and display your content at your direction (including via share links or embeds you enable).
            </p>
          </section>

          <section className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-2.5 text-white font-semibold text-lg">
              <ShieldCheck size={18} className="text-emerald-400 shrink-0" />
              <h2>2. Acceptable Use</h2>
            </div>
            <p className="text-zinc-400">
              To keep the hosted service reliable for everyone, you agree not to:
            </p>
            <ul className="list-disc list-inside space-y-2 text-zinc-300 pl-2">
              <li>Abuse free AI quotas, video export workers, or file storage through automated account creation, scraping, or denial-of-service traffic.</li>
              <li>Upload unlawful, infringing, malicious, or deceptive content, or attempt to bypass authentication, rate limits, or access controls.</li>
              <li>Use MotionSlides to host or distribute malware, phishing pages, or unauthorized media libraries.</li>
            </ul>
          </section>

          <section className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-2.5 text-white font-semibold text-lg">
              <KeyRound size={18} className="text-purple-400 shrink-0" />
              <h2>3. Accounts, AI Quotas &amp; BYOK Keys</h2>
            </div>
            <ul className="list-disc list-inside space-y-2 text-zinc-300 pl-2">
              <li>You are responsible for safeguarding your account credentials, Personal Access Tokens (PATs), MCP OAuth grants, and project share links.</li>
              <li>Hosted AI features may be subject to token quotas and rate limits, which may change over time.</li>
              <li>If you supply your own OpenAI, Anthropic, or ElevenLabs API keys (BYOK), usage under those keys is billed directly by your provider under their terms.</li>
            </ul>
          </section>

          <section className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-2.5 text-white font-semibold text-lg">
              <AlertCircle size={18} className="text-amber-400 shrink-0" />
              <h2>4. Service Availability &amp; Disclaimers</h2>
            </div>
            <p className="text-zinc-400">
              The hosted service is provided on an “as is” and “as available” basis without warranties of any kind. We may suspend or terminate accounts that violate these terms or threaten service stability, and we recommend exporting local JSON/PDF backups of critical presentations.
            </p>
          </section>

          <section className="bg-zinc-900/40 border border-zinc-800/60 rounded-2xl p-6 sm:p-8 space-y-4">
            <h2 className="text-white font-semibold text-lg">5. Contact</h2>
            <p className="text-zinc-400">
              Questions about these terms? Reach out at{' '}
              <a
                href="mailto:chifez1@gmail.com"
                className="text-blue-400 hover:text-blue-300 underline underline-offset-4"
              >
                chifez1@gmail.com
              </a>{' '}
              or open an issue at{' '}
              <a
                href="https://github.com/Chifez/motion-slides"
                target="_blank"
                rel="noreferrer"
                className="text-blue-400 hover:text-blue-300 underline underline-offset-4"
              >
                github.com/Chifez/motion-slides
              </a>
              .
            </p>
          </section>
        </div>
      </main>

      <footer className="border-t border-zinc-900 bg-[#050507] py-8 px-6 text-center text-xs text-zinc-600">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="m-0">© {new Date().getFullYear()} MotionSlides. Released under the MIT License.</p>
          <Link to="/privacy" className="text-zinc-500 hover:text-zinc-200 transition-colors no-underline">
            Privacy Policy
          </Link>
        </div>
      </footer>
    </div>
  )
}
