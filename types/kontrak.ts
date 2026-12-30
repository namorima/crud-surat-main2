export interface Kontrak {
  id: string
  kawasan: string
  noKontrak: string
  /** No Purchase Order (PO); "" when not set. Required for KELUAR PO and to set AKTIF */
  noPo: string
  /** Tarikh Terima PO (YYYY-MM-DD), or ""; required for KELUAR PO */
  tarikhTerimaPo: string
  /** No Purchase Requisition (PR); "" when not set. Required for MOHON PR */
  noPr: string
  /** Tarikh Mohon PR (YYYY-MM-DD), or ""; required for MOHON PR */
  tarikhMohonPr: string
  kategori: string
  namaKontraktor: string
  /** YYYY-MM-DD, or "" when not set */
  tarikhMula: string
  /** YYYY-MM-DD, or "" when not set */
  tarikhAkhir: string
  /** Year of tarikhMula, kept by the database (generated column) */
  tahunKontrak: number | null
  jenisKerja: string
  /** Name of the work, e.g. "Kerja Mengangkut BTS Di Ladang ..." */
  kerja: string
  /** Contract value in RM, or null when not set */
  nilaiKontrak: number | null
  /** Wang Cagaran Prestasi (WCP) in RM, or null when not set */
  wcp: number | null
  /** WCP dikecualikan: no Wang Cagaran Prestasi for this kontrak (wcp is then null) */
  wcpDikecualikan: boolean
  /** HOLD PO: the PO is held up, so the kontrak may be AKTIF without a No PO ("Perlu update No PO"); cleared once a No PO is saved */
  holdPo: boolean
  /** Arahan Perubahan (VO) value in RM, or null when none */
  vo: number | null
  /** Sambung Masa (EOT): each extension's number and date (YYYY-MM-DD), by kali */
  eot: KontrakEot[]
  /** Only AKTIF contracts are offered in Tambah Rekod Bayaran. MOHON PR → KELUAR PO → AKTIF */
  status: KontrakStatus
}

export type KontrakEot = { kali: number; tarikh: string }

export type KontrakStatus = "MOHON PR" | "KELUAR PO" | "AKTIF" | "SELESAI" | "TIDAK AKTIF"

export type KontrakInput = Omit<Kontrak, "id" | "tahunKontrak">
