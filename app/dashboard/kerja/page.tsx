"use client"

import { useEffect, useMemo, useState } from "react"
import { RiBriefcase4Line, RiCheckboxCircleLine, RiMoneyDollarCircleLine, RiTimeLine } from "@remixicon/react"
import { Skeleton } from "skullet/react"
import type { Bayaran } from "@/types/bayaran"
import { NavTrigger } from "@/components/dashboard/app-shell"
import { useNavigation } from "@/components/dashboard/sidebar"
import { Tab, TabList, TabPanel, Tabs } from "@/components/base/tabs/tabs"
import { SegmentedControl, SegmentedControlItem } from "@/components/base/segmented-control/segmented-control"
import { BarList, ChartCard, KpiTile, type Kpi } from "@/components/dashboard/charts"
import { KontrakChart } from "@/components/dashboard/kontrak-chart"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { KontrakManager } from "@/components/tetapan/KontrakManager"
import { KontraktorManager } from "@/components/tetapan/KontraktorManager"
import { useAuth } from "@/lib/auth-provider"
import { hasPermission } from "@/lib/rbac"
import { tetapanTabs } from "@/lib/tetapan-tabs"
import { SAMPLE_BAYARAN } from "@/lib/skeleton-samples"
import { PERIOD_LABEL, formatRM, kontrakBayaran, type KontrakRow, type Period, type Row } from "@/lib/dashboard-stats"
import { cx } from "@/utils/cx"

type KerjaTab = "rumusan" | "kontrak" | "kontraktor"

const ALL = "__all"
const KAWASAN_KEY = "kerja:rumusan:kawasan"
// The kontrak whose detail was open when a Rekod Bayaran was opened from Rumusan
const OPEN_KEY = "kerja:kontrak:buka"

/**
 * Kerja: Rumusan (bayaran per kontrak, the default tab), and the Kontrak and
 * Kontraktor tabs moved here from Tetapan. Kontrak / Kontraktor keep their
 * Tetapan tab permissions (tetapan:tab_kontrak / tab_kontraktor) and API guards.
 */
export default function KerjaPage() {
  const { user } = useAuth()
  const nav = useNavigation()
  const canRumusan = nav.some((item) => item.href === "/dashboard/bayaran")
  const tetapan = tetapanTabs(user?.permissions, user?.role)
  const canKontrak = tetapan.includes("kontrak")
  const canKontraktor = tetapan.includes("kontraktor")
  const canEdit =
    user?.permissions && user.permissions.length > 0
      ? hasPermission(user.permissions, { resource: "tetapan", action: "edit" })
      : user?.role === "semua" || user?.role === "Super Admin"

  const allowed: KerjaTab[] = [
    ...(canRumusan ? (["rumusan"] as const) : []),
    ...(canKontrak ? (["kontrak"] as const) : []),
    ...(canKontraktor ? (["kontraktor"] as const) : []),
  ]
  const [tab, setTab] = useState<string>("rumusan")
  const currentTab = allowed.includes(tab as KerjaTab) ? tab : allowed[0] || ""

  return (
    <div className="flex flex-col gap-3 pb-2 sm:gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <NavTrigger />
          <h1 className="truncate px-1 text-title-2-medium text-text-primary">Kerja</h1>
        </div>
      </header>

      {allowed.length === 0 ? (
        <p className="rounded-xl border border-border-table px-4 py-10 text-center text-body-regular text-text-secondary">
          Role anda belum diberi akses ke halaman Kerja. Hubungi pentadbir.
        </p>
      ) : (
        <Tabs selectedKey={currentTab} onSelectionChange={(key) => setTab(String(key))} className="gap-3 sm:gap-4">
          <div className="-mx-2 overflow-x-auto px-2 sm:mx-0 sm:px-0">
            <TabList aria-label="Kerja" className="w-max min-w-full">
              {canRumusan && <Tab id="rumusan">Rumusan</Tab>}
              {canKontrak && <Tab id="kontrak">Kontrak</Tab>}
              {canKontraktor && <Tab id="kontraktor">Kontraktor</Tab>}
            </TabList>
          </div>

          {canRumusan && (
            <TabPanel id="rumusan">
              <Rumusan />
            </TabPanel>
          )}
          {canKontrak && (
            <TabPanel id="kontrak">
              <KontrakManager canEdit={Boolean(canEdit)} />
            </TabPanel>
          )}
          {canKontraktor && (
            <TabPanel id="kontraktor">
              <KontraktorManager canEdit={Boolean(canEdit)} />
            </TabPanel>
          )}
        </Tabs>
      )}
    </div>
  )
}

/** Totals of the kontrak rows grouped by one field, largest first (top 8 + Lain-lain). */
function groupRows(rows: KontrakRow[], key: (r: KontrakRow) => string): Row[] {
  const map = new Map<string, { value: number; count: number }>()
  for (const r of rows) {
    const k = key(r) || "Tiada"
    const g = map.get(k) ?? { value: 0, count: 0 }
    g.value += r.paid + r.unpaid
    g.count += 1
    map.set(k, g)
  }
  const sorted = [...map.entries()].map(([label, g]) => ({ label, value: g.value, count: g.count })).sort((a, b) => b.value - a.value)
  if (sorted.length <= 9) return sorted
  const rest = sorted.slice(8)
  return [
    ...sorted.slice(0, 8),
    { label: "Lain-lain", value: rest.reduce((t, r) => t + r.value, 0), count: rest.reduce((t, r) => t + r.count, 0) },
  ]
}

/** Rumusan: bayaran per kontrak (kawasan + no kontrak) with headline numbers, by kawasan and kategori. */
function Rumusan() {
  const [bayaran, setBayaran] = useState<Bayaran[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [period, setPeriod] = useState<Period>("12m")
  const [kawasan, setKawasan] = useState(ALL)

  useEffect(() => {
    try {
      setKawasan(localStorage.getItem(KAWASAN_KEY) || ALL)
    } catch {}
    let cancelled = false
    fetch("/api/bayaran")
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status))
        return res.json()
      })
      .then((data) => !cancelled && setBayaran(Array.isArray(data) ? data : []))
      .catch((e) => {
        console.error("Rumusan fetch failed:", e)
        if (!cancelled) setError("Gagal memuatkan data bayaran. Sila cuba lagi.")
      })
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [])

  const source = loading ? SAMPLE_BAYARAN : bayaran
  const allRows = useMemo(() => kontrakBayaran(source, period), [source, period])
  const kawasanOptions = useMemo(() => [...new Set(allRows.map((r) => r.kawasan))].sort(), [allRows])
  // A saved kawasan with no kontrak in this period falls back to all
  const kawasanShown = kawasan !== ALL && kawasanOptions.includes(kawasan) ? kawasan : ALL
  const rows = kawasanShown === ALL ? allRows : allRows.filter((r) => r.kawasan === kawasanShown)
  const bayaranShown = useMemo(
    () => (kawasanShown === ALL ? source : source.filter((b) => (b.daripada || "").trim().toUpperCase() === kawasanShown)),
    [source, kawasanShown],
  )

  const paid = rows.reduce((t, r) => t + r.paid, 0)
  const unpaid = rows.reduce((t, r) => t + r.unpaid, 0)
  const count = rows.reduce((t, r) => t + r.count, 0)
  const kpis: Kpi[] = [
    { icon: RiBriefcase4Line, label: "Kontrak dibayar", value: rows.length.toLocaleString("en-MY"), sub: `${count.toLocaleString("en-MY")} rekod` },
    { icon: RiMoneyDollarCircleLine, label: "Jumlah bayaran", value: formatRM(paid + unpaid, true) },
    { icon: RiCheckboxCircleLine, label: "Sudah dibayar", value: formatRM(paid, true), sub: paid + unpaid > 0 ? `${Math.round((paid / (paid + unpaid)) * 100)}% daripada jumlah` : undefined },
    { icon: RiTimeLine, label: "Belum dibayar", value: formatRM(unpaid, true) },
  ]
  const byKawasan = useMemo(() => groupRows(rows, (r) => r.kawasan), [rows])
  const byKategori = useMemo(() => groupRows(rows, (r) => r.kategori), [rows])
  const byKontraktor = useMemo(() => groupRows(rows, (r) => r.kontraktor || "Tiada kontraktor"), [rows])

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <div className="flex flex-wrap items-center gap-2">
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
        <Select
          value={kawasanShown}
          onValueChange={(v) => {
            if (!v) return
            setKawasan(v)
            try {
              localStorage.setItem(KAWASAN_KEY, v)
            } catch {}
          }}
        >
          <SelectTrigger aria-label="Tapis kawasan" className={cx("h-8 w-full sm:w-[200px]", kawasanShown !== ALL && "ring-border-button-active")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Semua kawasan</SelectItem>
            {kawasanOptions.map((k) => (
              <SelectItem key={k} value={k}>
                {k}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-caption-1-regular text-text-tertiary sm:ms-auto">Ikut tarikh terima · {PERIOD_LABEL[period]}</span>
      </div>

      {error && !loading ? (
        <p className="rounded-2xl border border-border-table bg-background-primary-default p-6 text-center text-body-regular text-text-secondary">{error}</p>
      ) : (
        <Skeleton loading={loading} label="Memuatkan rumusan">
          <div className="motion-stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            {kpis.map((k) => (
              <KpiTile key={k.label} kpi={k} />
            ))}
            <KontrakChart
              bayaran={bayaranShown}
              allBayaran={source}
              period={period}
              showKawasan={kawasanShown === ALL}
              openKey={OPEN_KEY}
              className="col-span-2 xl:col-span-4"
            />
            {kawasanShown === ALL && (
              <ChartCard title="Mengikut kawasan" caption="Jumlah bayaran berkontrak" className="col-span-2">
                <BarList rows={byKawasan} format={(v) => formatRM(v, true)} sub={(r) => `${r.count} kontrak`} />
              </ChartCard>
            )}
            <ChartCard title="Mengikut kategori" caption="Jumlah bayaran berkontrak" className="col-span-2">
              <BarList rows={byKategori} format={(v) => formatRM(v, true)} sub={(r) => `${r.count} kontrak`} />
            </ChartCard>
            <ChartCard title="Mengikut kontraktor" caption="Jumlah bayaran berkontrak" className={cx("col-span-2", kawasanShown !== ALL && "xl:col-span-2")}>
              <BarList rows={byKontraktor} format={(v) => formatRM(v, true)} sub={(r) => `${r.count} kontrak`} />
            </ChartCard>
          </div>
        </Skeleton>
      )}
    </div>
  )
}
