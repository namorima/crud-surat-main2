import { type NextRequest, NextResponse } from "next/server"
import { updateBayaran, addAuditLog } from "@/lib/supabase-db"
import { BAYARAN_AUDIT_FIELDS, diffRows, getActor } from "@/lib/audit"
import { BayaranSchema, KONTRAKTOR_BY_NAME, adaNoInvois, LEBIH_5K } from "@/types/bayaran-schema"
import { z } from "zod"
import { supabaseAdmin } from "@/lib/supabase"

// Test GET handler to verify route is accessible
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  console.log("[GET /api/bayaran/[id]] Route is accessible! ID:", id)
  return NextResponse.json({ 
    message: "Route is working", 
    id: id,
    timestamp: new Date().toISOString()
  })
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = await request.json()
    const { id } = await params
    const { user, ...bayaranData } = body

    // Validate input using Zod
    const validatedData = BayaranSchema.parse(bayaranData)

    // Convert date format if needed (from YYYY-MM-DD to DD/MM/YYYY)
    const formattedData = {
      ...validatedData,
      // Looked up from the kontrak by supabase-db; a PIECERATE or LEBIH 5K bayaran
      // has no kontrak and keeps the contractor picked in the form
      namaKontraktor: KONTRAKTOR_BY_NAME.includes(validatedData.jenisBayaran ?? "") ? validatedData.namaKontraktor || "" : "",
      // LEBIH 5K has no kategori or kontrak
      ...(validatedData.jenisBayaran === LEBIH_5K ? { kategori: "", noKontrak: "" } : {}),
      // A WCP bayaran has no Bayaran Ke
      bayaranKe: validatedData.jenisBayaran === "WCP" ? "" : validatedData.bayaranKe,
      // Only a KEMAJUAN bayaran can be the last (Akhir) one (left as is when not sent)
      bayaranAkhir:
        validatedData.bayaranAkhir === undefined ? undefined : validatedData.jenisBayaran === "KEMAJUAN" && validatedData.bayaranAkhir,
      // Only a KEMAJUAN bayaran keeps No MIGO (GR) (left as is when not sent)
      noMigo: validatedData.noMigo === undefined || validatedData.jenisBayaran === "KEMAJUAN" ? validatedData.noMigo : "",
      // No Invois: KEMAJUAN, PIECERATE and LEBIH 5K only (left as is when not sent)
      noInvois: validatedData.noInvois === undefined || adaNoInvois(validatedData.jenisBayaran) ? validatedData.noInvois : "",
      // Only a KEMAJUAN bayaran keeps Wang Tahanan (left as is when not sent)
      wangTahanan:
        validatedData.wangTahanan === undefined || validatedData.jenisBayaran === "KEMAJUAN" ? validatedData.wangTahanan : "",
      tarikhTerima: validatedData.tarikhTerima ? formatDateForSheet(validatedData.tarikhTerima) : "",
      tarikhMemoLadang: validatedData.tarikhMemoLadang ? formatDateForSheet(validatedData.tarikhMemoLadang) : "",
      tarikhHantar: validatedData.tarikhHantar ? formatDateForSheet(validatedData.tarikhHantar) : "",
      tarikhBayar: validatedData.tarikhBayar ? formatDateForSheet(validatedData.tarikhBayar) : "",
      tarikhPpnP: validatedData.tarikhPpnP ? formatDateForSheet(validatedData.tarikhPpnP) : "",
      tarikhPn: validatedData.tarikhPn ? formatDateForSheet(validatedData.tarikhPn) : "",
    }

    await updateBayaran(id, formattedData, await getActor(request, user))
    return NextResponse.json({ success: true, message: "Bayaran record updated successfully" })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors }, { status: 400 })
    }
    console.error("Error in PUT /api/bayaran/[id]:", error)
    return NextResponse.json({ error: "Failed to update bayaran record" }, { status: 500 })
  }
}

// Helper function to format date from YYYY-MM-DD to DD/MM/YYYY
function formatDateForSheet(dateString: string): string {
  if (!dateString) return ""
  const [year, month, day] = dateString.split("-")
  return `${day}/${month}/${year}`
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const actor = await getActor(request, request.nextUrl.searchParams.get("user") || undefined)

    console.log("[DELETE] ===== START DELETE REQUEST =====")
    console.log("[DELETE] Received ID:", id)
    console.log("[DELETE] User:", actor.name)

    // Query Supabase directly - without .single() to avoid errors
    const { data: records, error: fetchError } = await supabaseAdmin
      .from("bayaran")
      .select("*")
      .eq("id", id)

    console.log("[DELETE] Query result - records:", records)
    console.log("[DELETE] Query result - error:", fetchError)

    if (fetchError) {
      console.error("[DELETE] Supabase query error:", fetchError)
      return NextResponse.json({ 
        error: "Database query failed", 
        details: fetchError.message 
      }, { status: 500 })
    }

    if (!records || records.length === 0) {
      console.error("[DELETE] Record not found for ID:", id)
      return NextResponse.json({ 
        error: "Bayaran record not found",
        searchedId: id 
      }, { status: 404 })
    }

    const existingRecord = records[0]
    console.log("[DELETE] Found record:", existingRecord)

    // Add audit log before deletion
    try {
      await addAuditLog({
        bayaranId: id,
        actor,
        action: "DELETE",
        details: `Rekod bayaran #${existingRecord.ids || id} dipadam`,
        // Keeps what was deleted
        changes: diffRows(existingRecord, null, BAYARAN_AUDIT_FIELDS),
      })
      console.log("[DELETE] Audit log added successfully")
    } catch (auditError) {
      console.error("[DELETE] Audit log failed (continuing anyway):", auditError)
    }

    // Delete from Supabase
    console.log("[DELETE] Attempting to delete record with ID:", id)
    const { error: deleteError } = await supabaseAdmin
      .from("bayaran")
      .delete()
      .eq("id", id)

    if (deleteError) {
      console.error("[DELETE] Delete operation failed:", deleteError)
      return NextResponse.json({ 
        error: "Failed to delete record",
        details: deleteError.message 
      }, { status: 500 })
    }

    console.log("[DELETE] ===== DELETE SUCCESSFUL =====")
    return NextResponse.json({ 
      success: true, 
      message: "Bayaran record deleted successfully",
      deletedId: id,
      deletedIds: existingRecord.ids
    })
  } catch (error: any) {
    console.error("[DELETE] ===== UNEXPECTED ERROR =====")
    console.error("[DELETE] Error:", error)
    console.error("[DELETE] Error message:", error?.message)
    console.error("[DELETE] Error stack:", error?.stack)
    return NextResponse.json({ 
      error: "Failed to delete bayaran record",
      details: error?.message || "Unknown error"
    }, { status: 500 })
  }
}
