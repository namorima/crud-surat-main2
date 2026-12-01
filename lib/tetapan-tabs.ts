/**
 * Which Tetapan tabs a user may open, set per role in Pengguna → Role &
 * Permissions (Tetapan group: "Tab Setup Fail", "Tab Kontrak", ...), from
 * add-tetapan-tab-permissions.sql. Shared by the Tetapan page and the API
 * guards so both agree.
 *
 * - A role with any `tetapan:tab_*` permission sees exactly the tabs it has.
 * - A role with none keeps the old rule: Setup Fail and Setup Locker, plus the
 *   other tabs with `tetapan:manage_all_units`.
 * - Legacy users (no RBAC permissions): semua / Super Admin see every tab,
 *   others Setup Fail and Setup Locker.
 */

type PermissionLike = { resource: string; action: string }

export const TETAPAN_TABS = [
  { id: "setup-fail", label: "Setup Fail", action: "tab_setup_fail", allUnits: false },
  { id: "setup-locker", label: "Setup Locker", action: "tab_setup_locker", allUnits: false },
  { id: "pautan-kongsi", label: "Pautan Kongsi", action: "tab_pautan_kongsi", allUnits: true },
  { id: "kontrak", label: "Kontrak", action: "tab_kontrak", allUnits: true },
  { id: "kontraktor", label: "Kontraktor", action: "tab_kontraktor", allUnits: true },
  { id: "kawasan", label: "Kawasan", action: "tab_kawasan", allUnits: true },
] as const

export type TetapanTabId = (typeof TETAPAN_TABS)[number]["id"]

export const TETAPAN_TAB_ACTIONS: string[] = TETAPAN_TABS.map((t) => t.action)

const LEGACY_ALL = ["semua", "Super Admin"]

/** The Tetapan tabs this user may open, in page order. */
export function tetapanTabs(permissions: PermissionLike[] | undefined, legacyRole?: string): TetapanTabId[] {
  const perms = permissions || []
  if (perms.length === 0) {
    const all = LEGACY_ALL.includes(legacyRole || "")
    return TETAPAN_TABS.filter((t) => all || !t.allUnits).map((t) => t.id)
  }
  const has = (action: string) => perms.some((p) => p.resource === "tetapan" && p.action === action)
  if (TETAPAN_TAB_ACTIONS.some(has)) return TETAPAN_TABS.filter((t) => has(t.action)).map((t) => t.id)
  const allUnits = has("manage_all_units")
  return TETAPAN_TABS.filter((t) => allUnits || !t.allUnits).map((t) => t.id)
}

/** True when the user may open at least one of these tabs. */
export function canOpenTetapanTab(
  permissions: PermissionLike[] | undefined,
  legacyRole: string | undefined,
  tabs: TetapanTabId[],
): boolean {
  const allowed = tetapanTabs(permissions, legacyRole)
  return tabs.some((t) => allowed.includes(t))
}
