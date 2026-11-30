"use client"

import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react"
import { toast } from "sonner"
import { RiAddLine, RiCheckLine, RiDeleteBinLine, RiErrorWarningLine, RiTableLine } from "@remixicon/react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/base/buttons/button"
import { dialogFooterClass, dialogFrameClass, dialogHeaderClass } from "@/components/dashboard/form-field"
import { cx } from "@/utils/cx"

/** One column of the bulk table; `key` is the field name sent to the API. */
export type BulkColumn = {
  key: string
  label: string
  required?: boolean
  /** Cell width in px (default 160) */
  width?: number
  /** Suggestions shown while typing (datalist); the server still checks the value */
  options?: readonly string[]
  placeholder?: string
  /** Turns the pasted / typed text into what the API expects (e.g. DD/MM/YYYY → YYYY-MM-DD) */
  toApi?: (value: string) => string
}

type Row = { id: number; values: Record<string, string>; status?: "ok" | string }

const START_ROWS = 5

/** "D/M/YYYY", "DD-MM-YYYY" or "YYYY-MM-DD" → "YYYY-MM-DD"; anything else is sent as typed. */
export function toIsoDate(value: string): string {
  const v = value.trim()
  let m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`
  m = v.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/)
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`
  return v
}

/** Excel / Google Sheets copy → rows of cells (tab separated; quoted cells may hold new lines). */
function parseClipboard(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"' && cell === "") quoted = true
    else if (ch === "\t") {
      row.push(cell)
      cell = ""
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ""
    } else cell += ch
  }
  if (cell !== "" || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""))
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "")

/**
 * "Mod Jadual" for Tetapan: add many items at once. Copy cells from Excel and
 * paste into any cell: the block fills from that cell (rows are added as
 * needed, a header row matching the column labels is skipped). Simpan sends
 * each filled row to `endpoint` (the same POST as the single form, so the
 * same checks apply); saved rows leave the table, rows the server refused stay
 * with its message.
 */
export function BulkTableDialog({
  open,
  onOpenChange,
  title,
  description,
  columns,
  endpoint,
  fixed,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  columns: BulkColumn[]
  endpoint: string
  /** Values sent with every row and not shown as columns (e.g. the user's own unit) */
  fixed?: Record<string, string>
  /** Called once after a save in which at least one row was added */
  onSaved: () => void
}) {
  const nextId = useRef(1)
  const blank = (): Row => ({ id: nextId.current++, values: {} })
  const [rows, setRows] = useState<Row[]>([])
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    if (open) setRows(Array.from({ length: START_ROWS }, blank))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const filled = (row: Row) => columns.some((c) => (row.values[c.key] ?? "").trim() !== "")
  const filledRows = useMemo(() => rows.filter(filled), [rows]) // eslint-disable-line react-hooks/exhaustive-deps
  const missing = (row: Row) => columns.filter((c) => c.required && !(row.values[c.key] ?? "").trim()).map((c) => c.label)

  const setCell = (rowIndex: number, key: string, value: string) =>
    setRows((prev) => prev.map((r, i) => (i === rowIndex ? { ...r, values: { ...r.values, [key]: value }, status: undefined } : r)))

  const onPaste = (rowIndex: number, colIndex: number) => (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text/plain")
    if (!text.includes("\t") && !text.includes("\n")) return // one value: let the input take it
    e.preventDefault()
    let grid = parseClipboard(text)
    // A header row copied with the data (its cells match the column labels) is left out
    if (grid.length > 1 && grid[0].some((cell) => columns.some((c) => norm(c.label) === norm(cell) && norm(cell)))) grid = grid.slice(1)
    setRows((prev) => {
      const next = prev.map((r) => ({ ...r, values: { ...r.values } }))
      grid.forEach((cells, r) => {
        const at = rowIndex + r
        while (next.length <= at) next.push(blank())
        cells.forEach((cell, c) => {
          const column = columns[colIndex + c]
          if (column) next[at].values[column.key] = cell.trim()
        })
        next[at].status = undefined
      })
      return next
    })
    toast.success(`${grid.length} baris ditampal`)
  }

  // Enter moves down a row (like Excel); the last row gets a new one
  const onKeyDown = (rowIndex: number, colIndex: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return
    e.preventDefault()
    if (rowIndex === rows.length - 1) setRows((prev) => [...prev, blank()])
    requestAnimationFrame(() => document.getElementById(`bulk-${rowIndex + 1}-${colIndex}`)?.focus())
  }

  const save = async () => {
    const todo = rows.filter(filled)
    const incomplete = todo.filter((r) => missing(r).length > 0)
    if (incomplete.length) {
      const ids = new Set(incomplete.map((r) => r.id))
      setRows((prev) => prev.map((r) => (ids.has(r.id) ? { ...r, status: `Wajib diisi: ${missing(r).join(", ")}` } : r)))
      toast.error(`${incomplete.length} baris belum lengkap`)
      return
    }
    setSaving(true)
    setProgress(0)
    const results = new Map<number, "ok" | string>()
    for (const [i, row] of todo.entries()) {
      const body: Record<string, string> = { ...fixed }
      for (const c of columns) {
        const value = (row.values[c.key] ?? "").trim()
        body[c.key] = c.toApi ? c.toApi(value) : value
      }
      try {
        const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
        if (response.ok) results.set(row.id, "ok")
        else {
          const data = await response.json().catch(() => null)
          results.set(row.id, data?.error || `Gagal disimpan (${response.status})`)
        }
      } catch {
        results.set(row.id, "Gagal disimpan (rangkaian)")
      }
      setProgress(i + 1)
    }
    const saved = [...results.values()].filter((s) => s === "ok").length
    const failed = results.size - saved
    // Saved rows leave the table; refused rows stay with the server's message
    setRows((prev) => {
      const left = prev.filter((r) => results.get(r.id) !== "ok").map((r) => (results.has(r.id) ? { ...r, status: results.get(r.id) } : r))
      return left.some(filled) ? left : Array.from({ length: START_ROWS }, blank)
    })
    setSaving(false)
    if (saved) onSaved()
    if (failed) toast.error(`${saved} disimpan, ${failed} gagal. Semak baris bertanda merah.`)
    else {
      toast.success(`${saved} item berjaya ditambah`)
      onOpenChange(false)
    }
  }

  const listId = (key: string) => `bulk-options-${key}`

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className={cx(dialogFrameClass, "sm:max-w-[min(1200px,calc(100vw-2rem))]")}>
        <DialogHeader className={dialogHeaderClass}>
          <DialogTitle className="flex items-center gap-2 pr-8 text-headline-semibold text-text-primary">
            <RiTableLine className="size-5 text-foreground-icon-secondary" aria-hidden />
            {title}
          </DialogTitle>
          <DialogDescription className="text-caption-1-regular text-text-secondary">
            {description ?? "Salin lajur dari Excel (Ctrl+C), klik sel pertama di bawah dan tampal (Ctrl+V). Baris kosong diabaikan."}
          </DialogDescription>
        </DialogHeader>

        {columns
          .filter((c) => c.options?.length)
          .map((c) => (
            <datalist key={c.key} id={listId(c.key)}>
              {c.options!.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          ))}

        <div className="min-h-0 flex-1 overflow-auto overscroll-contain px-4 py-3 sm:px-6">
          <table className="w-max min-w-full border-separate border-spacing-0 text-body-regular">
            <thead className="sticky top-0 z-10 bg-background-primary-default">
              <tr>
                <th className="w-10 border-b border-border-table px-1 py-2 text-left text-caption-1-medium text-text-tertiary">#</th>
                {columns.map((c) => (
                  <th
                    key={c.key}
                    style={{ minWidth: c.width ?? 160 }}
                    className="border-b border-border-table px-1 py-2 text-left text-caption-1-medium text-text-secondary"
                  >
                    {c.label}
                    {c.required && <span className="text-text-destructive"> *</span>}
                  </th>
                ))}
                <th className="w-10 border-b border-border-table" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={row.id} className={cx(row.status && row.status !== "ok" && "bg-notification-error-background/60")}>
                  <td className="px-1 py-1 align-top text-caption-1-regular text-text-tertiary tabular-nums">
                    <span className="inline-flex h-8 items-center">{r + 1}</span>
                  </td>
                  {columns.map((c, ci) => (
                    <td key={c.key} className="px-0.5 py-1 align-top">
                      <input
                        id={`bulk-${r}-${ci}`}
                        aria-label={`${c.label}, baris ${r + 1}`}
                        value={row.values[c.key] ?? ""}
                        onChange={(e) => setCell(r, c.key, e.target.value)}
                        onPaste={onPaste(r, ci)}
                        onKeyDown={onKeyDown(r, ci)}
                        list={c.options?.length ? listId(c.key) : undefined}
                        placeholder={r === 0 ? c.placeholder : undefined}
                        disabled={saving}
                        autoComplete="off"
                        className="h-8 w-full rounded-lg bg-background-tertiary-default px-2 text-body-regular text-text-primary outline-none ring-2 ring-inset ring-transparent placeholder:text-text-tertiary focus:ring-border-button-active disabled:opacity-60"
                      />
                    </td>
                  ))}
                  <td className="px-1 py-1 align-top">
                    <button
                      type="button"
                      onClick={() => setRows((prev) => (prev.length > 1 ? prev.filter((x) => x.id !== row.id) : [blank()]))}
                      disabled={saving}
                      aria-label={`Buang baris ${r + 1}`}
                      className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-text-destructive"
                    >
                      <RiDeleteBinLine className="size-4" aria-hidden />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.some((r) => r.status && r.status !== "ok") && (
            <ul className="mt-3 flex flex-col gap-1 text-caption-1-regular text-text-destructive">
              {rows.map((r, i) =>
                r.status && r.status !== "ok" ? (
                  <li key={r.id} className="flex items-start gap-1.5">
                    <RiErrorWarningLine className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    Baris {i + 1}: {r.status}
                  </li>
                ) : null,
              )}
            </ul>
          )}
          <Button variant="ghost" size="small" leadingIcon={RiAddLine} onClick={() => setRows((prev) => [...prev, blank()])} disabled={saving} className="mt-2">
            Tambah baris
          </Button>
        </div>

        <div className={cx(dialogFooterClass, "items-center")}>
          <span className="me-auto text-caption-1-regular text-text-tertiary tabular-nums">
            {saving ? `Menyimpan ${progress} / ${filledRows.length}…` : `${filledRows.length} baris diisi`}
          </span>
          <Button variant="secondary" size="small" onClick={() => onOpenChange(false)} disabled={saving}>
            Tutup
          </Button>
          <Button size="small" leadingIcon={RiCheckLine} onClick={save} disabled={saving || filledRows.length === 0}>
            {saving ? "Menyimpan…" : `Simpan ${filledRows.length} item`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
