import { google } from "googleapis"
import type { Surat } from "@/types/surat"
import type { User } from "@/types/user"
import type { Bayaran } from "@/types/bayaran"
import type { Fail } from "@/types/fail"
import type { ShareLink } from "@/types/share-link"

// Initialize the Google Sheets API
const initializeSheets = async () => {
  try {
    // Format the private key correctly
    let privateKey = process.env.GOOGLE_PRIVATE_KEY || ""

    // If the private key doesn't contain newlines, replace escaped newlines
    if (!privateKey.includes("\n") && privateKey.includes("\\n")) {
      privateKey = privateKey.replace(/\\n/g, "\n")
    }

    const auth = new google.auth.GoogleAuth({
      credentials: {
        client_email: process.env.GOOGLE_CLIENT_EMAIL || "",
        private_key: privateKey,
      },
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    })

    const sheets = google.sheets({ version: "v4", auth })
    return sheets
  } catch (error) {
    console.error("Error initializing Google Sheets:", error)
    throw new Error(`Failed to initialize Google Sheets: ${error.message}`)
  }
}

// Get all data from the SURAT sheet
export async function getAllSurat(): Promise<Surat[]> {
  try {
    const sheets = await initializeSheets()
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "SURAT!A2:M",
    })

    const rows = response.data.values || []

    // If no data is returned, return an empty array instead of null
    if (!rows || rows.length === 0) {
      return []
    }

    return rows.map((row, index) => ({
      id: index.toString(),
      bil: Number.parseInt(row[0]) || 0,
      daripadaKepada: row[1] || "",
      tarikh: row[2] || "",
      perkara: row[3] || "",
      kategori: row[4] || "",
      unit: row[5] || "",
      fail: row[6] || "",
      tindakanPic: row[7] || "",
      status: (row[8] || "BELUM PROSES") as "BELUM PROSES" | "HOLD / KIV" | "DALAM TINDAKAN" | "SELESAI" | "BATAL",
      tarikhSelesai: row[9] || null,
      nota: row[10] || "",
      komen: row[11] || "",
      reference: row[12] || "",
    }))
  } catch (error) {
    console.error("Error fetching data from Google Sheets:", error)
    throw new Error(`Failed to fetch data from Google Sheets: ${error.message}`)
  }
}

// Get all users from the AUTH sheet (exclude PENERIMA entries)
export async function getAllUsers(): Promise<User[]> {
  try {
    const sheets = await initializeSheets()
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "AUTH!A2:E", // Extend to column E to check type
    })

    const rows = response.data.values || []

    // If no data is returned, return an empty array instead of null
    if (!rows || rows.length === 0) {
      return []
    }

    return rows
      .filter((row) => row[4] !== "PENERIMA") // Exclude PENERIMA entries from column E
      .map((row, index) => ({
        id: row[0] || index.toString(),
        password: row[1] || "",
        name: row[2] || "",
        role: row[3] || "viewer",
        type: row[4] || "", // Column E = TYPE (VIEW, PENERIMA, or empty)
      }))
  } catch (error) {
    console.error("Error fetching users from Google Sheets:", error)
    throw new Error(`Failed to fetch users from Google Sheets: ${error.message}`)
  }
}



// Get unique daripada/kepada values from SURAT sheet
export async function getDaripadaKepadaValues() {
  try {
    const sheets = await initializeSheets()
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "SURAT!B2:B",
    })

    const rows = response.data.values || []

    // If no data is returned, return empty array
    if (!rows || rows.length === 0) {
      return []
    }

    // Extract unique values
    const values = rows.map((row) => row[0] || "").filter((val) => val.trim() !== "")
    const uniqueValues = Array.from(new Set(values))

    // Ensure we have at least one value
    if (uniqueValues.length === 0) {
      uniqueValues.push("Tiada data")
    }

    return uniqueValues
  } catch (error) {
    console.error("Error fetching daripada/kepada values from Google Sheets:", error)
    throw new Error(`Failed to fetch daripada/kepada values from Google Sheets: ${error.message}`)
  }
}

// Add a new row to the sheet - Fixed to prevent skipping rows
export async function addSurat(rowIndex: number, surat: Omit<Surat, "id">): Promise<void> {
  try {
    const sheets = await initializeSheets()

    // Append the new row directly to the end of the data
    await sheets.spreadsheets.values.append({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "SURAT!A2:M",
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: {
        values: [
          [
            surat.bil,
            surat.daripadaKepada,
            surat.tarikh,
            surat.perkara,
            surat.kategori,
            surat.unit,
            surat.fail,
            surat.tindakanPic,
            surat.status,
            surat.tarikhSelesai,
            surat.nota,
            surat.komen,
            surat.reference,
          ],
        ],
      },
    })
  } catch (error) {
    console.error("Error adding data to Google Sheets:", error)
    throw new Error(`Failed to add data to Google Sheets: ${error.message}`)
  }
}

// Update a row in the sheet
export async function updateSurat(rowIndex: number, surat: Omit<Surat, "id">): Promise<void> {
  try {
    const sheets = await initializeSheets()
    await sheets.spreadsheets.values.update({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: `SURAT!A${rowIndex + 2}:M${rowIndex + 2}`,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [
          [
            surat.bil,
            surat.daripadaKepada,
            surat.tarikh,
            surat.perkara,
            surat.kategori,
            surat.unit,
            surat.fail,
            surat.tindakanPic,
            surat.status,
            surat.tarikhSelesai,
            surat.nota,
            surat.komen,
            surat.reference,
          ],
        ],
      },
    })
  } catch (error) {
    console.error("Error updating data in Google Sheets:", error)
    throw new Error(`Failed to update data in Google Sheets: ${error.message}`)
  }
}

// Delete a row from the sheet - Fixed to handle errors properly
export async function deleteSurat(rowIndex: number): Promise<void> {
  try {
    const sheets = await initializeSheets()

    // Get the sheet ID first
    const spreadsheet = await sheets.spreadsheets.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
    })

    // Find the SURAT sheet ID
    const sheetId =
      spreadsheet.data.sheets?.find((sheet) => sheet.properties?.title === "SURAT")?.properties?.sheetId || 0

    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      requestBody: {
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: sheetId,
                dimension: "ROWS",
                startIndex: rowIndex + 1, // +1 because of header row
                endIndex: rowIndex + 2,
              },
            },
          },
        ],
      },
    })
  } catch (error) {
    console.error("Error deleting data from Google Sheets:", error)
    throw new Error(`Failed to delete data from Google Sheets: ${error.message}`)
  }
}

// Get all data from the REKOD BAYARAN sheet - Updated to include new columns
export async function getAllBayaran(): Promise<Bayaran[]> {
  try {
    const sheets = await initializeSheets()
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "REKOD BAYARAN!A2:S", // Extended to column S
    })

    const rows = response.data.values || []

    // If no data is returned, return an empty array instead of null
    if (!rows || rows.length === 0) {
      return []
    }

    return rows.map((row, index) => ({
      id: row[0] || (index + 1).toString(), // Use actual ID from column A
      daripada: row[1] || "",
      tarikhTerima: row[2] || "", // Combined TARIKH TERIMA
      perkara: row[3] || "",
      nilaiBayaran: row[4] || "",
      bayaranKe: row[5] || "",
      kategori: row[6] || "",
      noKontrak: row[7] || "",
      tarikhMemoLadang: row[8] || "",
      statusLadang: row[9] || "",
      tarikhHantar: row[10] || "",
      penerima: row[11] || "",
      statusBayaran: row[12] || "",
      tarikhBayar: row[13] || "",
      nomborBaucer: row[14] || "",
      notaKaki: row[15] || "",
      tarikhPpnP: row[16] || "", // New field - Column Q
      tarikhPn: row[17] || "", // New field - Column R
      namaKontraktor: row[18] || "", // New field - Column S
    }))
  } catch (error) {
    console.error("Error fetching bayaran data from Google Sheets:", error)
    throw new Error(`Failed to fetch bayaran data from Google Sheets: ${error.message}`)
  }
}

// Add a new bayaran record to the REKOD BAYARAN sheet
export async function addBayaran(bayaran: Omit<Bayaran, "id">, user: string): Promise<void> {
  try {
    const sheets = await initializeSheets()

    // Get the current data to determine the next ID
    const currentData = await getAllBayaran()
    const nextId =
      currentData.length > 0 ? Math.max(...currentData.map((item) => Number.parseInt(item.id) || 0)) + 1 : 1

    // Get contractor data to lookup contractor name
    const contractData = await getContractCategoryData()
    const namaKontraktor = contractData.contractorData[bayaran.noKontrak] || ""

    // Prepare the row data in the correct order
    const rowData = [
      nextId, // Column A - ID
      bayaran.daripada || "", // Column B
      bayaran.tarikhTerima || "", // Column C
      bayaran.perkara || "", // Column D
      bayaran.nilaiBayaran || "", // Column E
      bayaran.bayaranKe || "", // Column F
      bayaran.kategori || "", // Column G
      bayaran.noKontrak || "", // Column H
      bayaran.tarikhMemoLadang || "", // Column I
      bayaran.statusLadang || "", // Column J
      bayaran.tarikhHantar || "", // Column K
      bayaran.penerima || "", // Column L
      bayaran.statusBayaran || "", // Column M
      bayaran.tarikhBayar || "", // Column N
      bayaran.nomborBaucer || "", // Column O
      bayaran.notaKaki || "", // Column P
      bayaran.tarikhPpnP || "", // Column Q
      bayaran.tarikhPn || "", // Column R
      namaKontraktor, // Column S - Auto-populated from KONTRAK sheet
    ]

    console.log("Adding bayaran with data:", rowData)

    // Append the new row directly to the end of the data
    const result = await sheets.spreadsheets.values.append({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "REKOD BAYARAN!A2:S",
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: {
        values: [rowData],
      },
    })

    await addAuditLog({
      bayaranId: nextId.toString(),
      user: user,
      action: "CREATE",
      details: `Rekod bayaran baru dicipta`,
    })

    console.log("Bayaran added successfully:", result.data)
  } catch (error) {
    console.error("Error adding bayaran to Google Sheets:", error)
    throw new Error(`Failed to add bayaran to Google Sheets: ${error.message}`)
  }
}

// Update a bayaran record in the REKOD BAYARAN sheet
export async function updateBayaran(rowIndex: number, bayaran: Omit<Bayaran, "id">, user: string): Promise<void> {
  try {
    const sheets = await initializeSheets()
    
    // Get contractor data to lookup contractor name
    const contractData = await getContractCategoryData()
    const namaKontraktor = contractData.contractorData[bayaran.noKontrak] || ""
    
    await sheets.spreadsheets.values.update({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: `REKOD BAYARAN!A${rowIndex + 2}:S${rowIndex + 2}`,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [
          [
            bayaran.id, // Keep the existing ID
            bayaran.daripada,
            bayaran.tarikhTerima,
            bayaran.perkara,
            bayaran.nilaiBayaran,
            bayaran.bayaranKe,
            bayaran.kategori,
            bayaran.noKontrak,
            bayaran.tarikhMemoLadang,
            bayaran.statusLadang,
            bayaran.tarikhHantar,
            bayaran.penerima,
            bayaran.statusBayaran,
            bayaran.tarikhBayar,
            bayaran.nomborBaucer,
            bayaran.notaKaki,
            bayaran.tarikhPpnP,
            bayaran.tarikhPn,
            namaKontraktor, // Column S - Auto-populated from KONTRAK sheet
          ],
        ],
      },
    })

    await addAuditLog({
      bayaranId: bayaran.id || "Unknown",
      user: user,
      action: "UPDATE",
      details: `Rekod bayaran dikemaskini`, // You might want to add more details here
    })
  } catch (error) {
    console.error("Error updating bayaran in Google Sheets:", error)
    throw new Error(`Failed to update bayaran in Google Sheets: ${error.message}`)
  }
}

// Delete a row from the REKOD BAYARAN sheet
export async function deleteBayaran(rowIndex: number, user: string): Promise<void> {
  try {
    const sheets = await initializeSheets()

    // Get the sheet ID first
    const spreadsheet = await sheets.spreadsheets.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
    })

    // Find the REKOD BAYARAN sheet ID
    const sheetId =
      spreadsheet.data.sheets?.find((sheet) => sheet.properties?.title === "REKOD BAYARAN")?.properties?.sheetId || 0

    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      requestBody: {
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: sheetId,
                dimension: "ROWS",
                startIndex: rowIndex + 1, // +1 because of header row
                endIndex: rowIndex + 2,
              },
            },
          },
        ],
      },
    })

    // Get the ID of the deleted bayaran for the audit log
    // This requires fetching all data again, which is inefficient but necessary if ID is not passed
    const allBayaran = await getAllBayaran() // Re-fetch to get current state after deletion
    const deletedBayaranId = allBayaran[rowIndex]?.id || "Unknown"

    await addAuditLog({
      bayaranId: deletedBayaranId,
      user: user,
      action: "DELETE",
      details: `Rekod bayaran dipadam`, // You might want to add more details here
    })
  } catch (error) {
    console.error("Error deleting bayaran from Google Sheets:", error)
    throw new Error(`Failed to delete bayaran from Google Sheets: ${error.message}`)
  }
}

// Bulk update the status of bayaran records
export async function bulkUpdateBayaranStatus(ids: string[], newStatus: string, user: string): Promise<void> {
  try {
    const sheets = await initializeSheets()
    const allBayaran = await getAllBayaran()

    const requests = ids.map((id) => {
      const rowIndex = allBayaran.findIndex((item) => item.id === id)
      if (rowIndex === -1) {
        return null
      }

      // Add audit log for each updated record
      addAuditLog({
        bayaranId: id,
        user: user,
        action: "BULK_UPDATE_STATUS",
        details: `Status rekod dikemaskini kepada '${newStatus}'`, // You might want to add more details here
      })

      return {
        range: `REKOD BAYARAN!M${rowIndex + 2}`,
        values: [[newStatus]],
      }
    }).filter((req) => req !== null) as { range: string; values: string[][] }[]

    if (requests.length === 0) {
      return
    }

    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      requestBody: {
        valueInputOption: "USER_ENTERED",
        data: requests,
      },
    })
  } catch (error) {
    console.error("Error bulk updating bayaran status in Google Sheets:", error)
    throw new Error(`Failed to bulk update bayaran status in Google Sheets: ${error.message}`)
  }
}

// Add a log to the audit trail sheet
export async function addAuditLog(log: { bayaranId: string; user: string; action: string; details: string }): Promise<void> {
  try {
    const sheets = await initializeSheets()
    const timestamp = new Date().toISOString()

    await sheets.spreadsheets.values.append({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "AUDIT_BAYARAN!A2:E",
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: {
        values: [[timestamp, log.bayaranId, log.user, log.action, log.details]],
      },
    })
  } catch (error) {
    console.error("Error adding audit log to Google Sheets:", error)
    // We don't throw an error here because the main operation should not fail if logging fails
  }
}

// Get Status Ladang data from STATUS sheet where kategori is "STATUS LADANG"
export async function getStatusLadangData() {
  try {
    const sheets = await initializeSheets()
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "STATUS!A2:C",
    })

    const rows = response.data.values || []

    if (!rows || rows.length === 0) {
      return []
    }

    return rows
      .filter((row) => row[2] === "STATUS LADANG") // Filter by kategori column C
      .map((row) => ({
        status: row[0] || "",
        colorHex: row[1] || "#6b7280", // Default gray color
      }))
      .filter((item) => item.status.trim() !== "")
  } catch (error) {
    console.error("Error fetching status ladang data from Google Sheets:", error)
    throw new Error(`Failed to fetch status ladang data from Google Sheets: ${error.message}`)
  }
}

// Get Penerima data from AUTH sheet columns C, D, E where E is "PENERIMA"
export async function getPenerimaData() {
  try {
    const sheets = await initializeSheets()
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "AUTH!C2:E", // Fetch NAME (C), UNIT (D), and TYPE (E)
    })

    const rows = response.data.values || []

    if (!rows || rows.length === 0) {
      return []
    }

    return rows
      .filter((row) => row[2] === "PENERIMA") // Filter by type column E
      .map((row) => {
        const name = row[0] || ""
        const unit = row[1] || ""

        return {
          unit,
          name,
          display: `${name} (${unit})`,
          defaultStatus: "", // No default status from this sheet
        }
      })
      .filter((item) => item.name.trim() !== "" && item.unit.trim() !== "")
  } catch (error) {
    console.error("Error fetching penerima data from Google Sheets:", error)
    throw new Error(`Failed to fetch penerima data from Google Sheets: ${error.message}`)
  }
}

// Get contract and category data from KONTRAK sheet - Updated for LADANG NEGERI logic
export async function getContractCategoryData() {
  try {
    const sheets = await initializeSheets()
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "KONTRAK!A2:D",
    })

    const rows = response.data.values || []

    if (!rows || rows.length === 0) {
      return { contractData: {}, categoryData: {}, allContracts: [], allCategories: [], contractorData: {} }
    }

    // Group data by kawasan (column A)
    const contractData: Record<string, string[]> = {}
    const categoryData: Record<string, Record<string, string[]>> = {}
    const contractorData: Record<string, string> = {} // noKontrak -> namaKontraktor
    const allContracts: string[] = []
    const allCategories: string[] = []

    rows.forEach((row) => {
      const kawasan = row[0] || ""
      const noKontrak = row[1] || ""
      const kategori = row[2] || ""
      const namaKontraktor = row[3] || ""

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
      if (!categoryData[kawasan][noKontrak]) {
        categoryData[kawasan][noKontrak] = []
      }
      if (kategori && !categoryData[kawasan][noKontrak].includes(kategori)) {
        categoryData[kawasan][noKontrak].push(kategori)
      }

      // Build contractor data mapping
      if (noKontrak && namaKontraktor) {
        contractorData[noKontrak] = namaKontraktor
      }

      // Collect all contracts and categories for LADANG NEGERI
      if (noKontrak && !allContracts.includes(noKontrak)) {
        allContracts.push(noKontrak)
      }
      if (kategori && !allCategories.includes(kategori)) {
        allCategories.push(kategori)
      }
    })

    return { contractData, categoryData, allContracts, allCategories, contractorData }
  } catch (error) {
    console.error("Error fetching contract and category data from Google Sheets:", error)
    throw new Error(`Failed to fetch contract and category data from Google Sheets: ${error.message}`)
  }
}

// Get Status Bayaran data from STATUS sheet where kategori is "STATUS BAYARAN"
export async function getStatusBayaranData() {
  try {
    const sheets = await initializeSheets()
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "STATUS!A2:C",
    })

    const rows = response.data.values || []

    if (!rows || rows.length === 0) {
      return []
    }

    return rows
      .filter((row) => row[2] === "STATUS BAYARAN") // Filter by kategori column C
      .map((row) => ({
        status: row[0] || "",
        colorHex: row[1] || "#6b7280", // Default gray color
      }))
      .filter((item) => item.status.trim() !== "")
  } catch (error) {
    console.error("Error fetching status bayaran data from Google Sheets:", error)
    throw new Error(`Failed to fetch status bayaran data from Google Sheets: ${error.message}`)
  }
}
// Get Unit and PIC data from UNIT sheet
export async function getUnitAndPicData() {
  try {
    const sheets = await initializeSheets()
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "UNIT!A2:B",
    })

    const rows = response.data.values || []

    if (!rows || rows.length === 0) {
      return { units: [], unitPicMap: {} }
    }

    const unitPicMap: Record<string, string[]> = {}

    rows.forEach((row) => {
      const unit = row[0] || ""
      const pic = row[1] || ""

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
  } catch (error) {
    console.error("Error fetching unit and PIC data from Google Sheets:", error)
    throw new Error(`Failed to fetch unit and PIC data from Google Sheets: ${error.message}`)
  }
}

// Get all data from the FAIL sheet
export async function getAllFail(): Promise<Fail[]> {
  try {
    const sheets = await initializeSheets()
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "FAIL!A2:G",
    })

    const rows = response.data.values || []

    // If no data is returned, return an empty array instead of null
    if (!rows || rows.length === 0) {
      return []
    }

    return rows.map((row, index) => ({
      id: index.toString(),
      part: row[0] || "",
      noLocker: row[1] || "",
      noFail: row[2] || "",
      noRujukanFail: "",
      kulit: [],
      pecahan: row[3] || "",
      pecahanKecil: row[4] || "",
      unit: row[6] || "", // Column G (index 6)
      isActive: true,
    }))
  } catch (error) {
    console.error("Error fetching FAIL data from Google Sheets:", error)
    throw new Error(`Failed to fetch FAIL data from Google Sheets: ${error.message}`)
  }
}

// Add a new Fail record
export async function addFail(failData: Omit<Fail, "id">): Promise<Fail> {
  try {
    const sheets = await initializeSheets()

    // Prepare the row data
    // FAIL sheet columns: A=PART, B=NO_LOCKER, C=NO_FAIL, D=PECAHAN, E=PECAHAN_KECIL, F=?, G=UNIT
    const rowData = [
      failData.part,
      failData.noLocker || "",
      failData.noFail,
      failData.pecahan || "",
      failData.pecahanKecil || "",
      "", // Column F (empty)
      failData.unit,
    ]

    // Append the new row
    await sheets.spreadsheets.values.append({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "FAIL!A:G",
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [rowData],
      },
    })

    // Get the new row to return with ID
    const allFails = await getAllFail()
    const newFail = allFails[allFails.length - 1]

    return newFail
  } catch (error) {
    console.error("Error adding FAIL to Google Sheets:", error)
    throw new Error(`Failed to add FAIL to Google Sheets: ${error.message}`)
  }
}

// Update FAIL record
export async function updateFail(id: string, failData: Omit<Fail, "id">): Promise<Fail> {
  try {
    const sheets = await initializeSheets()

    // Convert ID to row number (ID is 0-based index, but sheet starts at row 2 due to header)
    const rowNumber = parseInt(id) + 2

    // Prepare the row data
    // FAIL sheet columns: A=PART, B=NO_LOCKER, C=NO_FAIL, D=PECAHAN, E=PECAHAN_KECIL, F=?, G=UNIT
    const rowData = [
      failData.part,
      failData.noLocker || "",
      failData.noFail,
      failData.pecahan || "",
      failData.pecahanKecil || "",
      "", // Column F (empty)
      failData.unit,
    ]

    // Update the row
    await sheets.spreadsheets.values.update({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: `FAIL!A${rowNumber}:G${rowNumber}`,
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [rowData],
      },
    })

    // Return the updated fail with ID
    return {
      id,
      ...failData,
    }
  } catch (error) {
    console.error("Error updating FAIL in Google Sheets:", error)
    throw new Error(`Failed to update FAIL in Google Sheets: ${error.message}`)
  }
}

// Delete FAIL record
export async function deleteFail(id: string): Promise<void> {
  try {
    const sheets = await initializeSheets()

    // Get spreadsheet metadata to find the FAIL sheet ID
    const spreadsheet = await sheets.spreadsheets.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
    })

    // Find the FAIL sheet ID
    const sheetId =
      spreadsheet.data.sheets?.find((sheet) => sheet.properties?.title === "FAIL")?.properties?.sheetId || 0

    // Convert ID to row index (ID is 0-based index)
    const rowIndex = parseInt(id)

    // Delete the row using batchUpdate
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      requestBody: {
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: sheetId,
                dimension: "ROWS",
                startIndex: rowIndex + 1, // +1 because of header row
                endIndex: rowIndex + 2,
              },
            },
          },
        ],
      },
    })
  } catch (error) {
    console.error("Error deleting FAIL from Google Sheets:", error)
    throw new Error(`Failed to delete FAIL from Google Sheets: ${error.message}`)
  }
}

// ===== SHARE LINK FUNCTIONS =====

// Get all share links from SHARE_LINK sheet
export async function getAllShareLinks(): Promise<ShareLink[]> {
  try {
    const sheets = await initializeSheets()
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "SHARE_LINK!A2:G",
    })

    const rows = response.data.values || []

    if (!rows || rows.length === 0) {
      return []
    }

    return rows.map((row) => ({
      linkId: row[0] || "",
      filterJson: row[1] || "{}",
      createdBy: row[2] || "",
      createdAt: row[3] || "",
      expiresAt: row[4] || undefined,
      description: row[5] || undefined,
      accessCount: Number.parseInt(row[6]) || 0,
    }))
  } catch (error) {
    console.error("Error fetching share links from Google Sheets:", error)
    throw new Error(`Failed to fetch share links from Google Sheets: ${error.message}`)
  }
}

// Get single share link by ID
export async function getShareLinkById(linkId: string): Promise<ShareLink | null> {
  try {
    const allLinks = await getAllShareLinks()
    const link = allLinks.find((l) => l.linkId === linkId)
    return link || null
  } catch (error) {
    console.error("Error fetching share link by ID:", error)
    throw new Error(`Failed to fetch share link by ID: ${error.message}`)
  }
}

// Add new share link
export async function addShareLink(
  data: Omit<ShareLink, "linkId" | "accessCount">
): Promise<string> {
  try {
    const sheets = await initializeSheets()

    // Generate unique link ID (12 character random string)
    const linkId = crypto.randomUUID().replace(/-/g, "").substring(0, 12)

    // Prepare row data
    const rowData = [
      linkId,
      data.filterJson,
      data.createdBy,
      data.createdAt,
      data.expiresAt || "",
      data.description || "",
      0, // Initial access count
    ]

    // Append to sheet
    await sheets.spreadsheets.values.append({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: "SHARE_LINK!A2:G",
      valueInputOption: "USER_ENTERED",
      insertDataOption: "INSERT_ROWS",
      requestBody: {
        values: [rowData],
      },
    })

    return linkId
  } catch (error) {
    console.error("Error adding share link to Google Sheets:", error)
    throw new Error(`Failed to add share link to Google Sheets: ${error.message}`)
  }
}

// Delete share link
export async function deleteShareLink(linkId: string): Promise<void> {
  try {
    const sheets = await initializeSheets()

    // Get all share links to find the row index
    const allLinks = await getAllShareLinks()
    const rowIndex = allLinks.findIndex((link) => link.linkId === linkId)

    if (rowIndex === -1) {
      throw new Error("Share link not found")
    }

    // Get sheet ID for SHARE_LINK sheet
    const spreadsheet = await sheets.spreadsheets.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
    })

    const sheet = spreadsheet.data.sheets?.find((s) => s.properties?.title === "SHARE_LINK")
    if (!sheet?.properties?.sheetId) {
      throw new Error("SHARE_LINK sheet not found")
    }

    const sheetId = sheet.properties.sheetId

    // Delete the row
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      requestBody: {
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: sheetId,
                dimension: "ROWS",
                startIndex: rowIndex + 1, // +1 because of header row
                endIndex: rowIndex + 2,
              },
            },
          },
        ],
      },
    })
  } catch (error) {
    console.error("Error deleting share link from Google Sheets:", error)
    throw new Error(`Failed to delete share link from Google Sheets: ${error.message}`)
  }
}

// Increment access count for a share link
export async function incrementShareLinkAccess(linkId: string): Promise<void> {
  try {
    const sheets = await initializeSheets()

    // Get all share links to find the row index and current count
    const allLinks = await getAllShareLinks()
    const linkIndex = allLinks.findIndex((link) => link.linkId === linkId)

    if (linkIndex === -1) {
      throw new Error("Share link not found")
    }

    const currentCount = allLinks[linkIndex].accessCount || 0
    const newCount = currentCount + 1

    // Update the access count (Column G)
    await sheets.spreadsheets.values.update({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: `SHARE_LINK!G${linkIndex + 2}`, // +2 because of header and 0-index
      valueInputOption: "USER_ENTERED",
      requestBody: {
        values: [[newCount]],
      },
    })
  } catch (error) {
    console.error("Error incrementing share link access count:", error)
    throw new Error(`Failed to increment share link access count: ${error.message}`)
  }
}