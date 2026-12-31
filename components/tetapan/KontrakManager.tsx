"use client"

import type React from "react"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { RiAddLine, RiArrowDownSLine, RiArrowUpDownLine, RiCheckLine, RiCloseLine, RiDeleteBinLine, RiEditLine, RiErrorWarningLine, RiFileDownloadLine, RiFileExcel2Line, RiLoader4Line, RiRefreshLine, RiSearchLine, RiTableLine } from "@remixicon/react"
import { IconTip } from "@/components/shared/icon-tip"
import { BulkTableDialog, toIsoDate } from "@/components/tetapan/BulkTableDialog"
import type { Kontrak, KontrakInput, KontrakStatus } from "@/types/kontrak"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Chip } from "@/components/base/badges/chip"
import { Checkbox } from "@/components/base/checkbox/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { RowActions } from "@/components/dashboard/row-actions"
import { bayaranKategoriChip } from "@/lib/ui-status"
import { cx } from "@/utils/cx"
import { AKTIF_TANPA_PO, JENIS_KERJA, JENIS_KERJA_SEBUTHARGA, KONTRAK_KATEGORI, KONTRAK_STATUS, aktifTanpaPo, kontrakStatusFor, isKeluarPo, perluUpdatePo, isMohonPr, isPiecerate, isSebutharga, jenisKerjaFor, kontrakNoKey, nomborBertindih, parseNilai, tahunFromTarikh } from "@/lib/kontrak-input"
import { FormField, dialogBodyClass, dialogFooterClass, dialogFrameClass, dialogHeaderClass } from "@/components/dashboard/form-field"
import { KontraktorFormDialog } from "@/components/tetapan/KontraktorManager"
import { KawasanFormDialog } from "@/components/tetapan/KawasanManager"
import { KontrakExcelDialog } from "@/components/tetapan/KontrakExcelDialog"

/** The form keeps nilai as typed text; the server parses it. */
type EotRow = { kali: string; tarikh: string }
type KontrakForm = Omit<KontrakInput, "nilaiKontrak" | "wcp" | "vo" | "eot"> & { nilaiKontrak: string; wcp: string; vo: string; eot: EotRow[] }

/** The Lagi section starts with one empty Sambung Masa (EOT) row */
const EMPTY_EOT: EotRow[] = [{ kali: "1", tarikh: "" }]

const formatNilai = (value: number) =>
  value.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const EMPTY: KontrakForm = {
  kawasan: "",
  noKontrak: "",
  noPo: "",
  tarikhTerimaPo: "",
  noPr: "",
  tarikhMohonPr: "",
  kategori: "",
  namaKontraktor: "",
  tarikhMula: "",
  tarikhAkhir: "",
  jenisKerja: "",
  kerja: "",
  nilaiKontrak: "",
  wcp: "",
  wcpDikecualikan: false,
  holdPo: false,
  vo: "",
  eot: EMPTY_EOT,
  // A new kontrak starts at MOHON PR: AKTIF needs a No PO
  status: "MOHON PR",
}

/** HOLD PO without a No PO yet: red "!" and the reminder */
function PerluUpdatePo({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 text-caption-1-medium text-text-destructive", className)}>
      <RiErrorWarningLine className="size-4 shrink-0" aria-hidden />
      Perlu update No PO
    </span>
  )
}

/** Only AKTIF contracts are offered in Tambah Rekod Bayaran, so only the others get a chip. */
const STATUS_CHIP: Record<Exclude<KontrakStatus, "AKTIF">, { label: string; color: "orange" | "purple" | "blue" | "gray" }> = {
  "MOHON PR": { label: "Mohon PR", color: "orange" },
  "KELUAR PO": { label: "Keluar PO", color: "purple" },
  SELESAI: { label: "Selesai", color: "blue" },
  "TIDAK AKTIF": { label: "Tidak aktif", color: "gray" },
}

function StatusChip({ status }: { status: KontrakStatus }) {
  if (status === "AKTIF") return null
  const chip = STATUS_CHIP[status] ?? STATUS_CHIP["TIDAK AKTIF"]
  return (
    <Chip variant="caption" color={chip.color}>
      {chip.label}
    </Chip>
  )
}

/** The Status filter survives reloads (per browser). */
const STATUS_FILTER_KEY = "tetapan:kontrak:status"
const KATEGORI_FILTER_KEY = "tetapan:kontrak:kategori"
/** Kategori filter value for rows without a kategori */
const TANPA_KATEGORI = "__TANPA__"
const STATUS_FILTERS: readonly (KontrakStatus | "ALL")[] = ["ALL", ...KONTRAK_STATUS]

/** Radix Select cannot hold "", so an unset optional field uses this value. */
const NONE = "__none"

/** A titled group of fields in the Tambah / Edit Kontrak form. */
function FormSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-border-table p-3 sm:p-4">
      <h3 className="text-body-semibold text-text-primary">{title}</h3>
      {children}
    </section>
  )
}

/**
 * Live RM format while typing: "124000.5" → "124,000.5". Only digits and one dot
 * are kept, at most 2 decimals; the ".00" is added when the field is left.
 */
function formatRmLive(raw: string): string {
  const clean = raw.replace(/[^\d.]/g, "")
  const dot = clean.indexOf(".")
  const intPart = (dot === -1 ? clean : clean.slice(0, dot)).replace(/^0+(?=\d)/, "")
  const decPart = dot === -1 ? null : clean.slice(dot + 1).replace(/\./g, "").slice(0, 2)
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  return decPart === null ? grouped : `${grouped || "0"}.${decPart}`
}

/** An RM amount formatted as it is typed ("124,000.00"); tidied to two decimals when the field is left. */
function RmInput({ id, value, onChange, disabled }: { id: string; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  // caret kept after the same number of digits / dot once commas move
  const caret = useRef<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || caret.current === null || document.activeElement !== el) return
    let seen = 0
    let pos = 0
    while (pos < el.value.length && seen < caret.current) {
      if (/[\d.]/.test(el.value[pos])) seen++
      pos++
    }
    el.setSelectionRange(pos, pos)
    caret.current = null
  }, [value])
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-body-medium text-text-tertiary">RM</span>
      <Input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        ref={ref}
        value={value}
        onChange={(e) => {
          const raw = e.target.value
          const at = e.target.selectionStart ?? raw.length
          caret.current = raw.slice(0, at).replace(/[^\d.]/g, "").length
          onChange(formatRmLive(raw))
        }}
        onBlur={() => {
          const n = parseNilai(value)
          if (n !== null && !Number.isNaN(n)) onChange(formatNilai(n))
        }}
        placeholder="0.00"
        disabled={disabled}
        className="pl-9 tabular-nums"
      />
    </div>
  )
}

/** YYYY-MM-DD → DD/MM/YYYY for display. */
function formatTarikh(value: string) {
  const [year, month, day] = value.split("-")
  return value && day ? `${day}/${month}/${year}` : ""
}

function Tempoh({ item }: { item: Kontrak }) {
  const eot = item.eot.at(-1)
  if (!item.tarikhMula && !item.tarikhAkhir && !eot) return <span className="text-text-tertiary">-</span>
  return (
    <span className="tabular-nums">
      {formatTarikh(item.tarikhMula) || "?"} – {formatTarikh(item.tarikhAkhir) || "?"}
      {/* The latest Sambung Masa (EOT) */}
      {eot && (
        <span className="block text-caption-1-regular text-text-secondary">
          EOT ke-{eot.kali}: {formatTarikh(eot.tarikh)}
        </span>
      )}
    </span>
  )
}

/** Same order as GET /api/kontrak (kawasan, then no kontrak). */
function sortKontrak(list: Kontrak[]) {
  return [...list].sort((a, b) => a.kawasan.localeCompare(b.kawasan) || a.noKontrak.localeCompare(b.noKontrak))
}

async function readError(response: Response, fallback: string) {
  try {
    const body = await response.json()
    return body.error || fallback
  } catch {
    return fallback
  }
}

/** Tetapan → Kontrak: the kontrak table that drives No Kontrak options and Nama Kontraktor on Bayaran. */
export function KontrakManager({ canEdit }: { canEdit: boolean }) {
  const [items, setItems] = useState<Kontrak[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState("")
  // AKTIF by default; a choice the user made is kept (localStorage)
  const [statusFilter, setStatusFilter] = useState<KontrakStatus | "ALL">("AKTIF")
  // Restore the saved Status filter once in the browser (localStorage may be blocked)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STATUS_FILTER_KEY) as KontrakStatus | "ALL" | null
      if (saved && STATUS_FILTERS.includes(saved)) setStatusFilter(saved)
    } catch {}
  }, [])
  // Kategori filter ("ALL" by default), kept in localStorage like Status
  const [kategoriFilter, setKategoriFilter] = useState<string>("ALL")
  useEffect(() => {
    try {
      const saved = localStorage.getItem(KATEGORI_FILTER_KEY)
      if (saved) setKategoriFilter(saved)
    } catch {}
  }, [])
  const changeKategoriFilter = (value: string) => {
    setKategoriFilter(value)
    try {
      localStorage.setItem(KATEGORI_FILTER_KEY, value)
    } catch {}
  }
  const changeStatusFilter = (value: KontrakStatus | "ALL") => {
    setStatusFilter(value)
    try {
      localStorage.setItem(STATUS_FILTER_KEY, value)
    } catch {}
  }
  const [formOpen, setFormOpen] = useState(false)
  // "Lagi" (Sambung Masa / EOT) starts collapsed every time the form opens
  const [lagiOpen, setLagiOpen] = useState(false)
  const setEot = (update: (rows: EotRow[]) => EotRow[]) => setForm((prev) => ({ ...prev, eot: update(prev.eot) }))
  const [editing, setEditing] = useState<Kontrak | null>(null)
  const [form, setForm] = useState<KontrakForm>(EMPTY)
  const eotCount = form.eot.filter((row) => row.tarikh).length
  // PIECERATE has no No Kontrak: the kontrak is its kawasan + Nama Kontraktor
  const piecerate = isPiecerate(form.kategori)
  // MOHON PR has no No Kontrak yet; it asks for the PR. KELUAR PO asks for the PO.
  const mohonPr = isMohonPr(form.status)
  const keluarPo = isKeluarPo(form.status)
  // The PO box shows at KELUAR PO, and at AKTIF while HOLD PO waits for the No PO
  const showPo = keluarPo || (form.status === "AKTIF" && form.holdPo)
  // HOLD PO: No PO / Tarikh Terima PO may wait
  const poWajib = keluarPo && !form.holdPo
  // AKTIF needs a No PO, unless the kontrak was AKTIF already or HOLD PO is ticked
  const aktifLocked = aktifTanpaPo({ status: "AKTIF", noPo: form.noPo, holdPo: form.holdPo, kategori: form.kategori }, editing?.status)
  // The same No Kontrak (ignoring spaces and case) already in this kawasan, other than the row being edited
  const duplicateNo = useMemo(() => {
    const key = kontrakNoKey(form.noKontrak)
    const kawasan = form.kawasan.trim().toUpperCase()
    if (piecerate || mohonPr || !key || !kawasan) return null
    return items.find((item) => item.id !== editing?.id && item.kawasan.toUpperCase() === kawasan && kontrakNoKey(item.noKontrak) === key) ?? null
  }, [piecerate, mohonPr, form.noKontrak, form.kawasan, items, editing])
  // No PR / No PO already used by another kontrak (any kawasan), or the PR and PO the same
  const nomborClash = useMemo(
    () => nomborBertindih(form, items.filter((item) => item.id !== editing?.id)),
    [form.noPr, form.noPo, items, editing],
  )
  const prClash = nomborClash?.field === "noPr" ? nomborClash.message : ""
  const poClash = nomborClash?.field === "noPo" ? nomborClash.message : ""
  // A PIECERATE kontrak of the same kawasan and contractor, other than the row being edited
  const duplicatePiecerate = useMemo(() => {
    const kawasan = form.kawasan.trim().toUpperCase()
    const nama = form.namaKontraktor.trim().toUpperCase()
    if (!piecerate || !kawasan || !nama) return null
    return (
      items.find(
        (item) =>
          item.id !== editing?.id && isPiecerate(item.kategori) && item.kawasan.toUpperCase() === kawasan && item.namaKontraktor.toUpperCase() === nama,
      ) ?? null
    )
  }, [piecerate, form.namaKontraktor, form.kawasan, items, editing])
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState<Kontrak | null>(null)
  const [kontraktorNames, setKontraktorNames] = useState<string[]>([])
  // Nama Kontraktor: searchable dropdown (Popover + Command)
  const [namaSearchOpen, setNamaSearchOpen] = useState(false)
  const [namaSearch, setNamaSearch] = useState("")
  // Tambah Kontraktor opened from the Nama Kontraktor field, on top of this form
  const [kontraktorFormOpen, setKontraktorFormOpen] = useState(false)

  // Kawasan choices come from Tetapan → Kawasan; refreshed each time the form opens.
  const [kawasanNames, setKawasanNames] = useState<string[]>([])
  // Tambah Kawasan opened from the + by Kawasan, on top of this form
  const [kawasanFormOpen, setKawasanFormOpen] = useState(false)
  const loadKawasanNames = async () => {
    try {
      const response = await fetch("/api/kawasan")
      if (!response.ok) throw new Error(await readError(response, "Gagal memuatkan senarai kawasan"))
      const list: { namaKawasan: string }[] = await response.json()
      setKawasanNames(list.map((item) => item.namaKawasan))
    } catch (error: any) {
      toast.error(error.message)
    }
  }

  // Nama Kontraktor choices come from Tetapan → Kontraktor; refreshed each time the form opens.
  const loadKontraktorNames = async () => {
    try {
      const response = await fetch("/api/kontraktor")
      if (!response.ok) throw new Error(await readError(response, "Gagal memuatkan senarai kontraktor"))
      const list: { namaKontraktor: string }[] = await response.json()
      setKontraktorNames(list.map((item) => item.namaKontraktor))
    } catch (error: any) {
      toast.error(error.message)
    }
  }
  const [syncing, setSyncing] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [excelOpen, setExcelOpen] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const response = await fetch("/api/kontrak")
      if (!response.ok) throw new Error(await readError(response, "Gagal memuatkan kontrak"))
      setItems(await response.json())
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  // Keep a kawasan that is not in Tetapan → Kawasan selectable on the row being edited
  const kawasanOptions = useMemo(
    () => (form.kawasan && !kawasanNames.includes(form.kawasan) ? [form.kawasan, ...kawasanNames] : kawasanNames),
    [form.kawasan, kawasanNames],
  )
  // The fixed list, plus an older value on the row being edited so it is not silently dropped.
  // Keep a name that is not (yet) in the Kontraktor list selectable on the row being edited.
  const namaOptions = useMemo(
    () => (form.namaKontraktor && !kontraktorNames.includes(form.namaKontraktor) ? [form.namaKontraktor, ...kontraktorNames] : kontraktorNames),
    [form.namaKontraktor, kontraktorNames],
  )

  const kategoriOptions = useMemo(
    () => (form.kategori && !(KONTRAK_KATEGORI as readonly string[]).includes(form.kategori) ? [...KONTRAK_KATEGORI, form.kategori] : [...KONTRAK_KATEGORI]),
    [form.kategori],
  )

  // Kategori choices: the usual list plus any older kategori in the table, each
  // with its count under the current Status filter
  const byStatus = useMemo(
    () => (statusFilter === "ALL" ? items : items.filter((item) => item.status === statusFilter)),
    [items, statusFilter],
  )
  const kategoriFilterOptions = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of byStatus) {
      const key = item.kategori || TANPA_KATEGORI
      counts.set(key, (counts.get(key) || 0) + 1)
    }
    const extra = items
      .map((item) => item.kategori)
      .filter((value, i, all) => value && !(KONTRAK_KATEGORI as readonly string[]).includes(value) && all.indexOf(value) === i)
      .sort()
    const list = [...KONTRAK_KATEGORI, ...extra].map((value) => ({ value, label: value, count: counts.get(value) || 0 }))
    if (items.some((item) => !item.kategori)) list.push({ value: TANPA_KATEGORI, label: "Tanpa kategori", count: counts.get(TANPA_KATEGORI) || 0 })
    return list
  }, [items, byStatus])
  // A saved kategori no longer in the list falls back to all
  const kategoriActive =
    kategoriFilter !== "ALL" && (loading || kategoriFilterOptions.some((option) => option.value === kategoriFilter)) ? kategoriFilter : "ALL"

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const byKategori =
      kategoriActive === "ALL"
        ? byStatus
        : byStatus.filter((item) => (item.kategori || TANPA_KATEGORI) === kategoriActive)
    if (!q) return byKategori
    return byKategori.filter((item) =>
      [item.kawasan, item.noKontrak, item.noPo, item.noPr, item.kategori, item.namaKontraktor, item.kerja, item.jenisKerja, String(item.tahunKontrak ?? ""), String(item.nilaiKontrak ?? "")].some(
        (value) => value.toLowerCase().includes(q),
      ),
    )
  }, [byStatus, query, kategoriActive])

  const openAdd = () => {
    loadKontraktorNames()
    loadKawasanNames()
    setEditing(null)
    setForm(EMPTY)
    setLagiOpen(false)
    setFormOpen(true)
  }

  const openEdit = (item: Kontrak) => {
    loadKontraktorNames()
    loadKawasanNames()
    setEditing(item)
    setForm({
      kawasan: item.kawasan,
      noKontrak: item.noKontrak,
      noPo: item.noPo,
      tarikhTerimaPo: item.tarikhTerimaPo,
      noPr: item.noPr,
      tarikhMohonPr: item.tarikhMohonPr,
      kategori: item.kategori,
      namaKontraktor: item.namaKontraktor,
      tarikhMula: item.tarikhMula,
      tarikhAkhir: item.tarikhAkhir,
      // an older SEBUTHARGA kontrak without a jenis kerja starts at the default
      jenisKerja: item.jenisKerja || (isSebutharga(item.kategori) ? JENIS_KERJA_SEBUTHARGA[0] : ""),
      kerja: item.kerja,
      nilaiKontrak: item.nilaiKontrak === null ? "" : formatNilai(item.nilaiKontrak),
      wcp: item.wcp === null ? "" : formatNilai(item.wcp),
      wcpDikecualikan: item.wcpDikecualikan,
      holdPo: item.holdPo,
      vo: item.vo === null ? "" : formatNilai(item.vo),
      eot: item.eot.length ? item.eot.map((e) => ({ kali: String(e.kali), tarikh: e.tarikh })) : EMPTY_EOT,
      status: item.status,
    })
    setLagiOpen(false)
    setFormOpen(true)
  }

  // Borang SSK (A4 PDF); Vendor No comes from Kerja → Kontraktor when the name is listed there
  const downloadSsk = async (item: Kontrak) => {
    const toastId = toast.loading("Menyediakan Borang SSK…")
    try {
      let noVendor = ""
      if (item.namaKontraktor) {
        const response = await fetch(`/api/kontraktor/maklumat?nama=${encodeURIComponent(item.namaKontraktor)}`).catch(() => null)
        if (response?.ok) noVendor = ((await response.json()) as { noVendor?: string }).noVendor || ""
      }
      const { downloadSskPdf } = await import("@/lib/ssk-pdf")
      await downloadSskPdf({ ...item, noVendor })
      toast.success("Borang SSK dimuat turun", { id: toastId })
    } catch (error) {
      console.error("Error generating SSK:", error)
      toast.error("Gagal menyediakan Borang SSK", { id: toastId })
    }
  }

  const setField = (field: keyof KontrakForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((prev) => ({ ...prev, [field]: e.target.value }))

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.kawasan.trim()) {
      toast.error("Kawasan wajib diisi")
      return
    }
    if (piecerate && !form.namaKontraktor.trim()) {
      toast.error("Nama Kontraktor wajib diisi bagi kategori PIECERATE")
      return
    }
    if (mohonPr && !form.noPr.trim()) {
      toast.error("No Purchase Requisition (PR) wajib diisi bagi status MOHON PR")
      return
    }
    if (mohonPr && !form.tarikhMohonPr) {
      toast.error("Tarikh Mohon PR wajib diisi bagi status MOHON PR")
      return
    }
    if (poWajib && !form.noPo.trim()) {
      toast.error("No Purchase Order (PO) wajib diisi bagi status KELUAR PO")
      return
    }
    if (poWajib && !form.tarikhTerimaPo) {
      toast.error("Tarikh Terima PO wajib diisi bagi status KELUAR PO")
      return
    }
    if (nomborClash) {
      toast.error(nomborClash.message)
      return
    }
    if (aktifTanpaPo(form, editing?.status)) {
      toast.error(AKTIF_TANPA_PO)
      return
    }
    if (!piecerate && !mohonPr && !form.noKontrak.trim()) {
      toast.error("No Kontrak wajib diisi")
      return
    }
    if (duplicatePiecerate) {
      toast.error(`${duplicatePiecerate.namaKontraktor} sudah ada kontrak PIECERATE bagi kawasan ${duplicatePiecerate.kawasan}`)
      return
    }
    if (duplicateNo) {
      toast.error(`No Kontrak ini sudah wujud bagi kawasan ${duplicateNo.kawasan} (${duplicateNo.noKontrak})`)
      return
    }
    if (form.tarikhMula && form.tarikhAkhir && form.tarikhAkhir < form.tarikhMula) {
      toast.error("Tarikh Akhir tidak boleh sebelum Tarikh Mula")
      return
    }
    if (Number.isNaN(parseNilai(form.nilaiKontrak))) {
      toast.error("Nilai kontrak tidak sah (contoh: 125000.00)")
      return
    }
    if (Number.isNaN(parseNilai(form.vo))) {
      toast.error("Nilai Arahan Perubahan (VO) tidak sah (contoh: 15000.00)")
      return
    }
    if (!form.wcpDikecualikan && Number.isNaN(parseNilai(form.wcp))) {
      toast.error("Nilai WCP tidak sah (contoh: 6250.00)")
      return
    }
    setSaving(true)
    try {
      const response = await fetch(editing ? `/api/kontrak/${editing.id}` : "/api/kontrak", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      })
      if (!response.ok) throw new Error(await readError(response, "Gagal menyimpan kontrak"))
      const { kontrak: saved, bayaranUpdated } = (await response.json()) as { kontrak: Kontrak; bayaranUpdated: number }
      // Apply the save locally instead of reloading the list: rows of the same
      // kawasan and no kontrak take its contractor name and status, as the server did
      setItems((prev) =>
        sortKontrak([
          ...prev
            .filter((item) => item.id !== saved.id)
            .map((item) =>
              // PIECERATE rows (no number) stand alone
              !saved.noKontrak || item.noKontrak !== saved.noKontrak || item.kawasan !== saved.kawasan
                ? item
                : editing
                  ? { ...item, namaKontraktor: saved.namaKontraktor, status: saved.status }
                  : // A new row only renames its siblings when it names a contractor
                    { ...item, namaKontraktor: saved.namaKontraktor || item.namaKontraktor },
            ),
          saved,
        ]),
      )
      toast.success(editing ? "Kontrak dikemas kini" : "Kontrak ditambah", {
        description: bayaranUpdated > 0 ? `${bayaranUpdated} rekod bayaran dikemas kini dengan nama kontraktor ini.` : undefined,
      })
      setFormOpen(false)
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setSaving(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleting) return
    try {
      const response = await fetch(`/api/kontrak/${deleting.id}`, { method: "DELETE" })
      if (!response.ok) throw new Error(await readError(response, "Gagal memadam kontrak"))
      toast.success(`Kontrak ${deleting.noKontrak || deleting.namaKontraktor} dipadam`)
      setItems((prev) => prev.filter((item) => item.id !== deleting.id))
      setDeleting(null)
    } catch (error: any) {
      toast.error(error.message)
    }
  }

  const syncAll = async () => {
    setSyncing(true)
    try {
      const response = await fetch("/api/kontrak/sync", { method: "POST" })
      if (!response.ok) throw new Error(await readError(response, "Gagal mengemas kini rekod bayaran"))
      const { bayaranUpdated } = (await response.json()) as { bayaranUpdated: number }
      toast.success(`${bayaranUpdated} rekod bayaran dikemas kini`)
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setSyncing(false)
    }
  }

  return (
    <Card>
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
        <div className="space-y-1">
          <CardTitle>Kontrak & Kontraktor</CardTitle>
          <CardDescription>
            No Kontrak dan Nama Kontraktor yang dipilih dalam borang Bayaran. Menukar nama kontraktor turut mengemas kini
            rekod bayaran sedia ada.
          </CardDescription>
        </div>
        <div className="flex shrink-0 gap-2">
          {/* Download Excel: everyone who sees the tab; Status and Kategori are picked first */}
          <IconTip label="Download Excel">
            <Button
              variant="outline"
              size="sm"
              className="size-8 px-0"
              onClick={() => setExcelOpen(true)}
              disabled={loading || items.length === 0}
              aria-label="Download Excel"
            >
              <RiFileExcel2Line />
            </Button>
          </IconTip>
          <KontrakExcelDialog open={excelOpen} onOpenChange={setExcelOpen} items={items} status={statusFilter} kategori={kategoriActive} />
        {canEdit && (
          <>
            <IconTip label="Kemas kini Bayaran: salin semula nama kontraktor ke semua rekod bayaran">
              <Button variant="outline" size="sm" className="size-8 px-0" onClick={syncAll} disabled={syncing} aria-label="Kemas kini Bayaran">
                {syncing ? <RiLoader4Line className="animate-spin" /> : <RiRefreshLine />}
              </Button>
            </IconTip>
            <IconTip label="Mod Jadual">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                loadKawasanNames()
                loadKontraktorNames()
                setBulkOpen(true)
              }}
              className="size-8 px-0"
              aria-label="Mod Jadual"
            >
              <RiTableLine />
            </Button>
            </IconTip>
            <Button size="sm" onClick={openAdd}>
              <RiAddLine />
              Tambah Kontrak
            </Button>
            <BulkTableDialog
              open={bulkOpen}
              onOpenChange={setBulkOpen}
              title="Tambah Kontrak · Mod Jadual"
              description="Salin lajur dari Excel (Ctrl+C), klik sel pertama dan tampal (Ctrl+V). Tarikh boleh DD/MM/YYYY; nilai boleh dengan RM dan koma. Status kosong = AKTIF (perlu No PO). MOHON PR perlu No PR dan Tarikh Mohon PR; KELUAR PO perlu No PO dan Tarikh Terima PO."
              endpoint="/api/kontrak"
              onSaved={load}
              columns={[
                { key: "kawasan", label: "Kawasan", required: true, width: 170, options: kawasanNames },
                { key: "noKontrak", label: "No Kontrak", width: 150 },
                { key: "kategori", label: "Kategori", width: 150, options: KONTRAK_KATEGORI },
                { key: "jenisKerja", label: "Jenis Kerja", width: 190, options: JENIS_KERJA },
                { key: "namaKontraktor", label: "Nama Kontraktor", width: 230, options: kontraktorNames },
                { key: "kerja", label: "Kerja", width: 260 },
                { key: "tarikhMula", label: "Tarikh Mula", width: 130, placeholder: "DD/MM/YYYY", toApi: toIsoDate },
                { key: "tarikhAkhir", label: "Tarikh Akhir", width: 130, placeholder: "DD/MM/YYYY", toApi: toIsoDate },
                { key: "nilaiKontrak", label: "Nilai Kontrak (RM)", width: 150 },
                { key: "wcp", label: "WCP (RM)", width: 130 },
                { key: "noPr", label: "No PR", width: 140 },
                { key: "tarikhMohonPr", label: "Tarikh Mohon PR", width: 140, placeholder: "DD/MM/YYYY", toApi: toIsoDate },
                { key: "noPo", label: "No PO", width: 140 },
                { key: "tarikhTerimaPo", label: "Tarikh Terima PO", width: 140, placeholder: "DD/MM/YYYY", toApi: toIsoDate },
                { key: "status", label: "Status", width: 130, options: KONTRAK_STATUS },
              ]}
            />
          </>
        )}
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-0 basis-full sm:basis-0 sm:flex-1">
            <RiSearchLine className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-foreground-icon-tertiary" aria-hidden />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari no kontrak, no PO, kerja, kontraktor, kawasan atau tahun…"
              className="pl-8"
              aria-label="Cari kontrak"
            />
          </div>
          <Select value={kategoriActive} onValueChange={(value) => value && changeKategoriFilter(value)}>
            <SelectTrigger className="min-w-0 flex-1 sm:w-[190px] sm:flex-none" aria-label="Tapis kategori">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Semua kategori</SelectItem>
              {kategoriFilterOptions.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label} ({option.count})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={(value) => value && changeStatusFilter(value as KontrakStatus | "ALL")}>
            <SelectTrigger className="min-w-0 flex-1 sm:w-[160px] sm:flex-none" aria-label="Tapis status">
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
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-body-regular text-text-secondary">
            <RiLoader4Line className="size-5 animate-spin" aria-hidden />
            Memuatkan...
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-body-regular text-text-secondary">
            {items.length === 0 ? "Tiada kontrak lagi" : "Tiada kontrak sepadan dengan carian atau status"}
          </p>
        ) : (
          <>
            {/* Desktop only: with the sidebar, the table needs ~1000px */}
            <div className="hidden overflow-hidden rounded-2xl border border-border-table xl:block">
              {/* No inner vertical scroll: a nested scroll area traps touch scrolling on iPad; the page scrolls */}
              <div className="relative overflow-x-auto">
                <table className="bui-table">
                  <thead className="sticky top-0 z-10">
                    <tr>
                      <th>
                        No Kontrak
                        <span className="block text-caption-1-regular">Kawasan · No PO</span>
                      </th>
                      <th className="min-w-[200px]">
                        Kerja
                        <span className="block text-caption-1-regular">Jenis Kerja</span>
                      </th>
                      <th>Kategori</th>
                      <th>Nama Kontraktor</th>
                      <th className="text-end!">Nilai</th>
                      <th>
                        Tempoh
                        <span className="block text-caption-1-regular">Tahun</span>
                      </th>
                      {canEdit && (
                        <th className="w-[56px]">
                          <span className="sr-only">Tindakan</span>
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="motion-stagger">
                    {filtered.map((item) => (
                      <tr key={item.id} className={cx("hover:bg-background-secondary-default", item.status !== "AKTIF" && "text-text-secondary")}>
                        <td>
                          <span className="flex flex-wrap items-center gap-1.5">
                            {item.noKontrak ? (
                              <span className="text-body-semibold">{item.noKontrak}</span>
                            ) : (
                              <span className="text-body-regular text-text-tertiary">{item.status === "MOHON PR" ? "Belum ada No Kontrak" : "Tanpa No Kontrak"}</span>
                            )}
                            <StatusChip status={item.status} />
                          </span>
                          <span className="block text-caption-1-regular text-text-tertiary">
                            {item.kawasan}
                            {item.noPr && <> · PR {item.noPr}</>}
                            {item.noPo && <> · PO {item.noPo}</>}
                          </span>
                          {perluUpdatePo(item) && <PerluUpdatePo className="mt-0.5" />}
                        </td>
                        <td className="max-w-[320px]">
                          {item.kerja ? (
                            <span className="line-clamp-2" title={item.kerja}>
                              {item.kerja}
                            </span>
                          ) : (
                            <span className="text-text-tertiary">-</span>
                          )}
                          {item.jenisKerja && <span className="block text-caption-1-regular text-text-tertiary">{item.jenisKerja}</span>}
                        </td>
                        <td>
                          {item.kategori ? (
                            <Chip variant="caption" color={bayaranKategoriChip(item.kategori)}>
                              {item.kategori}
                            </Chip>
                          ) : (
                            <span className="text-text-tertiary">-</span>
                          )}
                        </td>
                        <td>{item.namaKontraktor || <span className="text-text-tertiary">-</span>}</td>
                        <td className="whitespace-nowrap text-end text-body-semibold tabular-nums">
                          {item.nilaiKontrak === null ? <span className="font-normal text-text-tertiary">-</span> : `RM ${formatNilai(item.nilaiKontrak)}`}
                          {item.wcpDikecualikan ? (
                            <span className="block text-caption-1-regular font-normal text-text-tertiary">WCP dikecualikan</span>
                          ) : item.wcp !== null && (
                            <span className="block text-caption-1-regular font-normal text-text-tertiary">WCP RM {formatNilai(item.wcp)}</span>
                          )}
                          {item.vo !== null && (
                            <span className="block text-caption-1-regular font-normal text-text-tertiary">VO RM {formatNilai(item.vo)}</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-text-secondary">
                          <Tempoh item={item} />
                          {item.tahunKontrak && (
                            <span className="block text-caption-1-regular text-text-tertiary">Tahun {item.tahunKontrak}</span>
                          )}
                        </td>
                        {canEdit && (
                          <td className="text-end">
                            <RowActions
                              actions={[
                                { label: "Edit", icon: RiEditLine, onSelect: () => openEdit(item) },
                                { label: "Download SSK", icon: RiFileDownloadLine, onSelect: () => downloadSsk(item) },
                                { label: "Padam", icon: RiDeleteBinLine, onSelect: () => setDeleting(item), danger: true },
                              ]}
                            />
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Phones and iPads */}
            <ul className="motion-stagger grid grid-cols-1 gap-2 md:grid-cols-2 xl:hidden">
              {filtered.map((item) => (
                <li key={item.id} className="flex items-start gap-2 rounded-2xl border border-border-button-default p-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.noKontrak ? (
                        <span className="min-w-0 text-body-semibold text-text-primary [overflow-wrap:anywhere]">{item.noKontrak}</span>
                      ) : (
                        <span className="text-body-regular text-text-tertiary">{item.status === "MOHON PR" ? "Belum ada No Kontrak" : "Tanpa No Kontrak"}</span>
                      )}
                      {item.kategori && (
                        <Chip variant="caption" color={bayaranKategoriChip(item.kategori)}>
                          {item.kategori}
                        </Chip>
                      )}
                      <StatusChip status={item.status} />
                    </div>
                    {/* The amount drops under the name when both do not fit */}
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <span className="min-w-0 flex-1 basis-40 line-clamp-2 text-body-medium text-text-primary [overflow-wrap:anywhere]">
                        {item.namaKontraktor || "-"}
                      </span>
                      {item.nilaiKontrak !== null && (
                        <span className="shrink-0 text-body-semibold text-text-primary tabular-nums">RM {formatNilai(item.nilaiKontrak)}</span>
                      )}
                    </div>
                    {perluUpdatePo(item) && <PerluUpdatePo />}
                    {item.kerja && <span className="line-clamp-2 text-body-regular text-text-secondary">{item.kerja}</span>}
                    <span className="truncate text-caption-1-regular text-text-tertiary">
                      {[item.kawasan, item.noPr && `PR ${item.noPr}`, item.noPo && `PO ${item.noPo}`, item.jenisKerja, item.wcpDikecualikan ? "WCP dikecualikan" : item.wcp !== null && `WCP RM ${formatNilai(item.wcp)}`, item.vo !== null && `VO RM ${formatNilai(item.vo)}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    {(item.tarikhMula || item.tarikhAkhir) && (
                      <span className="text-caption-1-regular text-text-secondary">
                        <Tempoh item={item} />
                        {item.tahunKontrak && <span className="text-text-tertiary"> · Tahun {item.tahunKontrak}</span>}
                      </span>
                    )}
                  </div>
                  {canEdit && (
                    <RowActions
                      className="-me-1.5 size-7"
                      actions={[
                        { label: "Edit", icon: RiEditLine, onSelect: () => openEdit(item) },
                                { label: "Download SSK", icon: RiFileDownloadLine, onSelect: () => downloadSsk(item) },
                        { label: "Padam", icon: RiDeleteBinLine, onSelect: () => setDeleting(item), danger: true },
                      ]}
                    />
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>

      <CardFooter>
        <p className="text-body-regular text-text-secondary">
          {filtered.length === items.length ? `Jumlah: ${items.length} kontrak` : `Dipaparkan ${filtered.length} daripada ${items.length} kontrak`}
        </p>
      </CardFooter>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        {/* Fixed size on desktop (the body scrolls), a full-width sheet on phones.
            From md: a 2 x 2 grid, Maklumat Projek | Nilai & Tempoh, then Kerja & Kontraktor | Lagi */}
        <DialogContent
          className={cx(
            dialogFrameClass,
            "max-h-[92dvh] sm:h-[min(680px,90dvh)] sm:w-[680px] sm:max-w-[calc(100vw-2rem)] md:h-[min(720px,90dvh)] md:w-[960px]",
          )}
        >
          <DialogHeader className={dialogHeaderClass}>
            <DialogTitle className="pr-8 text-headline-semibold text-text-primary">{editing ? "Edit Kontrak" : "Tambah Kontrak"}</DialogTitle>
            <DialogDescription className="text-caption-1-regular text-text-secondary">
              {editing
                ? "Nama kontraktor yang baru akan disalin ke rekod bayaran kawasan ini dengan No Kontrak ini."
                : "Kontrak baru akan muncul dalam pilihan No Kontrak di borang Bayaran."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
            <div className={cx(dialogBodyClass, "gap-4 md:grid md:grid-cols-2 md:items-start")}>
              {/* Left column: Maklumat Projek, then the PR or PO box under it */}
              <div className="flex flex-col gap-4">
              <FormSection title="Maklumat Projek">
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Kawasan" htmlFor="kontrak-kawasan" required>
                    <div className="flex gap-2">
                      <Select
                        value={form.kawasan}
                        // Radix reports "" for a value not in the list yet; never clear the kawasan for that
                        onValueChange={(value) => value && setForm((prev) => ({ ...prev, kawasan: value }))}
                      >
                        <SelectTrigger id="kontrak-kawasan" className="min-w-0 flex-1">
                          <SelectValue placeholder={kawasanOptions.length ? "Pilih kawasan" : "Tiada kawasan"} />
                        </SelectTrigger>
                        <SelectContent>
                          {kawasanOptions.map((value) => (
                            <SelectItem key={value} value={value}>
                              {value}
                              {!kawasanNames.includes(value) && <span className="text-text-tertiary"> · tiada dalam senarai Kawasan</span>}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-9 shrink-0"
                        onClick={() => setKawasanFormOpen(true)}
                        title="Tambah kawasan"
                        aria-label="Tambah kawasan"
                      >
                        <RiAddLine className="size-4" />
                      </Button>
                    </div>
                  </FormField>
                  <FormField
                    label={
                      <span className="inline-flex items-center gap-1">
                        Status
                        {/* The note sits in a "!" tip instead of under the field */}
                        {form.status !== "AKTIF" && (
                          <IconTip
                            label={
                              aktifLocked
                                ? "AKTIF selepas No PO diisi (atau tick HOLD PO). Tidak dipaparkan di Tambah Rekod Bayaran."
                                : "Tidak dipaparkan di Tambah Rekod Bayaran; rekod sedia ada tidak berubah."
                            }
                          >
                            <button
                              type="button"
                              aria-label="Maklumat status"
                              // inside the label: do not open the Status list
                              onClick={(e) => e.preventDefault()}
                              className="inline-flex rounded-full text-foreground-icon-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                            >
                              <RiErrorWarningLine className="size-4" aria-hidden />
                            </button>
                          </IconTip>
                        )}
                      </span>
                    }
                    htmlFor="kontrak-status"
                  >
                    <Select value={form.status} onValueChange={(value) => value && setForm((prev) => ({ ...prev, status: value as KontrakStatus }))}>
                      <SelectTrigger id="kontrak-status">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {kontrakStatusFor(form.kategori).map((value) => (
                          <SelectItem key={value} value={value} disabled={value === "AKTIF" && aktifLocked}>
                            {value}
                            {value === "AKTIF" && aktifLocked && <span className="text-text-tertiary"> · perlu No PO</span>}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField label="Kategori" htmlFor="kontrak-kategori">
                    <Select
                      value={form.kategori || NONE}
                      onValueChange={(value) =>
                        value &&
                        setForm((prev) => {
                          const kategori = value === NONE ? "" : value
                          // PIECERATE has no No Kontrak; SEBUTHARGA takes SEBUTHARGA KAWASAN / NEGERI only (KAWASAN by default)
                          const jenisKerja =
                            isSebutharga(kategori) && !jenisKerjaFor(kategori).includes(prev.jenisKerja)
                              ? JENIS_KERJA_SEBUTHARGA[0]
                              : prev.jenisKerja
                          // PIECERATE has no PR / PO steps: MOHON PR / KELUAR PO become AKTIF
                          const piece = isPiecerate(kategori)
                          const status = piece && !kontrakStatusFor(kategori).includes(prev.status) ? "AKTIF" : prev.status
                          return { ...prev, kategori, jenisKerja, status, holdPo: piece ? false : prev.holdPo, noKontrak: piece ? "" : prev.noKontrak }
                        })
                      }
                    >
                      <SelectTrigger id="kontrak-kategori">
                        <SelectValue placeholder="Pilih kategori" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>Tiada</SelectItem>
                        {kategoriOptions.map((value) => (
                          <SelectItem key={value} value={value}>
                            {value}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField label="Jenis Kerja" htmlFor="kontrak-jenis">
                    <Select
                      value={form.jenisKerja || NONE}
                      onValueChange={(value) => value && setForm((prev) => ({ ...prev, jenisKerja: value === NONE ? "" : value }))}
                    >
                      <SelectTrigger id="kontrak-jenis">
                        <SelectValue placeholder="Pilih jenis kerja" />
                      </SelectTrigger>
                      <SelectContent>
                        {!isSebutharga(form.kategori) && <SelectItem value={NONE}>Tiada</SelectItem>}
                        {jenisKerjaFor(form.kategori).map((value) => (
                          <SelectItem key={value} value={value}>
                            {value}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>
                  {mohonPr ? null : piecerate ? (
                    <FormField label="No Kontrak" htmlFor="kontrak-no">
                      <p id="kontrak-no" className="flex h-10 items-center text-body-regular text-text-tertiary">
                        Tidak perlu bagi PIECERATE
                      </p>
                    </FormField>
                  ) : (
                  <FormField label="No Kontrak" htmlFor="kontrak-no" required>
                    <Input
                      id="kontrak-no"
                      value={form.noKontrak}
                      onChange={setField("noKontrak")}
                      required
                      aria-invalid={!!duplicateNo}
                      aria-describedby={duplicateNo ? "kontrak-no-dup" : undefined}
                      className={cx(duplicateNo && "ring-2 ring-border-error-default")}
                    />
                    {duplicateNo && (
                      <p id="kontrak-no-dup" role="alert" className="text-caption-2-regular text-text-destructive">
                        Sudah wujud bagi {duplicateNo.kawasan}: {duplicateNo.noKontrak}
                      </p>
                    )}
                  </FormField>
                  )}
                </div>
              </FormSection>

              {/* PR while MOHON PR, PO while KELUAR PO; hidden (values kept) at the other statuses */}
              {mohonPr && (
                <FormSection title="Purchase Requisition (PR)">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField label="No Purchase Requisition (PR)" htmlFor="kontrak-pr" required>
                      <Input
                        id="kontrak-pr"
                        value={form.noPr}
                        onChange={setField("noPr")}
                        required
                        autoComplete="off"
                        aria-invalid={!!prClash}
                        className={cx(prClash && "ring-2 ring-border-error-default")}
                      />
                      {prClash && (
                        <p role="alert" className="text-caption-2-regular text-text-destructive">
                          {prClash}
                        </p>
                      )}
                    </FormField>
                    <FormField label="Tarikh Mohon PR" htmlFor="kontrak-tarikh-pr" required>
                      <Input id="kontrak-tarikh-pr" type="date" value={form.tarikhMohonPr} onChange={setField("tarikhMohonPr")} required />
                    </FormField>
                  </div>
                </FormSection>
              )}
              {showPo && (
                <FormSection title="Purchase Order (PO)">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField label="No Purchase Order (PO)" htmlFor="kontrak-po" required={poWajib}>
                      <Input
                        id="kontrak-po"
                        value={form.noPo}
                        onChange={setField("noPo")}
                        required={poWajib}
                        autoComplete="off"
                        aria-invalid={!!poClash}
                        className={cx(poClash && "ring-2 ring-border-error-default")}
                      />
                      {poClash && (
                        <p role="alert" className="text-caption-2-regular text-text-destructive">
                          {poClash}
                        </p>
                      )}
                    </FormField>
                    <FormField label="Tarikh Terima PO" htmlFor="kontrak-tarikh-po" required={poWajib}>
                      <Input id="kontrak-tarikh-po" type="date" value={form.tarikhTerimaPo} onChange={setField("tarikhTerimaPo")} required={poWajib} />
                    </FormField>
                  </div>
                  {/* HOLD PO: the kontrak may go AKTIF before its No PO; unticked once a No PO is saved */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Checkbox
                      id="kontrak-hold-po"
                      isSelected={form.holdPo}
                      isDisabled={!!form.noPo.trim()}
                      onChange={(checked) => setForm((prev) => ({ ...prev, holdPo: checked }))}
                    >
                      <span className="whitespace-nowrap">HOLD PO</span>
                    </Checkbox>
                    {perluUpdatePo(form) ? (
                      <PerluUpdatePo />
                    ) : (
                      !form.noPo.trim() && <span className="text-caption-1-regular text-text-tertiary">Tick jika PO tertangguh; Status AKTIF boleh dipilih.</span>
                    )}
                  </div>
                </FormSection>
              )}
            </div>

              {/* PIECERATE has no nilai / tempoh kontrak: the card is hidden (values kept) */}
              {!piecerate && (
              <FormSection title="Nilai & Tempoh">
                <div className="grid grid-cols-2 gap-3">
                  <FormField label="Nilai Kontrak" htmlFor="kontrak-nilai" className="col-span-2 sm:col-span-1">
                    <RmInput id="kontrak-nilai" value={form.nilaiKontrak} onChange={(value) => setForm((prev) => ({ ...prev, nilaiKontrak: value }))} />
                  </FormField>
                  <FormField label="Wang Cagaran Prestasi (WCP)" htmlFor="kontrak-wcp" className="col-span-2 sm:col-span-1">
                    <RmInput
                      id="kontrak-wcp"
                      value={form.wcpDikecualikan ? "" : form.wcp}
                      disabled={form.wcpDikecualikan}
                      onChange={(value) => setForm((prev) => ({ ...prev, wcp: value }))}
                    />
                    <Checkbox
                      id="kontrak-wcp-dikecualikan"
                      className="mt-1.5"
                      isSelected={form.wcpDikecualikan}
                      // Ticked: the WCP amount is cleared and locked
                      onChange={(checked) => setForm((prev) => ({ ...prev, wcpDikecualikan: checked, wcp: checked ? "" : prev.wcp }))}
                    >
                      <span className="whitespace-nowrap">DIKECUALIKAN</span>
                    </Checkbox>
                  </FormField>
                  <FormField label="Tarikh Mula" htmlFor="kontrak-mula">
                    <Input id="kontrak-mula" type="date" value={form.tarikhMula} onChange={setField("tarikhMula")} />
                  </FormField>
                  <FormField label="Tarikh Akhir" htmlFor="kontrak-akhir">
                    <Input
                      id="kontrak-akhir"
                      type="date"
                      min={form.tarikhMula || undefined}
                      value={form.tarikhAkhir}
                      onChange={setField("tarikhAkhir")}
                    />
                  </FormField>
                  <FormField label="Tahun Kontrak" htmlFor="kontrak-tahun" hint="Daripada Tarikh Mula">
                    <Input id="kontrak-tahun" value={tahunFromTarikh(form.tarikhMula) ?? ""} placeholder="Auto" readOnly tabIndex={-1} />
                  </FormField>
                </div>
              </FormSection>
              )}

              <FormSection title="Kerja & Kontraktor">
                <FormField label="Kerja" htmlFor="kontrak-kerja">
                  <Textarea
                    id="kontrak-kerja"
                    rows={2}
                    value={form.kerja}
                    onChange={setField("kerja")}
                    placeholder="Contoh: Kerja Mengangkut BTS Di Ladang …"
                    className="min-h-[60px]"
                  />
                </FormField>
                <FormField
                  label="Nama Kontraktor"
                  htmlFor="kontrak-nama"
                  required={piecerate}
                  hint={
                    <span className="inline-flex flex-wrap items-center gap-x-1">
                      Tiada dalam senarai?
                      <button
                        type="button"
                        onClick={() => setKontraktorFormOpen(true)}
                        className="inline-flex cursor-pointer items-center gap-0.5 rounded-sm font-medium text-accent-600 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring dark:text-accent-400"
                      >
                        <RiAddLine className="size-3.5" aria-hidden />
                        Tambah kontraktor baru
                      </button>
                    </span>
                  }
                >
                  <Popover
                    open={namaSearchOpen}
                    onOpenChange={(open) => {
                      setNamaSearchOpen(open)
                      if (open) setNamaSearch("")
                    }}
                  >
                    <PopoverTrigger asChild>
                      <button
                        id="kontrak-nama"
                        type="button"
                        role="combobox"
                        aria-expanded={namaSearchOpen}
                        className={cx(
                          "flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-2lg bg-background-tertiary-default px-2.5 text-left text-body-regular ring-2 ring-inset ring-transparent outline-none transition-[box-shadow] hover:ring-border-button-hover focus-visible:ring-border-button-active",
                          form.namaKontraktor ? "text-text-primary" : "text-text-tertiary",
                        )}
                      >
                        <span className="truncate">{form.namaKontraktor || "Pilih kontraktor"}</span>
                        <RiArrowUpDownLine className="size-4 shrink-0 text-foreground-icon-tertiary" aria-hidden />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[260px] p-0" align="start">
                      <Command>
                        <CommandInput placeholder="Cari nama kontraktor..." value={namaSearch} onValueChange={setNamaSearch} />
                        <CommandList>
                          <CommandEmpty>Tiada kontraktor sepadan.</CommandEmpty>
                          <CommandGroup className="max-h-[240px] overflow-y-auto">
                            <CommandItem
                              value="__tiada__"
                              keywords={["tiada"]}
                              onSelect={() => {
                                setForm((prev) => ({ ...prev, namaKontraktor: "" }))
                                setNamaSearchOpen(false)
                              }}
                            >
                              <RiCheckLine className={cx("size-4 shrink-0", !form.namaKontraktor ? "opacity-100" : "opacity-0")} aria-hidden />
                              <span className="text-text-secondary">Tiada</span>
                            </CommandItem>
                            {namaOptions.map((nama) => (
                              <CommandItem
                                key={nama}
                                value={nama}
                                onSelect={() => {
                                  setForm((prev) => ({ ...prev, namaKontraktor: nama }))
                                  setNamaSearchOpen(false)
                                }}
                              >
                                <RiCheckLine
                                  className={cx("size-4 shrink-0", form.namaKontraktor === nama ? "opacity-100" : "opacity-0")}
                                  aria-hidden
                                />
                                {nama}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  {duplicatePiecerate && (
                    <p role="alert" className="text-caption-2-regular text-text-destructive">
                      Kontrak PIECERATE kontraktor ini sudah wujud bagi {duplicatePiecerate.kawasan}
                    </p>
                  )}
                </FormField>
              </FormSection>

              {/* Lagi: collapsed by default; Sambung Masa (EOT) rows, + adds the next one */}
              <section className="flex flex-col rounded-2xl border border-border-table">
                <button
                  type="button"
                  onClick={() => setLagiOpen((open) => !open)}
                  aria-expanded={lagiOpen}
                  aria-controls="kontrak-lagi"
                  className="flex cursor-pointer items-center justify-between gap-2 rounded-2xl p-3 text-start outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring sm:p-4"
                >
                  <span className="flex items-baseline gap-2">
                    <span className="text-body-semibold text-text-primary">Lagi</span>
                    {!lagiOpen && (eotCount > 0 || form.vo) && (
                      <span className="text-caption-1-regular text-text-secondary">
                        {[eotCount > 0 && `${eotCount} sambung masa`, form.vo && "VO"].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </span>
                  <RiArrowDownSLine
                    className={cx("size-5 text-foreground-icon-secondary transition-transform duration-200", lagiOpen && "rotate-180")}
                    aria-hidden
                  />
                </button>
                {lagiOpen && (
                  <div id="kontrak-lagi" className="flex flex-col gap-3 px-3 pb-3 sm:px-4 sm:pb-4">
                    {form.eot.map((row, i) => (
                      <div key={i} className="grid grid-cols-[1fr_5.5rem_auto] items-end gap-2">
                        <FormField label="Sambung Masa (EOT)" htmlFor={`kontrak-eot-${i}`}>
                          <Input
                            id={`kontrak-eot-${i}`}
                            type="date"
                            min={form.tarikhAkhir || undefined}
                            value={row.tarikh}
                            onChange={(e) => setEot((rows) => rows.map((r, j) => (j === i ? { ...r, tarikh: e.target.value } : r)))}
                          />
                        </FormField>
                        <FormField label="Kali ke" htmlFor={`kontrak-eot-kali-${i}`}>
                          <Input
                            id={`kontrak-eot-kali-${i}`}
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={99}
                            value={row.kali}
                            onChange={(e) => setEot((rows) => rows.map((r, j) => (j === i ? { ...r, kali: e.target.value } : r)))}
                            className="tabular-nums"
                          />
                        </FormField>
                        <button
                          type="button"
                          aria-label={`Buang sambung masa kali ke-${row.kali || i + 1}`}
                          disabled={form.eot.length === 1 && !row.tarikh}
                          onClick={() =>
                            setEot((rows) => (rows.length === 1 ? [{ kali: "1", tarikh: "" }] : rows.filter((_, j) => j !== i)))
                          }
                          className="mb-0.5 flex size-9 cursor-pointer items-center justify-center rounded-lg text-foreground-icon-secondary outline-none hover:bg-background-secondary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring disabled:cursor-default disabled:opacity-40"
                        >
                          <RiCloseLine className="size-4" aria-hidden />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setEot((rows) => [
                          ...rows,
                          { kali: String(Math.max(0, ...rows.map((r) => Number(r.kali) || 0)) + 1), tarikh: "" },
                        ])
                      }
                      className="inline-flex cursor-pointer items-center gap-1 self-start rounded-md text-caption-1-medium text-accent-600 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring dark:text-accent-400"
                    >
                      <RiAddLine className="size-4" aria-hidden />
                      Tambah sambung masa
                    </button>

                    {/* Arahan Perubahan (VO), under Sambung Masa */}
                    <div className="flex flex-col gap-3 border-t border-border-table pt-3">
                      <h4 className="text-caption-1-semibold text-text-primary">Arahan Perubahan (VO)</h4>
                      <FormField label="Nilai (RM)" htmlFor="kontrak-vo">
                        <RmInput id="kontrak-vo" value={form.vo} onChange={(value) => setForm((prev) => ({ ...prev, vo: value }))} />
                      </FormField>
                    </div>
                  </div>
                )}
              </section>
            </div>
            <footer className={dialogFooterClass}>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={saving} className="flex-1 sm:flex-none">
                Batal
              </Button>
              <Button type="submit" disabled={saving} className="flex-1 sm:flex-none">
                {saving && <RiLoader4Line className="animate-spin" />}
                {saving ? "Menyimpan..." : "Simpan"}
              </Button>
            </footer>
          </form>
        </DialogContent>
      </Dialog>

      {/* Outside the kontrak <form>, so saving a kawasan never submits the kontrak */}
      <KawasanFormDialog
        open={kawasanFormOpen}
        onOpenChange={setKawasanFormOpen}
        onSaved={(kawasan) => {
          setKawasanNames((prev) =>
            prev.includes(kawasan.namaKawasan) ? prev : [...prev, kawasan.namaKawasan].sort((a, b) => a.localeCompare(b)),
          )
          // The new kawasan is picked for this kontrak
          setForm((prev) => ({ ...prev, kawasan: kawasan.namaKawasan }))
        }}
      />

      {/* Outside the kontrak <form>, so saving a contractor never submits the kontrak */}
      <KontraktorFormDialog
        open={kontraktorFormOpen}
        onOpenChange={setKontraktorFormOpen}
        onSaved={(kontraktor) => {
          setKontraktorNames((prev) =>
            prev.includes(kontraktor.namaKontraktor) ? prev : [...prev, kontraktor.namaKontraktor].sort((a, b) => a.localeCompare(b)),
          )
          // The new contractor is picked for this kontrak
          setForm((prev) => ({ ...prev, namaKontraktor: kontraktor.namaKontraktor }))
        }}
      />

      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Padam kontrak {deleting?.noKontrak || deleting?.namaKontraktor}?</AlertDialogTitle>
            <AlertDialogDescription>
              Kontrak ini tidak lagi muncul dalam borang Bayaran. Rekod bayaran sedia ada kekal dengan nama kontraktor yang
              sudah disimpan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-button-danger">
              Padam
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
