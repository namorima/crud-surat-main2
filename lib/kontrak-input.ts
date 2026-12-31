import type { KontrakEot, KontrakInput, KontrakStatus } from "@/types/kontrak"

export const KONTRAK_KATEGORI = ["KONTRAK", "PERTANIAN AM", "ANGKUT BTS", "KIMIA", "PIECERATE", "SEBUTHARGA"] as const
export const JENIS_KERJA = ["RUNDING TERUS", "SEBUTHARGA KAWASAN", "SEBUTHARGA NEGERI", "KUASA EKSEKUTIF", "KONTRAK HQ"] as const
/** Kategori SEBUTHARGA allows only these jenis kerja; the first is the default. */
export const JENIS_KERJA_SEBUTHARGA = ["SEBUTHARGA KAWASAN", "SEBUTHARGA NEGERI"] as const
export const isSebutharga = (kategori?: string | null) => (kategori || "").trim().toUpperCase() === "SEBUTHARGA"
/** Jenis kerja offered for a kategori. */
export const jenisKerjaFor = (kategori?: string | null): readonly string[] =>
  isSebutharga(kategori) ? JENIS_KERJA_SEBUTHARGA : JENIS_KERJA
export const KONTRAK_STATUS: readonly KontrakStatus[] = ["MOHON PR", "KELUAR PO", "AKTIF", "SELESAI", "TIDAK AKTIF"]
/** MOHON PR has no No Kontrak yet: it asks for No PR and Tarikh Mohon PR instead. */
export const isMohonPr = (status?: string | null) => status === "MOHON PR"
export const isKeluarPo = (status?: string | null) => status === "KELUAR PO"
export const AKTIF_TANPA_PO = "Status AKTIF hanya boleh dipilih selepas No Purchase Order (PO) diisi (pilih KELUAR PO dahulu)"
/**
 * AKTIF needs a No PO. A kontrak that was already AKTIF before this rule
 * (previousStatus AKTIF) may stay AKTIF without one.
 */
export function aktifTanpaPo(
  input: { status: string; noPo: string; holdPo?: boolean; kategori?: string | null },
  previousStatus?: string | null,
): boolean {
  // HOLD PO lets the kontrak be AKTIF before the PO arrives; PIECERATE has no PR / PO at all
  return input.status === "AKTIF" && !input.noPo.trim() && !input.holdPo && !isPiecerate(input.kategori) && previousStatus !== "AKTIF"
}

/** A PIECERATE kontrak skips the PR / PO steps: MOHON PR and KELUAR PO are not offered. */
export const kontrakStatusFor = (kategori?: string | null): readonly KontrakStatus[] =>
  isPiecerate(kategori) ? KONTRAK_STATUS.filter((s) => !isMohonPr(s) && !isKeluarPo(s)) : KONTRAK_STATUS

/** A HOLD PO kontrak still waiting for its No PO: the list and form show "Perlu update No PO". */
export const perluUpdatePo = (k: { holdPo?: boolean; noPo?: string }) => !!k.holdPo && !(k.noPo || "").trim()

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * No Kontrak compared for duplicates: spaces and case are ignored, so
 * "JLNDK21/26" and "jlndk 21/26" are the same kontrak.
 */
/** A PIECERATE kontrak has no No Kontrak: it is its kawasan + Nama Kontraktor. */
export const isPiecerate = (kategori: string | null | undefined) => (kategori || "").trim().toUpperCase() === "PIECERATE"

export function kontrakNoKey(noKontrak: string): string {
  return (noKontrak || "").replace(/\s+/g, "").toUpperCase()
}

type NomborPrPo = { noPr: string; noPo: string }
export type NomborBertindih = { field: "noPr" | "noPo"; message: string }

/**
 * No PR and No PO are each used by one kontrak only, across every kawasan, and
 * never overlap: a PR number may not be any kontrak's PO (its own included) and
 * the other way round. Compared without spaces or case (kontrakNoKey()).
 * `others` is every other kontrak (not the one being saved).
 */
export function nomborBertindih(input: NomborPrPo, others: (NomborPrPo & { kawasan: string; noKontrak?: string | null })[]): NomborBertindih | null {
  const pr = kontrakNoKey(input.noPr)
  const po = kontrakNoKey(input.noPo)
  const label = (row: { kawasan: string; noKontrak?: string | null }) => `${row.kawasan}${row.noKontrak ? ` / ${row.noKontrak}` : ""}`
  if (pr && pr === po) return { field: "noPo", message: "No PO tidak boleh sama dengan No PR" }
  for (const [field, key, value, nama] of [
    ["noPr", pr, input.noPr, "PR"],
    ["noPo", po, input.noPo, "PO"],
  ] as const) {
    if (!key) continue
    for (const row of others) {
      if (kontrakNoKey(row.noPr) === key) return { field, message: `No ${nama} ${value.trim()} sudah digunakan sebagai No PR kontrak ${label(row)}` }
      if (kontrakNoKey(row.noPo) === key) return { field, message: `No ${nama} ${value.trim()} sudah digunakan sebagai No PO kontrak ${label(row)}` }
    }
  }
  return null
}

/** Year shown as Tahun Kontrak: the year of tarikh mula (YYYY-MM-DD). */
export function tahunFromTarikh(tarikhMula: string): number | null {
  return ISO_DATE.test(tarikhMula) ? Number(tarikhMula.slice(0, 4)) : null
}

/** "RM 1,234.50" / "1234.5" / 1234.5 → 1234.5; "" → null; anything else → NaN. */
export function parseNilai(value: unknown): number | null {
  if (value === null || value === undefined) return null
  const text = String(value).replace(/rm/i, "").replace(/[,\s]/g, "")
  if (!text) return null
  return /^\d+(\.\d{0,2})?$/.test(text) ? Number(text) : Number.NaN
}

/** Trims the fields and checks them; returns an error message or the clean input. */
export function parseKontrakInput(body: any): KontrakInput | string {
  const text = (value: unknown) => String(value ?? "").trim()
  const input: KontrakInput = {
    kawasan: text(body?.kawasan).toUpperCase(),
    noKontrak: text(body?.noKontrak).toUpperCase(),
    noPo: text(body?.noPo).toUpperCase(),
    tarikhTerimaPo: text(body?.tarikhTerimaPo),
    noPr: text(body?.noPr).toUpperCase(),
    tarikhMohonPr: text(body?.tarikhMohonPr),
    kategori: text(body?.kategori).toUpperCase(),
    namaKontraktor: text(body?.namaKontraktor).toUpperCase(),
    tarikhMula: text(body?.tarikhMula),
    tarikhAkhir: text(body?.tarikhAkhir),
    jenisKerja: text(body?.jenisKerja).toUpperCase(),
    // Free text: kept as typed rather than upper-cased.
    kerja: text(body?.kerja).replace(/\s+/g, " "),
    nilaiKontrak: parseNilai(body?.nilaiKontrak),
    wcp: parseNilai(body?.wcp),
    wcpDikecualikan: body?.wcpDikecualikan === true || String(body?.wcpDikecualikan ?? "").trim().toLowerCase() === "true",
    holdPo: body?.holdPo === true || String(body?.holdPo ?? "").trim().toLowerCase() === "true",
    vo: parseNilai(body?.vo),
    eot: [],
    status: (text(body?.status).toUpperCase() || "AKTIF") as KontrakStatus,
  }
  if (!input.kawasan) return "Kawasan wajib diisi"
  if (!KONTRAK_STATUS.includes(input.status)) return `Status tidak sah: ${input.status}`
  if (isPiecerate(input.kategori) && !kontrakStatusFor(input.kategori).includes(input.status)) {
    return "Kategori PIECERATE tidak menggunakan status MOHON PR atau KELUAR PO"
  }
  if (isMohonPr(input.status)) {
    // No Kontrak comes later: MOHON PR asks for the PR instead
    input.noKontrak = ""
    if (!input.noPr) return "No Purchase Requisition (PR) wajib diisi bagi status MOHON PR"
    if (!input.tarikhMohonPr) return "Tarikh Mohon PR wajib diisi bagi status MOHON PR"
  }
  // HOLD PO ends once the No PO is in
  if (input.noPo) input.holdPo = false
  if (isKeluarPo(input.status) && !input.holdPo) {
    if (!input.noPo) return "No Purchase Order (PO) wajib diisi bagi status KELUAR PO"
    if (!input.tarikhTerimaPo) return "Tarikh Terima PO wajib diisi bagi status KELUAR PO"
  }
  if (isMohonPr(input.status)) {
    if (isPiecerate(input.kategori) && !input.namaKontraktor) return "Nama Kontraktor wajib diisi bagi kategori PIECERATE"
  } else if (isPiecerate(input.kategori)) {
    input.noKontrak = ""
    if (!input.namaKontraktor) return "Nama Kontraktor wajib diisi bagi kategori PIECERATE"
  } else if (!input.noKontrak) return "No Kontrak wajib diisi"
  // Kategori is picked from KONTRAK_KATEGORI in the form; older rows may hold
  // other values, so the server does not reject them.
  if (Number.isNaN(input.nilaiKontrak)) return "Nilai kontrak tidak sah (contoh: 125000.00)"
  if (input.nilaiKontrak !== null && input.nilaiKontrak > 999_999_999_999.99) return "Nilai kontrak terlalu besar"
  // An exempted kontrak keeps no WCP amount
  if (input.wcpDikecualikan) input.wcp = null
  if (Number.isNaN(input.wcp)) return "Nilai WCP tidak sah (contoh: 6250.00)"
  if (input.wcp !== null && input.wcp > 999_999_999_999.99) return "Nilai WCP terlalu besar"
  if (Number.isNaN(input.vo)) return "Nilai Arahan Perubahan (VO) tidak sah (contoh: 15000.00)"
  if (input.vo !== null && input.vo > 999_999_999_999.99) return "Nilai Arahan Perubahan (VO) terlalu besar"
  // Sambung Masa (EOT): rows without a date are dropped; Kali ke defaults to the row's place
  const eotRows: unknown[] = Array.isArray(body?.eot) ? body.eot : []
  const eot: KontrakEot[] = []
  for (const [i, row] of eotRows.entries()) {
    const tarikh = text((row as any)?.tarikh)
    if (!tarikh) continue
    if (!ISO_DATE.test(tarikh)) return "Tarikh Sambung Masa (EOT) tidak sah"
    const kaliText = text((row as any)?.kali)
    const kali = kaliText ? Number(kaliText) : i + 1
    if (!Number.isInteger(kali) || kali < 1 || kali > 99) return "Kali ke Sambung Masa (EOT) mesti nombor 1 hingga 99"
    eot.push({ kali, tarikh })
  }
  if (new Set(eot.map((e) => e.kali)).size !== eot.length) return "Kali ke Sambung Masa (EOT) tidak boleh berulang"
  input.eot = eot.sort((a, b) => a.kali - b.kali)
  if (input.jenisKerja && !(JENIS_KERJA as readonly string[]).includes(input.jenisKerja)) {
    return `Jenis kerja tidak sah: ${input.jenisKerja}`
  }
  if (isSebutharga(input.kategori)) {
    if (!input.jenisKerja) input.jenisKerja = JENIS_KERJA_SEBUTHARGA[0]
    else if (!(JENIS_KERJA_SEBUTHARGA as readonly string[]).includes(input.jenisKerja)) {
      return "Jenis kerja bagi kategori SEBUTHARGA mesti SEBUTHARGA KAWASAN atau SEBUTHARGA NEGERI"
    }
  }
  for (const [label, value] of [
    ["Tarikh Mula", input.tarikhMula],
    ["Tarikh Akhir", input.tarikhAkhir],
    ["Tarikh Mohon PR", input.tarikhMohonPr],
    ["Tarikh Terima PO", input.tarikhTerimaPo],
  ] as const) {
    if (value && !ISO_DATE.test(value)) return `${label} tidak sah`
  }
  if (input.tarikhMula && input.tarikhAkhir && input.tarikhAkhir < input.tarikhMula) {
    return "Tarikh Akhir tidak boleh sebelum Tarikh Mula"
  }
  return input
}
