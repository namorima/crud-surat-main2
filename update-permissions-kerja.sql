-- Kontrak and Kontraktor moved from Tetapan to the Kerja page (same permissions).
-- Text only: the Role & Permissions dialog shows these two under a "Kerja" group.
UPDATE permissions SET description = 'Buka tab Kontrak di halaman Kerja (termasuk tambah kontraktor dan kawasan dari borang kontrak)'
WHERE resource = 'tetapan' AND action = 'tab_kontrak';
UPDATE permissions SET description = 'Buka tab Kontraktor di halaman Kerja'
WHERE resource = 'tetapan' AND action = 'tab_kontraktor';
UPDATE permissions SET description = 'Senarai dan butiran Rekod Bayaran, Dashboard Bayaran, Kerja → Rumusan dan Download Laporan Bayaran'
WHERE resource = 'bayaran' AND action = 'view';
UPDATE permissions SET description = 'Tambah, edit dan padam dalam Tetapan (fail, locker, kawasan) dan Kerja (kontrak, kontraktor)'
WHERE resource = 'tetapan' AND action = 'edit';
UPDATE permissions SET description = 'Fail dan locker semua unit; tanpa sebarang Tab dipilih, juga tab Pautan Kongsi dan Kawasan, serta Kontrak dan Kontraktor di Kerja'
WHERE resource = 'tetapan' AND action = 'manage_all_units';
