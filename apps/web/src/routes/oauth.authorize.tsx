import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Lock, RefreshCw, ShieldCheck } from 'lucide-react'
import { AuthModal } from '@/components/auth/auth-modal'
import { Logo } from '@/components/ui/logo'
import { approveOAuthConsentAction, getOAuthConsentRequestAction } from '@/lib/actions/oauth'

type ScopePreset = 'read' | 'propose' | 'write'

interface AuthorizeSearch {
  client_id: string
  redirect_uri: string
  response_type: string
  code_challenge: string
  code_challenge_method: string
  scope?: string
  state?: string
  resource?: string
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export const Route = createFileRoute('/oauth/authorize')({
  validateSearch: (search: Record<string, unknown>): AuthorizeSearch => ({
    client_id: asString(search.client_id),
    redirect_uri: asString(search.redirect_uri),
    response_type: asString(search.response_type),
    code_challenge: asString(search.code_challenge),
    code_challenge_method: asString(search.code_challenge_method),
    scope: typeof search.scope === 'string' ? search.scope : undefined,
    state: typeof search.state === 'string' ? search.state : undefined,
    resource: typeof search.resource === 'string' ? search.resource : undefined,
  }),
  component: OAuthAuthorizePage,
})

export function OAuthAuthorizePage() {
  const search = Route.useSearch()
  const [selectedPreset, setSelectedPreset] = useState<ScopePreset | null>(null)
  const [projectScope, setProjectScope] = useState('all')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [isAuthOpen, setIsAuthOpen] = useState(false)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['oauth-consent', search],
    queryFn: () => getOAuthConsentRequestAction({ data: search }),
  })

  const effectivePreset: ScopePreset = selectedPreset ?? (data?.valid ? data.requestedPreset : 'propose')

  const handleApprove = async () => {
    if (!data?.valid) return
    setSubmitError(null)
    setIsSubmitting(true)
    try {
      const result = await approveOAuthConsentAction({
        data: {
          ...search,
          scopePreset: effectivePreset,
          projectIds: projectScope === 'all' ? null : [projectScope],
        },
      })
      window.location.assign(result.redirectUrl)
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Authorization failed.')
      setIsSubmitting(false)
    }
  }

  const handleDeny = () => {
    if (!data?.valid) return
    const target = new URL(search.redirect_uri)
    target.searchParams.set('error', 'access_denied')
    target.searchParams.set('error_description', 'User denied access.')
    if (search.state) target.searchParams.set('state', search.state)
    window.location.assign(target.toString())
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0b0c16] px-4 py-12 text-zinc-100">
      <div className="mb-6">
        <Logo expanded size={28} />
      </div>

      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121426] p-6 shadow-2xl">
        {isLoading ? (
          <div className="flex flex-col items-center gap-3 py-10 text-sm text-zinc-400">
            <RefreshCw size={22} className="animate-spin text-blue-400" />
            <span>Verifying connector request…</span>
          </div>
        ) : error || !data?.valid ? (
          <div className="space-y-3 text-center">
            <AlertTriangle size={28} className="mx-auto text-amber-400" />
            <h1 className="text-lg font-semibold text-white">Invalid Authorization Request</h1>
            <p className="text-xs leading-relaxed text-zinc-400">
              {error instanceof Error ? error.message : (data && !data.valid ? data.error : 'This OAuth authorization link is invalid or incomplete.')}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-400/25 bg-blue-500/10 text-blue-300">
                <ShieldCheck size={20} />
              </div>
              <div className="min-w-0">
                <h1 className="text-base font-semibold text-white">
                  Authorize {data.client.name}
                </h1>
                <p className="mt-1 text-xs text-zinc-400">
                  Connect this client to your MotionSlides MCP workspace. Redirect target:{' '}
                  <code className="rounded bg-black/30 px-1 py-0.5 text-[11px] text-zinc-300">{data.client.redirectHost}</code>
                </p>
              </div>
            </div>

            {!data.isAuthenticated ? (
              <div className="space-y-4 rounded-xl border border-blue-400/20 bg-blue-500/5 p-4">
                <div className="flex items-center gap-2 text-xs font-medium text-blue-200">
                  <Lock size={14} />
                  <span>Sign in to grant access to your decks</span>
                </div>
                <p className="text-xs leading-relaxed text-zinc-400">
                  Sign in with your MotionSlides account first, then review the requested permissions.
                </p>
                <button
                  type="button"
                  onClick={() => setIsAuthOpen(true)}
                  className="w-full cursor-pointer rounded-xl bg-blue-600 py-2.5 text-sm font-medium text-white transition hover:bg-blue-500"
                >
                  Sign In to Continue
                </button>
              </div>
            ) : (
              <>
                <div className="rounded-xl border border-white/10 bg-black/20 px-3.5 py-2.5 text-xs text-zinc-300">
                  Signed in as <span className="font-semibold text-white">{data.user?.email}</span>
                </div>

                <label className="block space-y-1.5 text-xs text-zinc-300">
                  <span>Permission level</span>
                  <select
                    value={effectivePreset}
                    onChange={event => setSelectedPreset(event.target.value as ScopePreset)}
                    className="w-full rounded-lg border border-white/10 bg-[#0b0c16] px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
                  >
                    <option value="read">Read Only — inspect decks &amp; outlines</option>
                    <option value="propose">Read + Propose (Recommended) — leave reviewable Requests</option>
                    <option value="write">Read + Direct Write — commit edits directly</option>
                  </select>
                </label>

                <label className="block space-y-1.5 text-xs text-zinc-300">
                  <span>Project access</span>
                  <select
                    value={projectScope}
                    onChange={event => setProjectScope(event.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#0b0c16] px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
                  >
                    <option value="all">All owned projects</option>
                    {data.ownedProjects.map(project => (
                      <option key={project.id} value={project.id}>{project.name}</option>
                    ))}
                  </select>
                </label>

                <ul className="space-y-1.5 rounded-xl border border-white/10 bg-black/20 p-3 text-xs text-zinc-300">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={13} className="shrink-0 text-emerald-400" />
                    <span>Read presentation outlines, slides, charts, tables, and code blocks</span>
                  </li>
                  {effectivePreset !== 'read' ? (
                    <li className="flex items-center gap-2">
                      <CheckCircle2 size={13} className="shrink-0 text-emerald-400" />
                      <span>
                        {effectivePreset === 'write'
                          ? 'Commit slide edits directly to your selected decks'
                          : 'Submit edits as pending Requests for your approval'}
                      </span>
                    </li>
                  ) : null}
                </ul>

                {submitError ? (
                  <div className="rounded-lg border border-red-400/35 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                    {submitError}
                  </div>
                ) : null}

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleDeny}
                    className="flex-1 cursor-pointer rounded-xl border border-white/15 bg-transparent py-2.5 text-sm font-medium text-zinc-300 transition hover:bg-white/5 disabled:opacity-50"
                  >
                    Deny
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => { void handleApprove() }}
                    className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-50"
                  >
                    {isSubmitting ? <RefreshCw size={14} className="animate-spin" /> : null}
                    Authorize
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => {
          setIsAuthOpen(false)
          void refetch()
        }}
      />
    </div>
  )
}
