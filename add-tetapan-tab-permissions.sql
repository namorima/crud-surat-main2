-- Tetapan tab access per role (Pengguna → Role & Permissions → Tetapan,
-- "Akses tab Tetapan"). A role with any tetapan:tab_* permission sees only
-- those tabs; a role with none keeps the old rule (lib/tetapan-tabs.ts).
-- Existing roles are given the tabs they can open today, so nothing changes
-- until a role is edited. Safe to run more than once.

begin;

insert into permissions (resource, action, display_name, description)
select v.resource, v.action, v.display_name, v.description
from (values
  ('tetapan', 'tab_setup_fail',    'Tab Setup Fail',    'Buka tab Setup Fail di Tetapan'),
  ('tetapan', 'tab_setup_locker',  'Tab Setup Locker',  'Buka tab Setup Locker di Tetapan'),
  ('tetapan', 'tab_pautan_kongsi', 'Tab Pautan Kongsi', 'Buka tab Pautan Kongsi: cipta dan padam pautan kongsi rekod bayaran'),
  ('tetapan', 'tab_kontrak',       'Tab Kontrak',       'Buka tab Kontrak (termasuk tambah kontraktor dan kawasan dari borang kontrak)'),
  ('tetapan', 'tab_kontraktor',    'Tab Kontraktor',    'Buka tab Kontraktor'),
  ('tetapan', 'tab_kawasan',       'Tab Kawasan',       'Buka tab Kawasan')
) as v(resource, action, display_name, description)
where not exists (
  select 1 from permissions p where p.resource = v.resource and p.action = v.action
);

update permissions set description = 'Fail dan locker semua unit; tanpa sebarang Tab dipilih, juga tab Pautan Kongsi, Kontrak, Kontraktor dan Kawasan'
where resource = 'tetapan' and action = 'manage_all_units';

-- Seed only roles that have no tab permission yet: Setup Fail / Setup Locker
-- for roles with tetapan:view, every tab for roles with manage_all_units.
with roles_without_tabs as (
  select r.id from roles r
  where not exists (
    select 1 from role_permissions rp join permissions p on p.id = rp.permission_id
    where rp.role_id = r.id and p.resource = 'tetapan' and p.action like 'tab\_%'
  )
),
wanted as (
  select rp.role_id, t.action
  from role_permissions rp
  join permissions p on p.id = rp.permission_id
  join roles_without_tabs r on r.id = rp.role_id
  join (values
    ('view', 'tab_setup_fail'), ('view', 'tab_setup_locker'),
    ('manage_all_units', 'tab_setup_fail'), ('manage_all_units', 'tab_setup_locker'),
    ('manage_all_units', 'tab_pautan_kongsi'), ('manage_all_units', 'tab_kontrak'),
    ('manage_all_units', 'tab_kontraktor'), ('manage_all_units', 'tab_kawasan')
  ) as t(source, action) on t.source = p.action
  where p.resource = 'tetapan'
)
insert into role_permissions (role_id, permission_id)
select distinct w.role_id, p.id
from wanted w join permissions p on p.resource = 'tetapan' and p.action = w.action
where not exists (
  select 1 from role_permissions x where x.role_id = w.role_id and x.permission_id = p.id
);

commit;
