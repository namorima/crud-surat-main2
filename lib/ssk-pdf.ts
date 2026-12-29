import type { Kontrak } from "@/types/kontrak"

/**
 * Borang Senarai Semak Kontrak (SSK), A4 portrait, laid out like the FELCRA
 * form: the kontrak's kerja, kawasan, contractor, No Kontrak / Vendor No,
 * PR and PO filled in; the other sections are left for each unit to fill.
 */
export type SskData = Pick<Kontrak, "kerja" | "kawasan" | "namaKontraktor" | "noKontrak" | "noPr" | "tarikhMohonPr" | "noPo" | "tarikhTerimaPo" | "nilaiKontrak"> & {
  noVendor?: string
  /** No MIGO (GR) of a Rekod Bayaran, filled into section 7 (from Rekod Bayaran only) */
  noMigo?: string
  /** Rekod Bayaran only: the row under KONTRAKTOR becomes NILAI BAYARAN with this amount */
  nilaiBayaran?: number | null
}

/** YYYY-MM-DD → DD/MM/YYYY ("" stays ""). */
const ddmmyyyy = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "")
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ""
}

/** RM 45,000.00; "" when the kontrak has no Nilai Kontrak. */
export const sskNilai = (nilai: number | null | undefined) =>
  nilai === null || nilai === undefined || !Number.isFinite(nilai)
    ? ""
    : `RM ${nilai.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** "Field : value" rows of the box; dots = a dotted line when there is no value. */
type Row = { label: string; value?: string; dots?: boolean; bold?: boolean }
type Section = { title: string; rows: Row[] }

export function sskSections(data: SskData): Section[] {
  const filled = (value: string): Row["value"] => value.trim() || undefined
  return [
    {
      title: "1. UNTUK DI ISI OLEH PEMOHON",
      rows: [
        { label: "KONTRAK NO.", value: filled(data.noKontrak), bold: true },
        { label: "VENDOR NO.", value: filled(data.noVendor || "") },
      ],
    },
    {
      title: "2. UNTUK DI ISI OLEH PEMOHON",
      rows: [
        { label: "PR NO.", value: filled(data.noPr), dots: true },
        { label: "DATE", value: filled(ddmmyyyy(data.tarikhMohonPr)), dots: true },
      ],
    },
    {
      title: "3. UNTUK DI ISI OLEH UNIT PEROLEHAN",
      rows: [
        { label: "PO NO.", value: filled(data.noPo), dots: true },
        { label: "DATE", value: filled(ddmmyyyy(data.tarikhTerimaPo)), dots: true },
      ],
    },
    { title: "4. UNTUK DI ISI OLEH UNIT KEWANGAN", rows: [{ label: "RELEASE DATE", dots: true }] },
    { title: "5. UNTUK DI ISI OLEH UNIT PEROLEHAN", rows: [{ label: "RELEASE DATE", dots: true }] },
    {
      title: "6. UNTUK DI ISI OLEH PENTADBIRAN",
      rows: [
        { label: "FOR SIGNATORY", dots: true },
        { label: "DATE", dots: true },
      ],
    },
    { title: "7. UNTUK DI ISI OLEH PEMOHON", rows: [{ label: "MIGO NO./GR", value: filled(data.noMigo || "") }, { label: "DATE" }] },
    {
      title: "8. UNTUK DI ISI OLEH UNIT KEWANGAN",
      rows: [{ label: "INV/MIRO PEROLEHAN DOC NO.", dots: true }, { label: "TANDATANGAN" }, { label: "NAMA" }, { label: "DATE", dots: true }],
    },
    {
      title: "9. UNTUK DI ISI OLEH KEWANGAN",
      rows: [
        { label: "CLEARING DOC NO.", dots: true },
        { label: "DATE", dots: true },
      ],
    },
    {
      title: "10. UNTUK DI ISI OLEH UNIT KEWANGAN",
      rows: [
        { label: "BAUCER NO.", dots: true },
        { label: "DATE", dots: true },
      ],
    },
  ]
}

export function sskNamaFail(data: SskData) {
  const id = (data.noKontrak || data.noPr || data.kawasan || "kontrak").replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "")
  return `SSK-${id || "kontrak"}.pdf`
}

/** Builds the SSK and downloads it. */
export async function downloadSskPdf(data: SskData) {
  const { jsPDF } = await import("jspdf")
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })
  const ink = () => doc.setTextColor(0, 0, 0)
  ink()
  doc.setDrawColor(0, 0, 0)

  // Heading
  doc.setFont("helvetica", "bold").setFontSize(9)
  doc.text("SENARAI SEMAK KONTRAK (SSK)", 105, 25, { align: "center" })
  doc.setLineWidth(0.25).line(32.5, 26.6, 184, 26.6)

  // Kerja, kawasan and the contractor's name are bold
  doc.setFont("helvetica", "bold").setFontSize(8.5)
  let y = 32
  const kerja = (data.kerja || "").trim().toUpperCase()
  for (const line of kerja ? (doc.splitTextToSize(kerja, 150) as string[]) : []) {
    doc.text(line, 105, y, { align: "center" })
    y += 3.6
  }
  doc.text(`FELCRA BERHAD ${(data.kawasan || "").trim().toUpperCase()}`, 105, y, { align: "center" })
  y += 7.5

  doc.setFont("helvetica", "normal")
  doc.text("KONTRAKTOR :", 84.5, y, { align: "right" })
  doc.setFont("helvetica", "bold")
  doc.text((data.namaKontraktor || "").trim().toUpperCase(), 86.5, y)

  // Nilai Kontrak under the contractor (a dotted line when the kontrak has none);
  // from a Rekod Bayaran it is NILAI BAYARAN, the record's own amount
  const dariBayaran = data.nilaiBayaran !== undefined
  y += 4.5
  doc.setFont("helvetica", "normal")
  doc.text(dariBayaran ? "NILAI BAYARAN :" : "NILAI KONTRAK :", 84.5, y, { align: "right" })
  const nilai = sskNilai(dariBayaran ? data.nilaiBayaran : data.nilaiKontrak)
  if (nilai) doc.setFont("helvetica", "bold").text(nilai, 86.5, y)
  else doc.text("........................................", 86.5, y)

  // The box holds sections 1-10; its left edge splits the titles from the fields
  const boxX = 86.8
  const boxRight = 184.3
  const top = y + 4.5
  const colonX = 133
  const valueFrom = 136
  const valueTo = 179.5
  const rowGap = 6.3
  const sectionGap = 7.6

  doc.setFontSize(7.2)
  let cy = top + 10.5
  for (const section of sskSections(data)) {
    doc.setFont("helvetica", "normal").setFontSize(7.2)
    // The number sits right-aligned so the titles line up ("10." starts earlier)
    const [, no, rest] = /^(\d+\.)\s*(.*)$/.exec(section.title) ?? ["", "", section.title]
    doc.text(no, 32, cy, { align: "right" })
    doc.text(rest, 33.2, cy)
    for (const row of section.rows) {
      doc.setFont("helvetica", "normal").setFontSize(7.2)
      doc.text(row.label, boxX + 1.8, cy)
      doc.text(":", colonX, cy)
      if (row.value) {
        doc.setFont("helvetica", row.bold ? "bold" : "normal").setFontSize(row.bold ? 9.5 : 9)
        doc.text(row.value, (valueFrom + valueTo) / 2, cy, { align: "center" })
      } else if (row.dots) {
        doc.setLineDashPattern([0.25, 0.55], 0).setLineWidth(0.2)
        doc.line(valueFrom, cy + 0.2, valueTo, cy + 0.2)
        doc.setLineDashPattern([], 0)
      }
      cy += rowGap
    }
    cy += sectionGap
  }
  const bottom = cy - sectionGap + 5
  doc.setLineWidth(0.25).rect(boxX, top, boxRight - boxX, bottom - top)

  doc.save(sskNamaFail(data))
}
