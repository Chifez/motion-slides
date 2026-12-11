import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2, X } from 'lucide-react'
import { executeAgentTool } from '@/lib/agent/execute-in-editor'
import { compileBrandTokens, type BrandKitInput } from '@/lib/agent/design/brand-compiler'
import type { DesignDirection } from '@/lib/agent/design/directions'

interface SavedKit extends BrandKitInput {
  id: string
}

const fonts = ['Inter', 'Outfit', 'Playfair Display', 'Space Grotesk', 'JetBrains Mono', 'Instrument Serif', 'Plus Jakarta Sans'] as const
const empty: BrandKitInput = { name: '', primaryHex: '#254FC5', mode: 'light', headingFont: 'Inter', bodyFont: 'Inter' }

export function BrandKitModal({ onClose }: { onClose: () => void }) {
  const { data: kitsResult, error: loadError, refetch } = useQuery({
    queryKey: ['brand-kits'],
    retry: false,
    queryFn: async (): Promise<{ kits: SavedKit[]; signedOut: boolean }> => {
      const response = await fetch('/api/design/brand-kits')
      if (response.status === 401) return { kits: [], signedOut: true }
      if (!response.ok) throw new Error('Could not load brand kits.')
      const json = await response.json()
      return { kits: json.kits ?? [], signedOut: false }
    },
  })

  const kits = kitsResult?.kits ?? []
  const isSignedOut = kitsResult?.signedOut ?? false

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<BrandKitInput>(empty)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  let previewTokens: DesignDirection | null = null
  try {
    previewTokens = compileBrandTokens({ ...form, name: form.name.trim() || 'Preview Brand' })
  } catch {
    previewTokens = null
  }

  function loadKitIntoForm(kit: SavedKit) {
    setEditingId(kit.id)
    setForm({
      name: kit.name,
      primaryHex: kit.primaryHex,
      secondaryHex: kit.secondaryHex ?? undefined,
      canvasHex: kit.canvasHex ?? undefined,
      mode: kit.mode,
      headingFont: kit.headingFont,
      bodyFont: kit.bodyFont,
      logoAssetId: kit.logoAssetId ?? undefined,
    })
    setError('')
  }

  function resetToNew() {
    setEditingId(null)
    setForm(empty)
    setError('')
  }

  async function apply(kit: BrandKitInput) {
    setBusy(true)
    setError('')
    try {
      const candidate: BrandKitInput = { ...kit, name: kit.name.trim() || 'Custom Brand' }
      const result = await executeAgentTool('updateDesignSystem', { brandKit: candidate })
      if (!result.success) throw new Error(String(result.error ?? 'Could not apply brand kit.'))
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not apply brand kit.')
    } finally {
      setBusy(false)
    }
  }

  async function saveAndApply() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/design/brand-kits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingId ? { ...form, id: editingId } : form),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error ?? 'Could not save brand kit.')
      await refetch()
      await apply(data.kit)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save brand kit.')
    } finally {
      setBusy(false)
    }
  }

  async function removeKit(id: string) {
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/design/brand-kits?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error ?? 'Could not delete brand kit.')
      }
      if (editingId === id) resetToNew()
      await refetch()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete brand kit.')
    } finally {
      setBusy(false)
    }
  }

  async function uploadLogo(file: File) {
    setBusy(true)
    setError('')
    try {
      const body = new FormData()
      body.append('file', file)
      const response = await fetch('/api/upload/image', { method: 'POST', body })
      const data = await response.json()
      if (!response.ok || typeof data.assetId !== 'string') throw new Error(data.error ?? 'Logo upload failed.')
      setForm(previous => ({ ...previous, logoAssetId: data.assetId }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Logo upload failed.')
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
        className="w-full max-w-xl rounded-xl border border-(--ms-border) bg-(--ms-bg-elevated) p-5 text-(--ms-text-primary) shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar"
        role="dialog"
        aria-modal="true"
        aria-labelledby="brand-kit-title"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 id="brand-kit-title" className="text-base font-semibold">Brand Kits</h2>
            <p className="mt-0.5 text-xs text-(--ms-text-muted)">
              Compile WCAG AA contrast-safe slide tokens from your brand palette and fonts.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close brand kits"
            className="cursor-pointer rounded-md p-1 text-(--ms-text-muted) transition-colors hover:bg-(--ms-bg-surface) hover:text-(--ms-text-primary) active:scale-[0.97]"
          >
            <X size={16} />
          </button>
        </div>

        {isSignedOut && (
          <p className="mt-3 rounded-lg border border-(--ms-border) bg-(--ms-bg-base)/60 px-3 py-2 text-xs text-(--ms-text-muted)">
            Sign in to save Brand Kits to your account — you can still apply this palette to your current deck.
          </p>
        )}

        {kits.length > 0 && (
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-medium text-(--ms-text-muted)">
              <span>Saved Kits</span>
              {editingId && (
                <button
                  type="button"
                  onClick={resetToNew}
                  className="inline-flex cursor-pointer items-center gap-1 text-blue-400 hover:underline bg-transparent border-none p-0"
                >
                  <Plus size={12} />
                  <span>New kit</span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {kits.map(kit => (
                <div
                  key={kit.id}
                  className={`flex items-center gap-1 rounded-lg border pl-2.5 pr-1 py-1 text-xs transition-colors ${
                    editingId === kit.id
                      ? 'border-blue-500 bg-blue-500/10'
                      : 'border-(--ms-border) bg-(--ms-bg-base)/50'
                  }`}
                >
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => loadKitIntoForm(kit)}
                    className="flex cursor-pointer items-center gap-2 bg-transparent border-none p-0 text-(--ms-text-primary)"
                    title="Edit or preview kit"
                  >
                    <span className="size-3.5 rounded-full border border-black/20" style={{ background: kit.primaryHex }} />
                    <span>{kit.name}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => apply(kit)}
                    className="ml-1 cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-medium text-blue-400 hover:bg-blue-500/15 bg-transparent border-none active:scale-[0.97]"
                  >
                    Apply
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void removeKit(kit.id)}
                    aria-label={`Delete ${kit.name}`}
                    className="cursor-pointer rounded p-1 text-(--ms-text-muted) hover:text-rose-400 bg-transparent border-none active:scale-[0.97]"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Live OKLCH Contrast Preview */}
        {previewTokens && (
          <div
            className="mt-4 rounded-xl border p-4 transition-colors"
            style={{
              backgroundColor: previewTokens.canvas,
              borderColor: previewTokens.border,
            }}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span
                  className="inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold"
                  style={{ backgroundColor: previewTokens.accent, color: previewTokens.accentInk }}
                >
                  WCAG AA Auto-Balanced
                </span>
                <div
                  className="mt-2 truncate text-lg font-bold leading-tight"
                  style={{ color: previewTokens.ink, fontFamily: previewTokens.headingFont }}
                >
                  {previewTokens.name}
                </div>
                <div
                  className="mt-0.5 text-xs"
                  style={{ color: previewTokens.muted, fontFamily: previewTokens.bodyFont }}
                >
                  Body contrast verified on canvas and card surface.
                </div>
              </div>
              <div
                className="shrink-0 rounded-lg border px-3 py-2 text-right"
                style={{
                  backgroundColor: previewTokens.surface,
                  borderColor: previewTokens.border,
                }}
              >
                <div
                  className="text-lg font-bold tabular-nums"
                  style={{ color: previewTokens.accent, fontFamily: previewTokens.headingFont }}
                >
                  4.5:1+
                </div>
                <div className="text-[10px]" style={{ color: previewTokens.muted, fontFamily: previewTokens.bodyFont }}>
                  Card surface
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
          <label className="col-span-2">
            Name
            <input
              value={form.name}
              onChange={e => setForm({ ...form, name: e.target.value })}
              maxLength={80}
              className="mt-1 w-full rounded-md border border-(--ms-border) bg-transparent p-2"
              placeholder="Acme Brand"
            />
          </label>
          <label>
            Primary color
            <input
              type="color"
              value={form.primaryHex}
              onChange={e => setForm({ ...form, primaryHex: e.target.value })}
              className="mt-1 block h-9 w-full cursor-pointer rounded border border-(--ms-border) bg-transparent p-0.5"
            />
          </label>
          <label>
            Canvas color
            <input
              type="color"
              value={form.canvasHex ?? (form.mode === 'dark' ? '#121722' : '#FAFAF8')}
              onChange={e => setForm({ ...form, canvasHex: e.target.value })}
              className="mt-1 block h-9 w-full cursor-pointer rounded border border-(--ms-border) bg-transparent p-0.5"
            />
          </label>
          <label>
            Mode
            <select
              value={form.mode}
              onChange={e => setForm({ ...form, mode: e.target.value as 'light' | 'dark' })}
              className="mt-1 w-full rounded-md border border-(--ms-border) bg-(--ms-bg-elevated) p-2"
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <label>
            Secondary color
            <input
              type="color"
              value={form.secondaryHex ?? '#888888'}
              onChange={e => setForm({ ...form, secondaryHex: e.target.value })}
              className="mt-1 block h-9 w-full cursor-pointer rounded border border-(--ms-border) bg-transparent p-0.5"
            />
          </label>
          <label>
            Heading font
            <select
              value={form.headingFont}
              onChange={e => setForm({ ...form, headingFont: e.target.value as BrandKitInput['headingFont'] })}
              className="mt-1 w-full rounded-md border border-(--ms-border) bg-(--ms-bg-elevated) p-2"
            >
              {fonts.map(font => <option key={font}>{font}</option>)}
            </select>
          </label>
          <label>
            Body font
            <select
              value={form.bodyFont}
              onChange={e => setForm({ ...form, bodyFont: e.target.value as BrandKitInput['bodyFont'] })}
              className="mt-1 w-full rounded-md border border-(--ms-border) bg-(--ms-bg-elevated) p-2"
            >
              {fonts.map(font => <option key={font}>{font}</option>)}
            </select>
          </label>
          <label className="col-span-2">
            Logo image {form.logoAssetId ? '✓ Uploaded' : ''}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif"
              onChange={e => {
                const file = e.target.files?.[0]
                if (file) void uploadLogo(file)
              }}
              className="mt-1 block w-full text-xs"
            />
          </label>
        </div>

        {(error || loadError) && (
          <p role="alert" className="mt-3 text-xs text-rose-400">
            {error || loadError?.message}
          </p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md border border-(--ms-border) bg-transparent px-3 py-2 text-xs text-(--ms-text-secondary) transition-colors hover:bg-(--ms-bg-surface) active:scale-[0.97]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !previewTokens}
            onClick={() => void apply(form)}
            className="cursor-pointer rounded-md border border-(--ms-border) bg-(--ms-bg-surface) px-3 py-2 text-xs font-medium text-(--ms-text-primary) transition-colors hover:bg-(--ms-border) active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Apply to deck
          </button>
          {!isSignedOut && (
            <button
              type="button"
              onClick={saveAndApply}
              disabled={busy || !form.name.trim() || !previewTokens}
              className="cursor-pointer rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 border-none"
            >
              {editingId ? 'Update & apply' : 'Save & apply'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
