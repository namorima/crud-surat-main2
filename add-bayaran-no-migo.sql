-- Rekod Bayaran: No MIGO (GR), KEMAJUAN only; NULL otherwise
ALTER TABLE bayaran ADD COLUMN IF NOT EXISTS no_migo TEXT;
