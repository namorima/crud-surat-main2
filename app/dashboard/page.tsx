"use client"

import { useEffect, useMemo, useState, type ReactNode } from "react"
import {
  RiCheckboxCircleLine,
  RiErrorWarningLine,
  RiFileList3Line,
  RiMoneyDollarCircleLine,
  RiTimeLine,
  RiTimerLine,
} from "@remixicon/react"
import type { Surat } from "@/types/surat"
import type { Bayaran } from "@/types/bayaran"
import { NavTrigger } from "@/components/dashboard/app-shell"
import { Skeleton } from "skullet/react"
import { SAMPLE_BAYARAN, SAMPLE_SURAT } from "@/lib/skeleton-samples"
import { useNavigation } from "@/components/dashboard/sidebar"
import { SegmentedControl, SegmentedControlItem } from "@/components/base/segmented-control/segmented-control"
import { BarList, ChartCard, KpiTile, MonthlyStack, ORDINAL, type Kpi } from "@/components/dashboard/charts"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cx } from "@/utils/cx"
import { KontrakChart } from "@/components/dashboard/kontrak-chart"
import { DashboardPdfButton } from "@/components/dashboard/dashboard-pdf-dialog"
import { useAuth } from "@/lib/auth-provider"
import {
  PERIOD_LABEL,
  bayaranStats,
  monthLabel,
  monthOf,
  monthOptions,
  formatRM,
  suratForRole,
  SEMUA_UNIT_ROLES,
  suratStats,
  type Period,
} from "@/lib/dashboard-stats"

type View = "bayaran" | "surat"

const count = (n: number) => n.toLocaleString("en-MY")
const days = (n: number | null) => (n === null ? "-" : `${Math.round(n)} hari`)
const rekod = (n?: number) => (n === undefined ? undefined : `${count(n)} rekod`)

/** Dashboard + Statistik in one page: Bayaran and Surat analysis, per permission. */
export default function DashboardPage() {
  const nav = useNavigation()
  const { user } = useAuth()
  const canBayaran = nav.some((item) => item.href === "/dashboard/bayaran")
  const canSurat = nav.some((item) => item.href === "/dashboard/surat")

  const [view, setView] = useState<View>("bayaran")
  const [period, setPeriod] = useState<Period>("12m")
  // Filters for every chart: Bulan (both views), Kawasan and Kategori (Bayaran)
  const [bulan, setBulan] = useState(ALL)
  const [kawasan, setKawasan] = useState(ALL)
  const [kategori, setKategori] = useState(ALL)
  useEffect(() => {
    setKawasan(readSaved(KAWASAN_KEY))
    setKategori(readSaved(KATEGORI_KEY))
  }, [])
  const [bayaran, setBayaran] = useState<Bayaran[]>([])
  const [surat, setSurat] = useState<Surat[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Fall back to the one section the user may see
  const shown: View | null = view === "bayaran" ? (canBayaran ? "bayaran" : canSurat ? "surat" : null) : canSurat ? "surat" : canBayaran ? "bayaran" : null

  useEffect(() => {
    let cancelled = false
    const load = async (url: string) => {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`${url}: ${res.status}`)
      const data = await res.json()
      return Array.isArray(data) ? data : []
    }
    ;(async () => {
      setLoading(true)
      setError(null)
      try {
        const [b, s] = await Promise.all([canBayaran ? load("/api/bayaran") : [], canSurat ? load("/api/surat") : []])
        if (!cancelled) {
          setBayaran(b)
          setSurat(s)
        }
      } catch (e) {
        console.error("Dashboard fetch failed:", e)
        if (!cancelled) setError("Gagal memuatkan data. Sila cuba lagi.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [canBayaran, canSurat])

  // Surat: only the user's own unit, except for admin / PENGURUS (as on the Surat page)
  const suratUnit = useMemo(() => suratForRole(surat, user?.role), [surat, user?.role])
  const unitLabel = user?.role && !SEMUA_UNIT_ROLES.includes(user.role) ? user.role.toUpperCase() : null

  // Kawasan (Daripada) and Kategori choices from the bayaran of the period
  const bayaranInPeriod = useMemo(() => {
    const keys = new Set(monthOptions(bayaran.map((x) => x.tarikhTerima), period))
    return period === "all" ? bayaran : bayaran.filter((x) => keys.has(monthOf(x.tarikhTerima)))
  }, [bayaran, period])
  const kawasanOptions = useMemo(
    () => [...new Set(bayaranInPeriod.map((x) => (x.daripada || "").trim().toUpperCase()).filter(Boolean))].sort(),
    [bayaranInPeriod],
  )
  const kategoriOptions = useMemo(
    () =>
      [
        ...new Set(
          bayaranInPeriod
            .filter((x) => kawasan === ALL || (x.daripada || "").trim().toUpperCase() === kawasan)
            .map((x) => (x.kategori || "").trim())
            .filter(Boolean),
        ),
      ].sort(),
    [bayaranInPeriod, kawasan],
  )
  // A saved choice with no records in this period falls back to all
  const kawasanShown = kawasan !== ALL && kawasanOptions.includes(kawasan) ? kawasan : ALL
  const kategoriShown = kategori !== ALL && kategoriOptions.includes(kategori) ? kategori : ALL

  const bulanOptions = useMemo(
    () => (shown === "surat" ? monthOptions(suratUnit.map((x) => x.tarikh), period) : monthOptions(bayaran.map((x) => x.tarikhTerima), period)),
    [shown, suratUnit, bayaran, period],
  )
  const bulanShown = bulan !== ALL && bulanOptions.includes(bulan) ? bulan : ALL

  const bayaranView = useMemo(
    () =>
      bayaran.filter(
        (x) =>
          (kawasanShown === ALL || (x.daripada || "").trim().toUpperCase() === kawasanShown) &&
          (kategoriShown === ALL || (x.kategori || "").trim() === kategoriShown) &&
          (bulanShown === ALL || monthOf(x.tarikhTerima) === bulanShown),
      ),
    [bayaran, kawasanShown, kategoriShown, bulanShown],
  )
  const suratView = useMemo(
    () => (bulanShown === ALL ? suratUnit : suratUnit.filter((x) => monthOf(x.tarikh) === bulanShown)),
    [suratUnit, bulanShown],
  )

  const b = useMemo(() => bayaranStats(bayaranView, period), [bayaranView, period])
  const s = useMemo(() => suratStats(suratView, period), [suratView, period])
  const sampleB = useMemo(() => bayaranStats(SAMPLE_BAYARAN, period), [period])
  const sampleS = useMemo(() => suratStats(SAMPLE_SURAT, period), [period])
  const filterLabel = [
    bulanShown !== ALL && monthLabel(bulanShown),
    shown === "bayaran" && kawasanShown !== ALL && kawasanShown,
    shown === "bayaran" && kategoriShown !== ALL && kategoriShown,
  ]
    .filter(Boolean)
    .join(" · ")

  return (
    <div className="flex flex-col gap-3 pb-2 sm:gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <NavTrigger />
          <h1 className="truncate px-1 text-title-2-medium text-text-primary">Dashboard</h1>
        </div>
        {canBayaran && canSurat && (
          <SegmentedControl
            aria-label="Paparan dashboard"
            selectedKeys={[shown ?? view]}
            onSelectionChange={(keys) => setView((String([...keys][0] ?? view) as View) || view)}
          >
            <SegmentedControlItem id="bayaran">Bayaran</SegmentedControlItem>
            <SegmentedControlItem id="surat">Surat</SegmentedControlItem>
          </SegmentedControl>
        )}
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          aria-label="Tempoh"
          variant="plain"
          selectedKeys={[period]}
          onSelectionChange={(keys) => setPeriod((String([...keys][0] ?? period) as Period) || period)}
        >
          <SegmentedControlItem id="12m">12 bulan</SegmentedControlItem>
          <SegmentedControlItem id="year">Tahun ini</SegmentedControlItem>
          <SegmentedControlItem id="all">Semua</SegmentedControlItem>
        </SegmentedControl>
        {/* Filters for the whole Dashboard: every chart below follows them */}
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center lg:me-auto">
          <FilterSelect label="Tapis bulan" value={bulanShown} onChange={setBulan} allLabel="Semua bulan" className="sm:w-[150px]">
            {bulanOptions.map((m) => (
              <SelectItem key={m} value={m}>
                {monthLabel(m)}
              </SelectItem>
            ))}
          </FilterSelect>
          {shown === "bayaran" && (
            <>
              <FilterSelect
                label="Tapis kawasan"
                value={kawasanShown}
                onChange={(v) => {
                  setKawasan(v)
                  save(KAWASAN_KEY, v)
                }}
                allLabel="Semua kawasan"
                className="sm:w-[200px]"
              >
                {kawasanOptions.map((k) => (
                  <SelectItem key={k} value={k}>
                    {k}
                  </SelectItem>
                ))}
              </FilterSelect>
              <FilterSelect
                label="Tapis kategori"
                value={kategoriShown}
                onChange={(v) => {
                  setKategori(v)
                  save(KATEGORI_KEY, v)
                }}
                allLabel="Semua kategori"
                className="col-span-2 sm:w-[170px]"
              >
                {kategoriOptions.map((k) => (
                  <SelectItem key={k} value={k}>
                    {k}
                  </SelectItem>
                ))}
              </FilterSelect>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-caption-1-regular text-text-tertiary">
            {shown === "surat" ? "Ikut tarikh surat" : "Ikut tarikh terima"} · {PERIOD_LABEL[period]}
            {filterLabel && ` · ${filterLabel}`}
            {shown === "surat" && unitLabel && ` · Unit ${unitLabel}`}
          </span>
          {/* Bayaran analysis as a PDF, for one kawasan or all kawasan grouped */}
          {shown === "bayaran" && !loading && !error && (
            <DashboardPdfButton bayaran={bayaran} period={period} dijanaOleh={user?.name || user?.username || "-"} />
          )}
        </div>
      </div>

      {error && !loading ? (
        <p className="rounded-2xl border border-border-table bg-background-primary-default p-6 text-center text-body-regular text-text-secondary">{error}</p>
      ) : shown ? (
        // While loading, skullet lays the section out from sample records and draws it as a skeleton
        <Skeleton loading={loading} label="Memuatkan dashboard">
          {shown === "bayaran" ? (
            <BayaranSection
              stats={loading ? sampleB : b}
              bayaran={loading ? SAMPLE_BAYARAN : bayaranView}
              allBayaran={loading ? SAMPLE_BAYARAN : bayaran}
              period={period}
              showKawasan={kawasanShown === ALL}
            />
          ) : (
            <SuratSection stats={loading ? sampleS : s} />
          )}
        </Skeleton>
      ) : (
        <p className="rounded-2xl border border-border-table bg-background-primary-default p-6 text-center text-body-regular text-text-secondary">
          Tiada data yang boleh dipaparkan untuk akaun anda.
        </p>
      )}
    </div>
  )
}

/**
 * Bento grid: 2 columns on phones / tablets (headline tiles 2 per row, cards
 * full or half width), 4 from xl. Cards in a row stretch to the same height.
 */
const BENTO = "motion-stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
const HALF = "col-span-2 md:col-span-1"

function BayaranSection({
  stats,
  bayaran,
  allBayaran,
  period,
  showKawasan,
}: {
  stats: ReturnType<typeof bayaranStats>
  /** After the Dashboard's Kawasan / Kategori / Bulan filters */
  bayaran: Bayaran[]
  /** Every record, for the kontrak detail */
  allBayaran: Bayaran[]
  period: Period
  showKawasan: boolean
}) {
  const paidShare = stats.total.amount ? Math.round((stats.paid.amount / stats.total.amount) * 100) : 0
  const kpis: Kpi[] = [
    { icon: RiMoneyDollarCircleLine, label: "Jumlah nilai", value: formatRM(stats.total.amount, true), sub: rekod(stats.total.count) },
    { icon: RiTimeLine, label: "Belum dibayar", value: formatRM(stats.unpaid.amount, true), sub: rekod(stats.unpaid.count) },
    { icon: RiCheckboxCircleLine, label: "Sudah dibayar", value: formatRM(stats.paid.amount, true), sub: `${rekod(stats.paid.count)} · ${paidShare}% nilai` },
    { icon: RiTimerLine, label: "Purata tempoh bayar", value: days(stats.avgDaysToPay), sub: "Tarikh terima → bayar" },
  ]

  return (
    <div className={BENTO}>
      {kpis.map((k) => (
        <KpiTile key={k.label} kpi={k} />
      ))}

      <ChartCard title="Nilai bayaran bulanan" caption="Ikut bulan tarikh terima; tidak termasuk rekod batal" className="col-span-2 xl:col-span-3">
        <MonthlyStack
          data={stats.monthly}
          series={[
            { key: "dibayar", label: "Sudah dibayar", color: "var(--viz-1)" },
            { key: "belum", label: "Belum dibayar", color: "var(--viz-2)" },
          ]}
          format={(v) => formatRM(v)}
          axisFormat={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
        />
      </ChartCard>

      <TertunggakCard stats={stats} className="col-span-2 xl:col-span-1 xl:row-span-2" />

      <ChartCard title="Nilai mengikut kawasan" caption="Daripada (ladang / unit)" className={HALF}>
        <BarList rows={stats.kawasan} format={(v) => formatRM(v, true)} sub={(r) => rekod(r.count)} />
      </ChartCard>

      <ChartCard title="Nilai mengikut kategori" className={HALF}>
        <BarList rows={stats.kategori} format={(v) => formatRM(v, true)} sub={(r) => rekod(r.count)} />
      </ChartCard>

      <ChartCard title="Kontraktor utama" caption="Jumlah nilai bayaran tertinggi" className="col-span-2 xl:col-span-1">
        <BarList rows={stats.kontraktor} format={(v) => formatRM(v, true)} sub={(r) => rekod(r.count)} empty="Tiada rekod dengan nama kontraktor." />
      </ChartCard>

      <ChartCard
        title="Status bayaran"
        caption={stats.cancelled ? `Termasuk ${stats.cancelled} rekod batal` : undefined}
        className={cx(HALF, "xl:col-span-2")}
      >
        <BarList rows={stats.status} format={(v) => `${count(v)} rekod`} />
      </ChartCard>

      <PenerimaanCard stats={stats} className={cx(HALF, "xl:col-span-2")} />

      <KontrakChart bayaran={bayaran} allBayaran={allBayaran} period={period} showKawasan={showKawasan} className="col-span-2 xl:col-span-4" />
    </div>
  )
}

type PenerimaanIkut = "kontrak" | "kategori"
const PENERIMAAN_KEY = "dashboard:penerimaan:ikut"

/** Penerimaan Bayaran: records received (by Tarikh Terima, not batal) per No Kontrak or Kategori (choice saved per browser). */
function PenerimaanCard({ stats, className }: { stats: ReturnType<typeof bayaranStats>; className?: string }) {
  const [ikut, setIkut] = useState<PenerimaanIkut>("kontrak")
  useEffect(() => {
    if (readSaved(PENERIMAAN_KEY) === "kategori") setIkut("kategori")
  }, [])
  return (
    <ChartCard title="Penerimaan bayaran" caption="Bilangan rekod diterima ikut tarikh terima; tidak termasuk rekod batal" className={className}>
      <SegmentedControl
        aria-label="Senarai penerimaan ikut"
        className="self-start"
        selectedKeys={[ikut]}
        onSelectionChange={(keys) => {
          const value = String([...keys][0] ?? "")
          if (value === "kontrak" || value === "kategori") {
            setIkut(value)
            save(PENERIMAAN_KEY, value)
          }
        }}
      >
        <SegmentedControlItem id="kontrak">No Kontrak</SegmentedControlItem>
        <SegmentedControlItem id="kategori">Kategori</SegmentedControlItem>
      </SegmentedControl>
      <BarList
        rows={ikut === "kategori" ? stats.penerimaanKategori : stats.penerimaanKontrak}
        format={(v) => `${count(v)} rekod`}
        sub={(r) => (r.amount !== undefined ? formatRM(r.amount, true) : undefined)}
        empty="Tiada bayaran diterima dalam tempoh dan tapisan ini."
      />
    </ChartCard>
  )
}

type AgeFrom = "terima" | "hantar"
const AGE_FROM_KEY = "dashboard:tertunggak:dari"

/** Unpaid bayaran by age, counted from Tarikh Terima or Tarikh Hantar Kewangan (saved per browser). */
function TertunggakCard({ stats, className }: { stats: ReturnType<typeof bayaranStats>; className?: string }) {
  const [from, setFrom] = useState<AgeFrom>("terima")
  useEffect(() => {
    try {
      if (localStorage.getItem(AGE_FROM_KEY) === "hantar") setFrom("hantar")
    } catch {}
  }, [])
  const choose = (value: AgeFrom) => {
    setFrom(value)
    try {
      localStorage.setItem(AGE_FROM_KEY, value)
    } catch {}
  }
  const hantar = from === "hantar"
  return (
    <ChartCard
      className={className}
      title="Tempoh bayaran (Tertunggak)"
      caption={
        hantar
          ? "Rekod belum dibayar, dikira dari tarikh hantar ke Kewangan (rekod belum dihantar tidak dikira)"
          : "Rekod belum dibayar, dikira dari tarikh terima"
      }
    >
      <SegmentedControl
        aria-label="Kira tempoh dari"
        className="self-start"
        selectedKeys={[from]}
        onSelectionChange={(keys) => {
          const value = String([...keys][0] ?? "")
          if (value === "terima" || value === "hantar") choose(value)
        }}
      >
        <SegmentedControlItem id="terima">Terima</SegmentedControlItem>
        <SegmentedControlItem id="hantar">Hantar Kewangan</SegmentedControlItem>
      </SegmentedControl>
      <BarList
        rows={hantar ? stats.unpaidAgeHantar : stats.unpaidAge}
        format={(v) => formatRM(v)}
        sub={(r) => rekod(r.count)}
        colors={ORDINAL}
        empty={hantar ? "Tiada bayaran tertunggak yang sudah dihantar ke Kewangan." : "Tiada bayaran tertunggak."}
      />
    </ChartCard>
  )
}

function SuratSection({ stats }: { stats: ReturnType<typeof suratStats> }) {
  const kpis: Kpi[] = [
    { icon: RiFileList3Line, label: "Jumlah surat", value: count(stats.total), sub: `${count(stats.open)} belum selesai` },
    { icon: RiTimeLine, label: "Belum proses", value: count(stats.pending) },
    { icon: RiErrorWarningLine, label: "Dalam tindakan", value: count(stats.inProgress) },
    {
      icon: RiCheckboxCircleLine,
      label: "Kadar selesai",
      value: stats.doneRate === null ? "-" : `${Math.round(stats.doneRate * 100)}%`,
      sub: `Purata ${days(stats.avgDaysToClose)}`,
    },
  ]
  return (
    <div className={BENTO}>
      {kpis.map((k) => (
        <KpiTile key={k.label} kpi={k} />
      ))}

      <ChartCard title="Surat bulanan" caption="Bilangan surat masuk dan keluar ikut bulan" className="col-span-2 xl:col-span-3">
        <MonthlyStack
          data={stats.monthly}
          series={[
            { key: "masuk", label: "Masuk", color: "var(--viz-1)" },
            { key: "keluar", label: "Keluar", color: "var(--viz-2)" },
          ]}
          format={count}
          axisFormat={(v) => String(v)}
        />
      </ChartCard>

      <ChartCard title="Umur surat belum selesai" caption="Dikira dari tarikh surat" className="col-span-2 xl:col-span-1 xl:row-span-2">
        <BarList rows={stats.openAge} format={(v) => `${count(v)} surat`} colors={ORDINAL} empty="Tiada surat tertunggak." />
      </ChartCard>

      <ChartCard title="Status surat" className={HALF}>
        <BarList rows={stats.status} format={(v) => `${count(v)} surat`} />
      </ChartCard>

      <ChartCard title="Surat tertunggak mengikut PIC" caption="Semua surat yang belum SELESAI" className={HALF}>
        <BarList rows={stats.openByPic} format={(v) => `${count(v)} surat`} empty="Tiada surat tertunggak." />
      </ChartCard>

      <ChartCard title="Surat mengikut unit" className="col-span-2 xl:col-span-1">
        <BarList rows={stats.unit} format={(v) => `${count(v)} surat`} />
      </ChartCard>
    </div>
  )
}

/** A Dashboard filter Select with an "all" option first. */
function FilterSelect({
  label,
  value,
  onChange,
  allLabel,
  className,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  allLabel: string
  className?: string
  children: ReactNode
}) {
  return (
    <Select value={value} onValueChange={(v) => v && onChange(v)}>
      <SelectTrigger aria-label={label} className={cx("h-8 w-full", value !== ALL && "ring-border-button-active", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {children}
      </SelectContent>
    </Select>
  )
}

const ALL = "__all"
// Kawasan / Kategori survive reloads (per browser); same keys the Kontrak chart used
const KAWASAN_KEY = "dashboard:kontrak:kawasan"
const KATEGORI_KEY = "dashboard:kontrak:kategori"
function readSaved(key: string) {
  try {
    return localStorage.getItem(key) || ALL
  } catch {
    return ALL
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {}
}
