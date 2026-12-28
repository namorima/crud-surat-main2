-- Kerja → Kontraktor: Kategori Kontrak of a contractor (optional)
ALTER TABLE kontraktor ADD COLUMN IF NOT EXISTS kategori_kontrak TEXT;
ALTER TABLE kontraktor DROP CONSTRAINT IF EXISTS kontraktor_kategori_kontrak_check;
ALTER TABLE kontraktor ADD CONSTRAINT kontraktor_kategori_kontrak_check
  CHECK (kategori_kontrak IS NULL OR kategori_kontrak IN ('KPR', 'ANAK SYARIKAT', 'KONTRAK LUAR'));
