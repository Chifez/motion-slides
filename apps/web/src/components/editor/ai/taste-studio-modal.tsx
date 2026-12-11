import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { dominantSwatches } from '@/lib/agent/design/taste-extractor'
import type { TasteProfile } from '@/lib/agent/design/taste-extractor'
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
    pendingSignals: unknown[]
    projectProfiles: Record<string, string>
  }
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
    queryFn: async (): Promise<Memory> => {
      const response = await fetch('/api/design/memory')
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
        className="w-full max-w-lg rounded-xl border border-(--ms-border) bg-(--ms-bg-elevated) p-5 text-(--ms-text-primary) shadow-2xl"
      >
        <div className="flex justify-between">
          <h2 id="taste-title" className="text-lg font-semibold">Taste & Brand Memory</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close taste studio"
            className="cursor-pointer rounded px-1.5 py-0.5 transition-colors hover:bg-(--ms-bg-surface) active:scale-[0.97]"
          >
            ×
          </button>
        </div>
        <p className="mt-1 text-xs text-(--ms-text-muted)">
          Upload 1–5 slide references to extract palette and composition preferences. Images are processed for this request and are not saved.
        </p>
        <input
          className="mt-4 block w-full text-xs"
          type="file"
          accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
          multiple
          onChange={e => setFiles([...(e.target.files ?? [])].slice(0, 5))}
        />
        <button
          type="button"
          disabled={busy || !files.length}
          onClick={extract}
          className="mt-2 cursor-pointer rounded bg-blue-600 px-3 py-2 text-xs text-white transition-colors hover:bg-blue-500 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'Working…' : 'Extract taste profile'}
        </button>

        <h3 className="mt-5 text-sm font-semibold">Saved profiles</h3>
        <div className="mt-2 max-h-40 overflow-y-auto">
          {memory?.profiles.map(profile => (
            <details key={profile.id} className="border-b border-(--ms-border) py-2 text-xs">
              <summary className="cursor-pointer font-medium">{profile.name}</summary>
              <p className="mt-1 text-(--ms-text-muted)">
                {profile.profileJson.geometry.cornerStyle} corners · {profile.profileJson.typography.displayScale} type · {profile.profileJson.tokens.headingFont} headings
              </p>
              <div className="mt-2 flex gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => update({ defaultProfileId: memory.preferences.defaultProfileId === profile.id ? null : profile.id })}
                  className="cursor-pointer transition-colors hover:underline active:scale-[0.97] disabled:opacity-50"
                >
                  {memory.preferences.defaultProfileId === profile.id ? 'Default ✓' : 'Set default'}
                </button>
                {projectId && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => update({ projectId, projectProfileId: memory.preferences.projectProfiles?.[projectId] === profile.id ? null : profile.id })}
                    className="cursor-pointer transition-colors hover:underline active:scale-[0.97] disabled:opacity-50"
                  >
                    {memory.preferences.projectProfiles?.[projectId] === profile.id ? 'Pinned to deck ✓' : 'Pin to deck'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditing(profile)}
                  className="cursor-pointer transition-colors hover:underline active:scale-[0.97] disabled:opacity-50"
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => remove(profile.id)}
                  className="cursor-pointer text-red-500 transition-colors hover:underline active:scale-[0.97] disabled:opacity-50"
                >
                  Delete
                </button>
              </div>
            </details>
          ))}
        </div>

        {editing && (
          <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-(--ms-border) p-3 text-xs">
            <label className="col-span-2">
              Profile name
              <input
                value={editing.name}
                onChange={e => setEditing({ ...editing, name: e.target.value })}
                className="mt-1 w-full rounded border border-(--ms-border) bg-transparent p-1"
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
                className="mt-1 w-full rounded border border-(--ms-border) bg-transparent p-1"
              />
            </label>
            <label>
              Corners
              <select
                value={editing.profileJson.geometry.cornerStyle}
                onChange={e => setEditing({ ...editing, profileJson: { ...editing.profileJson, geometry: { ...editing.profileJson.geometry, cornerStyle: e.target.value as TasteProfile['geometry']['cornerStyle'] } } })}
                className="mt-1 w-full rounded border border-(--ms-border) bg-(--ms-bg-elevated) p-1"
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
              className="cursor-pointer rounded bg-blue-600 px-2 py-1 text-white transition-colors hover:bg-blue-500 active:scale-[0.97] disabled:opacity-50"
            >
              Save profile
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="cursor-pointer rounded border border-(--ms-border) px-2 py-1 transition-colors hover:bg-(--ms-bg-surface) active:scale-[0.97]"
            >
              Cancel
            </button>
          </div>
        )}

        <label className="mt-4 block text-xs">
          Confirmed design rules
          <textarea
            value={rules}
            onChange={e => setDraftRules(e.target.value)}
            rows={3}
            placeholder="One rule per line"
            className="mt-1 w-full rounded border border-(--ms-border) bg-transparent p-2"
          />
        </label>

        {!!memory?.preferences.pendingSignals.length && (
          <div className="mt-3 text-xs">
            <h3 className="font-semibold">Observed edits</h3>
            {memory.preferences.pendingSignals.map((item, index) => {
              const signal = item as { rule: string; genre: string }
              return (
                <div key={index} className="mt-1 flex items-center justify-between gap-2">
                  <span>{signal.genre}: {signal.rule}</span>
                  <button
                    type="button"
                    onClick={() => update({ confirmedRules: [...memory.preferences.confirmedRules, `${signal.genre}: ${signal.rule}`].slice(0, 10) })}
                    className="cursor-pointer rounded border border-(--ms-border) px-2 py-1 transition-colors hover:bg-(--ms-bg-surface) active:scale-[0.97]"
                  >
                    Save rule
                  </button>
                </div>
              )
            })}
          </div>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => update({ confirmedRules: rules.split('\n').map(rule => rule.trim()).filter(Boolean).slice(0, 10) })}
          className="mt-2 cursor-pointer rounded border border-(--ms-border) px-3 py-2 text-xs transition-colors hover:bg-(--ms-bg-surface) active:scale-[0.97] disabled:opacity-50"
        >
          Save rules
        </button>

        {(error || loadError) && (
          <p role="alert" className="mt-3 text-xs text-red-500">
            {error || loadError?.message}
          </p>
        )}
      </div>
    </div>
  )
}
