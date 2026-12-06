import { useState, useRef, useEffect } from 'react'
import type React from 'react'
import { motion } from 'framer-motion'
import { Plus } from 'lucide-react'
import type {
  SceneElement,
  TableCell,
  TableCellTone,
  TableColumn,
  TableContent,
  TableRow,
} from '@motionslides/shared'
import { useEditorStore } from '@/store/editor-store'
import { usePermissions } from '@/context/permission-context'
import { useMotionContext } from '@/context/motion-context'
import {
  TABLE_COL_HEADER_HEIGHT,
  TABLE_TITLE_BAR_HEIGHT,
  hasTableTitleBar,
  normalizeTableCell,
} from '@/lib/table-geometry'

interface Props {
  element: SceneElement
  content: TableContent
  isSelected: boolean
}

type EditTarget =
  | { kind: 'title' }
  | { kind: 'subtitle' }
  | { kind: 'header'; colId: string }
  | { kind: 'cell'; rowId: string; colId: string; field: 'text' | 'subtext' }

function isSameEditTarget(a: EditTarget, b: EditTarget): boolean {
  if (a.kind !== b.kind) return false
  if (a.kind === 'header' && b.kind === 'header') return a.colId === b.colId
  if (a.kind === 'cell' && b.kind === 'cell') {
    return a.rowId === b.rowId && a.colId === b.colId && a.field === b.field
  }
  return true
}

interface InlineTableInputProps {
  ref: React.Ref<HTMLInputElement>
  value: string
  onChange: (value: string) => void
  onBlur: () => void
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void
  className: string
  align?: TableColumn['align']
}

function InlineTableInput({
  ref,
  value,
  onChange,
  onBlur,
  onKeyDown,
  className,
  align,
}: InlineTableInputProps) {
  return (
    <input
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={onKeyDown}
      style={{ textAlign: align ?? 'left' }}
      className={`select-text cursor-text ${className}`}
    />
  )
}

const DARK_TONE_BADGE_CLASSES: Record<TableCellTone, string> = {
  default: 'bg-white/10 text-slate-200 border-white/15',
  success: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  warning: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  danger: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
  info: 'bg-blue-500/15 text-blue-300 border-blue-400/35',
  muted: 'bg-slate-500/15 text-slate-300 border-slate-400/25',
}

const LIGHT_TONE_BADGE_CLASSES: Record<TableCellTone, string> = {
  default: 'bg-slate-900/[0.06] text-slate-800 border-slate-900/15',
  success: 'bg-emerald-600/12 text-emerald-800 border-emerald-600/25',
  warning: 'bg-amber-500/15 text-amber-900 border-amber-600/25',
  danger: 'bg-rose-600/12 text-rose-800 border-rose-600/25',
  info: 'bg-blue-600/12 text-blue-800 border-blue-600/25',
  muted: 'bg-slate-500/12 text-slate-700 border-slate-500/20',
}

const DARK_TONE_TEXT_CLASSES: Record<TableCellTone, string> = {
  default: '',
  success: 'text-emerald-300',
  warning: 'text-amber-300',
  danger: 'text-rose-300',
  info: 'text-blue-300',
  muted: '',
}

const LIGHT_TONE_TEXT_CLASSES: Record<TableCellTone, string> = {
  default: '',
  success: 'text-emerald-700',
  warning: 'text-amber-800',
  danger: 'text-rose-700',
  info: 'text-blue-700',
  muted: '',
}

function isLightHexColor(color?: string): boolean {
  if (!color) return false
  const clean = color.replace('#', '').trim()
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return false
  const r = parseInt(full.slice(0, 2), 16) / 255
  const g = parseInt(full.slice(2, 4), 16) / 255
  const b = parseInt(full.slice(4, 6), 16) / 255
  const lum =
    0.2126 * (r <= 0.03928 ? r / 12.92 : Math.pow((r + 0.055) / 1.055, 2.4)) +
    0.7152 * (g <= 0.03928 ? g / 12.92 : Math.pow((g + 0.055) / 1.055, 2.4)) +
    0.0722 * (b <= 0.03928 ? b / 12.92 : Math.pow((b + 0.055) / 1.055, 2.4))
  return lum > 0.42
}

function isMetricLike(text: string): boolean {
  return /^[~<>+-]?\$?\d/.test(text.trim())
}

function justifyClass(align?: TableColumn['align']): string {
  if (align === 'right') return 'justify-end text-right'
  if (align === 'center') return 'justify-center text-center'
  return 'justify-start text-left'
}

export function TableElement({ element, content, isSelected }: Props) {
  const updateElement = useEditorStore((s) => s.updateElement)
  const setEditingId = useEditorStore((s) => s.setEditingId)
  const setSelectedElement = useEditorStore((s) => s.setSelectedElement)
  const { isReadOnly } = usePermissions()
  const { durationSec, ease, isTransitioning } = useMotionContext()

  const [editing, setEditing] = useState<EditTarget | null>(null)
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const skipNextBlurRef = useRef(false)

  useEffect(() => {
    if (editing && inputRef.current) {
      skipNextBlurRef.current = false
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [editing])

  useEffect(() => {
    return () => {
      if (useEditorStore.getState().isEditingId === element.id) {
        setEditingId(null)
      }
    }
  }, [element.id, setEditingId])

  const columns = content.columns ?? []
  const rows = content.rows ?? []
  const variant = content.variant ?? 'bordered'
  const fontSize = content.fontSize ?? 13
  const showTitleBar = hasTableTitleBar(content) || editing?.kind === 'title' || editing?.kind === 'subtitle'
  const canEdit = !isReadOnly && !element.locked
  const editTooltip = isSelected && canEdit ? 'Double-click to edit' : undefined

  const highlightedRows = new Set(content.highlightRowIds ?? [])
  const highlightedCols = new Set(content.highlightColumnIds ?? [])
  const hasRowFocus = highlightedRows.size > 0
  const hasColFocus = highlightedCols.size > 0
  const shouldDimUnfocused = content.dimUnfocused !== false && (hasRowFocus || hasColFocus)

  const accentColor = content.accentColor || '#3b82f6'
  const isLightSurface = isLightHexColor(content.backgroundColor)
  const surfaceBg = content.backgroundColor ?? 'rgba(15, 18, 29, 0.95)'
  const primaryTextColor = content.textColor ?? (isLightSurface ? '#172338' : '#f8fafc')
  const mutedTextColor = content.mutedTextColor ?? (isLightSurface ? '#556279' : '#94a3b8')
  const gridBorderColor = content.borderColor ?? (isLightSurface ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.1)')
  const toneBadgeClasses = isLightSurface ? LIGHT_TONE_BADGE_CLASSES : DARK_TONE_BADGE_CLASSES
  const toneTextClasses = isLightSurface ? LIGHT_TONE_TEXT_CLASSES : DARK_TONE_TEXT_CLASSES

  const rowTransition = isTransitioning
    ? { layout: { duration: durationSec, ease }, opacity: { duration: durationSec * 0.45 } }
    : { layout: { duration: 0.25 }, opacity: { duration: 0.2 } }

  const beginEdit = (target: EditTarget, initialValue: string, e: React.MouseEvent) => {
    if (!canEdit) return
    e.stopPropagation()
    setSelectedElement(element.id, false)
    setEditingId(element.id)
    skipNextBlurRef.current = false
    setDraft(initialValue)
    setEditing(target)
  }

  const commitValue = (target: EditTarget, nextValue: string) => {
    if (target.kind === 'title') {
      updateElement(element.id, { content: { ...content, title: nextValue } })
      return
    }
    if (target.kind === 'subtitle') {
      updateElement(element.id, { content: { ...content, subtitle: nextValue } })
      return
    }
    if (target.kind === 'header') {
      const nextCols = columns.map((c) =>
        c.id === target.colId ? { ...c, header: nextValue } : c,
      )
      updateElement(element.id, { content: { ...content, columns: nextCols } })
      return
    }

    const nextRows = rows.map((r) => {
      if (r.id !== target.rowId) return r
      const prevRaw = r.cells?.[target.colId]
      if (target.field === 'subtext') {
        const normalized = normalizeTableCell(prevRaw)
        const nextSubtext = nextValue.trim() ? nextValue : undefined
        const nextCell: TableCell = { ...normalized, subtext: nextSubtext }
        return { ...r, cells: { ...r.cells, [target.colId]: nextCell } }
      }
      const nextCell: string | TableCell =
        typeof prevRaw === 'object' && prevRaw !== null
          ? {
              ...prevRaw,
              text: nextValue,
              ...(prevRaw.badge !== undefined ? { badge: nextValue } : {}),
            }
          : nextValue
      return { ...r, cells: { ...r.cells, [target.colId]: nextCell } }
    })
    updateElement(element.id, { content: { ...content, rows: nextRows } })
  }

  const finishEdit = (commit: boolean) => {
    if (!editing) return
    if (commit) {
      commitValue(editing, draft)
    }
    setEditing(null)
    setEditingId(null)
  }

  const handleInputBlur = () => {
    if (skipNextBlurRef.current) {
      skipNextBlurRef.current = false
      return
    }
    finishEdit(true)
  }

  const stepCell = (direction: 1 | -1) => {
    if (!editing) return
    const ordered: EditTarget[] = [
      ...columns.map((c): EditTarget => ({ kind: 'header', colId: c.id })),
      ...rows.flatMap((r) =>
        columns.map((c): EditTarget => ({
          kind: 'cell',
          rowId: r.id,
          colId: c.id,
          field: 'text',
        })),
      ),
    ]
    const idx = ordered.findIndex((t) => isSameEditTarget(t, editing))
    if (idx === -1) {
      skipNextBlurRef.current = true
      finishEdit(true)
      return
    }

    commitValue(editing, draft)
    const nextTarget = ordered[idx + direction]
    if (!nextTarget) {
      skipNextBlurRef.current = true
      setEditing(null)
      setEditingId(null)
      return
    }

    let nextValue = ''
    if (nextTarget.kind === 'header') {
      nextValue = columns.find((c) => c.id === nextTarget.colId)?.header ?? ''
    } else if (nextTarget.kind === 'cell') {
      const targetRow = rows.find((r) => r.id === nextTarget.rowId)
      const cell = normalizeTableCell(targetRow?.cells?.[nextTarget.colId])
      nextValue = cell.badge ?? cell.text
    }

    skipNextBlurRef.current = true
    setDraft(nextValue)
    setEditing(nextTarget)
  }

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    e.stopPropagation()
    if (e.key === 'Enter') {
      e.preventDefault()
      skipNextBlurRef.current = true
      finishEdit(true)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      skipNextBlurRef.current = true
      finishEdit(false)
    } else if (e.key === 'Tab') {
      e.preventDefault()
      if (
        editing?.kind === 'header' ||
        (editing?.kind === 'cell' && editing.field === 'text')
      ) {
        stepCell(e.shiftKey ? -1 : 1)
      } else {
        skipNextBlurRef.current = true
        finishEdit(true)
      }
    }
  }

  const handleAddRow = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (isReadOnly) return
    const newRowId = `row-${Math.random().toString(36).slice(2, 7)}`
    const cells: Record<string, string> = {}
    columns.forEach((col, idx) => {
      cells[col.id] = idx === 0 ? `Row ${rows.length + 1}` : '—'
    })
    updateElement(element.id, {
      content: { ...content, rows: [...rows, { id: newRowId, cells }] },
    })
  }

  const handleAddColumn = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (isReadOnly) return
    const newColId = `col-${Math.random().toString(36).slice(2, 7)}`
    const nextCol: TableColumn = {
      id: newColId,
      header: `Column ${columns.length + 1}`,
      align: 'left',
      widthWeight: 1,
    }
    const nextRows = rows.map((r) => ({
      ...r,
      cells: { ...r.cells, [newColId]: '—' },
    }))
    updateElement(element.id, {
      content: { ...content, columns: [...columns, nextCol], rows: nextRows },
    })
  }

  return (
    <div className="relative w-full h-full">
      <div
        className="w-full h-full rounded-xl overflow-hidden flex flex-col select-none border"
        style={{
          backgroundColor: surfaceBg,
          color: primaryTextColor,
          borderColor: gridBorderColor,
          boxShadow: isLightSurface
            ? '0 10px 28px rgba(15, 23, 42, 0.08)'
            : '0 14px 36px rgba(0, 0, 0, 0.42)',
        }}
      >
        {showTitleBar && (
          <div
            className={`flex items-center justify-between px-4 border-b shrink-0 ${
              isLightSurface ? 'bg-black/[0.025]' : 'bg-white/[0.025]'
            }`}
            style={{ height: TABLE_TITLE_BAR_HEIGHT, borderColor: gridBorderColor }}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: accentColor }}
              />
              {editing?.kind === 'title' ? (
                <InlineTableInput
                  ref={inputRef}
                  value={draft}
                  onChange={setDraft}
                  onBlur={handleInputBlur}
                  onKeyDown={handleInputKeyDown}
                  className="w-full max-w-[260px] bg-[#0b0e17] border border-blue-500 rounded px-1.5 py-0.5 text-[13px] font-semibold tracking-tight text-white outline-none"
                />
              ) : (
                <span
                  onDoubleClick={(e) => beginEdit({ kind: 'title' }, content.title ?? '', e)}
                  title={editTooltip}
                  style={{ color: primaryTextColor }}
                  className={`text-[13px] font-semibold tracking-tight truncate rounded px-1 -mx-1 transition-colors ${
                    canEdit ? (isLightSurface ? 'hover:bg-black/[0.04]' : 'hover:bg-white/[0.05]') : ''
                  }`}
                >
                  {content.title || 'Table'}
                </span>
              )}
            </div>
            {(content.subtitle || editing?.kind === 'subtitle') && (
              editing?.kind === 'subtitle' ? (
                <InlineTableInput
                  ref={inputRef}
                  value={draft}
                  align="right"
                  onChange={setDraft}
                  onBlur={handleInputBlur}
                  onKeyDown={handleInputKeyDown}
                  className="w-36 shrink-0 ml-3 bg-[#0b0e17] border border-blue-500 rounded px-1.5 py-0.5 text-[10px] font-mono tracking-wide text-slate-200 outline-none"
                />
              ) : (
                <span
                  onDoubleClick={(e) => beginEdit({ kind: 'subtitle' }, content.subtitle ?? '', e)}
                  title={editTooltip}
                  style={{ color: mutedTextColor }}
                  className={`text-[10px] font-mono tracking-wide shrink-0 ml-3 rounded px-1 -mx-1 transition-colors ${
                    canEdit ? (isLightSurface ? 'hover:bg-black/[0.04]' : 'hover:bg-white/[0.05]') : ''
                  }`}
                >
                  {content.subtitle}
                </span>
              )
            )}
          </div>
        )}

        {/* Column Header Row */}
        <div
          className={`flex items-stretch border-b shrink-0 ${
            isLightSurface ? 'bg-black/[0.035]' : 'bg-white/[0.04]'
          }`}
          style={{ height: TABLE_COL_HEADER_HEIGHT, borderColor: gridBorderColor }}
        >
          {columns.map((col, colIdx) => {
            const isColFocused = highlightedCols.has(col.id)
            const isColDimmed = shouldDimUnfocused && hasColFocus && !isColFocused
            const isEditingHeader =
              editing?.kind === 'header' && editing.colId === col.id

            return (
              <div
                key={col.id}
                onDoubleClick={(e) => beginEdit({ kind: 'header', colId: col.id }, col.header, e)}
                title={isEditingHeader ? undefined : editTooltip}
                className={`flex items-center px-3.5 text-[10px] font-semibold uppercase tracking-[0.07em] transition-opacity ${justifyClass(
                  col.align,
                )} ${
                  variant === 'bordered' && colIdx < columns.length - 1 ? 'border-r' : ''
                } ${isColFocused ? 'bg-blue-500/15 text-blue-500' : ''} ${
                  isColDimmed ? 'opacity-30' : 'opacity-100'
                } ${canEdit ? (isLightSurface ? 'hover:bg-black/[0.03]' : 'hover:bg-white/[0.04]') : ''}`}
                style={{
                  flex: col.widthWeight ?? 1,
                  minWidth: 0,
                  fontSize: content.headerFontSize,
                  borderColor: gridBorderColor,
                  ...(isColFocused ? {} : { color: mutedTextColor }),
                }}
              >
                {isEditingHeader ? (
                  <InlineTableInput
                    ref={inputRef}
                    value={draft}
                    align={col.align}
                    onChange={setDraft}
                    onBlur={handleInputBlur}
                    onKeyDown={handleInputKeyDown}
                    className="w-full bg-[#0b0e17] border border-blue-500 rounded px-1.5 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-white outline-none"
                  />
                ) : (
                  <span className="truncate">{col.header}</span>
                )}
              </div>
            )
          })}
        </div>

        {/* Table Body Rows */}
        <div className="flex-1 flex flex-col min-h-0">
          {rows.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs" style={{ color: mutedTextColor }}>
              Empty table
            </div>
          ) : (
            rows.map((row, rowIdx) => {
              const isRowFocused = highlightedRows.has(row.id)
              const isRowDimmed = shouldDimUnfocused && hasRowFocus && !hasColFocus && !isRowFocused
              const stripeClass =
                variant === 'striped' && rowIdx % 2 === 1
                  ? isLightSurface
                    ? 'bg-black/[0.025]'
                    : 'bg-white/[0.025]'
                  : ''
              const borderBottomClass = rowIdx < rows.length - 1 ? 'border-b' : ''

              return (
                <motion.div
                  key={row.id}
                  layout="position"
                  animate={{ opacity: isRowDimmed ? 0.3 : 1 }}
                  transition={rowTransition}
                  className={`flex items-stretch transition-colors ${stripeClass} ${borderBottomClass} ${
                    isRowFocused
                      ? 'bg-blue-500/[0.11] shadow-[inset_0_0_0_1px_rgba(59,130,246,0.32)]'
                      : ''
                  }`}
                  style={{ height: `${100 / rows.length}%`, borderColor: gridBorderColor }}
                >
                  {columns.map((col, colIdx) => {
                    const cell = normalizeTableCell(row.cells?.[col.id])
                    const tone: TableCellTone = cell.tone ?? 'default'
                    const isColFocused = highlightedCols.has(col.id)
                    const isCellDimmed =
                      shouldDimUnfocused &&
                      ((hasColFocus && !isColFocused && (!hasRowFocus || !isRowFocused)) ||
                        (hasRowFocus && !hasColFocus && !isRowFocused))
                    const isEditingCellText =
                      editing?.kind === 'cell' &&
                      editing.rowId === row.id &&
                      editing.colId === col.id &&
                      editing.field === 'text'
                    const isEditingSubtext =
                      editing?.kind === 'cell' &&
                      editing.rowId === row.id &&
                      editing.colId === col.id &&
                      editing.field === 'subtext'
                    const mono = cell.mono ?? isMetricLike(cell.text)

                    return (
                      <div
                        key={col.id}
                        onDoubleClick={(e) =>
                          beginEdit(
                            { kind: 'cell', rowId: row.id, colId: col.id, field: 'text' },
                            cell.badge ?? cell.text,
                            e,
                          )
                        }
                        title={isEditingCellText || isEditingSubtext ? undefined : editTooltip}
                        className={`flex items-center px-3.5 transition-opacity ${justifyClass(
                          col.align,
                        )} ${
                          variant === 'bordered' && colIdx < columns.length - 1 ? 'border-r' : ''
                        } ${isColFocused ? 'bg-blue-500/[0.08]' : ''} ${
                          isCellDimmed ? 'opacity-30' : 'opacity-100'
                        } ${canEdit ? (isLightSurface ? 'hover:bg-black/[0.03]' : 'hover:bg-white/[0.04]') : ''}`}
                        style={{
                          flex: col.widthWeight ?? 1,
                          minWidth: 0,
                          fontSize,
                          borderColor: gridBorderColor,
                        }}
                      >
                        {isEditingCellText ? (
                          <InlineTableInput
                            ref={inputRef}
                            value={draft}
                            align={col.align}
                            onChange={setDraft}
                            onBlur={handleInputBlur}
                            onKeyDown={handleInputKeyDown}
                            className="w-full bg-[#0b0e17] border border-blue-500 rounded px-1.5 py-0.5 text-[12px] text-white outline-none"
                          />
                        ) : cell.badge ? (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap ${toneBadgeClasses[tone]}`}
                          >
                            {cell.badge}
                          </span>
                        ) : (
                          <div className="min-w-0 flex flex-col w-full">
                            <span
                              style={
                                tone === 'default'
                                  ? { color: primaryTextColor }
                                  : tone === 'muted'
                                    ? { color: mutedTextColor }
                                    : undefined
                              }
                              className={`truncate ${
                                colIdx === 0 && tone === 'default'
                                  ? 'font-medium'
                                  : toneTextClasses[tone]
                              } ${mono ? 'font-mono tabular-nums text-[0.94em]' : ''}`}
                            >
                              {cell.text}
                            </span>
                            {isEditingSubtext ? (
                              <InlineTableInput
                                ref={inputRef}
                                value={draft}
                                align={col.align}
                                onChange={setDraft}
                                onBlur={handleInputBlur}
                                onKeyDown={handleInputKeyDown}
                                className="w-full mt-0.5 bg-[#0b0e17] border border-blue-500 rounded px-1 py-0 text-[10px] text-slate-200 outline-none"
                              />
                            ) : (
                              cell.subtext && (
                                <span
                                  onDoubleClick={(e) =>
                                    beginEdit(
                                      { kind: 'cell', rowId: row.id, colId: col.id, field: 'subtext' },
                                      cell.subtext ?? '',
                                      e,
                                    )
                                  }
                                  style={{ color: mutedTextColor }}
                                  className={`text-[10px] truncate leading-tight rounded px-0.5 -mx-0.5 ${
                                    isLightSurface ? 'hover:bg-black/[0.04]' : 'hover:bg-white/[0.05]'
                                  }`}
                                >
                                  {cell.subtext}
                                </span>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </motion.div>
              )
            })
          )}
        </div>
      </div>

      {/* Selected Quick-Add Handles */}
      {isSelected && !isReadOnly && (
        <>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleAddColumn}
            title="Add Column"
            className="absolute -top-7 right-0 flex items-center gap-1 px-2 py-0.5 rounded-md bg-(--ms-bg-elevated) hover:bg-(--ms-border) border border-(--ms-border) text-[10px] font-medium text-(--ms-text-secondary) hover:text-(--ms-text-primary) shadow-md transition active:scale-95 cursor-pointer"
          >
            <Plus size={11} />
            Col
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleAddRow}
            title="Add Row"
            className="absolute -bottom-7 right-0 flex items-center gap-1 px-2 py-0.5 rounded-md bg-(--ms-bg-elevated) hover:bg-(--ms-border) border border-(--ms-border) text-[10px] font-medium text-(--ms-text-secondary) hover:text-(--ms-text-primary) shadow-md transition active:scale-95 cursor-pointer"
          >
            <Plus size={11} />
            Row
          </button>
        </>
      )}
    </div>
  )
}
