import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Upload, X } from 'lucide-react'
import { dominantSwatches } from '@/lib/agent/design/taste-extractor'
import type { TasteProfile } from '@/lib/agent/design/taste-extractor'
import { contrastRatio } from '@/lib/agent/design/brand-compiler'
import { executeAgentTool } from '@/lib/agent/execute-in-editor'
import { useEditorStore } from '@/store/editor-store'

interface SavedProfile {
  id: string
  name: string
  profileJson: TasteProfile
}

interface Memory {
  profiles: SavedProfile[]
  preferences: {
    defaultProfileId: string | null
    confirmedRules: string[]
    pendingSignals: Array<{ genre: string; rule: string }>
    projectProfiles: Record<string, string>
  }
  signedOut?: boolean
}

async function sample(file: File) {
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 72
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(bitmap, 0, 0, 128, 72)
    return dominantSwatches(context.getImageData(0, 0, 128, 72).data)
  } finally {
    bitmap.close()
  }
}

export function TasteStudioModal({ onClose }: { onClose: () => void }) {
  const projectId = useEditorStore(state => state.activeProjectId)
  const { data: memory, error: loadError, refetch } = useQuery({
    queryKey: ['design-memory'],
    retry: false,
    queryFn: async (): Promise<Memory> => {
      const response = await fetch('/api/design/memory')
      if (response.status === 401) {
        return {
          profiles: [],
          preferences: { defaultProfileId: null, confirmedRules: [], pendingSignals: [], projectProfiles: {} },
          signedOut: true,
        }
      }
      if (!response.ok) throw new Error('Could not load taste profiles.')
      return response.json()
    },
  })

  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<SavedProfile | null>(null)
  const [error, setError] = useState('')
  const [draftRules, setDraftRules] = useState<string | null>(null)
  const rules = draftRules ?? (memory?.preferences.confirmedRules.join('\n') ?? '')
  const isSignedOut = memory?.signedOut ?? false

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  async function reload() {
    await refetch()
  }

  async function update(payload: Record<string, unknown>) {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/design/memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Could not save design memory.')
      await reload()
      setDraftRules(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save design memory.')
    } finally {
      setBusy(false)
    }
  }

  async function extract() {
    if (!files.length) return
    setBusy(true)
    setError('')
    try {
      const swatches = await Promise.all(files.map(sample))
      const form = new FormData()
      files.forEach(file => form.append('images', file))
      form.append('swatches', JSON.stringify(swatches))
      const response = await fetch('/api/design/extract-taste', { method: 'POST', body: form })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Taste extraction failed.')
      setFiles([])
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Taste extraction failed.')
    } finally {
      setBusy(false)
    }
  }

  async function applyProfileToDeck(profile: SavedProfile) {
    setBusy(true)
    setError('')
    try {
      const p = profile.profileJson.tokens
      const res = await executeAgentTool('updateDesignSystem', {
        brandKit: {
          name: profile.name,
          primaryHex: p.accent,
          secondaryHex: p.secondary,
          canvasHex: p.canvas,
          mode: contrastRatio('#FFFFFF', p.canvas) > contrastRatio('#000000', p.canvas) ? 'dark' : 'light',
          headingFont: p.headingFont,
          bodyFont: p.bodyFont,
        },
        rationale: `Applied taste profile "${profile.name}".`,
      })
      if (!res.success) throw new Error(String(res.error ?? 'Could not apply taste profile.'))
      if (projectId) {
        await fetch('/api/design/memory', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId, projectProfileId: profile.id }),
        }).catch(() => {})
        await reload()
      }
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not apply taste profile.')
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: string) {
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/design/memory?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      if (!response.ok) throw new Error((await response.json()).error ?? 'Could not delete profile.')
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete profile.')
    } finally {
      setBusy(false)
    }
  }

  async function saveProfile() {
    if (!editing) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/design/memory', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editing.id,
          name: editing.name,
          maxWordsPerSlide: editing.profileJson.typography.maxWordsPerSlide,
          cornerStyle: editing.profileJson.geometry.cornerStyle,
          whitespaceTarget: editing.profileJson.geometry.whitespaceTarget,
        }),
      })
      if (!response.ok) throw new Error((await response.json()).error ?? 'Could not update profile.')
      setEditing(null)
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update profile.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-(--z-modal) grid place-items-center bg-black/60 p-4"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="taste-title"
        className="w-full max-w-xl rounded-xl border border-(--ms-border) bg-(--ms-bg-elevated) p-5 text-(--ms-text-primary) shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar"
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 id="taste-title" className="text-base font-semibold">AI Taste & Brand Memory</h2>
            <p className="mt-0.5 text-xs text-(--ms-text-muted)">
              Teach Copilot and MCP your aesthetic using 1–5 reference screenshots or review preferences learned from your edits.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close taste studio"
            className="cursor-pointer rounded-md p-1 text-(--ms-text-muted) transition-colors hover:bg-(--ms-bg-surface) hover:text-(--ms-text-primary) active:scale-[0.97]"
          >
            <X size={16} />
          </button>
        </div>

        {isSignedOut ? (
          <p className="mt-4 rounded-lg border border-(--ms-border) bg-(--ms-bg-base)/60 px-3.5 py-3 text-xs text-(--ms-text-muted)">
            Sign in to extract taste profiles from reference screenshots, pin preferences per deck, and sync your AI memory across Copilot and MCP.
          </p>
        ) : (
          <>
            <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-(--ms-border-strong) bg-(--ms-bg-base)/40 px-4 py-4 text-center transition-colors hover:border-blue-500/60 hover:bg-(--ms-bg-base)/70">
              <Upload size={16} className="text-(--ms-text-muted)" />
              <span className="mt-1.5 text-xs font-medium text-(--ms-text-primary)">
                Upload 1–5 reference screenshots
              </span>
              <span className="mt-0.5 text-[11px] text-(--ms-text-muted)">
                PNG, JPEG, WebP, AVIF · processed transiently, not stored on disk
              </span>
              <input
                className="sr-only"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
                multiple
                onChange={e => setFiles([...(e.target.files ?? [])].slice(0, 5))}
              />
            </label>

            {files.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                {files.map((file, idx) => (
                  <span
                    key={`${file.name}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-(--ms-border) bg-(--ms-bg-base) px-2 py-1 text-[11px]"
                  >
                    <span className="max-w-36 truncate">{file.name}</span>
                    <button
                      type="button"
                      onClick={() => setFiles(prev => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remove ${file.name}`}
                      className="cursor-pointer bg-transparent border-none p-0 text-(--ms-text-muted) hover:text-(--ms-text-primary)"
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  disabled={busy}
                  onClick={extract}
                  className="ml-auto cursor-pointer rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-500 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 border-none"
                >
                  {busy ? 'Extracting…' : 'Extract taste profile'}
                </button>
              </div>
            )}

            <h3 className="mt-5 text-xs font-semibold uppercase tracking-wider text-(--ms-text-muted)">
              Saved profiles
            </h3>
            {memory?.profiles.length === 0 ? (
              <p className="mt-2 text-xs text-(--ms-text-muted)">
                No extracted taste profiles yet. Upload screenshots above to teach the agent a look.
              </p>
            ) : (
              <div className="mt-2 max-h-52 overflow-y-auto space-y-2 custom-scrollbar">
                {memory?.profiles.map(profile => {
                  const tokens = profile.profileJson.tokens
                  const isDefault = memory.preferences.defaultProfileId === profile.id
                  const isPinned = Boolean(projectId && memory.preferences.projectProfiles?.[projectId] === profile.id)
                  return (
                    <div key={profile.id} className="rounded-lg border border-(--ms-border) bg-(--ms-bg-base)/45 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="flex shrink-0 items-center -space-x-1">
                            <span className="size-3 rounded-full border border-black/25" style={{ background: tokens.canvas }} />
                            <span className="size-3 rounded-full border border-black/25" style={{ background: tokens.surface }} />
                            <span className="size-3 rounded-full border border-black/25" style={{ background: tokens.accent }} />
                            <span className="size-3 rounded-full border border-black/25" style={{ background: tokens.secondary }} />
                          </span>
                          <span className="truncate font-semibold">{profile.name}</span>
                          {isPinned && (
                            <span className="shrink-0 rounded-full border border-blue-500/30 bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-medium text-blue-300">
                              Active on deck
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void applyProfileToDeck(profile)}
                          className="cursor-pointer rounded border border-(--ms-border) bg-(--ms-bg-surface) px-2 py-0.5 text-[11px] font-medium text-(--ms-text-primary) transition-colors hover:bg-(--ms-border) active:scale-[0.97] disabled:opacity-50 shrink-0"
                        >
                          Apply to deck
                        </button>
                      </div>
                      <p className="mt-1 text-[11px] text-(--ms-text-muted)">
                        {profile.profileJson.geometry.cornerStyle} corners · {profile.profileJson.typography.displayScale} type · {tokens.headingFont} headings · {profile.profileJson.typography.maxWordsPerSlide}w max
                      </p>
                      <div className="mt-2 flex flex-wrap gap-3 text-[11px]">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => update({ defaultProfileId: isDefault ? null : profile.id })}
                          className={`cursor-pointer bg-transparent border-none p-0 transition-colors hover:underline ${isDefault ? 'text-blue-400 font-medium' : 'text-(--ms-text-secondary)'}`}
                        >
                          {isDefault ? 'Default ✓' : 'Set default'}
                        </button>
                        {projectId && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => update({ projectId, projectProfileId: isPinned ? null : profile.id })}
                            className={`cursor-pointer bg-transparent border-none p-0 transition-colors hover:underline ${isPinned ? 'text-blue-400 font-medium' : 'text-(--ms-text-secondary)'}`}
                          >
                            {isPinned ? 'Pinned to deck ✓' : 'Pin to deck'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setEditing(profile)}
                          className="cursor-pointer bg-transparent border-none p-0 text-(--ms-text-secondary) hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void remove(profile.id)}
                          className="cursor-pointer bg-transparent border-none p-0 text-rose-400 hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {editing && (
              <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-(--ms-border) bg-(--ms-bg-base)/60 p-3 text-xs">
                <label className="col-span-2">
                  Profile name
                  <input
                    value={editing.name}
                    onChange={e => setEditing({ ...editing, name: e.target.value })}
                    className="mt-1 w-full rounded border border-(--ms-border) bg-transparent p-1.5"
                  />
                </label>
                <label>
                  Max words
                  <input
                    type="number"
                    min={25}
                    max={85}
                    value={editing.profileJson.typography.maxWordsPerSlide}
                    onChange={e => setEditing({ ...editing, profileJson: { ...editing.profileJson, typography: { ...editing.profileJson.typography, maxWordsPerSlide: Number(e.target.value) } } })}
                    className="mt-1 w-full rounded border border-(--ms-border) bg-transparent p-1.5"
                  />
                </label>
                <label>
                  Corners
                  <select
                    value={editing.profileJson.geometry.cornerStyle}
                    onChange={e => setEditing({ ...editing, profileJson: { ...editing.profileJson, geometry: { ...editing.profileJson.geometry, cornerStyle: e.target.value as TasteProfile['geometry']['cornerStyle'] } } })}
                    className="mt-1 w-full rounded border border-(--ms-border) bg-(--ms-bg-elevated) p-1.5"
                  >
                    {['sharp', 'crisp', 'rounded', 'pill'].map(value => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={saveProfile}
                  className="cursor-pointer rounded bg-blue-600 px-2 py-1.5 text-white border-none transition-colors hover:bg-blue-500 active:scale-[0.97] disabled:opacity-50"
                >
                  Save profile
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="cursor-pointer rounded border border-(--ms-border) bg-transparent px-2 py-1.5 text-(--ms-text-secondary) transition-colors hover:bg-(--ms-bg-surface) active:scale-[0.97]"
                >
                  Cancel
                </button>
              </div>
            )}

            {!!memory?.preferences.pendingSignals.length && (
              <div className="mt-4 space-y-1.5 text-xs">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-(--ms-text-muted)">
                  Observed edits
                </h3>
                {memory.preferences.pendingSignals.map((signal, index) => (
                  <div
                    key={`${signal.genre}-${signal.rule}-${index}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-(--ms-border) bg-(--ms-bg-base)/45 px-2.5 py-2"
                  >
                    <span className="truncate">
                      <span className="font-medium capitalize text-(--ms-text-primary)">{signal.genre}:</span>{' '}
                      {signal.rule}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => update({ confirmedRules: [...memory.preferences.confirmedRules, `${signal.genre}: ${signal.rule}`].slice(0, 10) })}
                        className="cursor-pointer rounded border border-(--ms-border) bg-(--ms-bg-surface) px-2 py-0.5 text-[11px] font-medium text-(--ms-text-primary) hover:bg-(--ms-border) active:scale-[0.97]"
                      >
                        Save rule
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => update({ dismissSignal: { genre: signal.genre, rule: signal.rule } })}
                        className="cursor-pointer rounded border border-transparent bg-transparent px-1.5 py-0.5 text-[11px] text-(--ms-text-muted) hover:text-rose-400 active:scale-[0.97]"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <label className="mt-4 block text-xs">
              <span className="text-xs font-semibold uppercase tracking-wider text-(--ms-text-muted)">
                Confirmed design rules
              </span>
              <textarea
                value={rules}
                onChange={e => setDraftRules(e.target.value)}
                rows={3}
                placeholder="One rule per line (e.g. product: Prefer Space Grotesk for headings)"
                className="mt-1.5 w-full rounded-md border border-(--ms-border) bg-transparent p-2 text-xs"
              />
            </label>

            <button
              type="button"
              disabled={busy}
              onClick={() => update({ confirmedRules: rules.split('\n').map(rule => rule.trim()).filter(Boolean).slice(0, 10) })}
              className="mt-2 cursor-pointer rounded-md border border-(--ms-border) bg-(--ms-bg-surface) px-3 py-1.5 text-xs font-medium text-(--ms-text-primary) transition-colors hover:bg-(--ms-border) active:scale-[0.97] disabled:opacity-50"
            >
              Save rules
            </button>
          </>
        )}

        {(error || loadError) && (
          <p role="alert" className="mt-3 text-xs text-rose-400">
            {error || loadError?.message}
          </p>
        )}
      </div>
    </div>
  )
}
