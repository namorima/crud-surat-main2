import type { Kontrak } from "@/types/kontrak"
import type { Bayaran } from "@/types/bayaran"
import { isCancelled, parseAmount } from "@/lib/dashboard-stats"

/** Kontraktor details looked up by name (case-insensitive) for the Excel columns. */
export type KontraktorExcelInfo = { noVendor: string; kategoriKontrak: string }

/** Bayaran of a kontrak (not BATAL) summed for the Excel: total value and the count per Status Bayaran. */
export type KontrakBayaranRingkas = { nilai: number; status: Map<string, number> }

const key = (...parts: (string | null | undefined)[]) => parts.map((p) => (p || "").trim().toUpperCase()).join("|")

/**
 * Groups bayaran by kontrak: kawasan (Daripada) + No Kontrak; a PIECERATE kontrak (no No Kontrak)
 * by kawasan + Nama Kontraktor of its PIECERATE bayaran.
 */
export function bayaranByKontrak(bayaran: Bayaran[]): Map<string, KontrakBayaranRingkas> {
  const map = new Map<string, KontrakBayaranRingkas>()
  for (const b of bayaran) {
    if (isCancelled(b)) continue
    const no = (b.noKontrak || "").trim()
    const piecerate = !no && ((b.jenisBayaran || "").toUpperCase() === "PIECERATE" || (b.kategori || "").toUpperCase() === "PIECERATE")
    if (!no && !piecerate) continue
    const k = no ? key(b.daripada, no) : key(b.daripada, "", b.namaKontraktor)
    const row = map.get(k) || { nilai: 0, status: new Map<string, number>() }
    row.nilai += parseAmount(b.nilaiBayaran)
    const status = (b.statusBayaran || "").trim().toUpperCase() || "TIADA STATUS"
    row.status.set(status, (row.status.get(status) || 0) + 1)
    map.set(k, row)
  }
  return map
}

const bayaranOf = (k: Kontrak, bayaran: Map<string, KontrakBayaranRingkas> | null) =>
  bayaran?.get(k.noKontrak ? key(k.kawasan, k.noKontrak) : key(k.kawasan, "", k.namaKontraktor))

const ddmmyyyy = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "")

export const KONTRAK_EXCEL_HEADERS = [
  "Bil",
  "Kawasan",
  "No Kontrak",
  "Status",
  "Kategori",
  "Jenis Kerja",
  "Kerja",
  "Nama Kontraktor",
  "Kategori Kontraktor",
  "No Vendor",
  "Nilai Kontrak (RM)",
  "WCP (RM)",
  "VO (RM)",
  "Nilai Bayaran (RM)",
  "Status Bayaran",
  "Tarikh Mula",
  "Tarikh Akhir",
  "Tahun",
  "Sambung Masa (EOT)",
  "No PR",
  "Tarikh Mohon PR",
  "No PO",
  "Tarikh Terima PO",
] as const

/** One row per kontrak, in the order given: text, numbers (RM) and DD/MM/YYYY dates. */
export function kontrakExcelRows(
  items: Kontrak[],
  kontraktor: Map<string, KontraktorExcelInfo>,
  /** null when the bayaran could not be read: both columns stay blank */
  bayaran: Map<string, KontrakBayaranRingkas> | null = null,
): (string | number | null)[][] {
  return items.map((k, i) => {
    const info = kontraktor.get(k.namaKontraktor.trim().toUpperCase())
    const b = bayaranOf(k, bayaran)
    return [
      i + 1,
      k.kawasan,
      k.noKontrak,
      k.status,
      k.kategori,
      k.jenisKerja,
      k.kerja,
      k.namaKontraktor,
      info?.kategoriKontrak || "",
      info?.noVendor || "",
      k.nilaiKontrak,
      k.wcpDikecualikan ? "DIKECUALIKAN" : k.wcp,
      k.vo,
      bayaran ? (b?.nilai ?? 0) : null,
      bayaran ? (b ? [...b.status].map(([status, n]) => `${status} (${n})`).join("; ") : "BELUM ADA PERMOHONAN") : null,
      ddmmyyyy(k.tarikhMula),
      ddmmyyyy(k.tarikhAkhir),
      k.tahunKontrak,
      k.eot.map((e) => `Kali ${e.kali}: ${ddmmyyyy(e.tarikh)}`).join("; "),
      k.noPr,
      ddmmyyyy(k.tarikhMohonPr),
      k.noPo,
      ddmmyyyy(k.tarikhTerimaPo),
    ]
  })
}

/** Nilai Kontrak, WCP, VO, Nilai Bayaran */
const RM_COLUMNS = new Set(KONTRAK_EXCEL_HEADERS.flatMap((h, i) => (h.endsWith("(RM)") ? [i] : [])))

const WIDTHS = [6, 18, 20, 13, 15, 22, 50, 32, 18, 14, 16, 14, 12, 16, 30, 12, 12, 8, 26, 16, 14, 16, 14]

/** Builds the .xlsx in the browser (write-excel-file loaded on demand) and downloads it. */
export async function downloadKontrakExcel(
  items: Kontrak[],
  kontraktor: Map<string, KontraktorExcelInfo>,
  fileName: string,
  bayaran: Map<string, KontrakBayaranRingkas> | null = null,
  sheet = "Kontrak",
) {
  const { default: writeXlsxFile } = await import("write-excel-file/browser")
  const header = KONTRAK_EXCEL_HEADERS.map((value) => ({ value, fontWeight: "bold" as const, backgroundColor: "#E8EEF7", wrap: true }))
  const body = kontrakExcelRows(items, kontraktor, bayaran).map((row) =>
    row.map((value, col) =>
      typeof value === "number"
        ? { value, type: Number, format: RM_COLUMNS.has(col) ? "#,##0.00" : "0" }
        : value === null || value === ""
          ? null
          : { value: String(value), type: String, wrap: true },
    ),
  )
  await writeXlsxFile([header, ...body] as any, {
    sheet: sheet.slice(0, 31),
    columns: WIDTHS.map((width) => ({ width })),
    stickyRowsCount: 1,
  }).toFile(fileName)
}
