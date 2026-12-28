-- Kontrak PR / PO: status MOHON PR → KELUAR PO → AKTIF.
-- * MOHON PR: no No Kontrak yet; No PR and Tarikh Mohon PR are required
-- * KELUAR PO: No PO and Tarikh Terima PO are required
-- * AKTIF needs a No PO (kontrak already AKTIF before this keep their status)
-- Checked by parseKontrakInput() / aktifTanpaPo() in lib/kontrak-input.ts.
-- Safe to run more than once.

ALTER TABLE kontrak ADD COLUMN IF NOT EXISTS no_pr TEXT;
ALTER TABLE kontrak ADD COLUMN IF NOT EXISTS tarikh_mohon_pr DATE;
ALTER TABLE kontrak ADD COLUMN IF NOT EXISTS tarikh_terima_po DATE;

ALTER TABLE kontrak DROP CONSTRAINT IF EXISTS kontrak_status_check;
ALTER TABLE kontrak ADD CONSTRAINT kontrak_status_check
  CHECK (status IN ('MOHON PR', 'KELUAR PO', 'AKTIF', 'SELESAI', 'TIDAK AKTIF'));
