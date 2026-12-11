import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { executeAgentTool } from '@/lib/agent/execute-in-editor'
import type { BrandKitInput } from '@/lib/agent/design/brand-compiler'

interface SavedKit extends BrandKitInput {
  id: string
}

const fonts = ['Inter', 'Outfit', 'Playfair Display', 'Space Grotesk', 'JetBrains Mono', 'Instrument Serif', 'Plus Jakarta Sans'] as const
const empty: BrandKitInput = { name: '', primaryHex: '#254FC5', mode: 'light', headingFont: 'Inter', bodyFont: 'Inter' }

export function BrandKitModal({ onClose }: { onClose: () => void }) {
  const { data: kits = [], error: loadError, refetch } = useQuery({
    queryKey: ['brand-kits'],
    queryFn: async (): Promise<SavedKit[]> => {
      const response = await fetch('/api/design/brand-kits')
      if (!response.ok) throw new Error('Could not load brand kits.')
      return (await response.json()).kits
    },
  })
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

  async function apply(kit: BrandKitInput) {
    setBusy(true)
    setError('')
    try {
      const result = await executeAgentTool('updateDesignSystem', { brandKit: kit })
      if (!result.success) throw new Error(String(result.error ?? 'Could not apply brand kit.'))
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not apply brand kit.')
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/design/brand-kits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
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
        className="w-full max-w-lg rounded-xl border border-(--ms-border) bg-(--ms-bg-elevated) p-5 text-(--ms-text-primary) shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="brand-kit-title"
      >
        <div className="flex items-center justify-between">
          <h2 id="brand-kit-title" className="text-lg font-semibold">Brand kits</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close brand kits"
            className="cursor-pointer rounded px-1.5 py-0.5 transition-colors hover:bg-(--ms-bg-surface) active:scale-[0.97]"
          >
            ×
          </button>
        </div>
        <p className="mt-1 text-xs text-(--ms-text-muted)">
          Apply a saved palette to every slide, or create one from your brand colors.
        </p>
        {kits.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {kits.map(kit => (
              <button
                type="button"
                key={kit.id}
                disabled={busy}
                onClick={() => apply(kit)}
                className="flex cursor-pointer items-center gap-2 rounded-lg border border-(--ms-border) px-3 py-2 text-xs transition-colors hover:bg-(--ms-bg-surface) active:scale-[0.97] disabled:opacity-50"
              >
                <span className="size-4 rounded-full" style={{ background: kit.primaryHex }} />
                {kit.name}
              </button>
            ))}
          </div>
        )}
        <div className="mt-5 grid grid-cols-2 gap-3 text-xs">
          <label className="col-span-2">
            Name
            <input
              value={form.name}
              onChange={e => setForm({ ...form, name: e.target.value })}
              maxLength={80}
              className="mt-1 w-full rounded border border-(--ms-border) bg-transparent p-2"
              placeholder="My brand"
            />
          </label>
          <label>
            Primary color
            <input
              type="color"
              value={form.primaryHex}
              onChange={e => setForm({ ...form, primaryHex: e.target.value })}
              className="mt-1 block h-9 w-full cursor-pointer"
            />
          </label>
          <label>
            Canvas color
            <input
              type="color"
              value={form.canvasHex ?? (form.mode === 'dark' ? '#121722' : '#FAFAF8')}
              onChange={e => setForm({ ...form, canvasHex: e.target.value })}
              className="mt-1 block h-9 w-full cursor-pointer"
            />
          </label>
          <label>
            Mode
            <select
              value={form.mode}
              onChange={e => setForm({ ...form, mode: e.target.value as 'light' | 'dark' })}
              className="mt-1 w-full rounded border border-(--ms-border) bg-(--ms-bg-elevated) p-2"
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
              className="mt-1 block h-9 w-full cursor-pointer"
            />
          </label>
          <label>
            Heading font
            <select
              value={form.headingFont}
              onChange={e => setForm({ ...form, headingFont: e.target.value as BrandKitInput['headingFont'] })}
              className="mt-1 w-full rounded border border-(--ms-border) bg-(--ms-bg-elevated) p-2"
            >
              {fonts.map(font => <option key={font}>{font}</option>)}
            </select>
          </label>
          <label>
            Body font
            <select
              value={form.bodyFont}
              onChange={e => setForm({ ...form, bodyFont: e.target.value as BrandKitInput['bodyFont'] })}
              className="mt-1 w-full rounded border border-(--ms-border) bg-(--ms-bg-elevated) p-2"
            >
              {fonts.map(font => <option key={font}>{font}</option>)}
            </select>
          </label>
          <label className="col-span-2">
            Logo image {form.logoAssetId ? '✓' : ''}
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
          <p role="alert" className="mt-3 text-xs text-red-500">
            {error || loadError?.message}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded border border-(--ms-border) px-3 py-2 text-xs transition-colors hover:bg-(--ms-bg-surface) active:scale-[0.97]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={busy || !form.name.trim()}
            className="cursor-pointer rounded bg-blue-600 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-500 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Save and apply
          </button>
        </div>
      </div>
    </div>
  )
}
