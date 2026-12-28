"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { saveBayaranSeed } from "@/lib/bayaran-seed"
import type { Bayaran } from "@/types/bayaran"
import { ChartCard } from "@/components/dashboard/charts"
import { KontrakDetailDialog, type KontrakInfo } from "@/components/dashboard/kontrak-detail-dialog"
import { formatRM, kontrakBayaran, type KontrakRow, type Period } from "@/lib/dashboard-stats"
import { cx } from "@/utils/cx"

const SHOWN = 10
// The kontrak whose detail was open when a Rekod Bayaran was opened from it, so
// coming back to the Dashboard opens it again (per tab)
const OPEN_KEY = "dashboard:kontrak:buka"

/**
 * Dashboard → Bayaran: value paid and unpaid per kontrak (kawasan + no kontrak)
 * in the period. `bayaran` is already narrowed by the Dashboard's Kawasan,
 * Kategori and Bulan filters; the detail dialog shows every bayaran of the
 * kontrak from `allBayaran`. When the kontrak has a Nilai Kontrak (Tetapan →
 * Kontrak), the share of it already claimed is shown too.
 */
export function KontrakChart({
  bayaran,
  allBayaran,
  period,
  showKawasan = true,
  openKey = OPEN_KEY,
  info: infoProp,
  title = "Bayaran mengikut No Kontrak",
  caption = "Ikut kawasan; rekod tanpa No Kontrak (cth. Piecerate) dan rekod batal tidak dikira. Klik kontrak untuk butiran bayaran.",
  empty = "Tiada bayaran berkontrak dalam tempoh dan tapisan ini.",
  rows: rowsProp,
  className,
}: {
  bayaran: Bayaran[]
  allBayaran: Bayaran[]
  period: Period
  /** Off when one kawasan is filtered: every row is that kawasan */
  showKawasan?: boolean
  /** sessionStorage key for the kontrak to reopen on coming back (one per page) */
  openKey?: string
  /** Kontrak info already loaded by the page; the chart fetches it itself when left out */
  info?: Record<string, Record<string, KontrakInfo>>
  title?: string
  caption?: string
  empty?: string
  /**
   * Kontrak to list instead of those built from `bayaran` (e.g. every kontrak of
   * a kategori from Kerja → Kontrak, with or without bayaran)
   */
  rows?: KontrakRow[]
  className?: string
}) {
  const [showAll, setShowAll] = useState(false)
  const [fetched, setInfo] = useState<Record<string, Record<string, KontrakInfo>>>({})
  const info = infoProp ?? fetched
  // The kontrak whose bayaran are shown in the detail dialog
  const [selected, setSelected] = useState<KontrakRow | null>(null)
  const router = useRouter()
  // Load the Bayaran page's code while the kontrak detail is open, so opening a
  // Rekod Bayaran from it does not wait for it
  useEffect(() => {
    if (selected) router.prefetch("/dashboard/bayaran")
  }, [selected, router])

  useEffect(() => {
    if (infoProp) return
    // Nilai Kontrak per kawasan and no kontrak; the chart works without it
    fetch("/api/bayaran-form-data")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data?.kontrakInfoByKawasan && setInfo(data.kontrakInfoByKawasan))
      .catch(() => {})
  }, [infoProp])

  const built = useMemo(() => (rowsProp ? [] : kontrakBayaran(bayaran, period)), [rowsProp, bayaran, period])
  const all = rowsProp ?? built

  // Back from a Rekod Bayaran opened in the detail: show that kontrak again
  useEffect(() => {
    if (!all.length) return
    let key: string | null = null
    try {
      key = sessionStorage.getItem(openKey)
      sessionStorage.removeItem(openKey)
    } catch {}
    const row = key ? all.find((r) => r.key === key) : undefined
    if (row) setSelected(row)
  }, [all, openKey])
  const rows = all
  const shown = showAll ? rows : rows.slice(0, SHOWN)
  const top = Math.max(0, ...rows.map((r) => r.paid + r.unpaid))
  const totals = rows.reduce((t, r) => ({ paid: t.paid + r.paid, unpaid: t.unpaid + r.unpaid }), { paid: 0, unpaid: 0 })

  return (
    <ChartCard
      title={title}
      caption={caption}
      className={className}
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 text-caption-1-regular text-text-secondary sm:ms-auto sm:w-auto">
          <Legend color="var(--viz-1)" label={`Sudah dibayar ${formatRM(totals.paid, true)}`} />
          <Legend color="var(--viz-2)" label={`Belum dibayar ${formatRM(totals.unpaid, true)}`} />
        </div>
      </div>

      {rows.length === 0 || (!rowsProp && top <= 0) ? (
        <p className="py-4 text-center text-caption-1-regular text-text-tertiary">{empty}</p>
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {shown.map((row, i) => {
              const total = row.paid + row.unpaid
              const nilai = info[row.kawasan]?.[row.noKontrak]?.nilaiKontrak ?? null
              const used = nilai ? Math.round((total / nilai) * 100) : null
              // Bar length = Jumlah Bayaran / Nilai Kontrak (full bar at 100%; over 100% stays full).
              // A kontrak without Nilai Kontrak is measured against the largest kontrak in the list.
              const base = nilai ? Math.max(nilai, total) : top
              return (
                <li key={row.key}>
                  <div
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault()
                        setSelected(row)
                      }
                    }}
                    onClick={() => setSelected(row)}
                    className="motion-press -mx-2 flex w-[calc(100%+1rem)] cursor-pointer flex-col gap-1 rounded-xl px-2 py-1 text-start outline-none hover:bg-background-secondary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                    title={`${row.noKontrak} (${row.kawasan}): dibayar ${formatRM(row.paid)}, belum dibayar ${formatRM(row.unpaid)}. Klik untuk butiran.`}
                  >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0">
                      <span className="text-caption-1-semibold text-text-primary">{row.noKontrak}</span>
                      <span className="ms-1.5 text-caption-1-regular text-text-secondary [overflow-wrap:anywhere]">
                        {[showKawasan && row.kawasan, row.kontraktor].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-caption-1-semibold text-text-primary tabular-nums">
                      {formatRM(total, true)}
                      <span className="ms-1 font-normal text-text-tertiary">· {row.count ? `${row.count} rekod` : "belum mohon"}</span>
                    </span>
                  </div>
                  <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--viz-track)]" aria-hidden>
                    <div
                      className="motion-bar h-full"
                      style={{ width: `${base ? (row.paid / base) * 100 : 0}%`, background: "var(--viz-1)", animationDelay: `${Math.min(i, 8) * 40}ms` }}
                    />
                    <div
                      className="motion-bar h-full"
                      style={{ width: `${base ? (row.unpaid / base) * 100 : 0}%`, background: "var(--viz-2)", animationDelay: `${Math.min(i, 8) * 40}ms` }}
                    />
                  </div>
                  <span className="text-caption-2-regular text-text-tertiary tabular-nums">
                    {row.count ? `Dibayar ${formatRM(row.paid, true)} · Belum ${formatRM(row.unpaid, true)}` : "Belum ada permohonan bayaran"}
                    {used !== null && (
                      <span className={cx(used > 100 && "font-medium text-text-destructive")}>
                        {" "}
                        · {used}% daripada nilai kontrak {formatRM(nilai!, true)}
                      </span>
                    )}
                  </span>
                  </div>
                </li>
              )
            })}
          </ul>
          {rows.length > SHOWN && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="self-start rounded-md px-1 text-caption-1-medium text-accent-600 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-border-focus-ring dark:text-accent-400"
            >
              {showAll ? "Tunjuk 10 teratas" : `Tunjuk semua (${rows.length} kontrak)`}
            </button>
          )}
        </>
      )}
      <KontrakDetailDialog
        row={selected}
        bayaran={allBayaran}
        info={selected ? info[selected.kawasan]?.[selected.noKontrak] : undefined}
        onClose={() => setSelected(null)}
        onOpenBayaran={(b) => {
          // The Bayaran page shows the record from these rows at once
          saveBayaranSeed(allBayaran)
          try {
            if (selected) sessionStorage.setItem(openKey, selected.key)
          } catch {}
          router.push(`/dashboard/bayaran?buka=${encodeURIComponent(b.id)}&dari=dashboard`)
        }}
      />
    </ChartCard>
  )
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <span className="size-2.5 rounded-full" style={{ background: color }} aria-hidden />
      {label}
    </span>
  )
}
