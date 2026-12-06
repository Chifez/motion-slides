import { useRef, useState } from 'react'
import { Upload, Loader2 } from 'lucide-react'
import type { ImageContent, ImageMask } from '@motionslides/shared'
import { CURATED_IMAGE_PRESETS } from '@/constants/editor'
import { validateImageSrc } from '@/lib/image-validation'

interface ImageSectionProps {
  content: ImageContent
  onUpdate: (updates: Partial<ImageContent>) => void
}

const MASK_OPTIONS: Array<{ value: ImageMask; label: string }> = [
  { value: 'none', label: 'Sharp' },
  { value: 'rounded', label: 'Rounded' },
  { value: 'arch', label: 'Arch' },
  { value: 'pill', label: 'Pill' },
  { value: 'circle', label: 'Circle' },
]

const sectionCls = 'px-3 py-3 border-b border-(--ms-border) space-y-2.5'
const labelCls = 'block text-[10px] font-semibold uppercase tracking-wider text-(--ms-text-muted)'
const inputCls =
  'w-full bg-(--ms-bg-elevated) border border-(--ms-border) rounded-md px-2.5 py-1.5 text-xs text-(--ms-text-primary) outline-none focus:border-blue-500 transition-colors'

export function ImageSection({ content, onUpdate }: ImageSectionProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [urlDraft, setUrlDraft] = useState(content.src ?? '')
  const [urlError, setUrlError] = useState<string | null>(null)
  const [isUploading, setIsUploading] = useState(false)

  const focalX = Math.round((content.focalPoint?.x ?? 0.5) * 100)
  const focalY = Math.round((content.focalPoint?.y ?? 0.5) * 100)

  const applyUrl = () => {
    const check = validateImageSrc(urlDraft)
    if (!check.valid) {
      setUrlError(check.reason)
      return
    }
    setUrlError(null)
    onUpdate({ src: check.src })
  }

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setIsUploading(true)
    setUrlError(null)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await fetch('/api/upload/image', { method: 'POST', body: formData })
      const payload = (await res.json()) as { url?: string; assetId?: string; error?: string }
      if (!res.ok || !payload.url) {
        setUrlError(payload.error || 'Upload failed.')
        return
      }
      setUrlDraft(payload.url)
      onUpdate({
        src: payload.url,
        assetId: payload.assetId,
        alt: content.alt || file.name.replace(/\.[^.]+$/, ''),
      })
    } catch {
      setUrlError('Could not upload image. Check your connection and try again.')
    } finally {
      setIsUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  return (
    <>
      <div className={sectionCls}>
        <div className="flex items-center justify-between">
          <span className={labelCls}>Image Source</span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
            onChange={handleUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-md border border-(--ms-border) bg-(--ms-bg-elevated) px-2 py-1 text-[11px] font-medium text-(--ms-text-secondary) hover:text-(--ms-text-primary) transition-[transform,color] duration-150 active:scale-[0.97] cursor-pointer disabled:opacity-50"
          >
            {isUploading ? <Loader2 size={11} className="animate-spin" /> : <Upload size={11} />}
            <span>{isUploading ? 'Uploading' : 'Upload'}</span>
          </button>
        </div>

        <div className="flex gap-1.5">
          <input
            type="url"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applyUrl()
            }}
            placeholder="https://..."
            className={inputCls}
          />
          <button
            type="button"
            onClick={applyUrl}
            className="shrink-0 rounded-md bg-blue-600 hover:bg-blue-500 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-[transform,background-color] duration-150 active:scale-[0.97] cursor-pointer border-none"
          >
            Set
          </button>
        </div>

        {urlError && <p className="text-[11px] text-rose-400 leading-snug">{urlError}</p>}

        <div>
          <span className={`${labelCls} mb-1.5`}>Curated Presets</span>
          <div className="grid grid-cols-2 gap-1.5">
            {CURATED_IMAGE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setUrlDraft(preset.src)
                  setUrlError(null)
                  onUpdate({
                    src: preset.src,
                    alt: preset.alt,
                    attribution: preset.attribution,
                  })
                }}
                className="rounded-md border border-(--ms-border) bg-(--ms-bg-elevated) px-2 py-1.5 text-left text-[11px] text-(--ms-text-secondary) hover:text-(--ms-text-primary) hover:border-(--ms-border-strong) transition-[transform,border-color,color] duration-150 active:scale-[0.97] cursor-pointer truncate"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={sectionCls}>
        <span className={labelCls}>Framing & Crop</span>
        <div className="grid grid-cols-2 gap-1.5">
          {(['cover', 'contain'] as const).map((fit) => (
            <button
              key={fit}
              type="button"
              onClick={() => onUpdate({ objectFit: fit })}
              className={`rounded-md border px-2.5 py-1.5 text-xs font-medium capitalize transition-[transform,background-color,border-color] duration-150 active:scale-[0.97] cursor-pointer ${
                (content.objectFit ?? 'cover') === fit
                  ? 'border-blue-500/60 bg-blue-500/15 text-blue-400'
                  : 'border-(--ms-border) bg-(--ms-bg-elevated) text-(--ms-text-secondary)'
              }`}
            >
              {fit}
            </button>
          ))}
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-(--ms-text-muted) mb-1">
            <span>Focal X</span>
            <span>{focalX}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={focalX}
            onChange={(e) =>
              onUpdate({
                focalPoint: {
                  x: Number(e.target.value) / 100,
                  y: content.focalPoint?.y ?? 0.5,
                },
              })
            }
            className="w-full accent-blue-500"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-(--ms-text-muted) mb-1">
            <span>Focal Y</span>
            <span>{focalY}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={focalY}
            onChange={(e) =>
              onUpdate({
                focalPoint: {
                  x: content.focalPoint?.x ?? 0.5,
                  y: Number(e.target.value) / 100,
                },
              })
            }
            className="w-full accent-blue-500"
          />
        </div>

        <div>
          <span className={`${labelCls} mb-1.5`}>Mask Shape</span>
          <div className="grid grid-cols-3 gap-1">
            {MASK_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => onUpdate({ mask: option.value })}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-[transform,background-color,border-color] duration-150 active:scale-[0.97] cursor-pointer ${
                  (content.mask ?? 'rounded') === option.value
                    ? 'border-blue-500/60 bg-blue-500/15 text-blue-400'
                    : 'border-(--ms-border) bg-(--ms-bg-elevated) text-(--ms-text-secondary)'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={sectionCls}>
        <span className={labelCls}>Accessibility & Attribution</span>
        <label className="flex items-center gap-2 text-xs text-(--ms-text-secondary) cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(content.decorative)}
            onChange={(e) => onUpdate({ decorative: e.target.checked })}
            className="accent-blue-500"
          />
          <span>Decorative image (empty alt)</span>
        </label>

        {!content.decorative && (
          <div>
            <span className={`${labelCls} mb-1`}>Alt Description</span>
            <input
              type="text"
              value={content.alt ?? ''}
              onChange={(e) => onUpdate({ alt: e.target.value })}
              placeholder="Describe the image..."
              className={inputCls}
            />
          </div>
        )}

        <div>
          <span className={`${labelCls} mb-1`}>Caption / Attribution</span>
          <input
            type="text"
            value={content.caption ?? content.attribution ?? ''}
            onChange={(e) => onUpdate({ caption: e.target.value || undefined })}
            placeholder="Optional credit or caption"
            className={inputCls}
          />
        </div>
      </div>
    </>
  )
}
