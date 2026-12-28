import type { Kontrak } from "@/types/kontrak"

/** Kontraktor details looked up by name (case-insensitive) for the Excel columns. */
export type KontraktorExcelInfo = { noVendor: string; kategoriKontrak: string }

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
export function kontrakExcelRows(items: Kontrak[], kontraktor: Map<string, KontraktorExcelInfo>): (string | number | null)[][] {
  return items.map((k, i) => {
    const info = kontraktor.get(k.namaKontraktor.trim().toUpperCase())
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

/** Nilai Kontrak, WCP, VO */
const RM_COLUMNS = new Set([10, 11, 12])

const WIDTHS = [6, 18, 20, 13, 15, 22, 50, 32, 18, 14, 16, 14, 12, 12, 12, 8, 26, 16, 14, 16, 14]

/** Builds the .xlsx in the browser (write-excel-file loaded on demand) and downloads it. */
export async function downloadKontrakExcel(
  items: Kontrak[],
  kontraktor: Map<string, KontraktorExcelInfo>,
  fileName: string,
  sheet = "Kontrak",
) {
  const { default: writeXlsxFile } = await import("write-excel-file/browser")
  const header = KONTRAK_EXCEL_HEADERS.map((value) => ({ value, fontWeight: "bold" as const, backgroundColor: "#E8EEF7", wrap: true }))
  const body = kontrakExcelRows(items, kontraktor).map((row) =>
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
