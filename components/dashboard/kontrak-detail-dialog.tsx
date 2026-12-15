"use client"

import { useMemo, useState } from "react"
import { RiArrowDownSLine, RiLoader4Line, RiShareLine } from "@remixicon/react"
import { toast } from "sonner"
import type { Bayaran } from "@/types/bayaran"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/base/buttons/button"
import { Chip } from "@/components/base/badges/chip"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { Kontraktor } from "@/types/kontraktor"
import { formatNomborAkaun } from "@/lib/kontraktor-input"
import { dialogBodyClass, dialogFooterClass, dialogFrameClass, dialogHeaderClass } from "@/components/dashboard/form-field"
import { formatRM, isPaid, kontrakDetail, parseAmount, type KontrakRow } from "@/lib/dashboard-stats"
import { uploadToImgBB } from "@/lib/imgbb-service"
import { kontrakShareImage, kontrakShareText } from "@/lib/kontrak-share"
import { cx } from "@/utils/cx"

export type KontrakInfo = {
  kerja: string
  nilaiKontrak: number | null
  wcp?: number | null
  /** WCP dikecualikan for this kontrak */
  wcpDikecualikan?: boolean
  jenisKerja?: string
  /** Kerja → Kontrak fields of the kontrak (kawasan + no kontrak) */
  kategori?: string
  /** AKTIF when any of its rows is AKTIF, else the first row's status */
  status?: string
  namaKontraktor?: string
  /** No Purchase Order */
  noPo?: string
}

const rm = (n: number) => formatRM(n)

/**
 * Dashboard → Bayaran mengikut No Kontrak → a bar: every bayaran of that kontrak
 * (any period), with Bayaran Ke, Jenis, Nilai and Wang Tahanan, the totals, and
 * Peratus Bayaran = kemajuan incl. wang tahanan (not WCP) / Nilai Kontrak.
 */
export function KontrakDetailDialog({
  row,
  bayaran,
  info,
  onClose,
  onOpenBayaran,
}: {
  row: KontrakRow | null
  bayaran: Bayaran[]
  info?: KontrakInfo
  onClose: () => void
  /** Opens one bayaran as a Rekod Bayaran (detail, edit) */
  onOpenBayaran?: (b: Bayaran) => void
}) {
  const detail = useMemo(() => (row ? kontrakDetail(bayaran, row.kawasan, row.noKontrak) : null), [row, bayaran])
  const nilaiKontrak = info?.nilaiKontrak ?? null
  const peratus = detail && nilaiKontrak ? (detail.kemajuan / nilaiKontrak) * 100 : null
  const [sharing, setSharing] = useState(false)

  // WhatsApp: a card image (uploaded to ImgBB, link in the text) and the text
  // summary. If the image fails, the text is still shared.
  const share = async () => {
    if (!row || !detail) return
    const data = { row, detail, kerja: info?.kerja, nilaiKontrak, wcp: info?.wcp ?? null, wcpDikecualikan: info?.wcpDikecualikan }
    setSharing(true)
    let link: string | undefined
    try {
      link = await uploadToImgBB(await kontrakShareImage(data))
    } catch (error) {
      console.error("Kontrak share image failed:", error)
      toast.error("Gagal menjana imej; teks sahaja dikongsi")
    }
    setSharing(false)
    window.location.href = `https://api.whatsapp.com/send?text=${encodeURIComponent(kontrakShareText(data, link))}`
  }

  return (
    <Dialog open={!!row} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={cx(dialogFrameClass, "sm:max-w-4xl")}>
        <DialogHeader className={dialogHeaderClass}>
          <DialogTitle className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 pr-8 text-headline-semibold text-text-primary">
            <span>No Kontrak {row?.noKontrak}</span>
            <span className="text-body-regular text-text-secondary">
              No PO <span className="font-semibold text-text-primary">{info?.noPo || "-"}</span>
            </span>
          </DialogTitle>
          <DialogDescription asChild>
            <div className="text-caption-1-regular text-text-secondary">
              <span>
                {row?.kawasan}
                {row?.kawasan && row?.kontraktor && " · "}
                {row?.kontraktor && <KontraktorLink nama={row.kontraktor} />}
              </span>
              {info?.kerja && <span className="block">{info.kerja}</span>}
            </div>
          </DialogDescription>
        </DialogHeader>

        {detail && (
          <div className={cx(dialogBodyClass, "gap-4")}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Tile label="Nilai Kontrak" value={nilaiKontrak === null ? "-" : rm(nilaiKontrak)} />
              <Tile label="Nilai WCP (kontrak)" value={info?.wcpDikecualikan ? "Dikecualikan" : info?.wcp == null ? "-" : rm(info.wcp)} />
              <Tile label="Kemajuan + Wang Tahanan" value={rm(detail.kemajuan)} sub="Tidak termasuk WCP" />
              <Tile
                label="Peratus Bayaran"
                value={peratus === null ? "-" : `${peratus.toFixed(1)}%`}
                sub={peratus === null ? "Nilai Kontrak belum diisi" : undefined}
                danger={peratus !== null && peratus > 100}
              />
            </div>
            {peratus !== null && (
              <div className="h-2 overflow-hidden rounded-full bg-[var(--viz-track)]" aria-hidden>
                <div
                  className={cx("motion-bar h-full", peratus > 100 && "bg-[var(--viz-2)]")}
                  style={{ width: `${Math.min(100, peratus)}%`, background: peratus > 100 ? undefined : "var(--viz-1)" }}
                />
              </div>
            )}

            {detail.rows.length === 0 && (
              <p className="rounded-2xl border border-border-table px-4 py-6 text-center text-caption-1-regular text-text-tertiary">
                Belum ada permohonan bayaran bagi kontrak ini.
              </p>
            )}

            {/* md+: table */}
            <div className="hidden overflow-hidden rounded-2xl border border-border-table md:block">
              <table className="w-full text-body-regular">
                <thead className="bg-background-secondary-default text-caption-1-medium text-text-secondary dark:bg-background-primary-default">
                  <tr>
                    <th className="px-3 py-2 text-start">ID</th>
                    <th className="px-3 py-2 text-start">Tarikh Terima</th>
                    <th className="px-3 py-2 text-start">Bayaran Ke</th>
                    <th className="px-3 py-2 text-start">Jenis Bayaran</th>
                    <th className="px-3 py-2 text-end">Nilai</th>
                    <th className="px-3 py-2 text-end">Wang Tahanan</th>
                    <th className="px-3 py-2 text-start">Status</th>
                  </tr>
                </thead>
                <tbody className="motion-stagger divide-y divide-border-table">
                  {detail.rows.map((b) => (
                    <tr key={b.id}>
                      <td className="px-3 py-2 tabular-nums">
                        <IdLink b={b} onOpen={onOpenBayaran} />
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">{b.tarikhTerima || "-"}</td>
                      <td className="px-3 py-2">
                        {b.bayaranKe || "-"}
                        {b.bayaranAkhir && <span className="ms-1 text-caption-1-medium text-text-secondary">(Akhir)</span>}
                      </td>
                      <td className="px-3 py-2">{b.jenisBayaran ? <JenisChip jenis={b.jenisBayaran} /> : <span className="text-text-tertiary">-</span>}</td>
                      <td className="px-3 py-2 text-end whitespace-nowrap tabular-nums">{rm(parseAmount(b.nilaiBayaran))}</td>
                      <td className="px-3 py-2 text-end whitespace-nowrap tabular-nums">
                        {b.wangTahanan ? rm(parseAmount(b.wangTahanan)) : <span className="text-text-tertiary">-</span>}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <PaidChip b={b} />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-border-table bg-background-secondary-default text-body-semibold dark:bg-background-primary-default">
                  <tr>
                    <td className="px-3 py-2" colSpan={4}>
                      Jumlah ({detail.rows.length} rekod)
                    </td>
                    <td className="px-3 py-2 text-end whitespace-nowrap tabular-nums">{rm(detail.jumlahNilai)}</td>
                    <td className="px-3 py-2 text-end whitespace-nowrap tabular-nums">{rm(detail.jumlahWangTahanan)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Phones: cards */}
            <ul className="motion-stagger flex flex-col gap-2 md:hidden">
              {detail.rows.map((b) => (
                <li key={b.id} className="flex flex-col gap-1 rounded-2xl border border-border-button-default p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-caption-1-medium text-text-secondary tabular-nums">
                      <IdLink b={b} onOpen={onOpenBayaran} /> · {b.tarikhTerima || "-"}
                    </span>
                    <PaidChip b={b} />
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="flex flex-wrap items-center gap-1.5 text-body-regular">
                      {b.jenisBayaran && <JenisChip jenis={b.jenisBayaran} />}
                      {b.bayaranKe && (
                        <span className="text-text-secondary">
                          Bayaran ke-{b.bayaranKe}
                          {b.bayaranAkhir && " (Akhir)"}
                        </span>
                      )}
                    </span>
                    <span className="text-body-semibold tabular-nums">{rm(parseAmount(b.nilaiBayaran))}</span>
                  </div>
                  {b.wangTahanan && (
                    <span className="text-caption-1-regular text-text-secondary tabular-nums">
                      Wang Tahanan {rm(parseAmount(b.wangTahanan))}
                    </span>
                  )}
                </li>
              ))}
              <li className="flex flex-col gap-0.5 rounded-2xl bg-background-secondary-default p-3 text-body-semibold dark:bg-background-primary-default">
                <span className="flex justify-between gap-2">
                  <span>Jumlah ({detail.rows.length} rekod)</span>
                  <span className="tabular-nums">{rm(detail.jumlahNilai)}</span>
                </span>
                <span className="flex justify-between gap-2 text-caption-1-regular text-text-secondary">
                  <span>Wang Tahanan</span>
                  <span className="tabular-nums">{rm(detail.jumlahWangTahanan)}</span>
                </span>
              </li>
            </ul>

            <dl className="grid gap-1 text-caption-1-regular text-text-secondary">
              <div className="flex justify-between gap-2">
                <dt>Jumlah WCP dibayar</dt>
                <dd className="tabular-nums">{rm(detail.jumlahWcp)}</dd>
              </div>
              <p className="text-caption-2-regular text-text-tertiary">
                Klik ID untuk buka dan edit Rekod Bayaran. Semua rekod kontrak ini (tidak ikut tempoh Dashboard), rekod batal tidak dikira. Peratus Bayaran = Nilai Bayaran +
                Wang Tahanan bagi semua bayaran kecuali WCP dan Wang Tahanan (pelepasan), dibahagi Nilai Kontrak.
              </p>
            </dl>
          </div>
        )}

        <footer className={dialogFooterClass}>
          <Button variant="secondary" size="small" onClick={onClose} className="flex-1 sm:flex-none">
            Tutup
          </Button>
          <Button
            size="small"
            leadingIcon={sharing ? undefined : RiShareLine}
            onClick={share}
            disabled={sharing || !detail}
            className="flex-1 sm:flex-none"
          >
            {sharing ? (
              <span className="inline-flex items-center gap-1.5">
                <RiLoader4Line className="size-4 animate-spin" aria-hidden />
                Menjana…
              </span>
            ) : (
              "Share"
            )}
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  )
}

/** "#501" as a link-style button that opens the Rekod Bayaran */
function IdLink({ b, onOpen }: { b: Bayaran; onOpen?: (b: Bayaran) => void }) {
  if (!onOpen) return <span className="text-text-secondary">#{b.ids ?? "-"}</span>
  return (
    <button
      type="button"
      onClick={() => onOpen(b)}
      className="cursor-pointer rounded-sm font-semibold text-accent-600 underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring dark:text-accent-400"
      title={`Buka Rekod Bayaran #${b.ids ?? ""}`}
    >
      #{b.ids ?? "-"}
    </button>
  )
}

function Tile({ label, value, sub, danger }: { label: string; value: string; sub?: string; danger?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-2xl bg-background-secondary-default p-3 dark:bg-background-primary-default">
      <span className="text-caption-1-medium text-text-tertiary">{label}</span>
      <span className={cx("text-body-semibold tabular-nums text-text-primary [overflow-wrap:anywhere]", danger && "text-text-destructive")}>{value}</span>
      {sub && <span className="text-caption-2-regular text-text-tertiary">{sub}</span>}
    </div>
  )
}

function JenisChip({ jenis }: { jenis: string }) {
  return (
    <Chip variant="caption" color={jenis === "WCP" ? "orange" : jenis === "WANG TAHANAN" ? "purple" : "blue"}>
      {jenis}
    </Chip>
  )
}

function PaidChip({ b }: { b: Bayaran }) {
  return isPaid(b) ? (
    <Chip variant="caption" color="lime">
      Dibayar
    </Chip>
  ) : (
    <Chip variant="caption" color="gray">
      {b.statusBayaran || "Belum"}
    </Chip>
  )
}

type KontraktorState = { status: "loading" } | { status: "error"; message: string } | { status: "ok"; data: Kontraktor }

/** The contractor's name as a button: opens its vendor and bank details (Kerja → Kontraktor). */
function KontraktorLink({ nama }: { nama: string }) {
  const [state, setState] = useState<KontraktorState | null>(null)
  const load = () => {
    if (state?.status === "ok" || state?.status === "loading") return
    setState({ status: "loading" })
    fetch(`/api/kontraktor/maklumat?nama=${encodeURIComponent(nama)}`)
      .then(async (res) => {
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(body?.error || "Gagal memuatkan maklumat kontraktor")
        setState({ status: "ok", data: body as Kontraktor })
      })
      .catch((e: Error) => setState({ status: "error", message: e.message }))
  }
  const fields =
    state?.status === "ok"
      ? [
          { label: "No Vendor", value: state.data.noVendor },
          { label: "Nama Akaun", value: state.data.namaAkaun },
          { label: "Nombor Akaun", value: formatNomborAkaun(state.data.nomborAkaun) },
          { label: "Jenis Bank", value: state.data.jenisBank },
        ]
      : []

  return (
    <Popover onOpenChange={(open) => open && load()}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-0.5 rounded font-medium text-accent-600 underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring dark:text-accent-400"
          title="Lihat maklumat kontraktor"
        >
          {nama}
          <RiArrowDownSLine className="size-3.5" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3">
        <p className="text-caption-1-medium text-text-secondary">Maklumat Kontraktor</p>
        <p className="mt-0.5 text-body-semibold text-text-primary [overflow-wrap:anywhere]">{nama}</p>
        {state?.status === "loading" && (
          <p className="mt-3 flex items-center gap-2 text-caption-1-regular text-text-secondary">
            <RiLoader4Line className="size-4 animate-spin" aria-hidden /> Memuatkan…
          </p>
        )}
        {state?.status === "error" && <p className="mt-3 text-caption-1-regular text-text-secondary">{state.message}</p>}
        {state?.status === "ok" && (
          <dl className="mt-3 flex flex-col gap-2">
            {fields.map((f) => (
              <div key={f.label} className="flex flex-col">
                <dt className="text-caption-2-regular text-text-tertiary">{f.label}</dt>
                <dd className="text-body-regular text-text-primary tabular-nums [overflow-wrap:anywhere]">{f.value || "-"}</dd>
              </div>
            ))}
          </dl>
        )}
      </PopoverContent>
    </Popover>
  )
}
