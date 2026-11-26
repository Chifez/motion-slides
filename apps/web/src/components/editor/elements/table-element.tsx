import { useState, useRef, useEffect } from 'react'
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
  | { kind: 'header'; colId: string }
  | { kind: 'cell'; rowId: string; colId: string }

const TONE_BADGE_CLASSES: Record<TableCellTone, string> = {
  default: 'bg-white/10 text-slate-200 border-white/15',
  success: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  warning: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  danger: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
  info: 'bg-blue-500/15 text-blue-300 border-blue-400/35',
  muted: 'bg-slate-500/15 text-slate-300 border-slate-400/25',
}

const TONE_TEXT_CLASSES: Record<TableCellTone, string> = {
  default: 'text-slate-100',
  success: 'text-emerald-300',
  warning: 'text-amber-300',
  danger: 'text-rose-300',
  info: 'text-blue-300',
  muted: 'text-slate-400',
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
  const { isReadOnly } = usePermissions()
  const { durationSec, ease, isTransitioning } = useMotionContext()

  const [editing, setEditing] = useState<EditTarget | null>(null)
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [editing])

  const columns = content.columns ?? []
  const rows = content.rows ?? []
  const variant = content.variant ?? 'bordered'
  const fontSize = content.fontSize ?? 13
  const showTitleBar = hasTableTitleBar(content)

  const highlightedRows = new Set(content.highlightRowIds ?? [])
  const highlightedCols = new Set(content.highlightColumnIds ?? [])
  const hasRowFocus = highlightedRows.size > 0
  const hasColFocus = highlightedCols.size > 0
  const shouldDimUnfocused = content.dimUnfocused !== false && (hasRowFocus || hasColFocus)

  const accentColor = content.accentColor || '#3b82f6'

  const rowTransition = isTransitioning
    ? { layout: { duration: durationSec, ease }, opacity: { duration: durationSec * 0.45 } }
    : { layout: { duration: 0.25 }, opacity: { duration: 0.2 } }

  const beginEditHeader = (col: TableColumn, e: React.MouseEvent) => {
    if (isReadOnly) return
    e.stopPropagation()
    setDraft(col.header)
    setEditing({ kind: 'header', colId: col.id })
  }

  const beginEditCell = (row: TableRow, colId: string, cell: TableCell, e: React.MouseEvent) => {
    if (isReadOnly) return
    e.stopPropagation()
    setDraft(cell.text)
    setEditing({ kind: 'cell', rowId: row.id, colId })
  }

  const commitEdit = () => {
    if (!editing) return
    const nextValue = draft
    if (editing.kind === 'header') {
      const nextCols = columns.map((c) =>
        c.id === editing.colId ? { ...c, header: nextValue } : c,
      )
      updateElement(element.id, { content: { ...content, columns: nextCols } })
    } else {
      const nextRows = rows.map((r) => {
        if (r.id !== editing.rowId) return r
        const prevRaw = r.cells[editing.colId]
        const nextCell: string | TableCell =
          typeof prevRaw === 'object' && prevRaw !== null
            ? { ...prevRaw, text: nextValue, ...(prevRaw.badge ? { badge: nextValue } : {}) }
            : nextValue
        return { ...r, cells: { ...r.cells, [editing.colId]: nextCell } }
      })
      updateElement(element.id, { content: { ...content, rows: nextRows } })
    }
    setEditing(null)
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
      <div className="w-full h-full rounded-xl overflow-hidden flex flex-col select-none border border-white/10 bg-[#0f121d]/95 text-white shadow-[0_14px_36px_rgba(0,0,0,0.42)]">
        {showTitleBar && (
          <div
            className="flex items-center justify-between px-4 border-b border-white/10 bg-white/[0.025] shrink-0"
            style={{ height: TABLE_TITLE_BAR_HEIGHT }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: accentColor }}
              />
              <span className="text-[13px] font-semibold tracking-tight text-white truncate">
                {content.title || 'Table'}
              </span>
            </div>
            {content.subtitle && (
              <span className="text-[10px] font-mono text-slate-400 tracking-wide shrink-0 ml-3">
                {content.subtitle}
              </span>
            )}
          </div>
        )}

        {/* Column Header Row */}
        <div
          className="flex items-stretch border-b border-white/15 bg-white/[0.04] shrink-0"
          style={{ height: TABLE_COL_HEADER_HEIGHT }}
        >
          {columns.map((col, colIdx) => {
            const isColFocused = highlightedCols.has(col.id)
            const isColDimmed = shouldDimUnfocused && hasColFocus && !isColFocused
            const isEditingHeader =
              editing?.kind === 'header' && editing.colId === col.id

            return (
              <div
                key={col.id}
                onDoubleClick={(e) => beginEditHeader(col, e)}
                className={`flex items-center px-3.5 text-[10px] font-semibold uppercase tracking-[0.07em] transition-opacity ${justifyClass(
                  col.align,
                )} ${
                  variant === 'bordered' && colIdx < columns.length - 1
                    ? 'border-r border-white/[0.07]'
                    : ''
                } ${isColFocused ? 'bg-blue-500/15 text-blue-300' : 'text-slate-400'} ${
                  isColDimmed ? 'opacity-30' : 'opacity-100'
                }`}
                style={{ flex: col.widthWeight ?? 1, minWidth: 0 }}
              >
                {isEditingHeader ? (
                  <input
                    ref={inputRef}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={commitEdit}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        commitEdit()
                      } else if (e.key === 'Escape') {
                        e.preventDefault()
                        setEditing(null)
                      }
                    }}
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
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
              Empty table
            </div>
          ) : (
            rows.map((row, rowIdx) => {
              const isRowFocused = highlightedRows.has(row.id)
              const isRowDimmed = shouldDimUnfocused && hasRowFocus && !hasColFocus && !isRowFocused
              const stripeClass =
                variant === 'striped' && rowIdx % 2 === 1 ? 'bg-white/[0.025]' : ''
              const borderBottomClass =
                rowIdx < rows.length - 1
                  ? variant === 'minimal'
                    ? 'border-b border-white/[0.05]'
                    : 'border-b border-white/[0.08]'
                  : ''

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
                  style={{ height: `${100 / rows.length}%` }}
                >
                  {columns.map((col, colIdx) => {
                    const cell = normalizeTableCell(row.cells?.[col.id])
                    const tone: TableCellTone = cell.tone ?? 'default'
                    const isColFocused = highlightedCols.has(col.id)
                    const isCellDimmed =
                      shouldDimUnfocused &&
                      ((hasColFocus && !isColFocused && (!hasRowFocus || !isRowFocused)) ||
                        (hasRowFocus && !hasColFocus && !isRowFocused))
                    const isEditingCell =
                      editing?.kind === 'cell' &&
                      editing.rowId === row.id &&
                      editing.colId === col.id
                    const mono = cell.mono ?? isMetricLike(cell.text)

                    return (
                      <div
                        key={col.id}
                        onDoubleClick={(e) => beginEditCell(row, col.id, cell, e)}
                        className={`flex items-center px-3.5 transition-opacity ${justifyClass(
                          col.align,
                        )} ${
                          variant === 'bordered' && colIdx < columns.length - 1
                            ? 'border-r border-white/[0.06]'
                            : ''
                        } ${isColFocused ? 'bg-blue-500/[0.08]' : ''} ${
                          isCellDimmed ? 'opacity-30' : 'opacity-100'
                        }`}
                        style={{
                          flex: col.widthWeight ?? 1,
                          minWidth: 0,
                          fontSize,
                        }}
                      >
                        {isEditingCell ? (
                          <input
                            ref={inputRef}
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            onBlur={commitEdit}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                commitEdit()
                              } else if (e.key === 'Escape') {
                                e.preventDefault()
                                setEditing(null)
                              }
                            }}
                            className="w-full bg-[#0b0e17] border border-blue-500 rounded px-1.5 py-0.5 text-[12px] text-white outline-none"
                          />
                        ) : cell.badge ? (
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap ${TONE_BADGE_CLASSES[tone]}`}
                          >
                            {cell.badge}
                          </span>
                        ) : (
                          <div className="min-w-0 flex flex-col">
                            <span
                              className={`truncate ${
                                colIdx === 0 && tone === 'default'
                                  ? 'font-medium text-white'
                                  : TONE_TEXT_CLASSES[tone]
                              } ${mono ? 'font-mono tabular-nums text-[0.94em]' : ''}`}
                            >
                              {cell.text}
                            </span>
                            {cell.subtext && (
                              <span className="text-[10px] text-slate-400 truncate leading-tight">
                                {cell.subtext}
                              </span>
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
