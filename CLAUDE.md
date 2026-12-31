# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

### Essential Commands

- `pnpm dev` - Start development server (Next.js on http://localhost:3000)
- `pnpm build` - Build application for production
- `pnpm start` - Start production server
- `pnpm lint` - Run ESLint to check code quality

### Package Management

- Use `pnpm` as the package manager (not npm or yarn)
- `pnpm install` - Install dependencies

## Architecture Overview

### Application Type

**Next.js 15** application with **TypeScript** and **React 19**, using the **App Router**. This is a Malaysian government/plantation letter and payment management system ("Sistem Pengurusan Surat dan Bayaran").

**Production URL**: https://crudladang.vercel.app

### Data Storage Architecture

The application uses a **dual-database architecture**:

- **Primary Database**: **Supabase** (PostgreSQL) - All CRUD operations now use Supabase
- **Legacy Database**: Google Sheets API (kept as backup, code preserved in `lib/google-sheets.ts`)
- **Image Storage**: ImgBB API for file uploads
- **Authentication**: Custom implementation with localStorage and session management

#### Supabase Database Tables

1. **`surat`** - Letter/mail records
   - Columns: `id`, `bil`, `daripada_kepada`, `tarikh`, `perkara`, `kategori`, `unit`, `fail`, `tindakan_pic`, `status`, `tarikh_selesai`, `nota`, `komen`, `reference`
   - `kaedah` ("MELALUI EMEL" | "SERAHAN TANGAN", NULL on older surat) and `untuk_makluman` (boolean, default false) from [add-surat-kaedah.sql](add-surat-kaedah.sql)
   - `no_bilangan_surat` (No Bilangan Surat: a number only, e.g. `5`, digits kept by the page and `addSurat()` / `updateSurat()`; NULL on older surat) from [add-surat-no-bilangan-fail-rujukan.sql](add-surat-no-bilangan-fail-rujukan.sql): typed in Tambah / Edit Surat under Fail (Tindakan), in the audit fields. With its fail's No Rujukan Fail it makes the full reference `rujukanSurat()` ([lib/rujukan-surat.ts](lib/rujukan-surat.ts)) "dlm FELCRA/PJ/100-2/3 (5)", shown under the input and in Maklumat Surat (the fail is found from `surat.fail`, same unit first)
   - `created_by` (username of who keyed it, set by `POST /api/surat` from the session; NULL on surat keyed before) from [create-surat-komen.sql](create-surat-komen.sql)
   - `komen` is the old single "Komen Pengurus"; its 2 values were copied into `surat_komen` and the UI no longer shows or edits it
   - Auto-increment: `bil` field uses sequence `surat_bil_seq`

1b. **`surat_komen`** - Komen thread per surat: `id`, `surat_id` (cascade), `user_id` (username; NULL for the migrated Komen Pengurus), `user_name`, `isi` (1–2000 chars), `created_at`

1c. **`surat_komen_notifikasi`** - One row per recipient per komen: `id`, `user_id`, `komen_id`, `surat_id`, `read_at`, `created_at`. A komen notifies the surat's `created_by` and everyone who already commented, never the author. Both tables from [create-surat-komen.sql](create-surat-komen.sql); RLS enabled with no policies

2. **`bayaran`** - Payment records
   - Columns: `id`, `ids`, `daripada`, `tarikh_terima`, `perkara`, `nilai_bayaran`, `bayaran_ke`, `kategori`, `no_kontrak`, `nama_kontraktor`, `tarikh_memo_ladang`, `status_ladang`, `tarikh_hantar`, `tarikh_ppnp`, `tarikh_pn`, `penerima`, `status_bayaran`, `tarikh_bayar`, `nombor_baucer`, `nota_kaki`, `created_at`, `updated_at`
   - `wang_tahanan` (text like `nilai_bayaran`, optional; NULL when the record has none) from [add-bayaran-wang-tahanan.sql](add-bayaran-wang-tahanan.sql)
   - `no_migo` (No MIGO (GR), text, optional) from [add-bayaran-no-migo.sql](add-bayaran-no-migo.sql): KEMAJUAN only; the form shows it under Nilai Bayaran / Bayaran Ke only for KEMAJUAN (other jenis hide it; the page and routes save it empty); shown in Rekod Bayaran detail when set
   - `no_invois` (No Invois, text, optional) from [add-bayaran-no-invois.sql](add-bayaran-no-invois.sql): KEMAJUAN, PIECERATE and LEBIH 5K only (`adaNoInvois()` in [types/bayaran-schema.ts](types/bayaran-schema.ts)); the form shows it under Nilai Bayaran as "No Invois | No MIGO (GR)" on one row (No MIGO only for KEMAJUAN; a field alone takes the whole row); other jenis hide it and the page and routes save it empty; shown in Rekod Bayaran detail when set
   - `bayaran_akhir` (boolean, default false: the last kemajuan payment, the "Akhir" tick) from [add-bayaran-akhir.sql](add-bayaran-akhir.sql); only kept for KEMAJUAN (the routes set false otherwise)
   - `jenis_bayaran` (KEMAJUAN | WCP | WANG TAHANAN | PIECERATE | LEBIH 5K, check constraint from [add-bayaran-jenis.sql](add-bayaran-jenis.sql) and [add-bayaran-jenis-lebih5k.sql](add-bayaran-jenis-lebih5k.sql); NULL on older records); a LEBIH 5K bayaran has no `kategori` or `no_kontrak` (the routes clear them) and keeps the `nama_kontraktor` picked from the whole Kontraktor list; a WCP bayaran has no `bayaran_ke` (the routes clear it); a PIECERATE bayaran has `kategori` PIECERATE, no `no_kontrak`, and keeps the `nama_kontraktor` picked in the form from [add-bayaran-jenis.sql](add-bayaran-jenis.sql); options in `JENIS_BAYARAN` ([types/bayaran-schema.ts](types/bayaran-schema.ts))
   - `surat_bil` (integer, NULL unless the record was made with "Respon To Bayaran": the BIL of that surat; set by `POST /api/bayaran` from `dariSuratBil`) from [add-bayaran-surat-bil.sql](add-bayaran-surat-bil.sql); `GET /api/surat` returns each surat's `bayaranRefs` (ids of those records)
   - Auto-populated: `nama_kontraktor` via trigger function

3. **`fail`** - File/document management
   - Columns: `id`, `part`, `no_locker`, `no_fail`, `pecahan`, `pecahan_kecil`, `unit`, `is_active` (default true), `disabled_at`, `created_at`
   - `is_active`/`disabled_at` from [add-fail-active.sql](add-fail-active.sql): a disabled fail is not offered in the Surat form; `surat.fail` stores the text `"<no_locker> <no_fail>"`, so old surat are unchanged
   - `no_rujukan_fail` (No Rujukan Fail, optional text) from [add-surat-no-bilangan-fail-rujukan.sql](add-surat-no-bilangan-fail-rujukan.sql): in the Setup Fail form under No. Fail, shown under the No. Fail in the list and searchable
   - `kulit` (jsonb `[{ kulit, tarikhBuka }]`, `[]` when none) from [add-fail-kulit.sql](add-fail-kulit.sql): Kulit (KLT) rows under No Rujukan Fail in Tambah / Kemaskini Fail, each "Kulit (KLT)" | "Tarikh Buka Fail KLT N"; a new form starts at KLT 1, "Tambah kulit" adds the next number below, × removes a row (one always stays); the lone default KLT 1 without a date is saved as `[]`. `parseFailKulit()` ([lib/fail-kulit.ts](lib/fail-kulit.ts)) cleans them in `addFail()` / `updateFail()` / `mapFailRow()`; opening a new kulit closes the ones before it (`statusKulit()`: a row is ditutup once a later row has a kulit or Tarikh Buka; its tarikh tutup is the next row's Tarikh Buka; derived, not stored): the form shows "KLT 1 ditutup pada 03/12/2026 (KLT 2 dibuka)" under a closed row and "KLT 2 sedang dibuka" under the open one; the list shows the open kulit under the No. Fail ("KLT 2 · dibuka 03/12/2026 · KLT 1 ditutup")
   - Parts: "HASIL", "PERTANIAN AM", "KONTRAK"

4. **`users`** - User authentication and profile
   - Columns: `id`, `username`, `password`, `name`, `role`, `role_id`, `type`, `email`, `is_password_changed`, `must_change_password`, `last_password_change`, `created_at`, `updated_at`
   - Password: bcrypt hashed
   - User types: normal (empty), "VIEW", "PENERIMA"
   - `staff_id`, `is_active`, `deactivated_at`, `replaced_by` from [add-user-active.sql](add-user-active.sql): staff moving unit get a new account with the same staff ID; `POST /api/auth` with `replaceExisting: true` (409 without it) renames the old account's username to `<staff_id>~<yyyymmddhhmi>` and deactivates it (no login, not offered as Penerima or PIC, records keep their name). The UI shows `staff_id` as "ID Staf"

5. **`audit_bayaran`** - Payment audit trail
   - Columns: `id`, `bayaran_id`, `user_name`, `user_id`, `action` (CREATE | UPDATE | BULK_UPDATE_STATUS | DELETE), `details`, `changes` (jsonb `[{ field, label, from, to }]`), `created_at`; `user_id` / `changes` from [create-audit-surat.sql](create-audit-surat.sql), NULL on older rows

5b. **`audit_surat`** - Surat audit trail, same shape keyed by `surat_id` (+ `bil`), from [create-audit-surat.sql](create-audit-surat.sql); RLS enabled with no policies

6. **`unit_pic`** - Unit and PIC (Person in Charge) mappings
   - Columns: `id`, `unit`, `pic`, `is_active` (default true), `disabled_at`, `created_at`
   - `is_active` from [add-unit-pic-active.sql](add-unit-pic-active.sql), set per person (all of a PIC's rows): a disabled PIC is left out of `unitPicMap` (the Surat form's Tindakan PIC list); `surat.tindakan_pic` stores the name, so old surat are unchanged

7. **`kontrak`** - Contract and category data
   - Columns: `id`, `kawasan`, `no_kontrak`, `kategori`, `nama_kontraktor`, `tarikh_mula`, `tarikh_akhir`, `tahun_kontrak` (generated from `tarikh_mula`), `jenis_kerja`, `kerja` (work name, free text), `nilai_kontrak` (RM, numeric(14,2), optional), `status` (MOHON PR | KELUAR PO | AKTIF | SELESAI | TIDAK AKTIF, default AKTIF; MOHON PR / KELUAR PO from [add-kontrak-pr-po.sql](add-kontrak-pr-po.sql)), `no_po` (No Purchase Order, text from [add-kontrak-po.sql](add-kontrak-po.sql)), `tarikh_terima_po`, `no_pr` (No Purchase Requisition) and `tarikh_mohon_pr` (from [add-kontrak-pr-po.sql](add-kontrak-pr-po.sql)), `wcp` (Wang Cagaran Prestasi in RM, numeric(14,2), optional, from [add-kontrak-wcp.sql](add-kontrak-wcp.sql)), `wcp_dikecualikan` (boolean, default false: WCP exempted; `parseKontrakInput()` and `kontrakToRow()` then store `wcp` NULL; from [add-kontrak-wcp-dikecualikan.sql](add-kontrak-wcp-dikecualikan.sql)), `vo` (Arahan Perubahan / variation order in RM, numeric(14,2), optional, from [add-kontrak-vo.sql](add-kontrak-vo.sql)), `eot` (Sambung Masa / extension of time, jsonb `[{ kali, tarikh }]` sorted by kali, `[]` when none, from [add-kontrak-eot.sql](add-kontrak-eot.sql); validated by `parseKontrakInput()`), `created_at`
   - **PR / PO flow** (`parseKontrakInput()`, `aktifTanpaPo()` in [lib/kontrak-input.ts](lib/kontrak-input.ts)): MOHON PR clears No Kontrak and requires No PR + Tarikh Mohon PR. No PR and No PO are each used by one kontrak only across every kawasan and never overlap (a PR number may not be any kontrak's PO, its own included, and the other way round; compared without spaces or case): `nomborBertindih()`, checked as you type under the PR / PO field and on Simpan, and by `assertKontrakUnique()` on the server (400, Mod Jadual too); KELUAR PO requires No PO + Tarikh Terima PO; AKTIF needs a No PO (`addKontrak()` / `updateKontrak()` reply 400 `AKTIF_TANPA_PO`), except a kontrak that was already AKTIF or has **HOLD PO** (`hold_po` boolean, default false, from [add-kontrak-hold-po.sql](add-kontrak-hold-po.sql)): a tick under No PO / Tarikh Terima PO in the Purchase Order (PO) box; ticked, those two are not required and AKTIF can be picked; the PO box then also shows at AKTIF so the No PO can be filled later; a saved No PO clears it (`parseKontrakInput()`, `kontrakToRow()`; the tick is disabled once No PO is typed). While HOLD PO has no No PO (`perluUpdatePo()`), the form and the list (table and cards) show a red "!" with "Perlu update No PO". Values of the hidden boxes are kept
   - A kontrak is its **kawasan + no_kontrak**: one number can be used by several kawasan for unrelated contracts. Only rows of the same kawasan and number share the contractor name and status; a contractor may appear in many kawasan
   - A **PIECERATE** kontrak has no No Kontrak (`no_kontrak` NULL; the column is nullable since [kontrak-piecerate-tanpa-no.sql](kontrak-piecerate-tanpa-no.sql), which also cleared the old stand-in numbers "PIECERATE" / "NAR SMART" from those kontrak and from the bayaran of the same kawasan that used them, filling a missing kategori with PIECERATE): it is its kawasan + Nama Kontraktor. `parseKontrakInput()` clears the number and requires Nama Kontraktor for kategori PIECERATE (`isPiecerate()` in [lib/kontrak-input.ts](lib/kontrak-input.ts)); `assertKontrakUnique()` allows one PIECERATE kontrak per kawasan and contractor; a PIECERATE kontrak has no PR / PO steps: its Status list offers only AKTIF, SELESAI and TIDAK AKTIF (`kontrakStatusFor()`), picking PIECERATE turns MOHON PR / KELUAR PO into AKTIF (and clears HOLD PO), `aktifTanpaPo()` does not ask it for a No PO, and `parseKontrakInput()` rejects MOHON PR / KELUAR PO for it (Mod Jadual too); it shares status / name with no other row. Tambah / Edit Kontrak hides No Kontrak ("Tidak perlu bagi PIECERATE") and the Nilai & Tempoh card (values kept) and marks Nama Kontraktor required; the list shows "Tanpa No Kontrak"; Mod Jadual's No Kontrak column is not required (the server still asks for it on other kategori)
   - New columns come from [add-kontrak-fields.sql](add-kontrak-fields.sql), [add-kontrak-kerja.sql](add-kontrak-kerja.sql), [add-kontrak-nilai.sql](add-kontrak-nilai.sql) and [add-kontrak-status.sql](add-kontrak-status.sql); kategori (KONTRAK, PERTANIAN AM, ANGKUT BTS, KIMIA, PIECERATE, SEBUTHARGA) and jenis kerja (RUNDING TERUS, SEBUTHARGA KAWASAN, SEBUTHARGA NEGERI, KUASA EKSEKUTIF, KONTRAK HQ) options are `KONTRAK_KATEGORI` / `JENIS_KERJA` in [lib/kontrak-input.ts](lib/kontrak-input.ts); `parseKontrakInput()` rejects any other jenis kerja. Kategori **SEBUTHARGA** takes only SEBUTHARGA KAWASAN or SEBUTHARGA NEGERI (`JENIS_KERJA_SEBUTHARGA`, `jenisKerjaFor()`): the form lists just those two (no Tiada), picking SEBUTHARGA sets SEBUTHARGA KAWASAN unless one of them is already chosen, editing an older SEBUTHARGA kontrak without one starts at KAWASAN, and the server fills an empty one with KAWASAN and rejects others (Mod Jadual included)

8. **`kontraktor`** - Contractor master data (vendor and bank details)
   - Columns: `id`, `nama_kontraktor` (unique, case-insensitive), `no_vendor`, `nama_akaun`, `nombor_akaun`, `jenis_bank`, `created_at`, `updated_at`
   - `kategori_kontrak` (KPR | ANAK SYARIKAT | KONTRAK LUAR, optional, check constraint) from [add-kontraktor-kategori.sql](add-kontraktor-kategori.sql); options `KATEGORI_KONTRAKTOR` in [lib/kontraktor-input.ts](lib/kontraktor-input.ts), validated by `parseKontraktorInput()`. Tambah / Edit Kontraktor has a Kategori Kontrak Select (Tiada first) left of No Vendor; the list shows it (column after Nama Kontraktor, a line under the name on cards) and searches it; Mod Jadual has the column too
   - Created by [create-kontraktor.sql](create-kontraktor.sql); RLS enabled with no policies, so only the service role (API routes) can access it
   - Feeds the Nama Kontraktor dropdown in Kerja → Kontrak; renaming a contractor rewrites `kontrak.nama_kontraktor` and `bayaran.nama_kontraktor`

8b. **`kawasan`** - Kawasan master list: `id`, `nama_kawasan` (unique, case-insensitive, upper case), `kod_lokasi` (optional), `created_at`, `updated_at`
   - Created and seeded from `kontrak.kawasan` by [create-kawasan.sql](create-kawasan.sql); RLS enabled with no policies (service role only)
   - Managed in Tetapan → Kawasan; renaming a kawasan rewrites `kontrak.kawasan` and `bayaran.daripada` with the old name; a kawasan used by a kontrak cannot be deleted

9. **`status_config`** - Status configurations
   - Columns: `id`, `status`, `color_hex`, `kategori`, `created_at`
   - Categories: "STATUS LADANG", "STATUS BAYARAN"
   - `urutan` (integer, optional) from [add-status-bayaran-estet-kewangan-hq.sql](add-status-bayaran-estet-kewangan-hq.sql) orders the choices (`getStatusBayaranData()` / `getStatusLadangData()`: by urutan, NULL last, then by name). STATUS BAYARAN order: BATAL, DALAM PROSES, HOLD / KIV, KEWANGAN, ESTET KOMERSIAL (`#86efac`), PEROLEHAN, KEWANGAN HQ (`#f472b6`), SELESAI

10. **`share_links`** - Share link data
   - Columns: `id`, `link_id`, `filter_json`, `created_by`, `created_at`, `expires_at`, `description`, `access_count`

11. **`permissions`** - RBAC permissions
    - Columns: `id`, `resource`, `action`, `display_name`, `description`, `created_at`

12. **`roles`** - RBAC roles
    - Columns: `id`, `name`, `display_name`, `description`, `is_system_role`, `created_at`, `updated_at`

13. **`role_permissions`** - RBAC role-permission junction
    - Columns: `id`, `role_id`, `permission_id`, `created_at`

14. **`password_reset_tokens`** - One-time reset links (SHA-256 of the token only)
    - Columns: `id`, `user_id`, `token_hash`, `expires_at`, `used_at`, `created_at`

15. **`locker`** - Part / No. Locker choices per unit for Setup Fail, and the Part badge colour
    - Columns: `id`, `unit`, `part`, `no_locker`, `warna` (`#rrggbb`), `created_at`, `updated_at`; unique on (unit, part, no_locker), case-insensitive
    - Created and seeded from existing fails by [create-locker.sql](create-locker.sql); RLS enabled with no policies (service role only)
    - `fail.part` / `fail.no_locker` stay text: editing a locker moves its fails to the new values, and a locker with fails cannot be deleted

### Core Data Types

Located in `types/` directory:

- **`Surat`** ([types/surat.ts](types/surat.ts)) - Letter management with status tracking
  - Status: "BELUM PROSES" | "HOLD / KIV" | "DALAM TINDAKAN" | "SELESAI" | "BATAL"
  - Reference field: Links to related letters (for responses)

- **`Bayaran`** ([types/bayaran.ts](types/bayaran.ts)) - Payment records with financial workflow
  - Includes auto-populated `namaKontraktor` field
  - Multiple date fields: `tarikhTerima`, `tarikhMemoLadang`, `tarikhHantar`, `tarikhPpnP`, `tarikhPn`, `tarikhBayar`

- **`User`** ([types/user.ts](types/user.ts)) - Authentication with role-based access
  - Legacy role field + new RBAC role_id field
  - Optional type field: "VIEW", "PENERIMA", or empty
  - Password management fields: `is_password_changed`, `must_change_password`, `last_password_change`

- **`Fail`** ([types/fail.ts](types/fail.ts)) - File/document management
  - Parts: "HASIL" | "PERTANIAN AM" | "KONTRAK"

- **`ShareLink`** ([types/share-link.ts](types/share-link.ts)) - Share link data

- **RBAC Types** ([types/rbac.ts](types/rbac.ts)) - Permission, Role, RolePermission, PermissionCheck

### Key Business Logic

#### Authentication & Authorization

0. **Server-side session (API protection)**
   - Login ([app/api/auth/login/route.ts](app/api/auth/login/route.ts)) sets an HttpOnly signed cookie `crud_session` ([lib/session.ts](lib/session.ts), HMAC-SHA256 with `SESSION_SECRET`, falling back to `SUPABASE_SERVICE_ROLE_KEY`); `/api/auth/logout` clears it. Deploys do not sign anyone out (the secret is constant)
   - Sliding session: the cookie lasts 30 days (`SESSION_MAX_AGE`) and middleware renews it on the first `/api` request after it is a day old (`shouldRenewSession()` / `renewSessionToken()`), so active users stay signed in. `/api/auth/session` (checked when the app opens) signs out an account that no longer exists or is deactivated
   - [middleware.ts](middleware.ts) rejects every `/api` request without a valid cookie (401), except login/logout, forgot/reset password and the public share-link routes (`GET /api/share-link/[id]`, `GET /api/share-link/[id]/bayaran`, `POST /api/share-link/[id]/increment`)
   - Sensitive routes also check permissions server-side with `requirePermission()` ([lib/server-auth.ts](lib/server-auth.ts)): users/roles/permissions (pengguna), kontrak/kontraktor and share-link management (tetapan)
   - A 401 from a same-origin `/api` route makes the client ask `/api/auth/session` once (shared by 401s arriving together); only a 401 there too logs out ([lib/auth-provider.tsx](lib/auth-provider.tsx)), so a stray 401 or one from another site does not. 401 replies from middleware and `/api/auth/session` carry `code` (`no-cookie` | `invalid` | `inactive`); an automatic logout saves `{ at, path, code, source, host }` in localStorage `auth:logout-reason` ([lib/logout-reason.ts](lib/logout-reason.ts)) and the login page shows it until the next login (the Logout button clears it). No note after landing on Login means the browser had no stored login for that address (e.g. a per-deployment `*.vercel.app` URL)
   - `/share/[id]` fetches only its rows from `/api/share-link/[id]/bayaran` (filtered server-side by [lib/share-filter.ts](lib/share-filter.ts))
   - RLS: run [enable-rls.sql](enable-rls.sql) once this code is deployed everywhere; the app only uses the service-role client

1. **Custom Auth Provider** ([lib/auth-provider.tsx](lib/auth-provider.tsx))
   - User credentials stored in Supabase `users` table
   - Session persistence via localStorage
   - Password hashing using bcrypt ([lib/password.ts](lib/password.ts))
   - Automatic migration from plain-text to bcrypt passwords
   - First-time password change enforcement
   - Permission fetching and caching

2. **Role-Based Access Control (RBAC)** ([lib/rbac.ts](lib/rbac.ts))
   - Dual system: New RBAC + Legacy role-based access
   - Permission-based navigation filtering ([components/dashboard/sidebar.tsx](components/dashboard/sidebar.tsx))
   - RBAC functions: `hasPermission()`, `hasAnyPermission()`, `hasAllPermissions()`, `canView()`, `canCreate()`, `canEdit()`, `canDelete()`

3. **Legacy Role Access Matrix**
   - `semua`, `Super Admin`, `admin` - Full access to all pages
   - `KEWANGAN` - Bayaran page only
   - `PERLADANGAN`, `PENGURUS` - Dashboard, Surat, Bayaran, Tetapan
   - `PEMASARAN`, `PERANCANG`, `MSPO` - Dashboard (Surat analysis only), Surat, Tetapan (NO Bayaran)
   - `VIEW` type users - Filtered access based on RBAC permissions
   - `PENERIMA` type users - Filtered access based on RBAC permissions

4. **Navigation Item Permissions** ([components/dashboard/sidebar.tsx](components/dashboard/sidebar.tsx:22-65))
   - Dashboard: `{ resource: 'dashboard', action: 'view' }`
   - Surat: `{ resource: 'surat', action: 'view' }`
   - Bayaran: `{ resource: 'bayaran', action: 'view' }`
   - Kerja (after Bayaran): `bayaran:view`, or a Tetapan tab permission giving the Kontrak / Kontraktor tab (`tetapanTabs()`); legacy semua / Super Admin / PERLADANGAN / PENGURUS. Nav items may carry a `visible(permissions, role)` check run after the permission check; Tetapan uses it to hide itself when Kontrak / Kontraktor were the role's only tabs
   - Statistik was merged into Dashboard (`/dashboard/statistik` redirects); `statistik:view` was removed by [update-permissions-terkini.sql](update-permissions-terkini.sql)
   - Pengguna: `{ resource: 'pengguna', action: 'view' }`
   - Tetapan: `{ resource: 'tetapan', action: 'view' }`

#### Database Operations

1. **Supabase Integration** ([lib/supabase-db.ts](lib/supabase-db.ts))
   - All CRUD operations use Supabase PostgreSQL
   - Date formatting: Database uses YYYY-MM-DD, Display uses DD/MM/YYYY
   - Helper functions: `formatDateToDB()`, `formatDateFromDB()`
   - Auto-increment BIL field using database sequence
   - Audit logging for payment operations
   - PostgREST returns at most 1000 rows per request: whole-table reads of `surat` / `bayaran` (and the Daripada / Kepada suggestions) go through `selectAll()` ([lib/select-all.ts](lib/select-all.ts)), which pages with `.range()` over a stable order. Use it for any table that can pass 1000 rows

2. **Key Functions**:
   - Surat: `getAllSurat()`, `addSurat()`, `updateSurat()`, `deleteSurat()`
   - Bayaran: `getAllBayaran()`, `addBayaran()`, `updateBayaran()`, `deleteBayaran()`, `bulkUpdateBayaran()`
   - Users: `getAllUsers()`, `getUserById()`, `addUser()`, `updateUser()`, `deleteUser()`, `updateUserPassword()`
   - Fail: `getAllFail()`, `addFail()`, `updateFail()`, `deleteFail()`
   - Kontrak: `getAllKontrak()`, `addKontrak()`, `updateKontrak()`, `deleteKontrak()`, `syncAllBayaranKontraktor()`
   - Kontraktor: `getAllKontraktor()`, `addKontraktor()`, `updateKontraktor()`, `deleteKontraktor()` (refuses while a kontrak uses the name)
   - Share Links: `getAllShareLinks()`, `getShareLinkById()`, `addShareLink()`, `deleteShareLink()`, `incrementShareLinkAccess()`
   - RBAC: `getAllRoles()`, `getRoleById()`, `createRole()`, `updateRole()`, `deleteRole()`, `assignPermissionsToRole()`, `getUserPermissions()`

3. **Audit Trail** ([lib/audit.ts](lib/audit.ts))
   - Surat create / edit / delete (`/api/surat`) go to `audit_surat`; bayaran create / edit / delete / bulk status go to `audit_bayaran`
   - The actor is the signed-in user from the session cookie (`getActor()`: username + name from `users`), not the name the client sends (that is only a fallback)
   - `changes` holds the fields that differ (`diffRows()` over `SURAT_AUDIT_FIELDS` / `BAYARAN_AUDIT_FIELDS`, dates as DD/MM/YYYY); a create or delete keeps the record's values; an edit with no changed field is not logged
   - `GET /api/audit?type=surat|bayaran&id=` is for admin / Super Admin only (`isAdminRequest()`: legacy role `semua` / `Super Admin` / `admin` or RBAC role `semua` / `admin`); the clock button (`AuditButton` in [components/dashboard/audit-dialog.tsx](components/dashboard/audit-dialog.tsx)) shows in Maklumat Surat and Rekod Bayaran for those users

4. **Bulk Operations**
   - Support for bulk status updates on payment records
   - Single transaction for data integrity

5. **Auto-populated Fields**
   - Contractor names (`nama_kontraktor`) automatically looked up from `kontrak` table via trigger function
   - Display logic: Payment tables show contractor names instead of contract numbers

#### Password Management

1. **Password Reset Flow**
   - **On hold**: both routes return 410 and the login page says "Hubungi pentadbir" unless `NEXT_PUBLIC_PASSWORD_RESET="on"` ([lib/password-reset-flag.ts](lib/password-reset-flag.ts)); turn it on once a sending domain is verified in Resend
   - Forgot Password ([app/forgot-password/page.tsx](app/forgot-password/page.tsx)): emails a one-time link via Resend (`RESEND_API_KEY`, optional `RESEND_FROM`, link base `NEXT_PUBLIC_SITE_URL`). Same reply whether or not the email exists; one email per user per minute
   - Reset Password ([app/reset-password/page.tsx](app/reset-password/page.tsx)): link is `/reset-password#token=...`; token valid 1 hour, single use. Only its SHA-256 is stored in `password_reset_tokens` ([create-password-reset-tokens.sql](create-password-reset-tokens.sql)); logic in [lib/password-reset.ts](lib/password-reset.ts)
   - Users without an email in `users` cannot self-reset; an admin resets them from Pengguna
   - Change Password: Authenticated user changes password ([app/change-password/page.tsx](app/change-password/page.tsx))
   - Admin Reset: Admin can reset any user's password ([app/api/auth/reset-password-admin/route.ts](app/api/auth/reset-password-admin/route.ts))

2. **Password Security**
   - bcrypt hashing with salt rounds
   - Automatic migration from plain-text to bcrypt on login
   - First-time password change enforcement
   - Password validation with strength indicator ([components/auth/PasswordStrengthIndicator.tsx](components/auth/PasswordStrengthIndicator.tsx))

### UI Architecture

- **Styling**: Tailwind CSS v4 (CSS-first config in [app/globals.css](app/globals.css)) with BoardUI design tokens ([styles/theme.css](styles/theme.css), [styles/typography.css](styles/typography.css))
- **Fonts**: Figtree for text (`--font-sans`) and Archivo for headings (`--font-heading`), both from `next/font/google` in [app/layout.tsx](app/layout.tsx); [app/globals.css](app/globals.css) gives `h1`–`h3` and every `text-large-title-*` / `text-display-*` / `text-title-*` / `text-headline-*` class the heading font. Sizes follow the BoardUI scale (body 14px, caption 12px, headline 16px, title-2 20px). Canvas share images draw with the body font
- **BoardUI**: source-owned components in [components/base/](components/base/), [components/application/](components/application/), [components/foundations/](components/foundations/); merge classes with `cx()` from [utils/cx.ts](utils/cx.ts). The dashboard frame is [components/dashboard/app-shell.tsx](components/dashboard/app-shell.tsx)
- **Components**: shadcn/ui + Radix UI primitives ([components/ui/](components/ui/)); [components/ui/popover.tsx](components/ui/popover.tsx) stops wheel / touchmove inside the popover, because its content is portalled outside an open Dialog whose scroll lock would otherwise block scrolling a long list (e.g. the LEBIH 5K Nama Kontraktor combobox); [components/ui/calendar.tsx](components/ui/calendar.tsx) is styled for react-day-picker v9 (its class-name keys differ from v8) and defaults to the date-fns `ms` locale
- **Forms**: React Hook Form with Zod validation ([types/bayaran-schema.ts](types/bayaran-schema.ts))
- **State Management**: React Context for authentication
- **Theme**: Dark/light mode toggle support ([components/theme-provider.tsx](components/theme-provider.tsx))
- **Charts**: Recharts + HTML bar lists on the Dashboard ([components/dashboard/charts.tsx](components/dashboard/charts.tsx)); chart colours are `--viz-*` tokens in [app/globals.css](app/globals.css)
- **Notifications**: Sonner toast notifications ([hooks/use-toast.ts](hooks/use-toast.ts))
- **Loading skeletons**: [skullet](https://github.com/lochie/skullet) (`Skeleton` from `skullet/react`) replaces the "Memuatkan…" spinner on the first load of the Dashboard (whole section), Surat (`SuratList`) and Rekod Bayaran (`BayaranTable`): while loading, the real component is laid out unseen from `SAMPLE_SURAT` / `SAMPLE_BAYARAN` ([lib/skeleton-samples.ts](lib/skeleton-samples.ts), dates relative to today) and drawn as a shimmering skeleton of the same size. Colours are `--skullet-base` / `--skullet-highlight` at the end of [app/globals.css](app/globals.css), switched by the app's `.dark` class. Mark parts that must not be drawn with `skullet-ignore` (e.g. the closed "Lihat jadual" table in [components/dashboard/charts.tsx](components/dashboard/charts.tsx)). `PageLoader` is still used by Download and `/dashboard/surat/[id]`
- **Motion**: CSS-only, defined at the end of [app/globals.css](app/globals.css) (`--ease-out-soft`, `--ease-sheet`)
  - `motion-page`: page rise, from [app/dashboard/template.tsx](app/dashboard/template.tsx)
  - `motion-panel`: BoardUI tab panels
  - `motion-stagger`: put on a list's `ul`/`tbody` and its first 12 children come in one by one (rows only fade)
  - `motion-bar`: Dashboard bar lists
  - `motion-press`: tap feedback
  - `row-flash`: a Surat / Rekod Bayaran row (and its phone card) just added blinks in the accent tint 3 times over 3.6s (a steady tint under reduced motion). `useRowFlash()` ([lib/use-row-flash.ts](lib/use-row-flash.ts)): the page calls `flash(key)` after saving (the BIL from `POST /api/surat`, the `id` that `POST /api/bayaran` now returns); once the refreshed, filtered list holds it, the page turns to the page with it and scrolls the row into view. `SuratList` takes `flashBil`, `BayaranTable` `flashId`
  - Dialogs slide up as a sheet on phones and zoom on desktop; the nav drawer animates out
  - Entrances use fill-mode `backwards` so no transform stays behind; `prefers-reduced-motion` turns all of it off except spinners

## Environment Setup

### Required Environment Variables

Create a `.env.local` file in the project root:

```env
# ImgBB API for image uploads
NEXT_PUBLIC_IMGBB_API_KEY="your_imgbb_api_key"

# Password reset emails (Resend). Off unless NEXT_PUBLIC_PASSWORD_RESET="on"; RESEND_FROM must use a domain verified in Resend
NEXT_PUBLIC_PASSWORD_RESET="off"
RESEND_API_KEY="re_..."
RESEND_FROM="Sistem Surat & Bayaran <noreply@your-domain>"
NEXT_PUBLIC_SITE_URL="https://crudladang.vercel.app"

# Session cookie signing (recommended; falls back to SUPABASE_SERVICE_ROLE_KEY)
SESSION_SECRET="a-long-random-string"

# Supabase (Primary Database)
NEXT_PUBLIC_SUPABASE_URL="https://your-project.supabase.co"
SUPABASE_SERVICE_ROLE_KEY="your_service_role_key"
NEXT_PUBLIC_SUPABASE_ANON_KEY="your_anon_key"

# Google Sheets (Legacy - Kept as backup)
GOOGLE_SHEET_ID="your_google_sheet_id"
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nyour_private_key\n-----END PRIVATE KEY-----"
GOOGLE_CLIENT_EMAIL="your_service_account_email@project.iam.gserviceaccount.com"
```

### Supabase Setup

1. **Create Database Schema**
   - Run the SQL in [supabase-schema.sql](supabase-schema.sql) in Supabase SQL Editor
   - Creates all 12 tables with proper relationships and indexes

2. **Setup RBAC Tables**
   - Run the SQL in [rbac-schema.sql](rbac-schema.sql) to create RBAC structure
   - Run [rbac-seed.sql](rbac-seed.sql) to populate default roles and permissions

3. **Verify Tables Created**
   - Check Supabase Table Editor for all tables
   - Verify Row Level Security (RLS) is disabled (service role bypasses RLS)

4. **Migration from Google Sheets** (Optional)
   - If migrating from Google Sheets, use migration script: `npx tsx scripts/migrate-to-supabase.ts`
   - See [SUPABASE_SETUP.md](SUPABASE_SETUP.md) for detailed instructions

## Development Guidelines

### Working with Supabase

1. **Database Operations**
   - All CRUD operations go through [lib/supabase-db.ts](lib/supabase-db.ts)
   - Use helper functions: `getAllSurat()`, `addSurat()`, `updateSurat()`, `deleteSurat()`
   - Never access database directly from components - always use API routes

2. **Date Handling**
   - Database stores dates in `YYYY-MM-DD` format
   - Display shows dates in `DD/MM/YYYY` format
   - Use `formatDateToDB()` and `formatDateFromDB()` helpers

3. **Error Handling**
   - Supabase operations include comprehensive error handling
   - Display user-friendly error messages
   - Log errors to console for debugging

4. **Audit Logging**
   - Payment operations automatically logged to `audit_bayaran` table
   - No manual logging required

### Adding New Features

1. **Page Structure**
   - Follow existing patterns in [app/dashboard/](app/dashboard/)
   - Use shadcn/ui components from [components/ui/](components/ui/)
   - Create feature-specific components in [components/](components/)

2. **TypeScript Types**
   - Define types in [types/](types/) directory
   - Export types for reuse across components

3. **API Routes**
   - Follow Next.js App Router conventions in [app/api/](app/api/)
   - **IMPORTANT**: Next.js 15 requires `params` in dynamic routes to be awaited:
   ```typescript
   export async function GET(
     request: Request,
     { params }: { params: Promise<{ id: string }> }
   ) {
     const { id } = await params
     // ...
   }
   ```

4. **Form Validation**
   - Use React Hook Form + Zod
   - Define schemas in [types/](types/) directory
   - Example: [types/bayaran-schema.ts](types/bayaran-schema.ts)

### Authentication Integration

1. **Using the Auth Hook**
   ```typescript
   import { useAuth } from "@/lib/auth-provider"

   const { user, login, logout, refreshPermissions, loading } = useAuth()
   ```

2. **Protected Routes**
   - Use layout wrapper: [app/dashboard/layout.tsx](app/dashboard/layout.tsx)
   - Redirects unauthenticated users to login

3. **Permission Checks**
   ```typescript
   import { hasPermission, canView, canEdit } from "@/lib/rbac"

   // Check specific permission
   if (hasPermission(user.permissions, { resource: 'surat', action: 'edit' })) {
     // Show edit button
   }

   // Convenience functions
   if (canView(user.permissions, 'bayaran')) {
     // Show bayaran section
   }
   ```

4. **Legacy Role Checks**
   ```typescript
   // For backward compatibility
   if (user?.role === "semua" || user?.role === "admin") {
     // Admin-only feature
   }
   ```

### Error Handling

1. **API Error Handling**
   - Return appropriate HTTP status codes
   - Include error details in response body
   - Log errors server-side

2. **Client Error Handling**
   - Show toast notifications for user feedback
   - Display inline error messages in forms
   - Gracefully handle network errors

3. **Database Error Handling**
   - Catch Supabase errors
   - Handle unique constraint violations
   - Handle foreign key violations

## Navigation and UI Patterns

### Role-Based Navigation

The sidebar navigation ([components/dashboard/sidebar.tsx](components/dashboard/sidebar.tsx)) uses permission-based filtering:

```typescript
// RBAC permission check (primary)
if (user?.permissions && user.permissions.length > 0) {
  return hasPermission(user.permissions, item.requiredPermission)
}

// Fallback to legacy role check
if (item.legacyRoles && user?.role) {
  if (user.role === "KEWANGAN") {
    return item.name === "Bayaran"
  }
  return item.legacyRoles.includes(user.role)
}
```

### Query Parameter Navigation

The application uses query parameters for navigation tracking:

- **Setup Fail Access**: Navigate with `?from=surat` to enable back button
- **Implementation**:
  ```typescript
  // In source page
  <Link href="/dashboard/tetapan?from=surat">Setup Fail</Link>

  // In destination page
  const searchParams = useSearchParams()
  const fromSurat = searchParams.get("from") === "surat"
  {fromSurat && <Button onClick={() => router.back()}>Kembali</Button>}
  ```

### Fail (File) Selection UI

When users add new Surat records:
- If no Fail options exist for selected unit, display helper text with link to Setup Fail
- Link styling: Bold red text (`text-red-600 hover:text-red-700 font-bold`)
- Link includes query parameter for back navigation
- Implementation in both Add and Edit Surat dialogs

## Share Link Feature (Pautan Kongsi)

### Overview

The Share Link feature allows admin users (role "semua") to generate secure, shareable links for filtered payment records. These links can be shared with external parties for read-only access to specific payment data.

### Key Features

- **Role-Based Access**: Only "semua" role can create and manage share links
- **Multiple Filters**: Support for filtering by category, contract, area, status, contractor, and date range
- **Optional Expiry**: Links can have expiry dates or be permanent
- **Access Tracking**: Tracks how many times each link has been accessed
- **URL Encoding**: Uses random 12-character IDs to prevent manipulation
- **Public Access**: No authentication required to view shared links
- **Responsive Design**: Desktop and mobile-optimized views

### Architecture

#### Database Structure

**`share_links` Table**:
- `id` (UUID) - Primary key
- `link_id` (TEXT) - Unique random 12-character string
- `filter_json` (JSONB) - Filter criteria
- `created_by` (TEXT) - Name of user who created the link
- `created_at` (TIMESTAMP) - Creation timestamp
- `expires_at` (TIMESTAMP) - Expiry timestamp (optional)
- `description` (TEXT) - User-provided description (optional)
- `access_count` (INTEGER) - Number of times link was accessed

#### Filter JSON Structure

```json
{
  "kategori": ["PERTANIAN AM", "KONTRAK"],
  "noKontrak": ["K001", "K002"],
  "kawasan": ["LADANG A", "LADANG B"],
  "statusBayaran": ["DALAM PROSES"],
  "namaKontraktor": ["CONTRACTOR SDN BHD"],
  "dateRange": {
    "from": "2025-01-01T00:00:00.000Z",
    "to": "2025-12-31T23:59:59.999Z"
  }
}
```

### Components

#### Admin Components (Role "semua" only)

1. **ShareLinkForm** ([components/share/ShareLinkForm.tsx](components/share/ShareLinkForm.tsx))
   - Multi-filter selection interface
   - Optional expiry date picker
   - Optional description field
   - Fetches form options from `/api/bayaran-form-data`
   - Validates at least one filter is selected

2. **ShareLinkTable** ([components/share/ShareLinkTable.tsx](components/share/ShareLinkTable.tsx))
   - Displays list of all share links
   - Shows link ID, filters, creator, dates, access count, status
   - Actions: Copy link, Open in new tab, Delete
   - Status badges: "Aktif" (green) or "Tamat Tempoh" (red)

3. **FilterSummaryBadges** ([components/share/FilterSummaryBadges.tsx](components/share/FilterSummaryBadges.tsx))
   - Displays active filters as badge pills
   - Used in both admin and public views
   - Shows filter values in readable format

#### Public Components

4. **PublicBayaranTable** ([components/share/PublicBayaranTable.tsx](components/share/PublicBayaranTable.tsx))
   - Simplified read-only payment table
   - Desktop: Full table with essential columns
   - Mobile: Card-based layout
   - No action buttons or edit capabilities

### API Routes

#### Admin Routes (Auth Required)

- `GET /api/share-link` - Fetch all share links ([app/api/share-link/route.ts](app/api/share-link/route.ts))
- `POST /api/share-link` - Create new share link
- `DELETE /api/share-link/[id]` - Delete share link ([app/api/share-link/[id]/route.ts](app/api/share-link/[id]/route.ts))

#### Public Routes (No Auth)

- `GET /api/share-link/[id]` - Get link details (checks expiry)
- `POST /api/share-link/[id]/increment` - Increment access count ([app/api/share-link/[id]/increment/route.ts](app/api/share-link/[id]/increment/route.ts))

### Usage Flow

#### Creating a Share Link

1. Admin navigates to Tetapan > Pautan Kongsi tab
2. Selects desired filters (kategori, kontrak, kawasan, etc.)
3. Optionally sets expiry date and description
4. Clicks "Jana Pautan" button
5. System generates random link ID
6. Link is automatically copied to clipboard
7. Link appears in the share links table

#### Accessing a Share Link

1. User visits `https://crudladang.vercel.app/share/[linkId]`
2. System fetches link details and checks validity
3. If valid, increments access count
4. Fetches all payment records from database
5. Applies filters specified in the link
6. Displays filtered results in read-only table
7. Shows filter criteria and expiry info (if any)

### Integration Points

#### Tetapan Page

- Tab "Pautan Kongsi" in [app/dashboard/tetapan/page.tsx](app/dashboard/tetapan/page.tsx)
- Only visible to users with role "semua"
- Fetches share links on mount
- Handles create and delete operations
- Displays success/error toasts

#### Supabase Functions

- `getAllShareLinks()` - Fetches all links from `share_links` table
- `getShareLinkById(id)` - Fetches single link by ID
- `addShareLink(data)` - Creates new link with generated ID
- `deleteShareLink(id)` - Removes link from table
- `incrementShareLinkAccess(id)` - Updates access count

### Security Considerations

1. **Random Link IDs**: 12-character UUIDs prevent guessing
2. **Expiry Enforcement**: Backend validates expiry before serving data
3. **Read-Only Access**: Public page has no mutation capabilities
4. **Role-Based Management**: Only "semua" role can create/delete links
5. **No Sensitive Data**: Public view shows filtered subset only

### URL Patterns

- Admin management: `https://crudladang.vercel.app/dashboard/tetapan` (Tab: Pautan Kongsi)
- Public share link: `https://crudladang.vercel.app/share/[linkId]`
- Example: `https://crudladang.vercel.app/share/a1b2c3d4e5f6`

### Error Handling

- **404**: Link not found or invalid ID
- **410**: Link has expired
- **500**: Server error (Database access issues)
- Public page shows user-friendly error messages
- Admin operations show toast notifications

## Page Structure

### Dashboard Pages

1. **Main Dashboard** ([app/dashboard/page.tsx](app/dashboard/page.tsx)) - Dashboard and Statistik in one page
   - Bayaran / Surat toggle (each shown only with that page's permission) and a period filter (12 bulan, tahun ini, semua)
   - Filters for every chart, in the period row: Bulan (both views; the months with records in the period, newest first, `monthOptions()` / `monthOf()` in [lib/dashboard-stats.ts](lib/dashboard-stats.ts)), and for Bayaran Kawasan (Daripada) and Kategori (saved in localStorage `dashboard:kontrak:kawasan` / `dashboard:kontrak:kategori`; a saved choice with no records in the period falls back to all). The page narrows `bayaran` / `surat` before `bayaranStats()` / `suratStats()`, so KPIs and all charts follow; the kontrak detail still lists every bayaran of the kontrak. The PDF button keeps its own kawasan choice
   - Layout is a bento grid (`BENTO`: 2 columns, 4 from `xl`): 4 KPI tiles (`KpiTile` in [components/dashboard/charts.tsx](components/dashboard/charts.tsx)), the monthly chart over 3 columns with Tempoh bayaran (Tertunggak) beside it over 2 rows, then kawasan / kategori / kontraktor, Status bayaran | Penerimaan bayaran, and Bayaran mengikut No Kontrak full width. Surat: KPI tiles, monthly over 3 with Umur surat beside it over 2 rows, then status / PIC / unit
   - Penerimaan bayaran (right of Status bayaran): records received (not batal) per No Kontrak ("Tanpa No Kontrak" for none) or Kategori, switch saved in localStorage `dashboard:penerimaan:ikut`; bars are the record count with the RM total (`penerimaanKontrak` / `penerimaanKategori` from `bayaranStats()`, top 8 + Lain-lain)
   - Bayaran: KPIs, monthly paid vs unpaid value, Bayaran mengikut No Kontrak ([components/dashboard/kontrak-chart.tsx](components/dashboard/kontrak-chart.tsx): a list with a thin paid / unpaid bar under each no kontrak (bar length = Jumlah Bayaran / Nilai Kontrak, full at 100% and above; a kontrak without Nilai Kontrak is measured against the largest in the list), per kawasan + no kontrak from `kontrakBayaran()`, following the Dashboard's Kawasan / Kategori / Bulan filters, % of Nilai Kontrak from `kontrakInfoByKawasan`, top 10 with "Tunjuk semua"; records without a no kontrak and batal are left out; clicking a kontrak opens `KontrakDetailDialog` ([components/dashboard/kontrak-detail-dialog.tsx](components/dashboard/kontrak-detail-dialog.tsx)): No PO beside No Kontrak in the title (`noPo` in `kontrakInfoByKawasan`, "-" when empty); the contractor name under it is a button that opens a popover with its No Vendor, Nama Akaun, Nombor Akaun and Jenis Bank from `GET /api/kontraktor/maklumat?nama=` (users who see Rekod Bayaran or the Kontrak / Kontraktor tab; 404 "Kontraktor tiada dalam senarai Kontraktor" when the name is not in Kerja → Kontraktor); all its non-batal bayaran of any period with Bayaran Ke, Jenis, Nilai, Wang Tahanan, Status and totals, Nilai Kontrak, the kontrak's WCP (`wcp` in `kontrakInfoByKawasan`), Jumlah WCP dibayar; a Share button draws a card image of the detail ([lib/kontrak-share.ts](lib/kontrak-share.ts) `kontrakShareImage()`), uploads it to ImgBB and opens WhatsApp with `kontrakShareText()` and the image link (text only if the image fails); each ID opens `/dashboard/bayaran?buka=<id>&dari=dashboard`, where the Bayaran page opens that Rekod Bayaran (Edit works as usual) and closing it goes back to the Dashboard, which reopens the kontrak (sessionStorage `dashboard:kontrak:buka`); to open without waiting for `/api/bayaran`, the Dashboard prefetches the route while the detail is open and hands its rows over in sessionStorage (`saveBayaranSeed()` / `takeBayaranSeed()` in [lib/bayaran-seed.ts](lib/bayaran-seed.ts), 2 min, read once), the Bayaran page then refreshes them; and Peratus Bayaran = Σ(nilai + wang tahanan) of every bayaran except WCP and WANG TAHANAN (release) / Nilai Kontrak, from `kontrakDetail()`), "Tempoh bayaran (Tertunggak)" (unpaid ageing counted from Tarikh Terima or Tarikh Hantar Kewangan, switch saved in localStorage `dashboard:tertunggak:dari`; records not sent are left out of the latter), value by kawasan/kategori/kontraktor, status. The process funnel and unpaid-by-penerima charts were removed (still computed in `bayaranStats()`)
   - Surat: KPIs, monthly masuk vs keluar, status, open-letter ageing, "Surat tertunggak mengikut PIC" (every surat not SELESAI, BATAL included), by unit. Only the user's own unit (unit = role, ignoring case) via `suratForRole()`, except `SEMUA_UNIT_ROLES` (semua, Super Admin, admin, PENGURUS); the header then shows "Unit <role>"
   - Aggregations are pure functions in [lib/dashboard-stats.ts](lib/dashboard-stats.ts)
   - "PDF" button (Bayaran view, [components/dashboard/dashboard-pdf-dialog.tsx](components/dashboard/dashboard-pdf-dialog.tsx)): Dashboard Bayaran as an A4 portrait PDF for the current period, for one kawasan or "Semua kawasan (ikut kawasan)" (a summary per kawasan, then each kawasan on its own page). Per kawasan: KPIs, bayaran per no kontrak (+ a "Tanpa No Kontrak" line, % Nilai Kontrak), kategori, status, Tempoh bayaran (Tertunggak) from Tarikh Terima and from Tarikh Hantar Kewangan. Built by `laporanDashboardPdf()` in [lib/laporan-dashboard.ts](lib/laporan-dashboard.ts) from the same `bayaranStats()` / `kontrakBayaran()`, reusing the PDF helpers exported from [lib/laporan.ts](lib/laporan.ts); "≤" is written "Hingga" (no glyph in the PDF font)

2. **Surat (Letters)** ([app/dashboard/surat/page.tsx](app/dashboard/surat/page.tsx))
   - Full CRUD operations
   - Search, filter, pagination; `*135` lists only BIL 135 and Enter opens it (notes still link with `#123`)
   - Status tracking
   - Reference linking

3. **Bayaran (Payments)** ([app/dashboard/bayaran/page.tsx](app/dashboard/bayaran/page.tsx))
   - Payment record management
   - Search ([lib/bayaran-search.ts](lib/bayaran-search.ts)): `*119` lists only record 119 and Enter opens it; a plain number also matches the ID and Nilai Bayaran
   - Without a date range the list shows only this year and last year (by Tarikh Terima); a search looks through every year, so older records (e.g. 2024) are still found. Picking a date range in the header calendar replaces the year limit
   - Bulk status updates
   - Audit trail
   - Export functionality

3a. **Kerja** ([app/dashboard/kerja/page.tsx](app/dashboard/kerja/page.tsx)) - nav item between Bayaran and Pengguna; BoardUI underline tabs Rumusan (default), Kontrak and Kontraktor
   - Rumusan (users who see Bayaran): bayaran per kontrak from `/api/bayaran` with a period (12 bulan, tahun ini, semua), a Kawasan filter (localStorage `kerja:rumusan:kawasan`) and, right of it, a Status kontrak filter (Semua status / AKTIF / SELESAI / TIDAK AKTIF, localStorage `kerja:rumusan:status`; the status comes from `kontrakInfoByKawasan`, so a kontrak not in Kerja → Kontrak shows only under Semua status) and, right of Status, a Kategori filter (Semua kategori, the kategori of the kontrak (`kontrakInfoByKawasan`) and the bayaran, ordered by `KONTRAK_KATEGORI`, plus "Tanpa kategori"; a kontrak's kategori comes from Kerja → Kontrak first, else the bayaran's; localStorage `kerja:rumusan:kategori`, a saved kategori no longer listed falls back to all; on phones Kawasan takes a full row with Status | Kategori under it). Every card follows them, Sebutharga cards included: KPI tiles (Kontrak dibayar, Jumlah bayaran, Sudah / Belum dibayar, from `kontrakBayaran()`), the Dashboard's `KontrakChart` (detail dialog, opening a Rekod Bayaran and coming back reopens the kontrak via its `openKey` prop, here sessionStorage `kerja:kontrak:buka`), then two Sebutharga cards built from the kontrak list, not only from bayaran: every kontrak of kategori SEBUTHARGA in Kerja → Kontrak (plus kontrak whose bayaran carry that kategori), including those with no bayaran yet (shown "Belum ada permohonan bayaran", RM 0, and counted as "N belum mohon bayaran"); bayaran amounts follow the period: "Kerja Sebutharga" (`SebuthargaRingkasan`: kontrak count, Jumlah / Sudah / Belum dibayar, % dituntut of the Nilai Kontrak of kontrak that have one (red above 100%), and a paid / unpaid bar per Jenis Kerja, SEBUTHARGA KAWASAN / NEGERI) and a second `KontrakChart` "Sebutharga mengikut No Kontrak" (`openKey` `kerja:sebutharga:buka`, given the kontrak through `KontrakChart`'s `rows` prop, which replaces the rows built from `bayaran`; the detail dialog says "Belum ada permohonan bayaran bagi kontrak ini" for a kontrak with none); then bar lists by kawasan (all kawasan only), kategori and kontraktor (top 8 + Lain-lain). Rumusan loads `/api/bayaran-form-data` once and passes `kontrakInfoByKawasan` to both charts (`KontrakChart`'s `info` prop skips its own fetch; `title` / `caption` / `empty` props too); `kontrakInfoByKawasan` entries now carry `jenisKerja`, `kategori`, `status` (AKTIF when any row of the kontrak is AKTIF), `namaKontraktor` and `noPo`
   - Kontrak / Kontraktor: `KontrakManager` / `KontraktorManager`, moved from Tetapan; still gated by `tetapan:tab_kontrak` / `tab_kontraktor` (`tetapanTabs()`) and writes by `tetapan:edit`, so roles and API routes are unchanged

3b. **Download** ([app/dashboard/download/page.tsx](app/dashboard/download/page.tsx)) - nav item before Tetapan, shown with `surat:view` or `bayaran:view` (legacy KEWANGAN too)
   - Mingguan (Isnin–Ahad) / Bulanan period with prev/next, a date or month picker and Minggu ini / Bulan ini
   - Laporan Surat (by tarikh; Bil, Tarikh, Kategori, Perkara, Unit / PIC, Status; users other than `semua` / `PENGURUS` get their own unit only, as on the Surat page) and Laporan Rekod Bayaran (by tarikh terima; ID, Tarikh Terima, Daripada, Perkara, Bayaran Ke, Nilai, No Kontrak, Kontraktor, Status Bayaran, with a Jumlah row)
   - A4 portrait PDFs made in the browser with jsPDF + jspdf-autotable (loaded on demand) in [lib/laporan.ts](lib/laporan.ts): header with period and generator, repeated table head, Disemak Oleh / Disahkan Oleh block (Nama, Jawatan, Tarikh) after the table, "Halaman x / y" footer. The built-in PDF font has no en dash, so PDF text uses "hingga"

4. **Pengguna (Users)** ([app/dashboard/pengguna/page.tsx](app/dashboard/pengguna/page.tsx))
   - User management
   - Role assignment
   - Permission management
   - PIC mapping

5. **Tetapan (Settings)** ([app/dashboard/tetapan/page.tsx](app/dashboard/tetapan/page.tsx))
   - Status configuration
   - Unit PIC management
   - Kontrak and Kontraktor are no longer tabs here (moved to Kerja); the page filters them out of `tetapanTabs()`
   - Fail/file setup
   - Share links management

### Auth Pages

- **Login** ([app/login/page.tsx](app/login/page.tsx)) - "Ingat log masuk di pelayar ini" (ticked by default, [lib/remember-login.ts](lib/remember-login.ts)): the ID is kept in localStorage `auth:remember` and filled in next time; the password is never stored by the app, it goes to the browser password manager via the Credential Management API (`PasswordCredential`, Chrome / Edge / Android) and is filled back silently; Safari / iOS fill it from Keychain through `autocomplete`. Unticking forgets the ID and calls `preventSilentAccess()`
- **Forgot Password** ([app/forgot-password/page.tsx](app/forgot-password/page.tsx))
- **Reset Password** ([app/reset-password/page.tsx](app/reset-password/page.tsx))
- **Change Password** ([app/change-password/page.tsx](app/change-password/page.tsx))

### Public Pages

- **Share Link View** ([app/share/[id]/page.tsx](app/share/[id]/page.tsx)) - scrolls its own `h-dvh overflow-y-auto` wrapper, because [app/globals.css](app/globals.css) locks `html, body` scrolling below 768px (pages outside the dashboard shell need their own scroll area)

## Component Structure

### Feature Components

1. **Bayaran Components** ([components/bayaran/](components/bayaran/))
   - `AddEditForm.tsx` - Add/Edit payment form in three numbered sections (Maklumat Bayaran, Proses Ladang, Kewangan); Daripada is a Select of the kawasan in Tetapan → Kawasan (`kawasanList` from `/api/bayaran-form-data`; an older record's Daripada not in the list stays selectable, marked "tiada dalam senarai Kawasan"), with a + button that opens `KawasanFormDialog` and picks the new kawasan (shown to users with `bayaran:create` or Tetapan admins, the same rule `POST /api/kawasan` uses); later sections show a hint until the earlier date is filled; KEWANGAN/PENERIMA edits are locked except status bayaran, tarikh bayar, baucer. Jenis Bayaran sits right of Tarikh Terima (KEMAJUAN by default for a new record; an older record without one stays empty when edited). The Kategori list never offers PIECERATE (it is a Jenis Bayaran; an older record keeps its own). LEBIH 5K hides and clears Kategori and No Kontrak and shows a searchable Nama Kontraktor combobox (Popover + Command) of every contractor in Kerja → Kontraktor (`kontraktorList` from `/api/bayaran-form-data`, names only; required for a new record when the list has names); leaving PIECERATE / LEBIH 5K clears the name. PIECERATE hides Kategori (set to PIECERATE) and swaps No Kontrak for a Nama Kontraktor select listing only the contractors of the Daripada's AKTIF kontrak with kategori PIECERATE (`piecerateKontraktor[kawasan]` from `/api/bayaran-form-data`; a new record fills in a kawasan's only one and follows Daripada changes; required only when the kawasan has one; an edited record keeps its name); leaving PIECERATE clears them; the routes keep that name only for PIECERATE (others are looked up from the kontrak). Kategori and No Kontrak (and, for LEBIH 5K / PIECERATE, the Nama Kontraktor that replaces them) sit at the end of section 1, under No Invois | No MIGO (GR). Kategori (left) is picked before No Kontrak (right): Kategori lists the kategori of the Daripada's open contracts, No Kontrak only that kategori's contracts (each kontrak has one kategori; a kategori with one contract fills it in; an older record keeps its values). For KEMAJUAN only (other jenis hide it and clear the value, also in the routes), a "Wang Tahanan" tick under Nilai Bayaran shows a Wang Tahanan RM field between Nilai Bayaran and Bayaran Ke (optional; unticking clears it, an edited record with a value starts ticked; on phones Bayaran Ke drops to the next row). An "Akhir" tick under Bayaran Ke (`bayaranAkhir`, KEMAJUAN only; other jenis hide and clear it) marks the last kemajuan payment; Rekod Bayaran, the kontrak detail and its share show "(Akhir)" after Bayaran ke-N. WCP hides and clears Bayaran Ke. Required: Daripada, Tarikh Terima, Perkara; a new record also needs Jenis Bayaran, Nilai Bayaran (> 0), Bayaran Ke (not for WCP) and Nama Kontraktor for PIECERATE, otherwise, when there is something to pick, Kategori then No Kontrak (`bayaranFormErrors()` in [types/bayaran-schema.ts](types/bayaran-schema.ts), errors per field after Simpan). `POST /api/bayaran` enforces Perkara / Nilai / Bayaran Ke (unless WCP) with `BayaranBaruSchema`; edits of older records are not held to them
   - `BayaranTable.tsx` - BoardUI table (md+: ID, Terima, Perkara, Nilai, Kontraktor from xl, Status with stage dots) and neutral phone cards; rows are not tinted. `table-fixed`: ID 64, Terima 128, Nilai 136, Status 150 and Kontraktor 200 (240 from 2xl) keep their widths and Perkara takes all the rest; the Kontraktor column shows from `xl` only, below that the name folds into the Perkara cell (so iPad landscape gives Perkara ~400px)
   - `BayaranHeader.tsx` - Header with bulk actions; the X in the search box (`clearSearch`) empties the search, so its filter goes too, and closes the box (the Surat page does the same)
   - `BulkEditDialog.tsx` - Bulk update dialog
   - `DetailDialog.tsx` - "Rekod Bayaran #…" detail. For a KEMAJUAN record (not `readOnly`) a download icon left of the audit clock (`SskButton`) makes its Borang SSK with `downloadSskPdf()`: the row under KONTRAKTOR reads NILAI BAYARAN with the record's Nilai Bayaran (`nilaiBayaran` in `SskData`; SSK from Kerja → Kontrak keeps NILAI KONTRAK), Kerja, No PR / PO and their dates from `kontrakInfoByKawasan` (now also carrying `noPr`, `tarikhMohonPr`, `tarikhTerimaPo`), Vendor No from `/api/kontraktor/maklumat`, and the record's No MIGO (GR) in section 7 (`noMigo` in `SskData`); other jenis show no button. Then: amount (with Wang Tahanan under it when set, and Jenis Bayaran and Bayaran ke-N chips), fields (incl. Kerja and Nilai Kontrak of its kontrak, from `kontrakInfo` in `/api/bayaran-form-data`, loaded on first open), tracking timeline (each date with its day under it, e.g. "(Selasa)", `hariOf()`); Padam / Tutup / Edit / Share
   - `progress.tsx` - process steps (Memo → PPN(P) → PN → Hantar → Bayar) and the `StageDots` indicator

2. **Share Components** ([components/share/](components/share/))
   - `ShareLinkForm.tsx` - Create share link form (renders the dialog body and footer; the page owns the dialog header)
   - `ShareLinkTable.tsx` - Share links management table (table from `lg`, cards below, RowActions)
   - `PublicBayaranTable.tsx` - Public payment table; a row (desktop) or card (phone) opens `DetailDialog` with `readOnly` (only Tutup: no audit, Padam, Edit or Share; Kerja / Nilai Kontrak left out since the public route has no kontrak info). Dates are DD/MM/YYYY text and nilai may carry commas, so it formats them itself
   - `FilterSummaryBadges.tsx` - Filter badges display

3. **Pengguna Components** ([components/pengguna/](components/pengguna/)) — the page uses BoardUI `Tabs`, a users table from `md` (cards below) and AlertDialogs for delete / reset password (no `confirm()`/`alert()`)
   - `UserForm.tsx` - User add/edit dialog; a new account has no password field: its first password is the staff ID and `must_change_password` forces a change on first login
   - `RoleManager.tsx` - RBAC role management; permissions dialog grouped by resource with "Pilih semua" per group
   - `UnitPicManager.tsx` - Unit PIC, listed per person (one PIC, many units). The Atur Unit dialog picks the PIC from users (`/api/auth`; non-user PICs already in `unit_pic` stay selectable, the stored spelling is reused) and multi-selects units; it saves with `PUT /api/unit-pic` `{ pic, units, previousPic? }`, which inserts missing pairs before deleting extras (and duplicates). `DELETE ?pic=` removes a person from every unit. `PATCH` `{ pic, isActive }` disables / enables a person (Nyahaktif / Aktifkan in the row menu and the Atur Unit dialog); new unit rows of a disabled PIC stay disabled. Editing a surat keeps its PIC selectable even when it is no longer listed
   - `AktivitiLog.tsx` - Pengguna → Aktiviti tab, admin / Super Admin only (`canViewAudit()`; `GET /api/aktiviti` checks `isAdminRequest()`): who keyed, edited and deleted Surat and Rekod Bayaran, newest first, from `audit_surat` + `audit_bayaran` merged by `getAktiviti()` ([lib/aktiviti.ts](lib/aktiviti.ts)). Columns Masa, Pengguna, Aktiviti, Surat / Rekod Bayaran (BIL or the bayaran `ids`, linked to `/dashboard/surat?buka=<bil>` / `/dashboard/bayaran?buka=<ids>` unless deleted), Butiran, and the changed fields on expand. Filters: pengguna, jenis, aktiviti (Dikeyin / Dikemaskini (incl. pukal) / Dipadam), dari / hingga (days in Malaysia time); 50 per page with "Muat lagi" (`sebelum` cursor)
   - Role & Permissions groups permissions as Dashboard, Surat, Rekod Bayaran, Kerja, Pengguna, Tetapan (view, create, edit, delete first). Kerja is not a resource: `withKerjaGroup()` in `RoleManager.tsx` moves `tetapan:tab_kontrak` / `tab_kontraktor` out of Tetapan into it ("Akses tab Kerja"; Rumusan follows Lihat Rekod Bayaran); descriptions from [update-permissions-kerja.sql](update-permissions-kerja.sql). Names and descriptions come from [update-permissions-terkini.sql](update-permissions-terkini.sql), which also removed the unused `bayaran:approve` and `statistik:view`
   - Tetapan tab access per role: `tetapan:tab_setup_fail`, `tab_setup_locker`, `tab_pautan_kongsi`, `tab_kontrak`, `tab_kontraktor`, `tab_kawasan` from [add-tetapan-tab-permissions.sql](add-tetapan-tab-permissions.sql) (existing roles were seeded with the tabs they had: Setup Fail / Setup Locker with `tetapan:view`, all with `manage_all_units`), shown in the Tetapan group under "Akses tab Tetapan". `tetapanTabs()` ([lib/tetapan-tabs.ts](lib/tetapan-tabs.ts)): a role with any `tab_*` sees exactly those tabs (the first one opens; none → a "Hubungi pentadbir" note); a role with none keeps the old rule (Setup Fail and Setup Locker, the rest with `manage_all_units`); legacy users: semua / Super Admin all. The Kontrak / Kontraktor / Kawasan / Pautan Kongsi routes check it with `requireTetapanTab()` ([lib/server-auth.ts](lib/server-auth.ts); writes also need `tetapan:edit`): `/api/kontraktor` and `GET`/`POST /api/kawasan` also accept the Kontrak tab (its form lists and adds them). `manage_all_units` still decides unit scope in Setup Fail / Setup Locker
   - Dialog frame classes and `FormField` are shared from [components/dashboard/form-field.tsx](components/dashboard/form-field.tsx)

4. **Dashboard Components** ([components/dashboard/](components/dashboard/))
   - `app-shell.tsx` - BoardUI page frame: sidebar from `lg`, drawer below, `NavTrigger` for iPad portrait. A pointer-down in `<main>` fires `SIDEBAR_COLLAPSE_EVENT`, which collapses the expanded desktop sidebar (saved in localStorage `sidebar:collapsed`); the drawer closes on its backdrop
   - `bottom-tab-bar.tsx` - iPhone (below `sm`) bottom tab bar; "Lagi" opens the drawer
   - `sidebar.tsx` - Navigation sidebar and `useNavigation()` (RBAC-filtered nav items)
   - `row-actions.tsx` - "…" row menu (BoardUI Dropdown)
   - `date-range-filter.tsx` - `DateRangeFilter`: header calendar button for Surat (tarikh) and Rekod Bayaran (tarikh terima). A one-month react-aria `RangeCalendar` (BoardUI `MonthPanel`, Malay via the app's `ms-MY` I18nProvider) with quick ranges (Hari ini, 7 hari lepas, Bulan ini, Bulan lepas, Tahun ini) and Kosongkan / Guna; `inRange()` compares whole days. Pages keep the range as `[from, to]`
   - `header.tsx` - Page header
   - `komen-notifier.tsx` - `KomenNotifier` (in [app/dashboard/layout.tsx](app/dashboard/layout.tsx)): on opening the app (and on returning to the tab after 5 min) shows unread komen per surat with Buka komen (goes to `/dashboard/surat?komen=<bil>`, or `KOMEN_OPEN_EVENT` when already there) / Abaikan / Abaikan semua

5. **Surat Components** ([components/surat/](components/surat/))
   - `SuratList.tsx` - BoardUI table (md+: Bil, Tarikh, Perkara, Unit/PIC from lg, Status, Ref) and compact neutral cards (phones) with pagination; status shows as a chip, rows are not tinted; a BATAL surat shows its Bil in red (`text-text-destructive`) and its Tarikh and Perkara in grey (`text-text-tertiary`), table and cards (`isBatal()`)
   - `SuratDetailDialog.tsx` - "Maklumat Surat #…" dialog (Tutup / Respon / Edit / Share); the Daripada / Kepada field is labelled "Daripada" for MASUK and "Kepada" for KELUAR. "Respon To Bayaran" (`onRespondBayaran`) shows only for a MASUK surat whose Daripada is a kawasan in Tetapan → Kawasan (case-insensitive; names from `GET /api/kawasan/nama`, open to signed-in users) and for users who may add a Rekod Bayaran (`bayaran:create`; legacy semua / PERLADANGAN). It saves Daripada (the kawasan's spelling), Tarikh Terima (the surat's tarikh) and Perkara with `saveBayaranPrefill()` ([lib/bayaran-prefill.ts](lib/bayaran-prefill.ts), sessionStorage, 2 min, read once) and goes to `/dashboard/bayaran?tambah=surat`, which opens Tambah Rekod Bayaran filled in. Saving that record sends `dariSuratBil`; `POST /api/bayaran`, after the bayaran is saved, calls `selesaikanSuratDariBayaran()` ([lib/supabase-db.ts](lib/supabase-db.ts)): a MASUK surat not yet SELESAI becomes SELESAI with today's tarikh selesai (Asia/Kuala_Lumpur), logged to `audit_surat` as "Respon To Bayaran"; the reply's `suratSelesai` adds "Surat #N kini SELESAI" to the toast. Closing the form without saving forgets the surat. Maklumat Surat shows "Reference Bayaran" (`bayaranRefs`) as `Bayaran: #id` chips; with `bayaran:view` (`onBayaranClick`) a chip goes to `/dashboard/bayaran?buka=<id>&dari=surat`, and closing that Rekod Bayaran goes back to the Surat page, which reopens the surat (sessionStorage `surat:buka`)
   - `SuratFormDialog.tsx` - Tambah and Edit Surat form (one component, `mode` add/edit): Maklumat Surat on the left, Tindakan / Status / Nota stacked on the right (one column on phones); the page keeps form state, validation and saving. Kaedah (MELALUI EMEL by default / SERAHAN TANGAN) sits under Kategori; ticking "Untuk Makluman" in Status sets SELESAI with today's tarikh selesai and locks the status (unticking restores the surat's own status, or BELUM PROSES). Choosing SELESAI in Status fills an empty Tarikh Selesai with today (still editable). Perkara is a wrapping textarea with its own suggestion list. A Respon starts as the opposite kategori of the surat it answers (MASUK → KELUAR, status SELESAI) and offers "Salin perkara surat #N"
   - `KomenThread.tsx` - Komen in Maklumat Surat (replaced Komen Pengurus): every signed-in user reads and adds komen with their name; the author or an admin can delete one; Ctrl/Cmd+Enter sends. Opening it marks this surat's notifications read. The row menu "Komen" opens Maklumat Surat with the box focused; the list shows the newest komen and the count; the share image shows the newest komen
   - `bil-links.tsx` - renders notes as plain text with `#123` as buttons; never render notes as HTML. Built on `LinkedText` ([components/shared/linked-text.tsx](components/shared/linked-text.tsx))
   - **Tags** ([lib/tags.ts](lib/tags.ts)): `#` + a letter, no space (`#insentif`, at least 2 characters, letters/digits/`-`/`_`, case-insensitive) is a tag; `#123` stays a record link and `#S123` (Nota Kaki) a surat link. `LinkedText` makes tags buttons that fire `TAG_EVENT` (`pickTag()`); the Surat and Rekod Bayaran pages listen, close the detail dialog and put `#tag` in the search box. The Surat search then lists surat whose Nota or any Komen carries the tag (`komenTags` from `GET /api/surat`, built in `getKomenSummary()`); the Bayaran search (`matchesBayaranSearch()`) lists records whose Nota Kaki carries it. In Nota Kaki, `#S123` opens surat 123 and `#123` opens Rekod Bayaran 123
   - `TertunggakDialog.tsx` - "Surat Tertunggak" (bell button): open surat (not SELESAI or BATAL) whose tarikh is more than 30 days ago, computed by `suratTertunggak()` in [lib/dashboard-stats.ts](lib/dashboard-stats.ts) from the loaded surat (users limited to their unit see only that unit). A Paling baru (default) / Paling lama switch orders it, remembered in localStorage (`surat:tertunggak:order`). It used to read the Google Sheets `FX` tab
   - Share (WhatsApp) image: [components/share-image-generator.tsx](components/share-image-generator.tsx) draws a BoardUI card like Maklumat Surat (status chip, kategori arrow, Daripada/Kepada, perkara, Unit/PIC/Tarikh Selesai/Reference/Fail, Nota, Komen) at 2× with a measure-then-paint layout; canvas helpers and chip hex colours are shared with the Bayaran image in [lib/share-canvas.ts](lib/share-canvas.ts). Both generators run once per record (callbacks are read through a ref) so a re-render does not upload again

6. **Tetapan Components** (`KontrakManager` / `KontraktorManager` are shown on the Kerja page) ([components/tetapan/](components/tetapan/)) — the page uses BoardUI underline `Tabs` ([components/base/tabs/tabs.tsx](components/base/tabs/tabs.tsx)); tab items are `[role=tab]` divs, not buttons
   - `BulkTableDialog.tsx` - "Mod Jadual" (an icon-only table button with a tooltip, `IconTip` in [components/shared/icon-tip.tsx](components/shared/icon-tip.tsx), beside Tambah in Setup Fail, Setup Locker, Kontrak and Kontraktor; Kontrak's "Kemas kini Bayaran" sync button is icon-only with a tooltip too): add many items at once. Cells copied from Excel / Google Sheets are pasted into any cell and fill from there (tab-separated, quoted cells allowed; rows added as needed; a header row matching the column labels is skipped); Enter moves down. Simpan POSTs each filled row to the tab's own endpoint (same checks as the single form; required columns checked first), saved rows leave the table and refused rows stay with the server's message. `toIsoDate()` turns DD/MM/YYYY into YYYY-MM-DD for Kontrak dates; non-admin units are sent as `fixed` (the user's unit)
   - `FailManager.tsx` - Tetapan → Setup Fail tab: fail list (table from `md`, cards below), one add/edit dialog; non-admin users see and add only their own unit. Users who see all units get a Unit filter, saved in localStorage (`tetapan:setup-fail:unit`) so it survives reloads; Tambah Fail prefills the filtered unit. Fail ids are the row UUIDs; `PUT`/`DELETE /api/fail/[id]` update by that id. The form starts with Unit, then Part and No. Locker as dropdowns from Setup Locker (a part with one locker fills it in; an older value not in Setup Locker stays selectable). Its Selects ignore the `""` Radix reports for a value set before the list was opened. Fails can be disabled / enabled from the row menu (`PATCH /api/fail/[id]` `{ isActive }`); a Status filter (Aktif by default, Tidak aktif (n), Semua status) next to the Unit filter chooses which show. Tambah Fail warns when an active fail has the same unit, part, locker and no fail and, if confirmed, `POST /api/fail` with `disableExisting: true` disables those (`disabledIds` in the reply)
   - `LockerManager.tsx` - Tetapan → Setup Locker tab (right of Setup Fail): Unit, Part, No. Locker and the Part badge colour (preset swatches or any colour). Writes go through `requireUnitEdit()` ([lib/server-auth.ts](lib/server-auth.ts)): `tetapan:edit`, and only the user's own unit without `tetapan:manage_all_units`
   - `part-badge.tsx` - `PartBadge` and `partWarna()`: a fail's badge colour comes from its locker (else the same part in the unit, anywhere, then the old fixed hues)
   - `KontraktorManager.tsx` - Kerja → Kontraktor tab: vendor no and bank details per contractor. Nombor Akaun is typed and shown in groups of 4 digits ("1234 2345 2345", `formatNomborAkaun()` in [lib/kontraktor-input.ts](lib/kontraktor-input.ts)); `parseKontraktorInput()` stores digits (and dashes) only. Its Tambah / Edit dialog is the exported `KontraktorFormDialog` (`onSaved` gets the saved row), also opened from Tambah / Edit Kontrak
   - `KawasanManager.tsx` - Tetapan → Kawasan tab (right of Kontraktor): Nama Kawasan and Kod Lokasi, Tambah / Edit dialog, Padam (`/api/kawasan`, `/api/kawasan/[id]`); its exported `KawasanFormDialog` is also opened from the + by Daripada in Tambah / Edit Rekod Bayaran and by Kawasan in Tambah / Edit Kontrak
   - `KontrakManager.tsx` - Kerja → Kontrak tab: manage the `kontrak` table (table from `xl`, cards below). The row menu ("…") has Edit, **Download SSK** and Padam: Download SSK makes the Borang Senarai Semak Kontrak (SSK) as an A4 portrait PDF in the browser (`downloadSskPdf()` in [lib/ssk-pdf.ts](lib/ssk-pdf.ts), jsPDF loaded on demand; file `SSK-<no kontrak or no PR>.pdf`): heading, Kerja, "FELCRA BERHAD <kawasan>", Kontraktor (Kerja, kawasan and the contractor name in bold), Nilai Kontrak under it ("RM 45,000.00" in bold, `sskNilai()`; a dotted line when empty), then sections 1–10 in a box, filled with No Kontrak, Vendor No (from `GET /api/kontraktor/maklumat`, blank when the name is not in Kerja → Kontraktor), PR No / date and PO No / date; the rest are dotted lines or blanks for each unit to fill. A **Download Excel** icon button (`RiFileExcel2Line`, left of the sync button, shown to everyone who sees the tab) opens `KontrakExcelDialog` ([components/tetapan/KontrakExcelDialog.tsx](components/tetapan/KontrakExcelDialog.tsx)): pick the Status (starts at the list's) and tick the Kategori to include (each with its count; starts at the list's kategori, or all), then `downloadKontrakExcel()` ([lib/kontrak-excel.ts](lib/kontrak-excel.ts), `write-excel-file` loaded on demand) writes `Kontrak-<kategori|Semua>[-<status>]-<yyyymmdd>.xlsx` in the browser: one row per kontrak sorted by kawasan and no kontrak, bold frozen header, columns Bil, Kawasan, No Kontrak, Status, Kategori, Jenis Kerja, Kerja, Nama Kontraktor, Kategori Kontraktor and No Vendor (from `/api/kontraktor`, blank if not listed), Nilai Kontrak / WCP ("DIKECUALIKAN") / VO as RM numbers, Nilai Bayaran (RM, every non-batal bayaran of the kontrak from `/api/bayaran`: kawasan + no kontrak, PIECERATE by kawasan + contractor; `bayaranByKontrak()`) and Status Bayaran (count per status, e.g. "SELESAI (2); DALAM PROSES (1)", or "BELUM ADA PERMOHONAN"; both blank when the user cannot read bayaran), Tarikh Mula / Akhir, Tahun, Sambung Masa (EOT), No PR / Tarikh Mohon PR, No PO / Tarikh Terima PO (dates DD/MM/YYYY). The Status filter starts at AKTIF and is saved in localStorage (`tetapan:kontrak:status`). A Kategori filter beside it (Semua kategori, `KONTRAK_KATEGORI` plus any older kategori in the table and "Tanpa kategori", each with its count under the current Status) is saved in localStorage (`tetapan:kontrak:kategori`; a saved kategori no longer in the list falls back to all); on phones both filters share the row under the search box, and the footer says "Dipaparkan N daripada M kontrak" while filtered. Tambah / Edit Kontrak is a fixed-size dialog (960×720 from `md`, 680 wide on `sm`; body scrolls; a full-width sheet on phones) in sections laid out 2 x 2 from `md` (stacked below): Maklumat Projek (rows: Kawasan | Status, Kategori | Jenis Kerja, No Kontrak; a new kontrak starts at MOHON PR, which hides No Kontrak; AKTIF is disabled in the Status list ("perlu No PO") while No PO is empty, unless the kontrak was AKTIF already; for any status but AKTIF a "!" icon (`RiErrorWarningLine` in `IconTip`) right of the Status label holds the note, e.g. "AKTIF selepas No PO diisi. Tidak dipaparkan di Tambah Rekod Bayaran.", instead of a hint under the field), and under it in the left column a "Purchase Requisition (PR)" box (No PR, Tarikh Mohon PR, required) only at MOHON PR or a "Purchase Order (PO)" box (No PO, Tarikh Terima PO, required) only at KELUAR PO; other statuses hide both, keeping their values; the list shows PR / PO under the kawasan and Mohon PR (orange) / Keluar PO (purple) chips; Mod Jadual has No PR, Tarikh Mohon PR, No PO and Tarikh Terima PO columns; Kawasan is a Select of Tetapan → Kawasan (loaded from `/api/kawasan` each time the form opens; an older value not in the list stays selectable) with a + that opens `KawasanFormDialog` outside the kontrak `<form>` and picks the new kawasan | Nilai & Tempoh (Nilai Kontrak, WCP, Tarikh Mula / Akhir, Tahun; the RM fields (Nilai Kontrak, WCP, VO; `RmInput`) format as you type, "124000.5" → "124,000.5" (digits and one dot, 2 decimals at most, caret kept), and add ".00" when left), then Kerja & Kontraktor | a "Lagi" section, collapsed each time the form opens (shows "N sambung masa" when filled): rows of Sambung Masa (EOT) date + Kali ke number, "Tambah sambung masa" adds the next kali, rows without a date are dropped on save; under them "Arahan Perubahan (VO)" with a Nilai (RM) field. The list shows VO under Nilai. The list shows the latest EOT under Tempoh. WCP shows under the Nilai in the list ("WCP dikecualikan" when exempted). A "DIKECUALIKAN" tick under the WCP input (`wcpDikecualikan`) clears and disables it; the kontrak detail and its share show Nilai WCP "Dikecualikan" (`wcpDikecualikan` in `kontrakInfoByKawasan`). No PO shows under the kawasan in the list and is searchable. A No Kontrak may appear once per kawasan, compared without spaces or case (`kontrakNoKey()` in [lib/kontrak-input.ts](lib/kontrak-input.ts): "JLNDK21/26" = "JLNDK 21/26"); the form warns under the field as you type and blocks Simpan, and `assertKontrakUnique()` rejects it on the server. Nama Kontraktor is a searchable dropdown (Popover + Command, "Cari nama kontraktor...", with Tiada first; the search clears each time it opens) of Kerja → Kontraktor. "Tambah kontraktor baru" under Nama Kontraktor opens `KontraktorFormDialog` on top of the form (rendered outside the kontrak `<form>`); the new contractor is added to the list and picked, and the kontrak form keeps what was typed. Editing a contractor name also updates the rows of the same kawasan and `no_kontrak` and their bayaran (bayaran keeps a copy of the name; when other kawasan use the number, only bayaran whose `daripada` is this kawasan are rewritten, `applyNamaKontraktor()` in [lib/supabase-db.ts](lib/supabase-db.ts)). Status is shared by rows of the same kawasan and `no_kontrak`; a kontrak without an AKTIF row is in `closedByKawasan[kawasan]` from `/api/bayaran-form-data` and is not offered in Tambah Rekod Bayaran for that kawasan (a record that already uses it keeps it). A bayaran's contractor and Kerja / Nilai Kontrak come from its own kawasan's kontrak first (`lookupNamaKontraktor()`, `kontrakInfoByKawasan`)

7. **Auth Components** ([components/auth/](components/auth/))
   - `PasswordStrengthIndicator.tsx` - Password strength meter
   - `AuthScreen.tsx` - BoardUI auth page frame and card class

### UI Components

All UI components are located in [components/ui/](components/ui/) and are based on shadcn/ui:

- Buttons, Inputs, Selects, Checkboxes, Radio Groups
- Dialogs, Alerts, Toasts
- Tables, Cards, Badges
- Forms, Labels, Validation
- Charts, Calendars, Date Pickers
- Dropdowns, Popovers, Tooltips
- Accordions, Tabs, Carousels

## API Routes Structure

### Auth Routes ([app/api/auth/](app/api/auth/))

- `/api/auth` - Main auth endpoint
- `/api/auth/login` - Login endpoint
- `/api/auth/change-password` - Change password
- `/api/auth/forgot-password` - Forgot password
- `/api/auth/reset-password` - Reset password (public)
- `/api/auth/reset-password-admin` - Admin reset password
- `/api/auth/permissions` - Fetch user permissions

### Data Routes

- `/api/surat` - Surat CRUD operations ([app/api/surat/route.ts](app/api/surat/route.ts))
- `/api/surat/[bil]` - Single surat operations ([app/api/surat/[bil]/route.ts](app/api/surat/[bil]/route.ts))
- `/api/bayaran` - Bayaran CRUD operations ([app/api/bayaran/route.ts](app/api/bayaran/route.ts))
- `/api/bayaran/[id]` - Single bayaran operations ([app/api/bayaran/[id]/route.ts](app/api/bayaran/[id]/route.ts))
- `/api/bayaran/bulk-update` - Bulk bayaran updates ([app/api/bayaran/bulk-update/route.ts](app/api/bayaran/bulk-update/route.ts))
- `/api/fail` - Fail CRUD operations ([app/api/fail/route.ts](app/api/fail/route.ts))
- `/api/fail/[id]` - Single fail operations ([app/api/fail/[id]/route.ts](app/api/fail/[id]/route.ts))

### Configuration Routes

- `/api/daripada-kepada` - Fetch daripada/kepada options ([app/api/daripada-kepada/route.ts](app/api/daripada-kepada/route.ts))
- `/api/bayaran-form-data` - Fetch form data for bayaran ([app/api/bayaran-form-data/route.ts](app/api/bayaran-form-data/route.ts))
- `/api/unit-pic` - Unit PIC management ([app/api/unit-pic/route.ts](app/api/unit-pic/route.ts)); GET is open to signed-in users (Surat form), writes need `pengguna:manage_roles`
- `/api/locker` - Locker list (signed-in users) / add; `/api/locker/[id]` edit/delete ([app/api/locker/route.ts](app/api/locker/route.ts))
- `/api/kontraktor` - Kontraktor list/add; `/api/kontraktor/[id]` edit/delete; `/api/kontraktor/maklumat?nama=` one contractor's details for the kontrak detail (also open with `bayaran:view`) ([app/api/kontraktor/route.ts](app/api/kontraktor/route.ts))
- `/api/kawasan` - Kawasan list/add; `/api/kawasan/[id]` edit/delete ([app/api/kawasan/route.ts](app/api/kawasan/route.ts)); `/api/kawasan/nama` names only, any signed-in user
- `/api/kontrak` - Kontrak list/add; `/api/kontrak/[id]` edit/delete; `/api/kontrak/sync` re-copies `nama_kontraktor` onto all bayaran ([app/api/kontrak/route.ts](app/api/kontrak/route.ts))

### RBAC Routes

- `/api/roles` - Role management ([app/api/roles/route.ts](app/api/roles/route.ts))
- `/api/permissions` - Permission management ([app/api/permissions/route.ts](app/api/permissions/route.ts))

### Share Link Routes

- `/api/share-link` - Share link CRUD ([app/api/share-link/route.ts](app/api/share-link/route.ts))
- `/api/share-link/[id]` - Single share link operations
- `/api/share-link/[id]/increment` - Increment access count

### Utility Routes

- `/api/audit` - Audit trail of one surat or bayaran, admin / Super Admin only ([app/api/audit/route.ts](app/api/audit/route.ts))
- `/api/surat-komen` - `GET ?suratId=` thread, `POST { suratId, isi }` (author from the session), `DELETE ?id=` (author or admin) ([app/api/surat-komen/route.ts](app/api/surat-komen/route.ts)); logic in [lib/surat-komen.ts](lib/surat-komen.ts)
- `/api/komen-notifikasi` - `GET` the signed-in user's unread komen, `PATCH { suratId? }` marks them read ([app/api/komen-notifikasi/route.ts](app/api/komen-notifikasi/route.ts))
- `/api/upload-image` - ImgBB image upload ([app/api/upload-image/route.ts](app/api/upload-image/route.ts))
- `/api/debug/rbac` - RBAC debug endpoint ([app/api/debug/rbac/route.ts](app/api/debug/rbac/route.ts))

## Testing and Debugging

### Debug Endpoints

- `/api/debug/rbac` - Debug RBAC permissions and roles

### Browser DevTools

- Check console for client-side errors
- Network tab for API call inspection
- Application tab for localStorage inspection

### Server Logs

- Check terminal for server-side errors
- Supabase logs in dashboard
- Vercel logs for production

## Deployment

### Vercel Deployment

The application is deployed on Vercel at: https://crudladang.vercel.app

1. **Environment Variables**
   - Add all required environment variables in Vercel dashboard
   - Ensure Supabase credentials are correct

2. **Build Settings**
   - Framework: Next.js
   - Build Command: `pnpm build`
   - Output Directory: `.next`

3. **Function Region**
   - [vercel.json](vercel.json) runs functions in `syd1` (Sydney), next to the Supabase project (`ap-southeast-2`). Every API route makes several sequential database calls, so a far region (the default `iad1`) adds ~200 ms to each one
   - `getUserPermissions()` ([lib/supabase-rbac.ts](lib/supabase-rbac.ts)) loads user → role → permissions in one query (falls back to step-by-step on error), since every guarded route calls it

4. **Domain Configuration**
   - Custom domain: crudladang.vercel.app
   - SSL certificate automatically managed

### Database Maintenance

1. **Backups**
   - Supabase provides automatic backups
   - Export data regularly for additional safety

2. **Migrations**
   - Use Supabase migrations for schema changes
   - Test migrations in staging environment first

## Troubleshooting

### Common Issues

1. **Login Fails**
   - Check Supabase credentials in `.env.local`
   - Verify `users` table has correct data
   - Check password hashing (bcrypt)

2. **Data Not Showing**
   - Verify Supabase connection
   - Check user permissions
   - Inspect API route responses

3. **Permission Errors**
   - Refresh permissions using sidebar button
   - Check RBAC configuration
   - Verify role assignments

4. **Build Errors**
   - TypeScript errors: Check type definitions
   - ESLint errors: Run `pnpm lint` to check
   - Missing dependencies: Run `pnpm install`

### Error Messages

- **"Missing Supabase environment variables"** - Check `.env.local` file
- **"Failed to fetch data from Supabase"** - Check database connection
- **"Invalid credentials"** - Check username/password
- **"Permission denied"** - Check user role and permissions

## Migration Notes

### From Google Sheets to Supabase

The application has been migrated from Google Sheets to Supabase. The Google Sheets code is preserved in [lib/google-sheets.ts](lib/google-sheets.ts) for reference and potential rollback.

**Key Changes**:
- All CRUD operations now use Supabase
- Date format handling changed (YYYY-MM-DD in DB, DD/MM/YYYY in display)
- Auto-increment BIL field using database sequence
- Password hashing with bcrypt
- RBAC implementation with permissions and roles

**Migration Script**: [scripts/migrate-to-supabase.ts](scripts/migrate-to-supabase.ts)

## Additional Resources

- **Product Requirements**: [PRD.md](PRD.md)
- **README**: [README.md](README.md)
- **Supabase Setup**: [SUPABASE_SETUP.md](SUPABASE_SETUP.md)
- **Error Documentation**: [ERROR.md](ERROR.md)
- **Gemini Guide**: [GEMINI.md](GEMINI.md)

## Code Style Guidelines

1. **TypeScript**
   - Use strict type checking
   - Define interfaces for all data structures
   - Avoid `any` type

2. **React**
   - Use functional components with hooks
   - Prefer composition over inheritance
   - Keep components small and focused

3. **Naming Conventions**
   - Components: PascalCase (`UserForm.tsx`)
   - Functions: camelCase (`getUserById()`)
   - Constants: UPPER_CASE (`API_BASE_URL`)
   - Files: kebab-case for utilities, PascalCase for components

4. **File Organization**
   - Group related components in feature folders
   - Keep API routes organized by resource
   - Separate types from implementation

5. **Comments**
   - Document complex business logic
   - Explain non-obvious code
   - Keep comments up to date

## Performance Optimization

1. **Code Splitting**
   - Use dynamic imports for heavy components
   - Lazy load routes

2. **Data Fetching**
   - Use React Query for caching (future enhancement)
   - Implement pagination for large datasets
   - Optimize database queries

3. **Image Optimization**
   - Use Next.js Image component
   - Compress images before upload
   - Use appropriate image formats

4. **Bundle Size**
   - Monitor bundle size regularly
   - Remove unused dependencies
   - Use tree shaking

## Security Best Practices

1. **Authentication**
   - Never store plain-text passwords
   - Use secure session management
   - Implement proper logout

2. **Authorization**
   - Check permissions on server-side
   - Never trust client-side checks
   - Use principle of least privilege

3. **Data Validation**
   - Validate all user input
   - Sanitize data before storage
   - Use Zod schemas for validation

4. **API Security**
   - Use environment variables for secrets
   - Implement rate limiting (future enhancement)
   - Log security events

## Future Enhancements

- [ ] React Query for data caching
- [ ] WebSocket for real-time updates
- [ ] Advanced search with Elasticsearch
- [ ] Email notifications
- [ ] File attachments for letters
- [ ] Mobile app (React Native)
- [ ] Advanced analytics dashboard
- [ ] Export to PDF/Excel
- [ ] Two-factor authentication
- [ ] API rate limiting
