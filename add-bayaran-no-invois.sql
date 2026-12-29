-- Rekod Bayaran: No Invois, for KEMAJUAN, PIECERATE and LEBIH 5K; NULL otherwise
ALTER TABLE bayaran ADD COLUMN IF NOT EXISTS no_invois TEXT;
