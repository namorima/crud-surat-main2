export interface Fail {
  id: string
  part: string // HASIL, PERTANIAN AM, KONTRAK
  noLocker: string
  noFail: string
  /** No Rujukan Fail (e.g. "FELCRA/PJ/100-2/3"); "" when not set */
  noRujukanFail: string
  /** Kulit (KLT) rows with their Tarikh Buka Fail; [] when none */
  kulit: FailKulit[]
  pecahan: string
  pecahanKecil: string
  unit: string
  /** false: disabled, not offered in the Surat form (old surat keep their fail text) */
  isActive: boolean
}

/** One kulit (KLT) of a fail: its number and Tarikh Buka Fail (YYYY-MM-DD, "" when unset) */
export interface FailKulit {
  kulit: string
  tarikhBuka: string
}

export type FailPart = "HASIL" | "PERTANIAN AM" | "KONTRAK"
