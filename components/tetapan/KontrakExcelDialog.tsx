"use client"

import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { RiFileExcel2Line, RiLoader4Line } from "@remixicon/react"
import type { Kontrak, KontrakStatus } from "@/types/kontrak"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/base/checkbox/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { FormField, dialogBodyClass, dialogFooterClass, dialogFrameClass, dialogHeaderClass } from "@/components/dashboard/form-field"
import { KONTRAK_KATEGORI, KONTRAK_STATUS } from "@/lib/kontrak-input"
import type { KontraktorExcelInfo } from "@/lib/kontrak-excel"

const TANPA = "__TANPA__"
const kategoriOf = (k: Kontrak) => k.kategori || TANPA

/**
 * Download Excel for Kerja → Kontrak: pick the Status and which Kategori to include,
 * then the rows (sorted by kawasan and no kontrak) are written to an .xlsx in the browser.
 */
export function KontrakExcelDialog({
  open,
  onOpenChange,
  items,
  status: initialStatus,
  kategori: initialKategori,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: Kontrak[]
  /** The list's current filters, used as the starting choice */
  status: KontrakStatus | "ALL"
  kategori: string
}) {
  const [status, setStatus] = useState<KontrakStatus | "ALL">(initialStatus)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)

  const byStatus = useMemo(() => (status === "ALL" ? items : items.filter((k) => k.status === status)), [items, status])
  const options = useMemo(() => {
    const counts = new Map<string, number>()
    for (const k of byStatus) counts.set(kategoriOf(k), (counts.get(kategoriOf(k)) || 0) + 1)
    const extra = [...new Set(items.map((k) => k.kategori).filter((v) => v && !(KONTRAK_KATEGORI as readonly string[]).includes(v)))].sort()
    const list = [...KONTRAK_KATEGORI, ...extra].map((value) => ({ value, label: value, count: counts.get(value) || 0 }))
    if (items.some((k) => !k.kategori)) list.push({ value: TANPA, label: "Tanpa kategori", count: counts.get(TANPA) || 0 })
    return list
  }, [items, byStatus])

  // Each time it opens: start from the list's filters (one kategori, or all of them)
  useEffect(() => {
    if (!open) return
    setStatus(initialStatus)
    setPicked(new Set(initialKategori && initialKategori !== "ALL" ? [initialKategori] : options.map((o) => o.value)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const selected = byStatus.filter((k) => picked.has(kategoriOf(k)))
  const allPicked = options.every((o) => picked.has(o.value))

  const toggle = (value: string, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (on) next.add(value)
      else next.delete(value)
      return next
    })

  const download = async () => {
    if (selected.length === 0) {
      toast.error("Tiada kontrak untuk dimuat turun. Pilih sekurang-kurangnya satu kategori yang ada kontrak.")
      return
    }
    setBusy(true)
    try {
      // No Vendor and Kategori Kontraktor come from Kerja → Kontraktor (left blank if it cannot be read)
      const kontraktor = new Map<string, KontraktorExcelInfo>()
      const response = await fetch("/api/kontraktor").catch(() => null)
      if (response?.ok) {
        const list: { namaKontraktor: string; noVendor?: string; kategoriKontrak?: string }[] = await response.json()
        for (const row of list) {
          kontraktor.set(row.namaKontraktor.trim().toUpperCase(), { noVendor: row.noVendor || "", kategoriKontrak: row.kategoriKontrak || "" })
        }
      }
      // Nilai Bayaran and Status Bayaran from Rekod Bayaran (blank if the user cannot read it)
      const { downloadKontrakExcel, bayaranByKontrak } = await import("@/lib/kontrak-excel")
      const bayaranResponse = await fetch("/api/bayaran").catch(() => null)
      const bayaran = bayaranResponse?.ok ? bayaranByKontrak(await bayaranResponse.json()) : null
      const rows = [...selected].sort(
        (a, b) => a.kawasan.localeCompare(b.kawasan) || (a.noKontrak || a.noPr || "").localeCompare(b.noKontrak || b.noPr || "", undefined, { numeric: true }),
      )
      const pickedLabels = options.filter((o) => picked.has(o.value)).map((o) => (o.value === TANPA ? "TANPA-KATEGORI" : o.value))
      const part = allPicked ? "Semua" : pickedLabels.join("-").replace(/\s+/g, "_")
      const now = new Date()
      const tarikh = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`
      const statusPart = status === "ALL" ? "" : `-${status.replace(/\s+/g, "_")}`
      await downloadKontrakExcel(rows, kontraktor, `Kontrak-${part.slice(0, 60)}${statusPart}-${tarikh}.xlsx`, bayaran)
      toast.success(`${rows.length} kontrak dimuat turun`)
      onOpenChange(false)
    } catch (error) {
      console.error("Error downloading kontrak Excel:", error)
      toast.error("Gagal menyediakan fail Excel")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className={`${dialogFrameClass} sm:max-w-md`}>
        <DialogHeader className={dialogHeaderClass}>
          <DialogTitle>Download Excel</DialogTitle>
          <DialogDescription>Pilih status dan kategori kontrak yang hendak dimuat turun.</DialogDescription>
        </DialogHeader>
        <div className={dialogBodyClass}>
          <FormField label="Status" htmlFor="excel-status">
            <Select value={status} onValueChange={(value) => value && setStatus(value as KontrakStatus | "ALL")}>
              <SelectTrigger id="excel-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Semua status</SelectItem>
                {KONTRAK_STATUS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-caption-1-medium text-text-secondary">Kategori</span>
              <button
                type="button"
                onClick={() => setPicked(allPicked ? new Set() : new Set(options.map((o) => o.value)))}
                className="cursor-pointer rounded-md text-caption-1-medium text-accent-600 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring dark:text-accent-400"
              >
                {allPicked ? "Kosongkan" : "Pilih semua"}
              </button>
            </div>
            <div className="grid gap-2 rounded-2xl border border-border-table p-3">
              {options.map((option) => (
                <Checkbox key={option.value} id={`excel-kategori-${option.value}`} isSelected={picked.has(option.value)} onChange={(on) => toggle(option.value, on)}>
                  <span className={option.count === 0 ? "text-text-tertiary" : undefined}>
                    {option.label} <span className="text-text-tertiary tabular-nums">({option.count})</span>
                  </span>
                </Checkbox>
              ))}
            </div>
          </div>
          <p className="text-caption-1-regular text-text-secondary">
            {selected.length} kontrak akan dimuat turun.
          </p>
        </div>
        <div className={dialogFooterClass}>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy} className="flex-1 sm:flex-none">
            Batal
          </Button>
          <Button type="button" onClick={download} disabled={busy || selected.length === 0} className="flex-1 sm:flex-none">
            {busy ? <RiLoader4Line className="size-4 animate-spin" aria-hidden /> : <RiFileExcel2Line className="size-4" aria-hidden />}
            Download
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
