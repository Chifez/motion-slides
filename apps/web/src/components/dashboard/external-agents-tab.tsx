import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, Clipboard, ExternalLink, Globe, RefreshCw, Shield, Trash2 } from 'lucide-react'
import { listOAuthConnectionsAction, revokeOAuthConnectionAction } from '@/lib/actions/oauth'
import { createPatAction, listPatsAction, revokePatAction } from '@/lib/actions/pat'
import { useEditorStore } from '@/store/editor-store'

type PatRecord = Awaited<ReturnType<typeof listPatsAction>>[number]
type OAuthConnectionRecord = Awaited<ReturnType<typeof listOAuthConnectionsAction>>[number]
type ScopePreset = 'read' | 'propose' | 'write'

const scopesByPreset: Record<ScopePreset, Array<'read' | 'propose' | 'write'>> = {
  read: ['read'],
  propose: ['read', 'propose'],
  write: ['read', 'propose', 'write'],
}

function formatDate(value: Date | string | null) {
  if (!value) return 'Never'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
}

export function ExternalAgentsTab() {
  const projects = useEditorStore(state => state.projects)
  const userId = useEditorStore(state => state.user?.id)
  const [name, setName] = useState('')
  const [scopePreset, setScopePreset] = useState<ScopePreset>('propose')
  const [projectId, setProjectId] = useState('all')
  const [expiresInDays, setExpiresInDays] = useState('90')
  const [rawToken, setRawToken] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const origin = typeof window === 'undefined' ? 'https://your-motionslides-host' : window.location.origin
  const mcpUrl = `${origin}/api/mcp`

  const { data: tokens = [], isLoading, refetch } = useQuery<PatRecord[]>({
    queryKey: ['external-agent-pats'],
    queryFn: () => listPatsAction(),
  })

  const { data: oauthConnections = [], isLoading: isLoadingOAuth, refetch: refetchOAuth } = useQuery<OAuthConnectionRecord[]>({
    queryKey: ['external-agent-oauth'],
    queryFn: () => listOAuthConnectionsAction(),
  })

  const createToken = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)
    setIsSaving(true)
    try {
      const created = await createPatAction({ data: {
        name,
        scopes: scopesByPreset[scopePreset],
        projectIds: projectId === 'all' ? null : [projectId],
        expiresInDays: expiresInDays === 'none' ? null : Number(expiresInDays),
      } })
      setRawToken(created.rawToken)
      setName('')
      await refetch()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create token.')
    } finally {
      setIsSaving(false)
    }
  }

  const revokeToken = async (keyId: string) => {
    setError(null)
    try {
      await revokePatAction({ data: { keyId } })
      await refetch()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke token.')
    }
  }

  const revokeOAuthConnection = async (tokenId: string) => {
    setError(null)
    try {
      await revokeOAuthConnectionAction({ data: { tokenId } })
      await refetchOAuth()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke OAuth connection.')
    }
  }

  const copyText = async (label: string, value: string) => {
    await navigator.clipboard.writeText(value)
    setCopied(label)
    window.setTimeout(() => setCopied(current => current === label ? null : current), 1_800)
  }

  const snippetToken = rawToken ?? '<YOUR_TOKEN>'
  const cliSnippet = `claude mcp add --transport http motionslides ${mcpUrl} \\\n  --header "Authorization: Bearer ${snippetToken}"`
  const jsonSnippet = JSON.stringify({
    mcpServers: {
      motionslides: {
        url: mcpUrl,
        headers: { Authorization: `Bearer ${snippetToken}` },
      },
    },
  }, null, 2)

  return (
    <div className="space-y-7">
      <div>
        <h3 className="text-sm font-semibold text-(--ms-text-primary)">External agents</h3>
        <p className="mt-1 text-xs text-(--ms-text-muted)">Connect Claude.ai, ChatGPT, Claude Code, Cursor, Antigravity, or CI via OAuth 2.1 or scoped personal tokens.</p>
      </div>

      <div className="rounded-xl border border-blue-400/25 bg-blue-500/10 p-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-blue-200">
          <Globe size={15} /> Claude.ai / ChatGPT Web Connector (OAuth 2.1)
        </div>
        <p className="mt-1 text-xs text-blue-100/75">
          Paste this MCP server URL into a web connector. No manual token needed—Claude will prompt you to sign in and approve access in your browser.
        </p>
        <div className="mt-3 flex gap-2">
          <code className="min-w-0 flex-1 overflow-x-auto rounded-lg bg-black/30 px-3 py-2 text-xs text-blue-50">{mcpUrl}</code>
          <button type="button" onClick={() => { void copyText('oauth-url', mcpUrl) }} className="cursor-pointer flex items-center gap-1.5 rounded-lg bg-blue-500 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-400">
            {copied === 'oauth-url' ? <Check size={14} /> : <Clipboard size={14} />} {copied === 'oauth-url' ? 'Copied' : 'Copy URL'}
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-red-400/35 bg-red-500/10 px-3 py-2 text-xs text-red-200">{error}</div>
      ) : null}

      {rawToken ? (
        <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-200"><Shield size={16} /> Copy this token now</div>
          <p className="mt-1 text-xs text-amber-100/75">It will never be shown again.</p>
          <div className="mt-3 flex gap-2">
            <code className="min-w-0 flex-1 overflow-x-auto rounded-lg bg-black/30 px-3 py-2 text-xs text-amber-50">{rawToken}</code>
            <button type="button" onClick={() => { void copyText('token', rawToken) }} className="cursor-pointer flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-2 text-xs font-semibold text-black hover:bg-amber-300">
              {copied === 'token' ? <Check size={14} /> : <Clipboard size={14} />} {copied === 'token' ? 'Copied' : 'Copy Token'}
            </button>
          </div>
        </div>
      ) : null}

      <form onSubmit={createToken} className="grid gap-4 rounded-xl border border-(--ms-border) bg-(--ms-bg-elevated) p-4 sm:grid-cols-2">
        <label className="space-y-1.5 text-xs text-(--ms-text-secondary)">
          <span>Token name</span>
          <input required maxLength={64} value={name} onChange={event => setName(event.target.value)} placeholder="Claude Code Laptop" className="w-full rounded-lg border border-(--ms-border) bg-(--ms-bg-surface) px-3 py-2 text-sm text-(--ms-text-primary) outline-none focus:border-blue-500" />
        </label>
        <label className="space-y-1.5 text-xs text-(--ms-text-secondary)">
          <span>Access</span>
          <select value={scopePreset} onChange={event => setScopePreset(event.target.value as ScopePreset)} className="w-full rounded-lg border border-(--ms-border) bg-(--ms-bg-surface) px-3 py-2 text-sm text-(--ms-text-primary)">
            <option value="read">Read Only</option>
            <option value="propose">Read + Propose (Recommended)</option>
            <option value="write">Read + Direct Write</option>
          </select>
        </label>
        <label className="space-y-1.5 text-xs text-(--ms-text-secondary)">
          <span>Projects</span>
          <select value={projectId} onChange={event => setProjectId(event.target.value)} className="w-full rounded-lg border border-(--ms-border) bg-(--ms-bg-surface) px-3 py-2 text-sm text-(--ms-text-primary)">
            <option value="all">All owned projects</option>
            {projects.filter(project => project.ownerId === userId).map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </label>
        <label className="space-y-1.5 text-xs text-(--ms-text-secondary)">
          <span>Expires</span>
          <select value={expiresInDays} onChange={event => setExpiresInDays(event.target.value)} className="w-full rounded-lg border border-(--ms-border) bg-(--ms-bg-surface) px-3 py-2 text-sm text-(--ms-text-primary)">
            <option value="30">30 days</option>
            <option value="90">90 days</option>
            <option value="365">1 year</option>
            <option value="none">No expiry</option>
          </select>
        </label>
        <button disabled={isSaving} className="cursor-pointer sm:col-span-2 flex items-center justify-center gap-2 rounded-lg bg-blue-600 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50">
          {isSaving ? <RefreshCw size={15} className="animate-spin" /> : null} Create Token
        </button>
      </form>

      <div className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-(--ms-text-muted)">Personal Access Tokens</h4>
        {isLoading ? <div className="py-6 text-center text-(--ms-text-muted)"><RefreshCw size={18} className="mx-auto animate-spin" /></div> : null}
        {!isLoading && tokens.length === 0 ? <p className="rounded-lg border border-dashed border-(--ms-border) p-4 text-center text-xs text-(--ms-text-muted)">No external agent tokens yet.</p> : null}
        {tokens.map(token => (
          <div key={token.id} className="flex items-center justify-between gap-3 rounded-lg border border-(--ms-border) bg-(--ms-bg-elevated) p-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-medium text-(--ms-text-primary)">{token.name}</span>
                {token.scopes.map(scope => <span key={scope} className="rounded bg-blue-500/10 px-1.5 py-0.5 text-[10px] text-blue-300">{scope}</span>)}
                {token.revokedAt ? <span className="rounded bg-red-500/10 px-1.5 py-0.5 text-[10px] text-red-300">revoked</span> : null}
              </div>
              <p className="mt-1 text-[11px] text-(--ms-text-muted)"><code>{token.keyPrefix}…</code> · Last used {formatDate(token.lastUsedAt)} · Expires {formatDate(token.expiresAt)}</p>
            </div>
            {!token.revokedAt ? <button type="button" onClick={() => { void revokeToken(token.id) }} className="cursor-pointer rounded-md p-2 text-red-300 hover:bg-red-500/10" aria-label={`Revoke ${token.name}`}><Trash2 size={15} /></button> : null}
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-(--ms-text-muted)">Connected OAuth Apps</h4>
        {isLoadingOAuth ? <div className="py-6 text-center text-(--ms-text-muted)"><RefreshCw size={18} className="mx-auto animate-spin" /></div> : null}
        {!isLoadingOAuth && oauthConnections.length === 0 ? <p className="rounded-lg border border-dashed border-(--ms-border) p-4 text-center text-xs text-(--ms-text-muted)">No OAuth connectors authorized yet.</p> : null}
        {oauthConnections.map(conn => (
          <div key={conn.id} className="flex items-center justify-between gap-3 rounded-lg border border-(--ms-border) bg-(--ms-bg-elevated) p-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-medium text-(--ms-text-primary)">{conn.clientName}</span>
                {conn.scopes.map(scope => <span key={scope} className="rounded bg-blue-500/10 px-1.5 py-0.5 text-[10px] text-blue-300">{scope}</span>)}
                {conn.revokedAt ? <span className="rounded bg-red-500/10 px-1.5 py-0.5 text-[10px] text-red-300">revoked</span> : null}
              </div>
              <p className="mt-1 text-[11px] text-(--ms-text-muted)">
                Last used {formatDate(conn.lastUsedAt)} · Session expires {formatDate(conn.refreshExpiresAt ?? conn.expiresAt)}
              </p>
            </div>
            {!conn.revokedAt ? (
              <button
                type="button"
                onClick={() => { void revokeOAuthConnection(conn.id) }}
                className="cursor-pointer rounded-md p-2 text-red-300 hover:bg-red-500/10"
                aria-label={`Revoke ${conn.clientName}`}
              >
                <Trash2 size={15} />
              </button>
            ) : null}
          </div>
        ))}
      </div>

      <div className="space-y-4 border-t border-(--ms-border) pt-5">
        <Snippet title="Claude Code CLI" value={cliSnippet} copied={copied === 'cli'} onCopy={() => { void copyText('cli', cliSnippet) }} />
        <Snippet title="Cursor / Antigravity / Claude Desktop" value={jsonSnippet} copied={copied === 'json'} onCopy={() => { void copyText('json', jsonSnippet) }} />
        <a href="/skills/motionslides/SKILL.md" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300">Download agent skill <ExternalLink size={13} /></a>
      </div>
    </div>
  )
}

function Snippet({ title, value, copied, onCopy }: { title: string; value: string; copied: boolean; onCopy: () => void }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between"><h4 className="text-xs font-medium text-(--ms-text-secondary)">{title}</h4><button type="button" onClick={onCopy} className="cursor-pointer flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300">{copied ? <Check size={12} /> : <Clipboard size={12} />} {copied ? 'Copied' : 'Copy'}</button></div>
      <pre className="overflow-x-auto rounded-lg border border-(--ms-border) bg-black/30 p-3 text-[11px] leading-relaxed text-(--ms-text-secondary)"><code>{value}</code></pre>
    </div>
  )
}
