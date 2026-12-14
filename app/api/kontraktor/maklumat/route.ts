import { NextResponse } from "next/server"
import { getSession } from "@/lib/session"
import { getUserPermissions } from "@/lib/supabase-rbac"
import { hasPermission } from "@/lib/rbac"
import { canOpenTetapanTab } from "@/lib/tetapan-tabs"
import { getAllKontraktor } from "@/lib/supabase-db"

// Legacy roles that see Rekod Bayaran (CLAUDE.md "Legacy Role Access Matrix")
const BAYARAN_LEGACY = ["semua", "Super Admin", "admin", "KEWANGAN", "PERLADANGAN", "PENGURUS"]

/**
 * GET ?nama= : one contractor's vendor and bank details, for the kontrak detail
 * (Dashboard / Kerja → Rumusan). Open to users who see Rekod Bayaran or the
 * Kontrak / Kontraktor tab. 404 when the name is not in Kerja → Kontraktor.
 */
export async function GET(request: Request) {
  const session = await getSession(request)
  if (!session) return NextResponse.json({ error: "Sila log masuk semula" }, { status: 401 })
  const permissions = session.roleId ? await getUserPermissions(session.uid) : []
  const allowed =
    canOpenTetapanTab(permissions, session.role, ["kontrak", "kontraktor"]) ||
    (permissions.length > 0
      ? hasPermission(permissions, { resource: "bayaran", action: "view" })
      : BAYARAN_LEGACY.includes(session.role))
  if (!allowed) return NextResponse.json({ error: "Anda tiada kebenaran untuk tindakan ini" }, { status: 403 })

  const nama = (new URL(request.url).searchParams.get("nama") || "").trim().toUpperCase()
  if (!nama) return NextResponse.json({ error: "Nama kontraktor diperlukan" }, { status: 400 })
  try {
    const kontraktor = (await getAllKontraktor()).find((k) => k.namaKontraktor.trim().toUpperCase() === nama)
    if (!kontraktor) return NextResponse.json({ error: "Kontraktor tiada dalam senarai Kontraktor" }, { status: 404 })
    return NextResponse.json(kontraktor)
  } catch (error: any) {
    console.error("Error fetching kontraktor:", error)
    return NextResponse.json({ error: "Gagal memuatkan maklumat kontraktor", details: String(error?.message ?? "") }, { status: 500 })
  }
}
