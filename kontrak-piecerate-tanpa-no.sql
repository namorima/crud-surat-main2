-- A PIECERATE kontrak has no No Kontrak: it is its kawasan + nama kontraktor
-- (Tetapan → Kontrak hides the field for PIECERATE; parseKontrakInput() clears it).
-- * kontrak.no_kontrak may be NULL
-- * existing PIECERATE kontrak lose their stand-in number ("PIECERATE", "NAR SMART")
-- * bayaran that pointed at those numbers in the same kawasan drop it too (a
--   PIECERATE bayaran has no No Kontrak); they keep their nama kontraktor, and a
--   missing kategori becomes PIECERATE
-- Safe to run more than once.

begin;

alter table kontrak alter column no_kontrak drop not null;

with piecerate as (
  select distinct kawasan, no_kontrak from kontrak
  where upper(coalesce(kategori, '')) = 'PIECERATE' and coalesce(no_kontrak, '') <> ''
)
update bayaran b
set no_kontrak = null,
    kategori = coalesce(nullif(b.kategori, ''), 'PIECERATE')
from piecerate p
where b.daripada = p.kawasan and b.no_kontrak = p.no_kontrak;

update kontrak set no_kontrak = null
where upper(coalesce(kategori, '')) = 'PIECERATE' and no_kontrak is not null;

commit;
