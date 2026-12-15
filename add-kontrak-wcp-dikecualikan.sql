-- Kontrak: WCP dikecualikan (no Wang Cagaran Prestasi required). When true, wcp is NULL.
ALTER TABLE kontrak ADD COLUMN IF NOT EXISTS wcp_dikecualikan BOOLEAN NOT NULL DEFAULT false;
