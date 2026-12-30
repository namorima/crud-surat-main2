-- Kontrak: HOLD PO (the PO is held up). A HOLD PO kontrak may be AKTIF without a No PO;
-- the flag is cleared when a No PO is saved.
ALTER TABLE kontrak ADD COLUMN IF NOT EXISTS hold_po BOOLEAN NOT NULL DEFAULT false;
