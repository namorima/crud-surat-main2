import type { FailKulit } from "@/types/fail"

/**
 * Kulit (KLT) rows of a fail: each a kulit number and its Tarikh Buka Fail
 * (YYYY-MM-DD). Rows with neither are dropped; a date that is not a valid
 * YYYY-MM-DD is cleared. Order is kept as entered.
 */
export function parseFailKulit(raw: unknown): FailKulit[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((row: any) => {
      const kulit = String(row?.kulit ?? "").trim().replace(/\s+/g, " ").toUpperCase().slice(0, 20)
      const tarikh = String(row?.tarikhBuka ?? "").trim()
      const tarikhBuka = /^\d{4}-\d{2}-\d{2}$/.test(tarikh) && !Number.isNaN(Date.parse(tarikh)) ? tarikh : ""
      return { kulit, tarikhBuka }
    })
    .filter((row) => row.kulit || row.tarikhBuka)
}

/** The next kulit number after the rows given (1 when none is a number). */
export function nextKulit(rows: FailKulit[]): string {
  return String(Math.max(0, ...rows.map((row) => Number(row.kulit) || 0)) + 1)
}

/** The last kulit row that has something in it, for the fail list. */
export function kulitTerkini(rows: FailKulit[] | undefined): FailKulit | null {
  const filled = (rows || []).filter((row) => row.kulit || row.tarikhBuka)
  return filled.length ? filled[filled.length - 1] : null
}

export type KulitStatus = { ditutup: boolean; tarikhTutup: string; ditutupOleh: string }

/**
 * Opening a new kulit closes the ones before it: a row is ditutup once a later
 * row has a kulit or a Tarikh Buka. Its tarikh tutup is the Tarikh Buka of the
 * next opened row ("" until that date is filled). The last opened row stays open.
 */
export function statusKulit(rows: FailKulit[]): KulitStatus[] {
  return rows.map((_, i) => {
    const next = rows.slice(i + 1).find((row) => row.kulit.trim() || row.tarikhBuka)
    return next ? { ditutup: true, tarikhTutup: next.tarikhBuka, ditutupOleh: next.kulit.trim() } : { ditutup: false, tarikhTutup: "", ditutupOleh: "" }
  })
}
