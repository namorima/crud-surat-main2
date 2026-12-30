import { supabaseAdmin } from "./supabase"
import type { Surat } from "@/types/surat"
import type { User } from "@/types/user"
import type { Bayaran } from "@/types/bayaran"
import type { Fail } from "@/types/fail"
import type { ShareLink } from "@/types/share-link"
import type { Kontrak, KontrakInput } from "@/types/kontrak"
import type { Kontraktor, KontraktorInput } from "@/types/kontraktor"
import type { Kawasan, KawasanInput } from "@/types/kawasan"
import type { Locker, LockerInput } from "@/types/locker"
import type { AuditChange } from "@/types/audit"
import { BAYARAN_AUDIT_FIELDS, diffRows, type Actor } from "./audit"
import { hashPassword, isHashedPassword } from "./password"
import { getKomenSummary } from "./surat-komen"
import { selectAll } from "./select-all"
import { parseFailKulit } from "./fail-kulit"
import { AKTIF_TANPA_PO, aktifTanpaPo, isPiecerate, kontrakNoKey, nomborBertindih } from "./kontrak-input"

// ===== SURAT FUNCTIONS =====

// Helper function to convert date from DD/MM/YYYY to YYYY-MM-DD for database storage
function formatDateToDB(dateString: string | null): string | null {
  if (!dateString) return null
  try {
    // If already in YYYY-MM-DD format, return as is
    if (dateString.match(/^\d{4}-\d{2}-\d{2}$/)) {
      return dateString
    }
    // If in DD/MM/YYYY format, convert to YYYY-MM-DD
    if (dateString.includes("/")) {
      const [day, month, year] = dateString.split("/")
      return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
    }
    return dateString
  } catch (error) {
    console.error("Error formatting date:", error)
    return null
  }
}

// Helper function to convert date from YYYY-MM-DD to DD/MM/YYYY for display
function formatDateFromDB(dateString: string | null): string {
  if (!dateString) return ""
  try {
    // If already in DD/MM/YYYY format, return as is
    if (dateString.includes("/")) {
      return dateString
    }
    // If in YYYY-MM-DD format, convert to DD/MM/YYYY
    if (dateString.match(/^\d{4}-\d{2}-\d{2}$/)) {
      const [year, month, day] = dateString.split("-")
      return `${day.padStart(2, "0")}/${month.padStart(2, "0")}/${year}`
    }
    return dateString
  } catch (error) {
    console.error("Error formatting date from DB:", error)
    return dateString || ""
  }
}

export async function getAllSurat(): Promise<Surat[]> {
  try {
    // More than 1000 surat: read them a page at a time (PostgREST row limit)
    const [data, komen, refs] = await Promise.all([
      selectAll<any>((from, to) => supabaseAdmin.from("surat").select("*").order("bil", { ascending: false }).range(from, to)),
      // The list still loads if the komen tables are unreachable
      getKomenSummary().catch((e) => {
        console.error("Error fetching komen summary:", e)
        return new Map() as Awaited<ReturnType<typeof getKomenSummary>>
      }),
      // Reference Bayaran: Rekod Bayaran made from a surat ("Respon To Bayaran")
      selectAll<{ ids: number; surat_bil: number }>((from, to) =>
        supabaseAdmin.from("bayaran").select("ids, surat_bil").not("surat_bil", "is", null).order("ids").range(from, to),
      ).catch((e) => {
        console.error("Error fetching reference bayaran:", e)
        return [] as { ids: number; surat_bil: number }[]
      }),
    ])
    const bayaranBySurat = new Map<number, number[]>()
    for (const r of refs) {
      if (r.ids == null) continue
      bayaranBySurat.set(r.surat_bil, [...(bayaranBySurat.get(r.surat_bil) ?? []), r.ids])
    }

    return (
      data?.map((row) => ({
        id: row.id,
        bil: row.bil,
        daripadaKepada: row.daripada_kepada,
        tarikh: formatDateFromDB(row.tarikh),
        perkara: row.perkara,
        kategori: row.kategori,
        unit: row.unit,
        fail: row.fail || "",
        noBilanganSurat: row.no_bilangan_surat || "",
        tindakanPic: row.tindakan_pic || "",
        status: row.status as "BELUM PROSES" | "HOLD / KIV" | "DALAM TINDAKAN" | "SELESAI" | "BATAL",
        tarikhSelesai: formatDateFromDB(row.tarikh_selesai),
        nota: row.nota || "",
        komen: row.komen || "",
        reference: row.reference || "",
        kaedah: row.kaedah || "",
        untukMakluman: !!row.untuk_makluman,
        komenCount: komen.get(row.id)?.count ?? 0,
        komenTags: komen.get(row.id)?.tags ?? [],
        bayaranRefs: bayaranBySurat.get(row.bil) ?? [],
        komenTerakhir: komen.get(row.id)
          ? { userName: komen.get(row.id)!.latest.userName, isi: komen.get(row.id)!.latest.isi }
          : null,
      })) || []
    )
  } catch (error: any) {
    console.error("Error fetching surat from Supabase:", error)
    throw new Error(`Failed to fetch surat from Supabase: ${error.message}`)
  }
}

export async function addSurat(rowIndex: number, surat: Omit<Surat, "id" | "bil">, createdBy?: string): Promise<number> {
  try {
    // Let database auto-generate BIL using sequence
    // Don't pass bil in insert - it will use DEFAULT nextval('surat_bil_seq')
    const { data, error } = await supabaseAdmin.from("surat").insert({
      daripada_kepada: surat.daripadaKepada,
      tarikh: formatDateToDB(surat.tarikh),
      perkara: surat.perkara,
      kategori: surat.kategori,
      unit: surat.unit,
      fail: surat.fail || null,
      no_bilangan_surat: surat.noBilanganSurat?.replace(/\D/g, "") || null,
      tindakan_pic: surat.tindakanPic || null,
      status: surat.status,
      tarikh_selesai: formatDateToDB(surat.tarikhSelesai),
      nota: surat.nota || null,
      komen: surat.komen || null,
      reference: surat.reference || null,
      kaedah: surat.kaedah || null,
      untuk_makluman: !!surat.untukMakluman,
      // Username of who keyed it; komen on the surat notify them
      created_by: createdBy || null,
    })
    .select('bil')
    .single()

    if (error) throw error
    
    // Return the generated BIL
    return data.bil
  } catch (error: any) {
    console.error("Error adding surat to Supabase:", error)
    throw new Error(`Failed to add surat to Supabase: ${error.message}`)
  }
}

/** The raw surat row (DB columns) for a bil, or null; used for the audit trail. */
/**
 * "Respon To Bayaran": once the Rekod Bayaran made from a MASUK surat is saved,
 * that surat becomes SELESAI with today's tarikh selesai (Malaysia time). A surat
 * that is not MASUK, or is already SELESAI, is left as it is. Returns the rows
 * before and after, or null when nothing changed.
 */
export async function selesaikanSuratDariBayaran(
  bilNumber: number,
): Promise<{ before: Record<string, any>; after: Record<string, any> } | null> {
  const before = await getSuratRow(bilNumber)
  if (!before || before.kategori !== "MASUK" || before.status === "SELESAI") return null
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date())
  const { data, error } = await supabaseAdmin
    .from("surat")
    .update({ status: "SELESAI", tarikh_selesai: today })
    .eq("id", before.id)
    .select("*")
    .single()
  if (error) throw new Error(error.message)
  return { before, after: data }
}

export async function getSuratRow(bilNumber: number): Promise<Record<string, any> | null> {
  const { data, error } = await supabaseAdmin.from("surat").select("*").eq("bil", bilNumber).limit(1).maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

export async function updateSurat(bilNumber: number, surat: Omit<Surat, "id">): Promise<void> {
  try {
    // Find surat by bil number instead of array index
    const { data: existingSurat, error: fetchError } = await supabaseAdmin
      .from("surat")
      .select("id")
      .eq("bil", bilNumber)
      .single()

    if (fetchError || !existingSurat) {
      throw new Error(`Surat with bil ${bilNumber} not found`)
    }

    const { error } = await supabaseAdmin
      .from("surat")
      .update({
        bil: surat.bil,
        daripada_kepada: surat.daripadaKepada,
        tarikh: formatDateToDB(surat.tarikh),
        perkara: surat.perkara,
        kategori: surat.kategori,
        unit: surat.unit,
        fail: surat.fail || null,
        tindakan_pic: surat.tindakanPic || null,
        status: surat.status,
        tarikh_selesai: formatDateToDB(surat.tarikhSelesai),
        nota: surat.nota || null,
        komen: surat.komen || null,
        reference: surat.reference || null,
        // Callers that don't send these (older clients) leave them as they are
        ...(surat.kaedah !== undefined && { kaedah: surat.kaedah || null }),
        ...(surat.noBilanganSurat !== undefined && { no_bilangan_surat: surat.noBilanganSurat.replace(/\D/g, "") || null }),
        ...(surat.untukMakluman !== undefined && { untuk_makluman: !!surat.untukMakluman }),
      })
      .eq("id", existingSurat.id)

    if (error) throw error
  } catch (error: any) {
    console.error("Error updating surat in Supabase:", error)
    throw new Error(`Failed to update surat in Supabase: ${error.message}`)
  }
}

export async function deleteSurat(bilNumber: number): Promise<void> {
  try {
    console.log(`Attempting to delete surat with bil: ${bilNumber}`)
    
    // Use maybeSingle() instead of single() to handle potential duplicates
    const { data: existingSurat, error: fetchError } = await supabaseAdmin
      .from("surat")
      .select("id")
      .eq("bil", bilNumber)
      .maybeSingle()

    if (fetchError) {
      console.error(`Error fetching surat with bil ${bilNumber}:`, fetchError)
      throw new Error(`Error finding surat with bil ${bilNumber}: ${fetchError.message || JSON.stringify(fetchError)}`)
    }

    if (!existingSurat) {
      throw new Error(`Surat with bil ${bilNumber} not found`)
    }

    console.log(`Found surat with id: ${existingSurat.id}, proceeding with deletion`)

    const { error } = await supabaseAdmin.from("surat").delete().eq("id", existingSurat.id)

    if (error) {
      console.error(`Error deleting surat with id ${existingSurat.id}:`, error)
      throw error
    }

    console.log(`Successfully deleted surat with bil ${bilNumber}`)
  } catch (error: any) {
    console.error("Error deleting surat from Supabase:", error)
    const errorMessage = error?.message || (typeof error === 'string' ? error : JSON.stringify(error))
    throw new Error(`Failed to delete surat from Supabase: ${errorMessage}`)
  }
}

// ===== USER FUNCTIONS =====

export async function getAllUsers(): Promise<User[]> {
  try {
    const { data, error } = await supabaseAdmin.from("users").select("*").order("name")

    if (error) throw error

    return (
      data?.map((row) => ({
        id: row.username,
        username: row.username,
        password: row.password,
        name: row.name,
        role: row.role,
        role_id: row.role_id || undefined,
        type: row.type || "",
        email: row.email || undefined,
        is_password_changed: row.is_password_changed || false,
        must_change_password: row.must_change_password || false,
        last_password_change: row.last_password_change || undefined,
        staff_id: row.staff_id || row.username,
        is_active: row.is_active !== false,
        deactivated_at: row.deactivated_at || undefined,
        replaced_by: row.replaced_by || undefined,
      })) || []
    )
  } catch (error: any) {
    console.error("Error fetching users from Supabase:", error)
    throw new Error(`Failed to fetch users from Supabase: ${error.message}`)
  }
}

export async function createUser(userData: {
  username: string
  password: string
  name: string
  role_id: string
  type?: string
}): Promise<User> {
  try {
    // Get role name from role_id for backward compatibility
    const { data: roleData } = await supabaseAdmin
      .from("roles")
      .select("name")
      .eq("id", userData.role_id)
      .single()

    // Hash password before storing
    const plainPassword = userData.password || userData.username
    const hashedPassword = await hashPassword(plainPassword)

    const { data, error } = await supabaseAdmin
      .from("users")
      .insert({
        username: userData.username,
        staff_id: userData.username,
        password: hashedPassword, // Store hashed password
        name: userData.name,
        role: roleData?.name || "viewer", // Fallback for legacy role field
        role_id: userData.role_id,
        type: userData.type || null,
        email: null, // Will be set when user changes password
        is_password_changed: false,
        must_change_password: true, // Force password change on first login
        last_password_change: null,
      })
      .select()
      .single()

    if (error) throw error

    return {
      id: data.username,
      username: data.username,
      password: data.password,
      name: data.name,
      role: data.role,
      role_id: data.role_id,
      type: data.type || "",
      email: data.email || undefined,
      is_password_changed: data.is_password_changed || false,
      must_change_password: data.must_change_password || false,
      last_password_change: data.last_password_change || undefined,
    }
  } catch (error: any) {
    console.error("Error creating user in Supabase:", error)
    throw new Error(`Failed to create user in Supabase: ${error.message}`)
  }
}

/** The active account that holds this staff ID (username), if any. */
export async function getActiveUserByStaffId(staffId: string): Promise<{ username: string; name: string; role: string } | null> {
  const { data, error } = await supabaseAdmin
    .from("users")
    .select("username, name, role")
    .eq("username", staffId)
    .eq("is_active", true)
    .maybeSingle()
  if (error) throw error
  return data
}

/**
 * Staff moving unit: frees the staff ID for a new account by deactivating the
 * current one. Its username becomes "<staff_id>~<yyyymmddhhmi>" (username stays
 * unique and the old login stops working); staff_id, name and history are kept.
 * Returns the archived username so a failed create can restore it.
 */
export async function deactivateUserForReplacement(staffId: string): Promise<string> {
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12)
  const archived = `${staffId}~${stamp}`
  const { error } = await supabaseAdmin
    .from("users")
    .update({
      username: archived,
      staff_id: staffId,
      is_active: false,
      deactivated_at: new Date().toISOString(),
      replaced_by: staffId,
    })
    .eq("username", staffId)
    .eq("is_active", true)
  if (error) throw error
  return archived
}

/** Undo deactivateUserForReplacement when the new account could not be created. */
export async function restoreReplacedUser(archivedUsername: string, staffId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("users")
    .update({ username: staffId, is_active: true, deactivated_at: null, replaced_by: null })
    .eq("username", archivedUsername)
  if (error) throw error
}

export async function updateUser(
  username: string,
  userData: {
    password?: string
    name?: string
    role_id?: string
    type?: string
  }
): Promise<User> {
  try {
    const updateData: any = {}

    if (userData.name !== undefined) {
      updateData.name = userData.name
    }

    if (userData.password !== undefined) {
      // Only hash if not already hashed
      updateData.password = isHashedPassword(userData.password)
        ? userData.password
        : await hashPassword(userData.password)
    }

    if (userData.role_id !== undefined) {
      updateData.role_id = userData.role_id

      // Update legacy role field for backward compatibility
      const { data: roleData } = await supabaseAdmin
        .from("roles")
        .select("name")
        .eq("id", userData.role_id)
        .single()

      if (roleData) {
        updateData.role = roleData.name
      }
    }

    if (userData.type !== undefined) {
      updateData.type = userData.type || null
    }

    const { data, error } = await supabaseAdmin
      .from("users")
      .update(updateData)
      .eq("username", username)
      .select()
      .single()

    if (error) throw error

    return {
      id: data.username,
      username: data.username,
      password: data.password,
      name: data.name,
      role: data.role,
      role_id: data.role_id,
      type: data.type || "",
      email: data.email || undefined,
      is_password_changed: data.is_password_changed || false,
      must_change_password: data.must_change_password || false,
      last_password_change: data.last_password_change || undefined,
    }
  } catch (error: any) {
    console.error("Error updating user in Supabase:", error)
    throw new Error(`Failed to update user in Supabase: ${error.message}`)
  }
}

export async function deleteUser(username: string): Promise<void> {
  try {
    const { error } = await supabaseAdmin.from("users").delete().eq("username", username)

    if (error) throw error
  } catch (error: any) {
    console.error("Error deleting user from Supabase:", error)
    throw new Error(`Failed to delete user from Supabase: ${error.message}`)
  }
}


// ===== DARIPADA/KEPADA VALUES =====

export async function getDaripadaKepadaValues() {
  try {
    const data = await selectAll<{ daripada_kepada: string }>((from, to) =>
      supabaseAdmin
        .from("surat")
        .select("daripada_kepada")
        .not("daripada_kepada", "is", null)
        .not("daripada_kepada", "eq", "")
        .order("bil", { ascending: false })
        .range(from, to),
    )

    const values = data?.map((row) => row.daripada_kepada).filter((val) => val.trim() !== "") || []
    const uniqueValues = Array.from(new Set(values))

    if (uniqueValues.length === 0) {
      uniqueValues.push("Tiada data")
    }

    return uniqueValues
  } catch (error: any) {
    console.error("Error fetching daripada/kepada values from Supabase:", error)
    throw new Error(`Failed to fetch daripada/kepada values from Supabase: ${error.message}`)
  }
}

// ===== BAYARAN FUNCTIONS =====

export async function getAllBayaran(): Promise<Bayaran[]> {
  try {
    // Paged like surat, so the list keeps working past 1000 records
    const data = await selectAll<any>((from, to) =>
      supabaseAdmin
        .from("bayaran")
        .select("*")
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to),
    )

    return (
      data?.map((row) => ({
        id: row.id,
        ids: row.ids,  // Original numeric ID from Google Sheets
        daripada: row.daripada,
        tarikhTerima: formatDateFromDB(row.tarikh_terima),
        perkara: row.perkara,
        nilaiBayaran: row.nilai_bayaran,
        bayaranKe: row.bayaran_ke || "",
        wangTahanan: row.wang_tahanan || "",
        bayaranAkhir: !!row.bayaran_akhir,
        noMigo: row.no_migo || "",
        noInvois: row.no_invois || "",
        suratBil: row.surat_bil ?? null,
        jenisBayaran: row.jenis_bayaran || "",
        kategori: row.kategori || "",
        noKontrak: row.no_kontrak || "",
        namaKontraktor: row.nama_kontraktor || "",
        tarikhMemoLadang: formatDateFromDB(row.tarikh_memo_ladang),
        statusLadang: row.status_ladang || "",
        tarikhHantar: formatDateFromDB(row.tarikh_hantar),
        tarikhPpnP: formatDateFromDB(row.tarikh_ppnp),
        tarikhPn: formatDateFromDB(row.tarikh_pn),
        penerima: row.penerima || "",
        statusBayaran: row.status_bayaran || "",
        tarikhBayar: formatDateFromDB(row.tarikh_bayar),
        nomborBaucer: row.nombor_baucer || "",
        notaKaki: row.nota_kaki || "",
      })) || []
    )
  } catch (error: any) {
    console.error("Error fetching bayaran from Supabase:", error)
    throw new Error(`Failed to fetch bayaran from Supabase: ${error.message}`)
  }
}

export async function addBayaran(bayaran: Omit<Bayaran, "id">, actor: Actor): Promise<{ id: string; ids: number | null } | null> {
  try {
    // Get next available ids number
    const { data: maxIdsData } = await supabaseAdmin
      .from("bayaran")
      .select("ids")
      .not("ids", "is", null) // Filter out NULL values
      .order("ids", { ascending: false })
      .limit(1)

    const nextIds = (maxIdsData?.[0]?.ids || 0) + 1

    // Contractor name from the kontrak of this kawasan (daripada) and no kontrak;
    // without one (PIECERATE, LEBIH 5K) the name the route passed on
    const namaKontraktor = bayaran.noKontrak
      ? await lookupNamaKontraktor(bayaran.noKontrak, bayaran.daripada)
      : bayaran.namaKontraktor || ""

    const { data, error } = await supabaseAdmin
      .from("bayaran")
      .insert({
        ids: nextIds, // Auto-increment numeric ID
        daripada: bayaran.daripada,
        tarikh_terima: bayaran.tarikhTerima,
        perkara: bayaran.perkara,
        nilai_bayaran: bayaran.nilaiBayaran,
        bayaran_ke: bayaran.bayaranKe || null,
        wang_tahanan: bayaran.wangTahanan || null,
        bayaran_akhir: !!bayaran.bayaranAkhir,
        no_migo: bayaran.noMigo?.trim() || null,
        no_invois: bayaran.noInvois?.trim() || null,
        jenis_bayaran: bayaran.jenisBayaran || null,
        kategori: bayaran.kategori || null,
        no_kontrak: bayaran.noKontrak || null,
        nama_kontraktor: namaKontraktor || null,
        // Set only by POST /api/bayaran for "Respon To Bayaran"
        surat_bil: bayaran.suratBil ?? null,
        tarikh_memo_ladang: bayaran.tarikhMemoLadang || null,
        status_ladang: bayaran.statusLadang || null,
        tarikh_hantar: bayaran.tarikhHantar || null,
        tarikh_ppnp: bayaran.tarikhPpnP || null,
        tarikh_pn: bayaran.tarikhPn || null,
        penerima: bayaran.penerima || null,
        status_bayaran: bayaran.statusBayaran || null,
        tarikh_bayar: bayaran.tarikhBayar || null,
        nombor_baucer: bayaran.nomborBaucer || null,
        nota_kaki: bayaran.notaKaki || null,
      })
      .select()
      .single()

    if (error) throw error

    // Add audit log
    if (data) {
      await addAuditLog({
        bayaranId: data.id,
        actor,
        action: "CREATE",
        details: `Rekod bayaran #${data.ids} dikeyin`,
        changes: diffRows(null, data, BAYARAN_AUDIT_FIELDS),
      })
    }
    // The new row, so the page can mark it in the list
    return data ? { id: data.id, ids: data.ids ?? null } : null
  } catch (error: any) {
    console.error("Error adding bayaran to Supabase:", error)
    throw new Error(`Failed to add bayaran to Supabase: ${error.message}`)
  }
}

export async function updateBayaran(id: string, bayaran: Omit<Bayaran, "id">, actor: Actor): Promise<void> {
  try {
    const { data: before } = await supabaseAdmin.from("bayaran").select("*").eq("id", id).maybeSingle()

    // Contractor name from the kontrak of this kawasan (daripada) and no kontrak;
    // without one (PIECERATE) the name the route passed on
    const namaKontraktor = bayaran.noKontrak
      ? await lookupNamaKontraktor(bayaran.noKontrak, bayaran.daripada)
      : bayaran.namaKontraktor || ""

    const { data: after, error } = await supabaseAdmin
      .from("bayaran")
      .update({
        daripada: bayaran.daripada,
        tarikh_terima: formatDateToDB(bayaran.tarikhTerima),
        perkara: bayaran.perkara,
        nilai_bayaran: bayaran.nilaiBayaran,
        bayaran_ke: bayaran.bayaranKe || null,
        // Callers that don't send these (older clients) leave them as they are
        ...(bayaran.wangTahanan !== undefined && { wang_tahanan: bayaran.wangTahanan || null }),
        ...(bayaran.bayaranAkhir !== undefined && { bayaran_akhir: !!bayaran.bayaranAkhir }),
        ...(bayaran.noMigo !== undefined && { no_migo: bayaran.noMigo.trim() || null }),
        ...(bayaran.noInvois !== undefined && { no_invois: bayaran.noInvois.trim() || null }),
        ...(bayaran.jenisBayaran !== undefined && { jenis_bayaran: bayaran.jenisBayaran || null }),
        kategori: bayaran.kategori || null,
        no_kontrak: bayaran.noKontrak || null,
        nama_kontraktor: namaKontraktor || null,
        tarikh_memo_ladang: formatDateToDB(bayaran.tarikhMemoLadang),
        status_ladang: bayaran.statusLadang || null,
        tarikh_hantar: formatDateToDB(bayaran.tarikhHantar),
        tarikh_ppnp: formatDateToDB(bayaran.tarikhPpnP),
        tarikh_pn: formatDateToDB(bayaran.tarikhPn),
        penerima: bayaran.penerima || null,
        status_bayaran: bayaran.statusBayaran || null,
        tarikh_bayar: formatDateToDB(bayaran.tarikhBayar),
        nombor_baucer: bayaran.nomborBaucer || null,
        nota_kaki: bayaran.notaKaki || null,
      })
      .eq("id", id)
      .select()
      .single()

    if (error) throw error

    const changes = diffRows(before, after, BAYARAN_AUDIT_FIELDS)
    if (changes.length > 0) {
      const status = changes.find((c) => c.field === "status_bayaran") ?? changes.find((c) => c.field === "status_ladang")
      await addAuditLog({
        bayaranId: id,
        actor,
        action: "UPDATE",
        details: status ? `${status.label}: ${status.from || "-"} → ${status.to || "-"}` : `${changes.length} medan dikemaskini`,
        changes,
      })
    }
  } catch (error: any) {
    console.error("Error updating bayaran in Supabase:", error)
    throw new Error(`Failed to update bayaran in Supabase: ${error.message}`)
  }
}

export async function bulkUpdateBayaranStatus(ids: string[], newStatus: string, actor: Actor): Promise<void> {
  try {
    const { data: before } = await supabaseAdmin.from("bayaran").select("id, status_bayaran").in("id", ids)
    const oldStatus = new Map((before || []).map((row) => [row.id, row.status_bayaran || ""]))

    // Update all records with the given IDs
    const { error } = await supabaseAdmin.from("bayaran").update({ status_bayaran: newStatus }).in("id", ids)

    if (error) throw error

    // One audit row per record, in one insert
    const { error: auditError } = await supabaseAdmin.from("audit_bayaran").insert(
      ids.map((id) => ({
        bayaran_id: id,
        user_name: actor.name,
        user_id: actor.userId || null,
        action: "BULK_UPDATE_STATUS",
        details: `Status Bayaran: ${oldStatus.get(id) || "-"} → ${newStatus} (kemas kini pukal)`,
        changes: [{ field: "status_bayaran", label: "Status Bayaran", from: oldStatus.get(id) || "", to: newStatus }],
      })),
    )
    if (auditError) console.error("Error adding bulk audit logs:", auditError)
  } catch (error: any) {
    console.error("Error bulk updating bayaran status in Supabase:", error)
    throw new Error(`Failed to bulk update bayaran status in Supabase: ${error.message}`)
  }
}

export async function addAuditLog(log: {
  bayaranId: string
  actor: Actor
  action: string
  details: string
  changes?: AuditChange[]
}): Promise<void> {
  try {
    const { error } = await supabaseAdmin.from("audit_bayaran").insert({
      bayaran_id: log.bayaranId,
      user_name: log.actor.name,
      user_id: log.actor.userId || null,
      action: log.action,
      details: log.details,
      changes: log.changes?.length ? log.changes : null,
    })

    if (error) throw error
  } catch (error: any) {
    console.error("Error adding audit log to Supabase:", error)
    // Don't throw error here because the main operation should not fail if logging fails
  }
}

// ===== REFERENCE DATA FUNCTIONS =====

export async function getStatusLadangData() {
  try {
    const { data, error } = await supabaseAdmin
      .from("status_config")
      .select("*")
      .eq("kategori", "STATUS LADANG")
      .order("urutan", { ascending: true, nullsFirst: false })
      .order("status")

    if (error) throw error

    return (
      data?.map((row) => ({
        status: row.status,
        colorHex: row.color_hex,
      })) || []
    )
  } catch (error: any) {
    console.error("Error fetching status ladang data from Supabase:", error)
    throw new Error(`Failed to fetch status ladang data from Supabase: ${error.message}`)
  }
}

export async function getPenerimaData() {
  try {
    const { data, error } = await supabaseAdmin
      .from("users")
      .select(`
        name, 
        type,
        role_id,
        is_active,
        roles (
          name
        )
      `)
      .eq("type", "PENERIMA")
      .order("is_active", { ascending: false })
      .order("name")

    if (error) throw error

    return (
      data?.map((row: any) => {
        const roleName = row.roles?.name || row.type || ""
        return {
          unit: roleName,
          name: row.name,
          display: `${row.name} (${roleName})`,
          defaultStatus: "",
          // Deactivated accounts stay listed so old records still show their unit,
          // but the Bayaran form does not offer them for new records
          active: row.is_active !== false,
        }
      }) || []
    )
  } catch (error: any) {
    console.error("Error fetching penerima data from Supabase:", error)
    throw new Error(`Failed to fetch penerima data from Supabase: ${error.message}`)
  }
}

export async function getContractCategoryData() {
  try {
    const { data, error } = await supabaseAdmin.from("kontrak").select("*").order("kawasan")

    if (error) throw error

    const contractData: Record<string, string[]> = {}
    const categoryData: Record<string, Record<string, string[]>> = {}
    const contractorData: Record<string, string> = {}
    // Kerja and nilai per kawasan and no kontrak (rows of one kontrak share them;
    // first filled value wins). kontrakInfo (by number only) is the first kawasan's
    type Info = {
      kerja: string
      nilaiKontrak: number | null
      wcp: number | null
      wcpDikecualikan: boolean
      jenisKerja: string
      kategori: string
      status: string
      namaKontraktor: string
      noPo: string
      tarikhTerimaPo: string
      noPr: string
      tarikhMohonPr: string
    }
    const kontrakInfoByKawasan: Record<string, Record<string, Info>> = {}
    const kontrakInfo: Record<string, Info> = {}
    const allContracts: string[] = []
    const allCategories: string[] = []
    // A kontrak (kawasan + no kontrak) with an AKTIF row stays selectable in Tambah Rekod Bayaran
    const activeByKawasan: Record<string, Set<string>> = {}
    // Nama Kontraktor choices for a PIECERATE bayaran: contractors of the kawasan's
    // AKTIF kontrak with kategori PIECERATE
    const piecerateKontraktor: Record<string, string[]> = {}
    const activeContracts = new Set<string>()

    data?.forEach((row) => {
      const kawasan = row.kawasan || ""
      const noKontrak = row.no_kontrak || ""
      const kategori = row.kategori || ""
      const namaKontraktor = row.nama_kontraktor || ""

      if (kawasan.trim() === "") return

      // Build contract data
      if (!contractData[kawasan]) {
        contractData[kawasan] = []
      }
      if (noKontrak && !contractData[kawasan].includes(noKontrak)) {
        contractData[kawasan].push(noKontrak)
      }

      // Build category data
      if (!categoryData[kawasan]) {
        categoryData[kawasan] = {}
      }
      // PIECERATE kontrak have no number: nothing to offer under No Kontrak
      if (noKontrak && !categoryData[kawasan][noKontrak]) {
        categoryData[kawasan][noKontrak] = []
      }
      if (noKontrak && kategori && !categoryData[kawasan][noKontrak].includes(kategori)) {
        categoryData[kawasan][noKontrak].push(kategori)
      }

      // Build contractor data mapping
      if (noKontrak && namaKontraktor) {
        contractorData[noKontrak] = namaKontraktor
      }

      if (noKontrak) {
        const info = ((kontrakInfoByKawasan[kawasan] ??= {})[noKontrak] ??= {
          kerja: "",
          nilaiKontrak: null,
          wcp: null,
          wcpDikecualikan: false,
          jenisKerja: "",
          kategori: "",
          status: "",
          namaKontraktor: "",
          noPo: "",
          tarikhTerimaPo: "",
          noPr: "",
          tarikhMohonPr: "",
        })
        if (!info.kerja && row.kerja) info.kerja = row.kerja
        if (!info.kategori && kategori) info.kategori = kategori
        if (!info.namaKontraktor && namaKontraktor) info.namaKontraktor = namaKontraktor
        if (!info.noPo && row.no_po) info.noPo = String(row.no_po).trim()
        if (!info.tarikhTerimaPo && row.tarikh_terima_po) info.tarikhTerimaPo = String(row.tarikh_terima_po)
        if (!info.noPr && row.no_pr) info.noPr = String(row.no_pr).trim()
        if (!info.tarikhMohonPr && row.tarikh_mohon_pr) info.tarikhMohonPr = String(row.tarikh_mohon_pr)
        // Rows of one kontrak share the status; AKTIF wins if any row has it
        const status = row.status || "AKTIF"
        if (!info.status || status === "AKTIF") info.status = status
        if (!info.jenisKerja && row.jenis_kerja) info.jenisKerja = row.jenis_kerja
        if (info.nilaiKontrak === null && row.nilai_kontrak !== null && row.nilai_kontrak !== undefined) {
          info.nilaiKontrak = Number(row.nilai_kontrak)
        }
        if (info.wcp === null && row.wcp !== null && row.wcp !== undefined) info.wcp = Number(row.wcp)
        if (row.wcp_dikecualikan === true) info.wcpDikecualikan = true
        kontrakInfo[noKontrak] ??= info
      }

      if (kategori.toUpperCase() === "PIECERATE" && namaKontraktor && (row.status || "AKTIF") === "AKTIF") {
        const names = (piecerateKontraktor[kawasan] ??= [])
        if (!names.includes(namaKontraktor)) names.push(namaKontraktor)
      }

      if (noKontrak) {
        const active = (activeByKawasan[kawasan] ??= new Set<string>())
        if ((row.status || "AKTIF") === "AKTIF") {
          active.add(noKontrak)
          activeContracts.add(noKontrak)
        }
      }

      // Collect all contracts and categories for LADANG NEGERI
      if (noKontrak && !allContracts.includes(noKontrak)) {
        allContracts.push(noKontrak)
      }
      if (kategori && !allCategories.includes(kategori)) {
        allCategories.push(kategori)
      }
    })

    // SELESAI / TIDAK AKTIF: kept for old records and filters, hidden from new bayaran.
    // closedByKawasan is per kawasan; closedContracts holds numbers closed in every kawasan
    const closedByKawasan: Record<string, string[]> = {}
    for (const [kawasan, numbers] of Object.entries(contractData)) {
      const active = activeByKawasan[kawasan] ?? new Set<string>()
      closedByKawasan[kawasan] = numbers.filter((noKontrak) => !active.has(noKontrak))
    }
    const closedContracts = allContracts.filter((noKontrak) => !activeContracts.has(noKontrak))

    return {
      contractData,
      categoryData,
      allContracts,
      allCategories,
      contractorData,
      kontrakInfo,
      kontrakInfoByKawasan,
      closedContracts,
      closedByKawasan,
      piecerateKontraktor,
    }
  } catch (error: any) {
    console.error("Error fetching contract and category data from Supabase:", error)
    throw new Error(`Failed to fetch contract and category data from Supabase: ${error.message}`)
  }
}

// ===== KONTRAK FUNCTIONS =====
// Bayaran rows keep a copy of nama_kontraktor (looked up when a bayaran is
// saved), so changing a contractor here also rewrites that copy.

function mapKontrakRow(row: any): Kontrak {
  return {
    id: row.id,
    kawasan: row.kawasan || "",
    noKontrak: row.no_kontrak || "",
    noPo: row.no_po || "",
    tarikhTerimaPo: row.tarikh_terima_po || "",
    noPr: row.no_pr || "",
    tarikhMohonPr: row.tarikh_mohon_pr || "",
    kategori: row.kategori || "",
    namaKontraktor: row.nama_kontraktor || "",
    tarikhMula: row.tarikh_mula || "",
    tarikhAkhir: row.tarikh_akhir || "",
    tahunKontrak: row.tahun_kontrak ?? null,
    jenisKerja: row.jenis_kerja || "",
    kerja: row.kerja || "",
    nilaiKontrak: row.nilai_kontrak === null || row.nilai_kontrak === undefined ? null : Number(row.nilai_kontrak),
    wcp: row.wcp === null || row.wcp === undefined ? null : Number(row.wcp),
    wcpDikecualikan: row.wcp_dikecualikan === true,
    holdPo: row.hold_po === true,
    vo: row.vo === null || row.vo === undefined ? null : Number(row.vo),
    eot: Array.isArray(row.eot) ? row.eot : [],
    status: row.status || "AKTIF",
  }
}

function kontrakToRow(input: KontrakInput) {
  return {
    kawasan: input.kawasan,
    no_kontrak: input.noKontrak || null,
    no_po: input.noPo || null,
    tarikh_terima_po: input.tarikhTerimaPo || null,
    no_pr: input.noPr || null,
    tarikh_mohon_pr: input.tarikhMohonPr || null,
    kategori: input.kategori || null,
    nama_kontraktor: input.namaKontraktor || null,
    tarikh_mula: input.tarikhMula || null,
    tarikh_akhir: input.tarikhAkhir || null,
    jenis_kerja: input.jenisKerja || null,
    kerja: input.kerja || null,
    nilai_kontrak: input.nilaiKontrak,
    wcp: input.wcpDikecualikan ? null : input.wcp,
    wcp_dikecualikan: Boolean(input.wcpDikecualikan),
    hold_po: Boolean(input.holdPo) && !input.noPo,
    vo: input.vo,
    eot: input.eot ?? [],
    status: input.status || "AKTIF",
  }
}

export async function getAllKontrak(): Promise<Kontrak[]> {
  try {
    const { data, error } = await supabaseAdmin
      .from("kontrak")
      .select("*")
      .order("kawasan")
      .order("no_kontrak")

    if (error) throw error
    return (data || []).map(mapKontrakRow)
  } catch (error: any) {
    console.error("Error fetching kontrak from Supabase:", error)
    throw new Error(`Failed to fetch kontrak from Supabase: ${error.message}`)
  }
}

/**
 * A kontrak is its kawasan + no kontrak: the same number can be used by
 * different kawasan (e.g. "PIECERATE") for unrelated contracts. Rows of the same
 * kawasan and number (one per kategori) share the contractor name and status.
 * Bayaran keep a copy of the name: when other kawasan use the number too, only
 * bayaran from this kawasan (daripada) are rewritten. Returns the bayaran updated.
 */
async function applyNamaKontraktor(
  kawasan: string,
  noKontrak: string,
  namaKontraktor: string,
  siblingFields: { status?: string } = {},
  exceptId?: string,
): Promise<number> {
  if (!noKontrak) return 0
  const nama = namaKontraktor || null

  const { data: users, error: usersError } = await supabaseAdmin.from("kontrak").select("kawasan").eq("no_kontrak", noKontrak)
  if (usersError) throw usersError
  const sharedNumber = (users || []).some((row) => (row.kawasan || "") !== kawasan)

  let siblings = supabaseAdmin
    .from("kontrak")
    .update({ nama_kontraktor: nama, ...siblingFields })
    .eq("kawasan", kawasan)
    .eq("no_kontrak", noKontrak)
  if (exceptId) siblings = siblings.neq("id", exceptId)
  let bayaran = supabaseAdmin.from("bayaran").update({ nama_kontraktor: nama }).eq("no_kontrak", noKontrak)
  if (sharedNumber) bayaran = bayaran.eq("daripada", kawasan)

  // Both updates go out together: each is a round trip to the database
  const [{ error: siblingError }, { data, error }] = await Promise.all([siblings, bayaran.select("id")])
  if (siblingError) throw siblingError
  if (error) throw error
  return data?.length || 0
}

/** Contractor of a bayaran's kontrak: its own kawasan first, else any kawasan using the number. */
async function lookupNamaKontraktor(noKontrak: string, daripada: string): Promise<string> {
  if (!noKontrak) return ""
  const { data } = await supabaseAdmin
    .from("kontrak")
    .select("kawasan, nama_kontraktor")
    .eq("no_kontrak", noKontrak)
    .not("nama_kontraktor", "is", null)
  const rows = data || []
  return (rows.find((row) => row.kawasan === daripada) ?? rows[0])?.nama_kontraktor || ""
}

/**
 * One No Kontrak per kawasan, compared without spaces and case
 * ("JLNDK21/26" = "JLNDK 21/26"); other kawasan may reuse the number.
 */
async function assertKontrakUnique(input: KontrakInput, exceptId?: string) {
  // No PR / No PO: unique across every kawasan and never the same as another's PR or PO
  if (input.noPr.trim() || input.noPo.trim()) {
    let all = supabaseAdmin.from("kontrak").select("id, kawasan, no_kontrak, no_pr, no_po").or("no_pr.not.is.null,no_po.not.is.null")
    if (exceptId) all = all.neq("id", exceptId)
    const { data: rows, error: rowsError } = await all
    if (rowsError) throw rowsError
    const clash = nomborBertindih(
      input,
      (rows || []).map((row) => ({ kawasan: row.kawasan || "", noKontrak: row.no_kontrak, noPr: row.no_pr || "", noPo: row.no_po || "" })),
    )
    if (clash) throw Object.assign(new Error(clash.message), { status: 400 })
  }

  let query = supabaseAdmin.from("kontrak").select("id, no_kontrak, kategori, nama_kontraktor").ilike("kawasan", input.kawasan)
  if (exceptId) query = query.neq("id", exceptId)
  const { data, error } = await query
  if (error) throw error
  // PIECERATE (no number): one per kawasan and contractor
  if (isPiecerate(input.kategori)) {
    const nama = input.namaKontraktor.toUpperCase()
    if (data?.some((row) => isPiecerate(row.kategori) && (row.nama_kontraktor || "").toUpperCase() === nama)) {
      throw new Error(`${input.namaKontraktor} sudah ada kontrak PIECERATE bagi kawasan ${input.kawasan}`)
    }
    return
  }
  const key = kontrakNoKey(input.noKontrak)
  const same = key ? data?.find((row) => kontrakNoKey(row.no_kontrak || "") === key) : undefined
  if (same) {
    throw new Error(`No Kontrak ${input.noKontrak} sudah wujud bagi kawasan ${input.kawasan} (${same.no_kontrak})`)
  }
}

/** AKTIF needs a No PO (aktifTanpaPo()); thrown as a 400. */
function assertAktifPo(input: KontrakInput, previousStatus?: string | null) {
  if (aktifTanpaPo(input, previousStatus)) throw Object.assign(new Error(AKTIF_TANPA_PO), { status: 400 })
}

export async function addKontrak(input: KontrakInput): Promise<{ kontrak: Kontrak; bayaranUpdated: number }> {
  try {
    assertAktifPo(input)
    await assertKontrakUnique(input)
    const { data, error } = await supabaseAdmin
      .from("kontrak")
      .insert(kontrakToRow(input))
      .select()
      .single()

    if (error) throw error
    const bayaranUpdated = input.namaKontraktor ? await applyNamaKontraktor(input.kawasan, input.noKontrak, input.namaKontraktor) : 0
    return { kontrak: { ...mapKontrakRow(data), namaKontraktor: input.namaKontraktor }, bayaranUpdated }
  } catch (error: any) {
    console.error("Error adding kontrak to Supabase:", error)
    throw Object.assign(new Error(error.message), { status: error.status })
  }
}

export async function updateKontrak(
  id: string,
  input: KontrakInput,
): Promise<{ kontrak: Kontrak; bayaranUpdated: number }> {
  try {
    const { data: before, error: beforeError } = await supabaseAdmin.from("kontrak").select("status").eq("id", id).maybeSingle()
    if (beforeError) throw beforeError
    assertAktifPo(input, before?.status)
    await assertKontrakUnique(input, id)
    const { data, error } = await supabaseAdmin
      .from("kontrak")
      .update(kontrakToRow(input))
      .eq("id", id)
      .select()
      .single()

    if (error) throw error
    // Rows of this kawasan and no kontrak (one per kategori) open and close together
    const bayaranUpdated = await applyNamaKontraktor(input.kawasan, input.noKontrak, input.namaKontraktor, { status: input.status || "AKTIF" }, id)
    return { kontrak: mapKontrakRow(data), bayaranUpdated }
  } catch (error: any) {
    console.error("Error updating kontrak in Supabase:", error)
    throw Object.assign(new Error(error.message), { status: error.status })
  }
}

export async function deleteKontrak(id: string): Promise<void> {
  try {
    const { error } = await supabaseAdmin.from("kontrak").delete().eq("id", id)
    if (error) throw error
  } catch (error: any) {
    console.error("Error deleting kontrak from Supabase:", error)
    throw new Error(`Failed to delete kontrak from Supabase: ${error.message}`)
  }
}

/** Re-copies every contractor name onto its bayaran rows (one-off backfill). */
export async function syncAllBayaranKontraktor(): Promise<number> {
  try {
    // Per kawasan + no kontrak; the first named row wins, as in lookupNamaKontraktor
    const names = new Map<string, Map<string, string>>() // no kontrak -> kawasan -> name
    for (const kontrak of await getAllKontrak()) {
      if (!kontrak.noKontrak || !kontrak.namaKontraktor) continue
      const byKawasan = names.get(kontrak.noKontrak) ?? new Map<string, string>()
      if (!byKawasan.has(kontrak.kawasan)) byKawasan.set(kontrak.kawasan, kontrak.namaKontraktor)
      names.set(kontrak.noKontrak, byKawasan)
    }
    let total = 0
    for (const [noKontrak, byKawasan] of names) {
      for (const [kawasan, nama] of byKawasan) {
        const { data, error } = await supabaseAdmin
          .from("bayaran")
          .update({ nama_kontraktor: nama })
          .eq("no_kontrak", noKontrak)
          .eq("daripada", kawasan)
          .select("id")
        if (error) throw error
        total += data?.length || 0
      }
      // Bayaran whose daripada is none of the number's kawasan take the first name
      const kawasans = [...byKawasan.keys()].map((k) => `"${k.replace(/"/g, '\\"')}"`).join(",")
      const { data, error } = await supabaseAdmin
        .from("bayaran")
        .update({ nama_kontraktor: [...byKawasan.values()][0] })
        .eq("no_kontrak", noKontrak)
        .not("daripada", "in", `(${kawasans})`)
        .select("id")
      if (error) throw error
      total += data?.length || 0
    }
    return total
  } catch (error: any) {
    console.error("Error syncing nama kontraktor to bayaran:", error)
    throw new Error(`Failed to sync nama kontraktor: ${error.message}`)
  }
}

// ===== KONTRAKTOR FUNCTIONS =====
// Contractor master data. kontrak.nama_kontraktor and bayaran.nama_kontraktor
// hold the name as text, so renaming a contractor rewrites both.

function mapKontraktorRow(row: any): Kontraktor {
  return {
    id: row.id,
    namaKontraktor: row.nama_kontraktor || "",
    noVendor: row.no_vendor || "",
    namaAkaun: row.nama_akaun || "",
    nomborAkaun: row.nombor_akaun || "",
    jenisBank: row.jenis_bank || "",
    kategoriKontrak: row.kategori_kontrak || "",
  }
}

function kontraktorToRow(input: KontraktorInput) {
  return {
    nama_kontraktor: input.namaKontraktor,
    no_vendor: input.noVendor || null,
    nama_akaun: input.namaAkaun || null,
    nombor_akaun: input.nomborAkaun || null,
    jenis_bank: input.jenisBank || null,
    kategori_kontrak: input.kategoriKontrak || null,
  }
}

function kontraktorError(error: any, nama: string): Error {
  // 23505: kontraktor_nama_unique
  if (error?.code === "23505") return new Error(`Kontraktor ${nama} sudah wujud`)
  return new Error(error?.message || String(error))
}

export async function getAllKontraktor(): Promise<Kontraktor[]> {
  try {
    const { data, error } = await supabaseAdmin.from("kontraktor").select("*").order("nama_kontraktor")
    if (error) throw error
    return (data || []).map(mapKontraktorRow)
  } catch (error: any) {
    console.error("Error fetching kontraktor from Supabase:", error)
    throw new Error(`Failed to fetch kontraktor from Supabase: ${error.message}`)
  }
}

export async function addKontraktor(input: KontraktorInput): Promise<Kontraktor> {
  const { data, error } = await supabaseAdmin.from("kontraktor").insert(kontraktorToRow(input)).select().single()
  if (error) {
    console.error("Error adding kontraktor to Supabase:", error)
    throw kontraktorError(error, input.namaKontraktor)
  }
  return mapKontraktorRow(data)
}

export async function updateKontraktor(
  id: string,
  input: KontraktorInput,
): Promise<{ kontraktor: Kontraktor; kontrakUpdated: number; bayaranUpdated: number }> {
  const { data: existing, error: findError } = await supabaseAdmin
    .from("kontraktor")
    .select("nama_kontraktor")
    .eq("id", id)
    .single()
  if (findError) throw new Error(findError.message)

  const { data, error } = await supabaseAdmin
    .from("kontraktor")
    .update({ ...kontraktorToRow(input), updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single()
  if (error) {
    console.error("Error updating kontraktor in Supabase:", error)
    throw kontraktorError(error, input.namaKontraktor)
  }

  // Carry a rename over to the kontrak and bayaran rows that use the old name.
  let kontrakUpdated = 0
  let bayaranUpdated = 0
  const oldName = existing?.nama_kontraktor || ""
  if (oldName && oldName !== input.namaKontraktor) {
    const kontrak = await supabaseAdmin
      .from("kontrak")
      .update({ nama_kontraktor: input.namaKontraktor })
      .eq("nama_kontraktor", oldName)
      .select("id")
    if (kontrak.error) throw new Error(kontrak.error.message)
    const bayaran = await supabaseAdmin
      .from("bayaran")
      .update({ nama_kontraktor: input.namaKontraktor })
      .eq("nama_kontraktor", oldName)
      .select("id")
    if (bayaran.error) throw new Error(bayaran.error.message)
    kontrakUpdated = kontrak.data?.length || 0
    bayaranUpdated = bayaran.data?.length || 0
  }

  return { kontraktor: mapKontraktorRow(data), kontrakUpdated, bayaranUpdated }
}

/** Refuses while a kontrak still names this contractor. */
export async function deleteKontraktor(id: string): Promise<void> {
  const { data: existing, error: findError } = await supabaseAdmin
    .from("kontraktor")
    .select("nama_kontraktor")
    .eq("id", id)
    .single()
  if (findError) throw new Error(findError.message)

  const { count, error: countError } = await supabaseAdmin
    .from("kontrak")
    .select("id", { count: "exact", head: true })
    .eq("nama_kontraktor", existing.nama_kontraktor)
  if (countError) throw new Error(countError.message)
  if (count && count > 0) {
    throw new Error(`Kontraktor ini masih digunakan oleh ${count} kontrak. Tukar kontrak tersebut dahulu.`)
  }

  const { error } = await supabaseAdmin.from("kontraktor").delete().eq("id", id)
  if (error) throw new Error(error.message)
}

// ============ KAWASAN (master list: nama + kod lokasi) ============

function mapKawasanRow(row: any): Kawasan {
  return { id: row.id, namaKawasan: row.nama_kawasan || "", kodLokasi: row.kod_lokasi || "" }
}

function kawasanToRow(input: KawasanInput) {
  return { nama_kawasan: input.namaKawasan, kod_lokasi: input.kodLokasi || null }
}

function kawasanError(error: any, nama: string): Error {
  // 23505: kawasan_nama_unique
  if (error?.code === "23505") return new Error(`Kawasan ${nama} sudah wujud`)
  return new Error(error?.message || String(error))
}

export async function getAllKawasan(): Promise<Kawasan[]> {
  const { data, error } = await supabaseAdmin.from("kawasan").select("*").order("nama_kawasan")
  if (error) {
    console.error("Error fetching kawasan from Supabase:", error)
    throw new Error(`Failed to fetch kawasan from Supabase: ${error.message}`)
  }
  return (data || []).map(mapKawasanRow)
}

/** Kawasan names for the Daripada list of Rekod Bayaran; [] when the table is missing. */
export async function getKawasanNames(): Promise<string[]> {
  const { data, error } = await supabaseAdmin.from("kawasan").select("nama_kawasan").order("nama_kawasan")
  if (error) {
    console.error("Error fetching kawasan names from Supabase:", error)
    return []
  }
  return (data || []).map((row) => row.nama_kawasan).filter(Boolean)
}

export async function addKawasan(input: KawasanInput): Promise<Kawasan> {
  const { data, error } = await supabaseAdmin.from("kawasan").insert(kawasanToRow(input)).select().single()
  if (error) {
    console.error("Error adding kawasan to Supabase:", error)
    throw kawasanError(error, input.namaKawasan)
  }
  return mapKawasanRow(data)
}

/** A rename is carried over to kontrak.kawasan and bayaran.daripada that use the old name. */
export async function updateKawasan(
  id: string,
  input: KawasanInput,
): Promise<{ kawasan: Kawasan; kontrakUpdated: number; bayaranUpdated: number }> {
  const { data: existing, error: findError } = await supabaseAdmin.from("kawasan").select("nama_kawasan").eq("id", id).single()
  if (findError) throw new Error(findError.message)

  const { data, error } = await supabaseAdmin
    .from("kawasan")
    .update({ ...kawasanToRow(input), updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single()
  if (error) {
    console.error("Error updating kawasan in Supabase:", error)
    throw kawasanError(error, input.namaKawasan)
  }

  let kontrakUpdated = 0
  let bayaranUpdated = 0
  const oldName = existing?.nama_kawasan || ""
  if (oldName && oldName.toUpperCase() !== input.namaKawasan) {
    const kontrak = await supabaseAdmin
      .from("kontrak")
      .update({ kawasan: input.namaKawasan })
      .ilike("kawasan", ilikeExact(oldName))
      .select("id")
    if (kontrak.error) throw new Error(kontrak.error.message)
    const bayaran = await supabaseAdmin
      .from("bayaran")
      .update({ daripada: input.namaKawasan })
      .ilike("daripada", ilikeExact(oldName))
      .select("id")
    if (bayaran.error) throw new Error(bayaran.error.message)
    kontrakUpdated = kontrak.data?.length || 0
    bayaranUpdated = bayaran.data?.length || 0
  }
  return { kawasan: mapKawasanRow(data), kontrakUpdated, bayaranUpdated }
}

/** Refuses while a kontrak still uses this kawasan. */
export async function deleteKawasan(id: string): Promise<void> {
  const { data: existing, error: findError } = await supabaseAdmin.from("kawasan").select("nama_kawasan").eq("id", id).single()
  if (findError) throw new Error(findError.message)

  const { count, error: countError } = await supabaseAdmin
    .from("kontrak")
    .select("id", { count: "exact", head: true })
    .ilike("kawasan", ilikeExact(existing.nama_kawasan))
  if (countError) throw new Error(countError.message)
  if (count && count > 0) {
    throw new Error(`Kawasan ini masih digunakan oleh ${count} kontrak. Tukar kontrak tersebut dahulu.`)
  }

  const { error } = await supabaseAdmin.from("kawasan").delete().eq("id", id)
  if (error) throw new Error(error.message)
}

export async function getStatusBayaranData() {
  try {
    const { data, error } = await supabaseAdmin
      .from("status_config")
      .select("*")
      .eq("kategori", "STATUS BAYARAN")
      .order("urutan", { ascending: true, nullsFirst: false })
      .order("status")

    if (error) throw error

    return (
      data?.map((row) => ({
        status: row.status,
        colorHex: row.color_hex,
      })) || []
    )
  } catch (error: any) {
    console.error("Error fetching status bayaran data from Supabase:", error)
    throw new Error(`Failed to fetch status bayaran data from Supabase: ${error.message}`)
  }
}

export async function getUnitAndPicData() {
  try {
    const { data, error } = await supabaseAdmin.from("unit_pic").select("*").order("unit")

    if (error) throw error

    const unitPicMap: Record<string, string[]> = {}

    data?.forEach((row) => {
      const unit = row.unit || ""
      // A disabled PIC is not offered (the unit still is)
      const pic = row.is_active === false ? "" : row.pic || ""

      if (unit) {
        if (!unitPicMap[unit]) {
          unitPicMap[unit] = []
        }
        if (pic && !unitPicMap[unit].includes(pic)) {
          unitPicMap[unit].push(pic)
        }
      }
    })

    const units = Object.keys(unitPicMap)

    return { units, unitPicMap }
  } catch (error: any) {
    console.error("Error fetching unit and PIC data from Supabase:", error)
    throw new Error(`Failed to fetch unit and PIC data from Supabase: ${error.message}`)
  }
}

// ===== FAIL FUNCTIONS =====

function mapFailRow(row: any): Fail {
  return {
    id: row.id,
    part: row.part,
    noLocker: row.no_locker || "",
    noFail: row.no_fail,
    noRujukanFail: row.no_rujukan_fail || "",
    kulit: parseFailKulit(row.kulit),
    pecahan: row.pecahan || "",
    pecahanKecil: row.pecahan_kecil || "",
    unit: row.unit,
    isActive: row.is_active !== false,
  }
}

export async function getAllFail(): Promise<Fail[]> {
  try {
    const { data, error } = await supabaseAdmin.from("fail").select("*").order("created_at", { ascending: false })

    if (error) throw error

    return (
      data?.map(mapFailRow) || []
    )
  } catch (error: any) {
    console.error("Error fetching fail data from Supabase:", error)
    throw new Error(`Failed to fetch fail data from Supabase: ${error.message}`)
  }
}

export async function addFail(failData: Omit<Fail, "id" | "isActive">): Promise<Fail> {
  try {
    const { data, error } = await supabaseAdmin
      .from("fail")
      .insert({
        part: failData.part,
        no_locker: failData.noLocker || null,
        no_fail: failData.noFail,
        no_rujukan_fail: failData.noRujukanFail?.trim() || null,
        kulit: parseFailKulit(failData.kulit),
        pecahan: failData.pecahan || null,
        pecahan_kecil: failData.pecahanKecil || null,
        unit: failData.unit,
      })
      .select()
      .single()

    if (error) throw error

    return mapFailRow(data)
  } catch (error: any) {
    console.error("Error adding fail to Supabase:", error)
    throw new Error(`Failed to add fail to Supabase: ${error.message}`)
  }
}

export async function updateFail(id: string, failData: Omit<Fail, "id" | "isActive">): Promise<Fail> {
  try {
    const { data, error } = await supabaseAdmin
      .from("fail")
      .update({
        part: failData.part,
        no_locker: failData.noLocker || null,
        no_fail: failData.noFail,
        no_rujukan_fail: failData.noRujukanFail?.trim() || null,
        kulit: parseFailKulit(failData.kulit),
        pecahan: failData.pecahan || null,
        pecahan_kecil: failData.pecahanKecil || null,
        unit: failData.unit,
      })
      .eq("id", id)
      .select()
      .single()

    if (error) throw error

    return mapFailRow(data)
  } catch (error: any) {
    console.error("Error updating fail in Supabase:", error)
    throw new Error(`Failed to update fail in Supabase: ${error.message}`)
  }
}

/** Disables or re-enables a fail; a disabled fail is no longer offered in the Surat form. */
export async function setFailActive(id: string, active: boolean): Promise<Fail> {
  const { data, error } = await supabaseAdmin
    .from("fail")
    .update({ is_active: active, disabled_at: active ? null : new Date().toISOString() })
    .eq("id", id)
    .select()
    .single()
  if (error) {
    console.error("Error changing fail status in Supabase:", error)
    throw new Error(`Failed to change fail status in Supabase: ${error.message}`)
  }
  return mapFailRow(data)
}

/** ilike pattern matching the text exactly, ignoring case. */
const ilikeExact = (value: string) => value.trim().replace(/[\\%_]/g, (c) => `\\${c}`)

/**
 * Disables the other active fails with the same unit, part, no locker and no
 * fail (ignoring case), e.g. when a new fail replaces an old one. Returns their ids.
 */
export async function disableMatchingFails(fail: Pick<Fail, "id" | "unit" | "part" | "noLocker" | "noFail">): Promise<string[]> {
  const { data, error } = await supabaseAdmin
    .from("fail")
    .update({ is_active: false, disabled_at: new Date().toISOString() })
    .eq("is_active", true)
    .neq("id", fail.id)
    .ilike("unit", ilikeExact(fail.unit))
    .ilike("part", ilikeExact(fail.part))
    .ilike("no_locker", ilikeExact(fail.noLocker))
    .ilike("no_fail", ilikeExact(fail.noFail))
    .select("id")
  if (error) {
    console.error("Error disabling matching fails in Supabase:", error)
    throw new Error(`Failed to disable matching fails in Supabase: ${error.message}`)
  }
  return (data || []).map((row) => row.id)
}

export async function deleteFail(id: string): Promise<void> {
  try {
    const { error } = await supabaseAdmin.from("fail").delete().eq("id", id)

    if (error) throw error
  } catch (error: any) {
    console.error("Error deleting fail from Supabase:", error)
    throw new Error(`Failed to delete fail from Supabase: ${error.message}`)
  }
}

// ===== LOCKER FUNCTIONS =====
// The Part / No. Locker pairs per unit that Setup Fail picks from. fail keeps
// part and no_locker as text, so editing a locker rewrites its fails.

function mapLockerRow(row: any): Locker {
  return { id: row.id, unit: row.unit || "", part: row.part || "", noLocker: row.no_locker || "", warna: row.warna || "#a3a3a3" }
}

function lockerError(error: any, input: LockerInput): Error {
  // 23505: locker_unit_part_no_unique
  if (error?.code === "23505") return new Error(`Locker ${input.noLocker} (${input.part}) sudah wujud untuk unit ${input.unit}`)
  return new Error(error?.message || String(error))
}

export async function getAllLocker(): Promise<Locker[]> {
  const { data, error } = await supabaseAdmin.from("locker").select("*").order("unit").order("part").order("no_locker")
  if (error) {
    console.error("Error fetching locker from Supabase:", error)
    throw new Error(`Failed to fetch locker from Supabase: ${error.message}`)
  }
  return (data || []).map(mapLockerRow)
}

export async function getLockerById(id: string): Promise<Locker | null> {
  const { data, error } = await supabaseAdmin.from("locker").select("*").eq("id", id).maybeSingle()
  if (error) throw new Error(error.message)
  return data ? mapLockerRow(data) : null
}

export async function addLocker(input: LockerInput): Promise<Locker> {
  const { data, error } = await supabaseAdmin
    .from("locker")
    .insert({ unit: input.unit, part: input.part, no_locker: input.noLocker, warna: input.warna })
    .select()
    .single()
  if (error) {
    console.error("Error adding locker to Supabase:", error)
    throw lockerError(error, input)
  }
  return mapLockerRow(data)
}

/** Also moves the fails filed under the old unit / part / locker to the new values. */
export async function updateLocker(existing: Locker, input: LockerInput): Promise<{ locker: Locker; failUpdated: number }> {
  const { data, error } = await supabaseAdmin
    .from("locker")
    .update({ unit: input.unit, part: input.part, no_locker: input.noLocker, warna: input.warna, updated_at: new Date().toISOString() })
    .eq("id", existing.id)
    .select()
    .single()
  if (error) {
    console.error("Error updating locker in Supabase:", error)
    throw lockerError(error, input)
  }

  let failUpdated = 0
  if (existing.unit !== input.unit || existing.part !== input.part || existing.noLocker !== input.noLocker) {
    const fail = await supabaseAdmin
      .from("fail")
      .update({ unit: input.unit, part: input.part, no_locker: input.noLocker })
      .eq("unit", existing.unit)
      .eq("part", existing.part)
      .eq("no_locker", existing.noLocker)
      .select("id")
    if (fail.error) throw new Error(fail.error.message)
    failUpdated = fail.data?.length || 0
  }
  return { locker: mapLockerRow(data), failUpdated }
}

/** Refuses while a fail is still filed in this locker. */
export async function deleteLocker(existing: Locker): Promise<void> {
  const { count, error: countError } = await supabaseAdmin
    .from("fail")
    .select("id", { count: "exact", head: true })
    .eq("unit", existing.unit)
    .eq("part", existing.part)
    .eq("no_locker", existing.noLocker)
  if (countError) throw new Error(countError.message)
  if (count && count > 0) {
    throw new Error(`Locker ini masih digunakan oleh ${count} fail. Pindahkan atau padam fail tersebut dahulu.`)
  }
  const { error } = await supabaseAdmin.from("locker").delete().eq("id", existing.id)
  if (error) throw new Error(error.message)
}

// ===== SHARE LINK FUNCTIONS =====

export async function getAllShareLinks(): Promise<ShareLink[]> {
  try {
    const { data, error } = await supabaseAdmin.from("share_links").select("*").order("created_at", { ascending: false })

    if (error) throw error

    return (
      data?.map((row) => ({
        linkId: row.link_id,
        filterJson: JSON.stringify(row.filter_json),
        createdBy: row.created_by,
        createdAt: row.created_at,
        expiresAt: row.expires_at || undefined,
        description: row.description || undefined,
        accessCount: row.access_count || 0,
      })) || []
    )
  } catch (error: any) {
    console.error("Error fetching share links from Supabase:", error)
    throw new Error(`Failed to fetch share links from Supabase: ${error.message}`)
  }
}

export async function getShareLinkById(linkId: string): Promise<ShareLink | null> {
  try {
    const { data, error } = await supabaseAdmin.from("share_links").select("*").eq("link_id", linkId).single()

    if (error) {
      if (error.code === "PGRST116") return null // Not found
      throw error
    }

    return {
      linkId: data.link_id,
      filterJson: JSON.stringify(data.filter_json),
      createdBy: data.created_by,
      createdAt: data.created_at,
      expiresAt: data.expires_at || undefined,
      description: data.description || undefined,
      accessCount: data.access_count || 0,
    }
  } catch (error: any) {
    console.error("Error fetching share link by ID from Supabase:", error)
    throw new Error(`Failed to fetch share link by ID from Supabase: ${error.message}`)
  }
}

export async function addShareLink(data: Omit<ShareLink, "linkId" | "accessCount">): Promise<string> {
  try {
    // Generate unique link ID (12 character random string)
    const linkId = crypto.randomUUID().replace(/-/g, "").substring(0, 12)

    const { error } = await supabaseAdmin.from("share_links").insert({
      link_id: linkId,
      filter_json: JSON.parse(data.filterJson),
      created_by: data.createdBy,
      expires_at: data.expiresAt || null,
      description: data.description || null,
      access_count: 0,
    })

    if (error) throw error

    return linkId
  } catch (error: any) {
    console.error("Error adding share link to Supabase:", error)
    throw new Error(`Failed to add share link to Supabase: ${error.message}`)
  }
}

export async function deleteShareLink(linkId: string): Promise<void> {
  try {
    const { error } = await supabaseAdmin.from("share_links").delete().eq("link_id", linkId)

    if (error) throw error
  } catch (error: any) {
    console.error("Error deleting share link from Supabase:", error)
    throw new Error(`Failed to delete share link from Supabase: ${error.message}`)
  }
}

export async function incrementShareLinkAccess(linkId: string): Promise<void> {
  try {
    // Get current access count
    const link = await getShareLinkById(linkId)

    if (!link) {
      throw new Error("Share link not found")
    }

    const newCount = (link.accessCount || 0) + 1

    const { error } = await supabaseAdmin.from("share_links").update({ access_count: newCount }).eq("link_id", linkId)

    if (error) throw error
  } catch (error: any) {
    console.error("Error incrementing share link access count in Supabase:", error)
    throw new Error(`Failed to increment share link access count in Supabase: ${error.message}`)
  }
}
