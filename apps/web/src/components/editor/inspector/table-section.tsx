import { ArrowDown, ArrowUp, Plus, Target, Trash2 } from 'lucide-react'
import type {
  TableAlign,
  TableCell,
  TableCellTone,
  TableColumn,
  TableContent,
  TableRow,
  TableVariant,
} from '@motionslides/shared'
import { normalizeTableCell } from '@/lib/table-geometry'

interface Props {
  content: TableContent
  onUpdate: (content: TableContent) => void
}

const labelCls = 'text-[10px] font-semibold uppercase tracking-widest text-(--ms-text-muted) mb-2.5 block'
const inputCls =
  'w-full bg-(--ms-bg-base) border border-(--ms-border) rounded-md px-2 py-1 text-[11px] text-(--ms-text-primary) placeholder-(--ms-text-muted) focus:outline-none focus:border-blue-500 transition-colors'
const miniSelectCls =
  'bg-(--ms-bg-base) border border-(--ms-border) rounded px-1.5 py-1 text-[10px] text-(--ms-text-primary) focus:outline-none focus:border-blue-500 transition-colors'

const TONE_OPTIONS: { value: TableCellTone; label: string }[] = [
  { value: 'default', label: 'Default' },
  { value: 'success', label: 'Success' },
  { value: 'info', label: 'Info' },
  { value: 'warning', label: 'Warning' },
  { value: 'danger', label: 'Danger' },
  { value: 'muted', label: 'Muted' },
]

export function TableSection({ content, onUpdate }: Props) {
  const columns = content.columns ?? []
  const rows = content.rows ?? []
  const highlightRowIds = content.highlightRowIds ?? []
  const highlightColumnIds = content.highlightColumnIds ?? []
  const variant = content.variant ?? 'bordered'

  const toggleHighlightId = (list: string[], id: string): string[] =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id]

  const updateColumn = (colId: string, patch: Partial<TableColumn>) => {
    onUpdate({
      ...content,
      columns: columns.map((c) => (c.id === colId ? { ...c, ...patch } : c)),
    })
  }

  const addColumn = () => {
    const id = `col-${Math.random().toString(36).slice(2, 7)}`
    const nextCol: TableColumn = { id, header: `Column ${columns.length + 1}`, align: 'left', widthWeight: 1 }
    const nextRows = rows.map((r) => ({ ...r, cells: { ...r.cells, [id]: '—' } }))
    onUpdate({ ...content, columns: [...columns, nextCol], rows: nextRows })
  }

  const deleteColumn = (colId: string) => {
    if (columns.length <= 1) return
    const nextCols = columns.filter((c) => c.id !== colId)
    const nextRows = rows.map((r) => {
      const nextCells = { ...r.cells }
      delete nextCells[colId]
      return { ...r, cells: nextCells }
    })
    onUpdate({
      ...content,
      columns: nextCols,
      rows: nextRows,
      highlightColumnIds: highlightColumnIds.filter((id) => id !== colId),
    })
  }

  const updateCell = (rowId: string, colId: string, patch: Partial<TableCell>) => {
    const nextRows = rows.map((r) => {
      if (r.id !== rowId) return r
      const current = normalizeTableCell(r.cells?.[colId])
      const updated: TableCell = { ...current, ...patch }
      return { ...r, cells: { ...r.cells, [colId]: updated } }
    })
    onUpdate({ ...content, rows: nextRows })
  }

  const addRow = () => {
    const id = `row-${Math.random().toString(36).slice(2, 7)}`
    const cells: Record<string, string> = {}
    columns.forEach((col, i) => {
      cells[col.id] = i === 0 ? `Row ${rows.length + 1}` : '—'
    })
    onUpdate({ ...content, rows: [...rows, { id, cells }] })
  }

  const moveRow = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target >= rows.length) return
    const nextRows: TableRow[] = [...rows]
    const [moved] = nextRows.splice(index, 1)
    nextRows.splice(target, 0, moved)
    onUpdate({ ...content, rows: nextRows })
  }

  const deleteRow = (rowId: string) => {
    if (rows.length <= 1) return
    onUpdate({
      ...content,
      rows: rows.filter((r) => r.id !== rowId),
      highlightRowIds: highlightRowIds.filter((id) => id !== rowId),
    })
  }

  return (
    <div className="px-3 py-3 border-b border-(--ms-border) space-y-3">
      <span className={labelCls}>Table</span>

      {/* Title & Subtitle */}
      <div className="space-y-2">
        <div>
          <span className="text-[10px] text-(--ms-text-muted) uppercase tracking-wider block mb-1">
            Title
          </span>
          <input
            type="text"
            value={content.title ?? ''}
            onChange={(e) => onUpdate({ ...content, title: e.target.value })}
            placeholder="Table title (optional)"
            className={inputCls}
          />
        </div>
        <div>
          <span className="text-[10px] text-(--ms-text-muted) uppercase tracking-wider block mb-1">
            Subtitle
          </span>
          <input
            type="text"
            value={content.subtitle ?? ''}
            onChange={(e) => onUpdate({ ...content, subtitle: e.target.value })}
            placeholder="Subtitle / region tag"
            className={inputCls}
          />
        </div>
      </div>

      {/* Variant & Font Size */}
      <div>
        <span className="text-[10px] text-(--ms-text-muted) uppercase tracking-wider block mb-1">
          Style Variant
        </span>
        <div className="flex gap-1">
          {(['bordered', 'striped', 'minimal'] as TableVariant[]).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => onUpdate({ ...content, variant: v })}
              className={`flex-1 text-[10px] py-1.5 rounded-md border capitalize cursor-pointer transition-colors ${
                variant === v
                  ? 'border-blue-500 bg-blue-500/15 text-blue-400'
                  : 'border-(--ms-border) bg-(--ms-bg-base) text-(--ms-text-secondary) hover:text-(--ms-text-primary)'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 items-center">
        <div>
          <span className="text-[10px] text-(--ms-text-muted) uppercase tracking-wider block mb-1">
            Font Size
          </span>
          <input
            type="number"
            min={9}
            max={24}
            value={content.fontSize ?? 13}
            onChange={(e) => onUpdate({ ...content, fontSize: parseInt(e.target.value, 10) || 13 })}
            className={inputCls}
          />
        </div>
        <label className="flex items-center gap-2 pt-4 text-[11px] text-(--ms-text-secondary) cursor-pointer select-none">
          <input
            type="checkbox"
            checked={content.dimUnfocused !== false}
            onChange={(e) => onUpdate({ ...content, dimUnfocused: e.target.checked })}
            className="accent-blue-500 rounded cursor-pointer"
          />
          Dim unfocused
        </label>
      </div>

      {/* Columns */}
      <div className="pt-2 border-t border-(--ms-border)">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] text-(--ms-text-muted) uppercase tracking-wider">
            Columns ({columns.length})
          </span>
          <button
            type="button"
            onClick={addColumn}
            className="flex items-center gap-1 text-[10px] font-semibold text-blue-400 hover:text-blue-300 border-none bg-transparent cursor-pointer"
          >
            <Plus size={11} /> Add Col
          </button>
        </div>

        <div className="space-y-1.5">
          {columns.map((col) => {
            const isFocused = highlightColumnIds.includes(col.id)
            return (
              <div
                key={col.id}
                className="flex items-center gap-1.5 bg-(--ms-bg-base) border border-(--ms-border) rounded-md p-1.5"
              >
                <input
                  type="text"
                  value={col.header}
                  onChange={(e) => updateColumn(col.id, { header: e.target.value })}
                  className="flex-1 min-w-0 bg-transparent text-[11px] text-(--ms-text-primary) outline-none"
                />
                <select
                  value={col.align ?? 'left'}
                  onChange={(e) => updateColumn(col.id, { align: e.target.value as TableAlign })}
                  className={miniSelectCls}
                >
                  <option value="left">L</option>
                  <option value="center">C</option>
                  <option value="right">R</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    onUpdate({
                      ...content,
                      highlightColumnIds: toggleHighlightId(highlightColumnIds, col.id),
                    })
                  }
                  title="Spotlight column"
                  className={`p-1 rounded border-none cursor-pointer transition-colors ${
                    isFocused
                      ? 'bg-blue-500/20 text-blue-400'
                      : 'bg-transparent text-(--ms-text-muted) hover:text-(--ms-text-primary)'
                  }`}
                >
                  <Target size={11} />
                </button>
                <button
                  type="button"
                  disabled={columns.length <= 1}
                  onClick={() => deleteColumn(col.id)}
                  title="Delete column"
                  className="p-1 rounded border-none bg-transparent text-(--ms-text-muted) hover:text-red-400 disabled:opacity-30 cursor-pointer"
                >
                  <Trash2 size={11} />
                </button>
              </div>
            )
          })}
        </div>
      </div>

      {/* Rows */}
      <div className="pt-2 border-t border-(--ms-border)">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] text-(--ms-text-muted) uppercase tracking-wider">
            Rows ({rows.length})
          </span>
          <button
            type="button"
            onClick={addRow}
            className="flex items-center gap-1 text-[10px] font-semibold text-blue-400 hover:text-blue-300 border-none bg-transparent cursor-pointer"
          >
            <Plus size={11} /> Add Row
          </button>
        </div>

        <div className="space-y-2">
          {rows.map((row, rIdx) => {
            const isRowFocused = highlightRowIds.includes(row.id)
            return (
              <div
                key={row.id}
                className="bg-(--ms-bg-base) border border-(--ms-border) rounded-lg p-2 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-(--ms-text-muted)">
                    Row {rIdx + 1} · {row.id}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={rIdx === 0}
                      onClick={() => moveRow(rIdx, -1)}
                      title="Move row up"
                      className="p-1 rounded border-none bg-transparent text-(--ms-text-muted) hover:text-(--ms-text-primary) disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowUp size={11} />
                    </button>
                    <button
                      type="button"
                      disabled={rIdx === rows.length - 1}
                      onClick={() => moveRow(rIdx, 1)}
                      title="Move row down"
                      className="p-1 rounded border-none bg-transparent text-(--ms-text-muted) hover:text-(--ms-text-primary) disabled:opacity-25 cursor-pointer"
                    >
                      <ArrowDown size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate({
                          ...content,
                          highlightRowIds: toggleHighlightId(highlightRowIds, row.id),
                        })
                      }
                      title="Spotlight row"
                      className={`p-1 rounded border-none cursor-pointer transition-colors ${
                        isRowFocused
                          ? 'bg-blue-500/20 text-blue-400'
                          : 'bg-transparent text-(--ms-text-muted) hover:text-(--ms-text-primary)'
                      }`}
                    >
                      <Target size={11} />
                    </button>
                    <button
                      type="button"
                      disabled={rows.length <= 1}
                      onClick={() => deleteRow(row.id)}
                      title="Delete row"
                      className="p-1 rounded border-none bg-transparent text-(--ms-text-muted) hover:text-red-400 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </div>

                {columns.map((col) => {
                  const cell = normalizeTableCell(row.cells?.[col.id])
                  return (
                    <div key={col.id} className="grid grid-cols-[1fr_74px_64px] gap-1 items-center">
                      <input
                        type="text"
                        value={cell.text}
                        placeholder={col.header}
                        onChange={(e) =>
                          updateCell(row.id, col.id, {
                            text: e.target.value,
                            ...(cell.badge ? { badge: e.target.value } : {}),
                          })
                        }
                        className="bg-(--ms-bg-elevated) border border-(--ms-border) rounded px-1.5 py-1 text-[10px] text-(--ms-text-primary) outline-none focus:border-blue-500"
                      />
                      <select
                        value={cell.tone ?? 'default'}
                        onChange={(e) =>
                          updateCell(row.id, col.id, { tone: e.target.value as TableCellTone })
                        }
                        className={miniSelectCls}
                      >
                        {TONE_OPTIONS.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          updateCell(row.id, col.id, {
                            badge: cell.badge ? undefined : cell.text || 'Badge',
                          })
                        }
                        className={`text-[9px] py-1 rounded border cursor-pointer transition-colors ${
                          cell.badge
                            ? 'border-blue-500 bg-blue-500/15 text-blue-400'
                            : 'border-(--ms-border) bg-(--ms-bg-elevated) text-(--ms-text-muted)'
                        }`}
                      >
                        {cell.badge ? 'Pill ✓' : 'Pill'}
                      </button>
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
