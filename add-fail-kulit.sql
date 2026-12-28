-- Setup Fail: Kulit (KLT) rows of a fail, [{ "kulit": "2", "tarikhBuka": "2026-12-03" }]
ALTER TABLE fail ADD COLUMN IF NOT EXISTS kulit JSONB NOT NULL DEFAULT '[]'::jsonb;
