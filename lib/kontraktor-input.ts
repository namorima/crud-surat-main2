import type { KontraktorInput } from "@/types/kontraktor"

/** Suggestions for Jenis Bank; any other bank can still be typed. */
export const BANK_SUGGESTIONS = [
  "MAYBANK",
  "CIMB BANK",
  "BANK ISLAM",
  "BANK RAKYAT",
  "BANK MUAMALAT",
  "RHB BANK",
  "PUBLIC BANK",
  "HONG LEONG BANK",
  "AMBANK",
  "AFFIN BANK",
  "ALLIANCE BANK",
  "AGROBANK",
  "BANK SIMPANAN NASIONAL",
] as const

/** Kategori Kontrak of a contractor (optional). */
export const KATEGORI_KONTRAKTOR = ["KPR", "ANAK SYARIKAT", "KONTRAK LUAR"] as const

/** Trims and normalises the fields; returns an error message or the clean input. */
export function parseKontraktorInput(body: any): KontraktorInput | string {
  const text = (value: unknown) => String(value ?? "").trim().replace(/\s+/g, " ")
  const input: KontraktorInput = {
    namaKontraktor: text(body?.namaKontraktor).toUpperCase(),
    noVendor: text(body?.noVendor).toUpperCase(),
    namaAkaun: text(body?.namaAkaun).toUpperCase(),
    // Account numbers keep digits and dashes only (the form groups digits by 4 with spaces, which are dropped here).
    nomborAkaun: text(body?.nomborAkaun).replace(/[^\d-]/g, ""),
    jenisBank: text(body?.jenisBank).toUpperCase(),
    kategoriKontrak: text(body?.kategoriKontrak).toUpperCase(),
  }
  if (!input.namaKontraktor) return "Nama Kontraktor wajib diisi"
  if (input.kategoriKontrak && !(KATEGORI_KONTRAKTOR as readonly string[]).includes(input.kategoriKontrak)) {
    return `Kategori Kontrak mesti salah satu: ${KATEGORI_KONTRAKTOR.join(", ")}`
  }
  if (text(body?.nomborAkaun) && !input.nomborAkaun) return "Nombor Akaun hanya boleh mengandungi nombor"
  return input
}

/** Nombor Akaun as typed and shown: digits in groups of 4 ("1234 2345 2345"). Stored as digits only. */
export function formatNomborAkaun(value: string | null | undefined): string {
  const digits = String(value ?? "").replace(/\D/g, "")
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ")
}
