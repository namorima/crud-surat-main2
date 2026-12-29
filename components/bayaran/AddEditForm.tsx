"use client"

import { useState, type ReactNode } from "react"
import { RiAddLine, RiArrowUpDownLine, RiCheckLine, RiLockLine } from "@remixicon/react"
import type { Bayaran } from "@/types/bayaran"
import type { User } from "@/types/user"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button as UiButton } from "@/components/ui/button"
import { Button } from "@/components/base/buttons/button"
import { Chip } from "@/components/base/badges/chip"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/base/checkbox/checkbox"
import { bayaranKategoriChip } from "@/lib/ui-status"
import { JENIS_BAYARAN, KEMAJUAN, LEBIH_5K, PIECERATE, WCP, adaNoInvois } from "@/types/bayaran-schema"
import { cx } from "@/utils/cx"
import { hasPermission } from "@/lib/rbac"
import { KawasanFormDialog } from "@/components/tetapan/KawasanManager"

interface AddEditFormProps {
  showAddDialog: boolean
  setShowAddDialog: (show: boolean) => void
  showEditDialog: boolean
  setShowEditDialog: (show: boolean) => void
  editingBayaran: Bayaran | null
  setEditingBayaran: (bayaran: Bayaran | null) => void
  formData: any
  setFormData: (formData: any) => void
  formOptions: any
  handleSave: () => void
  saving: boolean
  /** Missing required fields after a save attempt (bayaranFormErrors) */
  formErrors?: Record<string, string>
  user: User | null
  /** Sets the Daripada (a kawasan) and clears the kategori / no kontrak that depend on it */
  handleDaripadaChange: (value: string) => void
  /** A kawasan added with the + by Daripada; the page adds it to formOptions.kawasanList */
  onKawasanAdded?: (nama: string) => void
  handleKontrakChange: (value: string) => void
  /** Sets the kategori and narrows / clears the no kontrak to match */
  handleKategoriChange: (value: string) => void
  /** PIECERATE sets kategori PIECERATE and swaps No Kontrak for Nama Kontraktor */
  handleJenisBayaranChange: (value: string) => void
  /** Nama Kontraktor choices for PIECERATE: the Daripada's PIECERATE kontrak */
  getPiecerateKontraktors: () => string[]
  /** Nama Kontraktor choices for LEBIH 5K: every contractor in Kerja → Kontraktor */
  getSemuaKontraktors: () => string[]
  getAvailableKontraks: () => string[]
  getAvailableKategoris: () => string[]
  handleCurrencyInputChange: (e: React.ChangeEvent<HTMLInputElement>, field?: "nilaiBayaran" | "wangTahanan") => void
  formatCurrencyInput: (value: string) => string
  shouldShowAdvancedFields: () => boolean
  shouldShowHandoverFields: () => boolean
  shouldShowCompletionFields: () => boolean
  penerimaData: Array<{ name: string; unit: string; display: string; defaultStatus?: string; active?: boolean }>
  /** Legacy class map; kategori options now use BoardUI chips. */
  KATEGORI_COLORS?: Record<string, string>
}

const EMPTY_FORM = {
  daripada: "",
  tarikhTerima: "",
  jenisBayaran: "KEMAJUAN",
  perkara: "",
  nilaiBayaran: "",
  adaWangTahanan: false,
  wangTahanan: "",
  bayaranKe: "",
  bayaranAkhir: false,
  noMigo: "",
  noInvois: "",
  kategori: "",
  noKontrak: "",
  namaKontraktor: "",
  tarikhMemoLadang: "",
  statusLadang: "",
  tarikhHantar: "",
  tarikhPpnP: "",
  tarikhPn: "",
  penerima: "",
  statusBayaran: "",
  tarikhBayar: "",
  nomborBaucer: "",
  notaKaki: "",
}

/** Label + control, with a required mark and the field's error or hint. */
function Field({
  label,
  htmlFor,
  required,
  error,
  hint,
  children,
  className,
}: {
  label: string
  htmlFor?: string
  required?: boolean
  error?: string
  hint?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cx("flex min-w-0 flex-col gap-1.5", className)}>
      <Label htmlFor={htmlFor} className="text-caption-1-medium text-text-secondary">
        {label}
        {required && <span className="ms-0.5 text-text-destructive">*</span>}
      </Label>
      {children}
      {error ? (
        <p className="text-caption-1-regular text-text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-caption-2-regular text-text-tertiary">{hint}</p>
      ) : null}
    </div>
  )
}

const errorRing = "ring-2 ring-inset ring-border-error-default"

/** Numbered form section; `hint` replaces the body while the step is not reachable yet. */
function Section({ step, title, hint, children }: { step: number; title: string; hint?: string; children?: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-border-table p-3 sm:p-4">
      <h3 className="flex items-center gap-2 text-body-semibold text-text-primary">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-background-tertiary-default text-caption-2-semibold text-text-secondary">
          {step}
        </span>
        {title}
      </h3>
      {hint ? <p className="text-caption-1-regular text-text-tertiary">{hint}</p> : children}
    </section>
  )
}

const Dot = ({ color }: { color?: string }) => (
  <span className="size-2.5 shrink-0 rounded-full border border-border-button-default" style={{ backgroundColor: color }} aria-hidden />
)

export function AddEditForm({
  showAddDialog,
  setShowAddDialog,
  showEditDialog,
  setShowEditDialog,
  editingBayaran,
  setEditingBayaran,
  formData,
  setFormData,
  formOptions,
  handleSave,
  saving,
  formErrors = {},
  user,
  handleDaripadaChange,
  onKawasanAdded,
  handleKontrakChange,
  handleKategoriChange,
  handleJenisBayaranChange,
  getPiecerateKontraktors,
  getSemuaKontraktors,
  getAvailableKontraks,
  getAvailableKategoris,
  handleCurrencyInputChange,
  formatCurrencyInput,
  shouldShowAdvancedFields,
  shouldShowHandoverFields,
  shouldShowCompletionFields,
  penerimaData,
}: AddEditFormProps) {
  const isEdit = !!editingBayaran
  // KEWANGAN and PENERIMA may only change status bayaran, tarikh bayar and baucer of an existing record
  const locked = (user?.role === "KEWANGAN" || user?.type === "PENERIMA") && isEdit
  const [addKawasanOpen, setAddKawasanOpen] = useState(false)

  // Daripada is a kawasan. An older record keeps its Daripada selectable even
  // when it is not in Tetapan → Kawasan.
  const kawasanList: string[] = formOptions.kawasanList ?? []
  const daripadaOptions =
    formData.daripada && !kawasanList.includes(formData.daripada) ? [formData.daripada, ...kawasanList] : kawasanList
  // Same rule as POST /api/kawasan: whoever adds Rekod Bayaran, or a Tetapan admin
  const perms = user?.permissions ?? []
  const canAddKawasan =
    perms.length > 0
      ? hasPermission(perms, { resource: "bayaran", action: "create" }) ||
        (hasPermission(perms, { resource: "tetapan", action: "edit" }) &&
          hasPermission(perms, { resource: "tetapan", action: "manage_all_units" }))
      : ["semua", "Super Admin", "PERLADANGAN"].includes(user?.role ?? "")

  // One option per name (Select values must be unique), active accounts only:
  // a deactivated penerima (moved unit) cannot be picked for new records. An
  // older record keeps its penerima selectable even if it is no longer listed.
  const activePenerima = penerimaData.filter((item) => item.active !== false)
  const penerimaOptions = activePenerima.filter(
    (item, i, all) => item.name && all.findIndex((other) => other.name === item.name) === i
  )
  if (formData.penerima && !penerimaOptions.some((item) => item.name === formData.penerima)) {
    const old = penerimaData.find((item) => item.name === formData.penerima)
    penerimaOptions.unshift({
      name: formData.penerima,
      unit: old?.unit ?? "",
      display: old ? `${old.display} · tidak aktif` : formData.penerima,
    })
  }

  // Kategori first, then No Kontrak from that kategori's contracts. A new record
  // needs each one when there is something to pick (the page checks with bayaranFormErrors)
  const kategoriOptions = getAvailableKategoris()
  const kontrakOptions = getAvailableKontraks()
  const isPiecerate = formData.jenisBayaran === PIECERATE
  // WCP is paid once, so it has no Bayaran Ke
  const isWcp = formData.jenisBayaran === WCP
  // The Wang Tahanan tick is only offered for KEMAJUAN
  const canWangTahanan = formData.jenisBayaran === KEMAJUAN
  const showWangTahanan = canWangTahanan && !!formData.adaWangTahanan
  const needsKategori = !isEdit && kategoriOptions.length > 0
  const needsKontrak = !isEdit && kontrakOptions.length > 0
  // PIECERATE: no kontrak, so the contractor is picked from the Daripada's
  // PIECERATE kontrak (an edited record keeps its own name)
  const kontraktorOptions = getPiecerateKontraktors()
  // LEBIH 5K: no kategori or kontrak; any contractor, picked from a searchable list
  const isLebih5k = formData.jenisBayaran === LEBIH_5K
  const semuaKontraktor = isLebih5k ? getSemuaKontraktors() : []
  const [kontraktorSearchOpen, setKontraktorSearchOpen] = useState(false)

  const close = () => {
    if (isEdit) {
      setShowEditDialog(false)
      setEditingBayaran(null)
    } else {
      setShowAddDialog(false)
    }
    setFormData({ ...EMPTY_FORM })
  }

  const kontrakSelect = (
    <Select value={formData.noKontrak} onValueChange={(value) => value && handleKontrakChange(value)} disabled={!formData.kategori || !kontrakOptions.length || locked}>
      <SelectTrigger id="noKontrak" className={cx(formErrors.noKontrak && errorRing)}>
        <SelectValue
          placeholder={
            !formData.daripada
              ? "Pilih Daripada dahulu"
              : !formData.kategori
                ? kategoriOptions.length
                  ? "Pilih Kategori dahulu"
                  : "Tiada kontrak"
                : kontrakOptions.length
                  ? "Pilih no kontrak"
                  : "Tiada kontrak"
          }
        />
      </SelectTrigger>
      <SelectContent>
        {kontrakOptions.map((kontrak) => (
          <SelectItem key={kontrak} value={kontrak}>
            {kontrak}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  const kategoriSelect = (
    <Select
      value={formData.kategori}
      // Radix reports "" for a value not in the list yet; never clear the kategori for that
      onValueChange={(value) => value && handleKategoriChange(value)}
      disabled={!formData.daripada || !kategoriOptions.length || locked}
    >
      <SelectTrigger id="kategori" className={cx(formErrors.kategori && errorRing)}>
        <SelectValue placeholder={!formData.daripada ? "Pilih Daripada dahulu" : kategoriOptions.length ? "Pilih kategori" : "Tiada kategori"} />
      </SelectTrigger>
      <SelectContent>
        {kategoriOptions.map((kategori) => (
          <SelectItem key={kategori} value={kategori}>
            <Chip variant="caption" color={bayaranKategoriChip(kategori)}>
              {kategori}
            </Chip>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  return (
    <Dialog open={showAddDialog || showEditDialog} onOpenChange={isEdit ? setShowEditDialog : setShowAddDialog}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-h-[90dvh] sm:max-w-4xl sm:p-0">
        <DialogHeader className="space-y-1 border-b border-border-table px-4 pt-4 pb-3 text-left sm:px-6 sm:pt-5">
          <DialogTitle className="pr-8 text-headline-semibold text-text-primary">
            {isEdit ? `Edit Rekod Bayaran #${editingBayaran?.ids ?? editingBayaran?.id}` : "Tambah Rekod Bayaran"}
          </DialogTitle>
          <DialogDescription className="text-caption-1-regular text-text-secondary">
            {locked ? (
              <span className="inline-flex items-center gap-1">
                <RiLockLine className="size-3.5" aria-hidden />
                Untuk peranan anda, hanya Status Bayaran, Tarikh Bayar dan Nombor Baucer boleh dikemas kini.
              </span>
            ) : (
              "Bahagian seterusnya dibuka apabila tarikh sebelumnya diisi."
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          <div className="grid gap-3 md:grid-cols-2 md:gap-4">
            <Section step={1} title="Maklumat Bayaran">
              {/* Daripada: a kawasan from Tetapan → Kawasan; + adds one */}
              <Field label="Daripada" required error={formErrors.daripada}>
                <div className="flex gap-2">
                  <Select
                    value={formData.daripada}
                    // Radix reports "" for a value not in the list yet; never clear the Daripada for that
                    onValueChange={(value) => value && value !== formData.daripada && handleDaripadaChange(value)}
                    disabled={locked}
                  >
                    <SelectTrigger id="daripada" className={cx("min-w-0 flex-1", formErrors.daripada && errorRing)}>
                      <SelectValue placeholder={daripadaOptions.length ? "Pilih kawasan" : "Tiada kawasan"} />
                    </SelectTrigger>
                    <SelectContent>
                      {daripadaOptions.map((nama) => (
                        <SelectItem key={nama} value={nama}>
                          {nama}
                          {!kawasanList.includes(nama) && <span className="text-text-tertiary"> · tiada dalam senarai Kawasan</span>}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {canAddKawasan && !locked && (
                    <UiButton
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-9 shrink-0"
                      onClick={() => setAddKawasanOpen(true)}
                      title="Tambah kawasan"
                      aria-label="Tambah kawasan"
                    >
                      <RiAddLine className="size-4" />
                    </UiButton>
                  )}
                </div>
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Tarikh Terima" htmlFor="tarikhTerima" required error={formErrors.tarikhTerima}>
                  <Input
                    id="tarikhTerima"
                    className={cx(formErrors.tarikhTerima && errorRing)}
                    type="date"
                    value={formData.tarikhTerima}
                    onChange={(e) => setFormData((prev: any) => ({ ...prev, tarikhTerima: e.target.value }))}
                    disabled={locked}
                  />
                </Field>
                <Field label="Jenis Bayaran" htmlFor="jenisBayaran" required={!isEdit} error={formErrors.jenisBayaran}>
                  <Select
                    value={formData.jenisBayaran}
                    // Radix reports "" for a value not in the list yet; never clear it for that
                    onValueChange={(value) => value && handleJenisBayaranChange(value)}
                    disabled={locked}
                  >
                    <SelectTrigger id="jenisBayaran" className={cx(formErrors.jenisBayaran && errorRing)}>
                      <SelectValue placeholder="Pilih jenis" />
                    </SelectTrigger>
                    <SelectContent>
                      {JENIS_BAYARAN.map((jenis) => (
                        <SelectItem key={jenis} value={jenis}>
                          {jenis}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <Field label="Perkara" htmlFor="perkara" required error={formErrors.perkara}>
                <Textarea
                  id="perkara"
                  className={cx(formErrors.perkara && errorRing)}
                  value={formData.perkara}
                  onChange={(e) => setFormData((prev: any) => ({ ...prev, perkara: e.target.value }))}
                  rows={3}
                  placeholder="Cth. Permohonan bayaran piecerate menuai BTS"
                  disabled={locked}
                />
              </Field>

              {/* Nilai Bayaran | Wang Tahanan (when ticked) | Bayaran Ke (not for WCP) */}
              <div
                className={cx(
                  "grid items-start gap-3",
                  // Phones: Bayaran Ke drops to the next row when all three show
                  showWangTahanan && !isWcp && "grid-cols-2 sm:grid-cols-[1fr_1fr_5.5rem]",
                  showWangTahanan && isWcp && "grid-cols-2",
                  !showWangTahanan && !isWcp && "grid-cols-[1fr_6rem]",
                  !showWangTahanan && isWcp && "grid-cols-1",
                )}
              >
                <div className="flex min-w-0 flex-col gap-2">
                  <Field label="Nilai Bayaran" htmlFor="nilaiBayaran" required={!isEdit} error={formErrors.nilaiBayaran}>
                    <div className="relative">
                      <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-body-medium text-text-tertiary">RM</span>
                      <Input
                        id="nilaiBayaran"
                        type="text"
                        inputMode="decimal"
                        value={formatCurrencyInput(formData.nilaiBayaran)}
                        onChange={handleCurrencyInputChange}
                        placeholder="0.00"
                        className={cx("pl-9 tabular-nums", formErrors.nilaiBayaran && errorRing)}
                        disabled={locked}
                      />
                    </div>
                  </Field>
                  {canWangTahanan && (
                    <Checkbox
                      id="adaWangTahanan"
                      isSelected={showWangTahanan}
                      isDisabled={locked}
                      onChange={(checked) =>
                        // Unticked: the amount is cleared, the record has no Wang Tahanan
                        setFormData((prev: any) => ({ ...prev, adaWangTahanan: checked, wangTahanan: checked ? prev.wangTahanan : "" }))
                      }
                    >
                      <span className="whitespace-nowrap">Wang Tahanan</span>
                    </Checkbox>
                  )}
                </div>
                {showWangTahanan && (
                  <Field label="Wang Tahanan" htmlFor="wangTahanan">
                    <div className="relative">
                      <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-body-medium text-text-tertiary">RM</span>
                      <Input
                        id="wangTahanan"
                        type="text"
                        inputMode="decimal"
                        value={formatCurrencyInput(formData.wangTahanan)}
                        onChange={(e) => handleCurrencyInputChange(e, "wangTahanan")}
                        placeholder="0.00"
                        className="pl-9 tabular-nums"
                        disabled={locked}
                      />
                    </div>
                  </Field>
                )}
                {!isWcp && (
                  <div className="flex min-w-0 flex-col gap-2">
                    <Field label="Bayaran Ke" htmlFor="bayaranKe" required={!isEdit} error={formErrors.bayaranKe}>
                      <Input
                        id="bayaranKe"
                        className={cx(formErrors.bayaranKe && errorRing)}
                        inputMode="numeric"
                        value={formData.bayaranKe}
                        onChange={(e) => setFormData((prev: any) => ({ ...prev, bayaranKe: e.target.value }))}
                        disabled={locked}
                      />
                    </Field>
                    {/* The last kemajuan payment of the kontrak; KEMAJUAN only */}
                    {canWangTahanan && (
                      <Checkbox
                        id="bayaranAkhir"
                        isSelected={!!formData.bayaranAkhir}
                        isDisabled={locked}
                        onChange={(checked) => setFormData((prev: any) => ({ ...prev, bayaranAkhir: checked }))}
                      >
                        <span className="whitespace-nowrap">Akhir</span>
                      </Checkbox>
                    )}
                  </div>
                )}
              </div>

              {/* No Invois | No MIGO (GR) side by side; one alone takes the whole row */}
              {(adaNoInvois(formData.jenisBayaran) || canWangTahanan) && (
              <div className={cx("grid gap-3", adaNoInvois(formData.jenisBayaran) && canWangTahanan ? "grid-cols-2" : "grid-cols-1")}>
              {/* No Invois: KEMAJUAN, PIECERATE and LEBIH 5K only; other jenis hide it (and the value is not saved) */}
              {adaNoInvois(formData.jenisBayaran) && (
                <Field label="No Invois" htmlFor="noInvois">
                  <Input
                    id="noInvois"
                    value={formData.noInvois || ""}
                    onChange={(e) => setFormData((prev: any) => ({ ...prev, noInvois: e.target.value }))}
                    placeholder="Cth: INV-2026-001"
                    autoComplete="off"
                    maxLength={50}
                    disabled={locked}
                  />
                </Field>
              )}

              {/* No MIGO (GR): KEMAJUAN only; other jenis hide it (and the value is not saved) */}
              {canWangTahanan && (
                <Field label="No MIGO (GR)" htmlFor="noMigo">
                  <Input
                    id="noMigo"
                    value={formData.noMigo || ""}
                    onChange={(e) => setFormData((prev: any) => ({ ...prev, noMigo: e.target.value }))}
                    placeholder="Cth: 5000123456"
                    autoComplete="off"
                    maxLength={50}
                    disabled={locked}
                  />
                </Field>
              )}
              </div>
              )}
            </Section>

            <div className="flex flex-col gap-3 md:gap-4">
              {/* Kategori / No Kontrak (or Nama Kontraktor for LEBIH 5K / PIECERATE), above Proses Ladang */}
              {isLebih5k ? (
                // LEBIH 5K: Kategori and No Kontrak are hidden (and cleared); the
                // contractor comes from the whole Kontraktor list, with search
                <Field
                  label="Nama Kontraktor"
                  htmlFor="namaKontraktor5k"
                  required={!isEdit && semuaKontraktor.length > 0}
                  error={formErrors.namaKontraktor}
                  hint={
                    semuaKontraktor.length
                      ? "Bayaran lebih RM5,000 tanpa kontrak. Taip untuk cari kontraktor."
                      : "Tiada kontraktor lagi (daftar di Kerja → Kontraktor)."
                  }
                >
                  <Popover open={kontraktorSearchOpen} onOpenChange={setKontraktorSearchOpen}>
                    <PopoverTrigger asChild>
                      <button
                        id="namaKontraktor5k"
                        type="button"
                        role="combobox"
                        aria-expanded={kontraktorSearchOpen}
                        disabled={locked || semuaKontraktor.length === 0}
                        className={cx(
                          "flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-2lg bg-background-tertiary-default px-2.5 text-left text-body-regular ring-2 ring-inset ring-transparent outline-none transition-[box-shadow] hover:ring-border-button-hover focus-visible:ring-border-button-active disabled:cursor-not-allowed disabled:bg-input-disabled-background disabled:text-input-disabled-text",
                          formData.namaKontraktor ? "text-text-primary" : "text-text-tertiary",
                          formErrors.namaKontraktor && errorRing,
                        )}
                      >
                        <span className="truncate">{formData.namaKontraktor || (semuaKontraktor.length ? "Pilih nama kontraktor" : "Tiada kontraktor")}</span>
                        <RiArrowUpDownLine className="size-4 shrink-0 text-foreground-icon-tertiary" aria-hidden />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[260px] p-0" align="start">
                      <Command>
                        <CommandInput placeholder="Cari nama kontraktor..." />
                        <CommandList>
                          <CommandEmpty>Tiada kontraktor sepadan.</CommandEmpty>
                          <CommandGroup className="max-h-[240px] overflow-y-auto">
                            {semuaKontraktor.map((nama) => (
                              <CommandItem
                                key={nama}
                                value={nama}
                                onSelect={() => {
                                  setFormData((prev: any) => ({ ...prev, namaKontraktor: nama }))
                                  setKontraktorSearchOpen(false)
                                }}
                              >
                                <RiCheckLine
                                  className={cx("size-4 shrink-0", formData.namaKontraktor === nama ? "opacity-100" : "opacity-0")}
                                  aria-hidden
                                />
                                {nama}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </Field>
              ) : isPiecerate ? (
                // PIECERATE: kategori is set to PIECERATE behind the scenes, and the
                // contractor is picked by name instead of a no kontrak
                <Field
                  label="Nama Kontraktor"
                  htmlFor="namaKontraktor"
                  required={!isEdit && kontraktorOptions.length > 0}
                  error={formErrors.namaKontraktor}
                  hint={
                    !formData.daripada
                      ? "Pilih Daripada dahulu."
                      : kontraktorOptions.length
                        ? "Kontraktor PIECERATE bagi kawasan ini. Tidak memerlukan No Kontrak."
                        : "Tiada kontrak PIECERATE aktif untuk kawasan ini (daftar di Kerja → Kontrak)."
                  }
                >
                  <Select
                    value={formData.namaKontraktor}
                    // Radix reports "" for a value not in the list yet; never clear it for that
                    onValueChange={(value) => value && setFormData((prev: any) => ({ ...prev, namaKontraktor: value }))}
                    disabled={locked || !formData.daripada || kontraktorOptions.length === 0}
                  >
                    <SelectTrigger id="namaKontraktor" className={cx(formErrors.namaKontraktor && errorRing)}>
                      <SelectValue
                        placeholder={!formData.daripada ? "Pilih Daripada dahulu" : kontraktorOptions.length ? "Pilih nama kontraktor" : "Tiada kontraktor"}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {kontraktorOptions.map((nama) => (
                        <SelectItem key={nama} value={nama}>
                          {nama}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {/* Kategori first; No Kontrak lists that kategori's contracts */}
                  <Field
                    label="Kategori"
                    htmlFor="kategori"
                    required={needsKategori}
                    error={formErrors.kategori}
                    hint={formData.daripada && kategoriOptions.length === 0 ? "Tiada kontrak aktif; boleh dikosongkan." : undefined}
                  >
                    {kategoriSelect}
                  </Field>
                  <Field label="No Kontrak" htmlFor="noKontrak" required={needsKontrak} error={formErrors.noKontrak}>
                    {kontrakSelect}
                  </Field>
                </div>
              )}

              <Section step={2} title="Proses Ladang">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Status Ladang">
                    <Select
                      value={formData.statusLadang}
                      onValueChange={(value) => setFormData((prev: any) => ({ ...prev, statusLadang: value }))}
                      disabled={locked}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Pilih status" />
                      </SelectTrigger>
                      <SelectContent>
                        {formOptions.statusLadangData.map((item: any) => (
                          <SelectItem key={item.status} value={item.status}>
                            <span className="flex items-center gap-2">
                              <Dot color={item.colorHex} />
                              {item.status}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Tarikh Memo Ladang" htmlFor="tarikhMemoLadang">
                    <Input
                      id="tarikhMemoLadang"
                      type="date"
                      value={formData.tarikhMemoLadang}
                      onChange={(e) =>
                        setFormData((prev: any) => ({
                          ...prev,
                          tarikhMemoLadang: e.target.value,
                          // Clearing the memo date clears every later step
                          ...(e.target.value === "" && {
                            tarikhPpnP: "",
                            tarikhPn: "",
                            tarikhHantar: "",
                            penerima: "",
                            statusBayaran: "",
                            tarikhBayar: "",
                            nomborBaucer: "",
                          }),
                        }))
                      }
                      disabled={locked}
                    />
                  </Field>
                </div>

                {shouldShowAdvancedFields() && (
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Tarikh PPN (P)" htmlFor="tarikhPpnP">
                      <Input
                        id="tarikhPpnP"
                        type="date"
                        value={formData.tarikhPpnP}
                        onChange={(e) => setFormData((prev: any) => ({ ...prev, tarikhPpnP: e.target.value }))}
                        disabled={locked}
                      />
                    </Field>
                    <Field label="Tarikh PN" htmlFor="tarikhPn">
                      <Input
                        id="tarikhPn"
                        type="date"
                        value={formData.tarikhPn}
                        onChange={(e) => setFormData((prev: any) => ({ ...prev, tarikhPn: e.target.value }))}
                        disabled={locked}
                      />
                    </Field>
                  </div>
                )}
              </Section>

              <Section
                step={3}
                title="Kewangan"
                hint={
                  !shouldShowAdvancedFields()
                    ? "Isi Tarikh Memo Ladang untuk teruskan."
                    : !shouldShowHandoverFields()
                      ? "Isi Tarikh PN untuk menghantar ke Kewangan."
                      : undefined
                }
              >
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Tarikh Hantar" htmlFor="tarikhHantar">
                    <Input
                      id="tarikhHantar"
                      type="date"
                      value={formData.tarikhHantar}
                      onChange={(e) =>
                        setFormData((prev: any) => ({
                          ...prev,
                          tarikhHantar: e.target.value,
                          // Clearing the hantar date clears the payment fields
                          ...(e.target.value === "" && {
                            penerima: "",
                            statusBayaran: "",
                            tarikhBayar: "",
                            nomborBaucer: "",
                          }),
                        }))
                      }
                      disabled={locked}
                    />
                  </Field>
                  <Field label="Penerima">
                    <Select
                      value={formData.penerima || undefined}
                      onValueChange={(name) => {
                        const selected = penerimaOptions.find((item) => item.name === name)
                        setFormData((prev: any) => ({
                          ...prev,
                          penerima: name,
                          statusBayaran: selected?.defaultStatus || prev.statusBayaran,
                        }))
                      }}
                      disabled={locked}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Pilih penerima" />
                      </SelectTrigger>
                      <SelectContent>
                        {penerimaOptions.map((item) => (
                          <SelectItem key={item.name} value={item.name}>
                            {item.display}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Field label="Status Bayaran">
                    <Select
                      value={formData.statusBayaran}
                      onValueChange={(value) =>
                        setFormData((prev: any) => ({
                          ...prev,
                          statusBayaran: value,
                          // Only SELESAI keeps the paid date and voucher
                          ...(value !== "SELESAI" && {
                            tarikhBayar: "",
                            nomborBaucer: "",
                          }),
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Pilih status" />
                      </SelectTrigger>
                      <SelectContent>
                        {formOptions.statusBayaranData.map((item: any) => (
                          <SelectItem key={item.status} value={item.status}>
                            <span className="flex items-center gap-2">
                              <Dot color={item.colorHex} />
                              {item.status}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Tarikh Bayar" htmlFor="tarikhBayar">
                    <Input
                      id="tarikhBayar"
                      type="date"
                      value={formData.tarikhBayar}
                      onChange={(e) => setFormData((prev: any) => ({ ...prev, tarikhBayar: e.target.value }))}
                      disabled={formData.statusBayaran !== "SELESAI"}
                    />
                  </Field>
                </div>

                {shouldShowCompletionFields() && (
                  <Field label="Nombor Baucer" htmlFor="nomborBaucer">
                    <Input
                      id="nomborBaucer"
                      placeholder="Masukkan nombor baucer"
                      value={formData.nomborBaucer}
                      onChange={(e) => setFormData((prev: any) => ({ ...prev, nomborBaucer: e.target.value }))}
                    />
                  </Field>
                )}
              </Section>

              <Field label="Nota Kaki" htmlFor="notaKaki">
                <Textarea
                  id="notaKaki"
                  placeholder="Nota tambahan. Taip #S123 untuk pautan ke surat 123."
                  className="min-h-[72px]"
                  value={formData.notaKaki}
                  onChange={(e) => setFormData((prev: any) => ({ ...prev, notaKaki: e.target.value }))}
                  disabled={locked}
                />
              </Field>
            </div>
          </div>
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-border-table px-4 py-3 sm:px-6">
          <Button variant="secondary" size="small" onClick={close} className="flex-1 sm:flex-none">
            Batal
          </Button>
          <Button variant="primary" size="small" onClick={handleSave} disabled={saving} className="flex-1 sm:flex-none">
            {saving ? "Menyimpan..." : isEdit ? "Kemaskini" : "Simpan"}
          </Button>
        </footer>
      </DialogContent>

      <KawasanFormDialog
        open={addKawasanOpen}
        onOpenChange={setAddKawasanOpen}
        onSaved={(kawasan) => {
          onKawasanAdded?.(kawasan.namaKawasan)
          handleDaripadaChange(kawasan.namaKawasan)
        }}
      />
    </Dialog>
  )
}
