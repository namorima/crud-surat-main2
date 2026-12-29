-- Status Bayaran: ESTET KOMERSIAL (hijau muda) before PEROLEHAN, KEWANGAN HQ (pink) after it.
-- urutan orders the choices (NULL last, then by name); getStatusBayaranData() / getStatusLadangData() sort by it.
ALTER TABLE status_config ADD COLUMN IF NOT EXISTS urutan INTEGER;

INSERT INTO status_config (status, color_hex, kategori)
SELECT v.status, v.color_hex, 'STATUS BAYARAN'
FROM (VALUES ('ESTET KOMERSIAL', '#86efac'), ('KEWANGAN HQ', '#f472b6')) AS v(status, color_hex)
WHERE NOT EXISTS (
  SELECT 1 FROM status_config s WHERE s.kategori = 'STATUS BAYARAN' AND upper(s.status) = v.status
);

UPDATE status_config s SET urutan = o.urutan
FROM (VALUES ('BATAL', 1), ('DALAM PROSES', 2), ('HOLD / KIV', 3), ('KEWANGAN', 4),
             ('ESTET KOMERSIAL', 5), ('PEROLEHAN', 6), ('KEWANGAN HQ', 7), ('SELESAI', 8)) AS o(status, urutan)
WHERE s.kategori = 'STATUS BAYARAN' AND upper(s.status) = o.status;
