export interface Kontraktor {
  id: string
  namaKontraktor: string
  noVendor: string
  namaAkaun: string
  nomborAkaun: string
  jenisBank: string
  /** KPR | ANAK SYARIKAT | KONTRAK LUAR, "" when unset */
  kategoriKontrak: string
}

export type KontraktorInput = Omit<Kontraktor, "id">
