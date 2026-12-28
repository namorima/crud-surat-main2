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
import type { KontrakInfo } from "@/components/dashboard/kontrak-detail-dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { KontrakManager } from "@/components/tetapan/KontrakManager"
import { KontraktorManager } from "@/components/tetapan/KontraktorManager"
import { useAuth } from "@/lib/auth-provider"
import { hasPermission } from "@/lib/rbac"
import { tetapanTabs } from "@/lib/tetapan-tabs"
import { SAMPLE_BAYARAN } from "@/lib/skeleton-samples"
import { PERIOD_LABEL, formatRM, kontrakBayaran, type KontrakRow, type Period, type Row } from "@/lib/dashboard-stats"
import { KONTRAK_KATEGORI } from "@/lib/kontrak-input"
import { cx } from "@/utils/cx"

type KerjaTab = "rumusan" | "kontrak" | "kontraktor"

const ALL = "__all"
const KAWASAN_KEY = "kerja:rumusan:kawasan"
const STATUS_KEY = "kerja:rumusan:status"
const KATEGORI_KEY = "kerja:rumusan:kategori"
// Kategori filter value for kontrak / bayaran without one
const TANPA_KATEGORI = "__tanpa"
// Order of the Kategori filter: Kerja → Kontrak's list first, then any older kategori
const KATEGORI_ORDER: readonly string[] = KONTRAK_KATEGORI
const KONTRAK_STATUS = ["MOHON PR", "KELUAR PO", "AKTIF", "SELESAI", "TIDAK AKTIF"] as const
// The kontrak whose detail was open when a Rekod Bayaran was opened from Rumusan
const OPEN_KEY = "kerja:kontrak:buka"
const OPEN_KEY_SEBUTHARGA = "kerja:sebutharga:buka"
const SEBUTHARGA = "SEBUTHARGA"
const isSebuthargaRow = (kategori: string | undefined) => (kategori || "").trim().toUpperCase() === SEBUTHARGA
/** The KontrakRow key of a bayaran (kawasan + no kontrak, upper case) */
const bayaranKey = (b: Bayaran) => `${(b.daripada || "").trim().toUpperCase() || "TIDAK DIKETAHUI"}|${(b.noKontrak || "").trim().toUpperCase()}`
type Indexed = { kawasan: string; noKontrak: string; info: KontrakInfo }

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
  const [status, setStatus] = useState(ALL)
  const [kategori, setKategori] = useState(ALL)
  // Nilai Kontrak, Kerja and Jenis Kerja per kawasan and no kontrak, shared by both kontrak charts
  const [info, setInfo] = useState<Record<string, Record<string, KontrakInfo>>>({})

  useEffect(() => {
    fetch("/api/bayaran-form-data")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data?.kontrakInfoByKawasan && setInfo(data.kontrakInfoByKawasan))
      .catch(() => {})
  }, [])

  useEffect(() => {
    try {
      setKawasan(localStorage.getItem(KAWASAN_KEY) || ALL)
      setStatus(localStorage.getItem(STATUS_KEY) || ALL)
      setKategori(localStorage.getItem(KATEGORI_KEY) || ALL)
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
  // Every kontrak of Kerja → Kontrak, keyed like KontrakRow.key
  const kontrakIndex = useMemo(() => {
    const map = new Map<string, Indexed>()
    for (const [k, byNo] of Object.entries(info)) {
      const kaw = k.trim().toUpperCase()
      for (const [no, i] of Object.entries(byNo)) {
        const noKontrak = no.trim().toUpperCase()
        if (kaw && noKontrak) map.set(`${kaw}|${noKontrak}`, { kawasan: kaw, noKontrak, info: i })
      }
    }
    return map
  }, [info])
  const statusShown = (KONTRAK_STATUS as readonly string[]).includes(status) ? status : ALL
  // A kontrak not in Kerja → Kontrak has no status: shown only under Semua status
  const statusOk = (key: string) => {
    if (statusShown === ALL) return true
    const k = kontrakIndex.get(key)
    return Boolean(k) && (k!.info.status || "AKTIF") === statusShown
  }
  // A kontrak's kategori comes from Kerja → Kontrak, else from its bayaran
  const kategoriOf = (key: string, fallback?: string) => {
    const k = (kontrakIndex.get(key)?.info.kategori || fallback || "").trim().toUpperCase()
    return !k || k === "TIADA KATEGORI" ? TANPA_KATEGORI : k
  }
  const allRows = useMemo(() => kontrakBayaran(source, period), [source, period])
  const kategoriOptions = useMemo(() => {
    const set = new Set<string>()
    for (const r of allRows) set.add(kategoriOf(r.key, r.kategori))
    for (const [key, k] of kontrakIndex) set.add(kategoriOf(key, k.info.kategori))
    const rank = (k: string) => (k === TANPA_KATEGORI ? 999 : KATEGORI_ORDER.includes(k) ? KATEGORI_ORDER.indexOf(k) : 100)
    return [...set].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allRows, kontrakIndex])
  // A saved kategori no longer in the data falls back to all
  const kategoriShown = kategori !== ALL && kategoriOptions.includes(kategori) ? kategori : ALL
  const kategoriOk = (key: string, fallback?: string) => kategoriShown === ALL || kategoriOf(key, fallback) === kategoriShown
  const kawasanOptions = useMemo(
    () => [...new Set([...allRows.map((r) => r.kawasan), ...[...kontrakIndex.values()].map((k) => k.kawasan)])].sort(),
    [allRows, kontrakIndex],
  )
  // A saved kawasan with no kontrak falls back to all
  const kawasanShown = kawasan !== ALL && kawasanOptions.includes(kawasan) ? kawasan : ALL
  const rows = allRows.filter(
    (r) => (kawasanShown === ALL || r.kawasan === kawasanShown) && statusOk(r.key) && kategoriOk(r.key, r.kategori),
  )
  const bayaranShown = useMemo(
    () =>
      source.filter((b) => {
        if (kawasanShown !== ALL && (b.daripada || "").trim().toUpperCase() !== kawasanShown) return false
        const key = bayaranKey(b)
        return statusOk(key) && kategoriOk(key, b.kategori)
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [source, kawasanShown, statusShown, kategoriShown, kontrakIndex],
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
  // Kerja kategori SEBUTHARGA: every such kontrak of Kerja → Kontrak (with or
  // without bayaran), plus kontrak whose bayaran carry that kategori
  const sebutRows = useMemo(() => {
    const isSebut = (r: KontrakRow) => isSebuthargaRow(kontrakIndex.get(r.key)?.info.kategori || r.kategori)
    const map = new Map(rows.filter(isSebut).map((r) => [r.key, r]))
    for (const [key, k] of kontrakIndex) {
      if (map.has(key) || !isSebuthargaRow(k.info.kategori)) continue
      if (kawasanShown !== ALL && k.kawasan !== kawasanShown) continue
      if (!statusOk(key) || !kategoriOk(key, k.info.kategori)) continue
      map.set(key, {
        key,
        kawasan: k.kawasan,
        noKontrak: k.noKontrak,
        kontraktor: (k.info.namaKontraktor || "").trim().toUpperCase(),
        kategori: k.info.kategori || SEBUTHARGA,
        paid: 0,
        unpaid: 0,
        count: 0,
      })
    }
    return [...map.values()].sort((a, b) => b.paid + b.unpaid - (a.paid + a.unpaid) || a.noKontrak.localeCompare(b.noKontrak))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, kontrakIndex, kawasanShown, statusShown, kategoriShown])
  const sebutBayaran = useMemo(() => {
    const keys = new Set(sebutRows.map((r) => r.key))
    return bayaranShown.filter((b) => keys.has(bayaranKey(b)))
  }, [bayaranShown, sebutRows])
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
        {/* Phones: Kawasan on its own row, Status and Kategori side by side under it */}
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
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
            <SelectTrigger aria-label="Tapis kawasan" className={cx("col-span-2 h-8 min-w-0 sm:w-[200px] sm:flex-none", kawasanShown !== ALL && "ring-border-button-active")}>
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
          <Select
            value={statusShown}
            onValueChange={(v) => {
              if (!v) return
              setStatus(v)
              try {
                localStorage.setItem(STATUS_KEY, v)
              } catch {}
            }}
          >
            <SelectTrigger aria-label="Tapis status kontrak" className={cx("h-8 min-w-0 sm:w-[160px] sm:flex-none", statusShown !== ALL && "ring-border-button-active")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Semua status</SelectItem>
              {KONTRAK_STATUS.map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={kategoriShown}
            onValueChange={(v) => {
              if (!v) return
              setKategori(v)
              try {
                localStorage.setItem(KATEGORI_KEY, v)
              } catch {}
            }}
          >
            <SelectTrigger aria-label="Tapis kategori" className={cx("h-8 min-w-0 sm:w-[180px] sm:flex-none", kategoriShown !== ALL && "ring-border-button-active")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Semua kategori</SelectItem>
              {kategoriOptions.map((k) => (
                <SelectItem key={k} value={k}>
                  {k === TANPA_KATEGORI ? "Tanpa kategori" : k}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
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
              info={info}
              className="col-span-2 xl:col-span-4"
            />
            <SebuthargaRingkasan rows={sebutRows} info={info} className="col-span-2" />
            <KontrakChart
              bayaran={sebutBayaran}
              allBayaran={source}
              period={period}
              showKawasan={kawasanShown === ALL}
              openKey={OPEN_KEY_SEBUTHARGA}
              info={info}
              rows={sebutRows}
              title="Sebutharga mengikut No Kontrak"
              caption="Semua kontrak kategori SEBUTHARGA dalam Kerja → Kontrak, termasuk yang belum mohon bayaran. Klik kontrak untuk butiran bayaran."
              empty="Tiada kontrak Sebutharga dalam tapisan ini."
              className="col-span-2"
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

/**
 * Kerja kategori SEBUTHARGA: totals of its kontrak in the period, the share of
 * their Nilai Kontrak already claimed, and a paid / unpaid bar per Jenis Kerja
 * (SEBUTHARGA KAWASAN / NEGERI, from Kerja → Kontrak).
 */
function SebuthargaRingkasan({
  rows,
  info,
  className,
}: {
  rows: KontrakRow[]
  info: Record<string, Record<string, KontrakInfo>>
  className?: string
}) {
  const paid = rows.reduce((t, r) => t + r.paid, 0)
  const unpaid = rows.reduce((t, r) => t + r.unpaid, 0)
  // Nilai Kontrak of the kontrak that have one, against what those kontrak claimed
  let nilai = 0
  let dituntut = 0
  const byJenis = new Map<string, { paid: number; unpaid: number; count: number }>()
  for (const r of rows) {
    const i = info[r.kawasan]?.[r.noKontrak]
    if (i?.nilaiKontrak) {
      nilai += i.nilaiKontrak
      dituntut += r.paid + r.unpaid
    }
    const jenis = i?.jenisKerja || "Tiada jenis kerja"
    const g = byJenis.get(jenis) ?? { paid: 0, unpaid: 0, count: 0 }
    g.paid += r.paid
    g.unpaid += r.unpaid
    g.count += 1
    byJenis.set(jenis, g)
  }
  const jenis = [...byJenis.entries()].sort((a, b) => b[1].paid + b[1].unpaid - (a[1].paid + a[1].unpaid))
  const top = Math.max(0, ...jenis.map(([, g]) => g.paid + g.unpaid))
  const belum = rows.filter((r) => r.count === 0).length
  const stats: { label: string; value: string; sub?: string }[] = [
    { label: "Kontrak", value: rows.length.toLocaleString("en-MY"), sub: belum ? `${belum} belum mohon bayaran` : undefined },
    { label: "Jumlah bayaran", value: formatRM(paid + unpaid, true) },
    { label: "Sudah dibayar", value: formatRM(paid, true) },
    { label: "Belum dibayar", value: formatRM(unpaid, true) },
  ]

  return (
    <ChartCard title="Kerja Sebutharga" caption="Semua kontrak kategori SEBUTHARGA, termasuk yang belum mohon bayaran; bayaran ikut tempoh" className={className}>
      {rows.length === 0 ? (
        <p className="py-4 text-center text-caption-1-regular text-text-tertiary">Tiada kontrak Sebutharga dalam tapisan ini.</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            {stats.map((s) => (
              <div key={s.label} className="flex min-w-0 flex-col">
                <dt className="truncate text-caption-1-regular text-text-secondary">{s.label}</dt>
                <dd className="truncate text-headline-semibold text-text-primary tabular-nums">{s.value}</dd>
                {s.sub && <dd className="truncate text-caption-2-regular text-text-tertiary">{s.sub}</dd>}
              </div>
            ))}
          </dl>
          {nilai > 0 && (
            <div className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3 text-caption-1-regular text-text-secondary">
                <span>Dituntut daripada Nilai Kontrak</span>
                <span className="shrink-0 font-semibold tabular-nums">
                  <span className={dituntut > nilai ? "text-text-destructive" : "text-text-primary"}>{Math.round((dituntut / nilai) * 100)}%</span>
                  <span className="ms-1 font-normal text-text-tertiary">· {formatRM(dituntut, true)} / {formatRM(nilai, true)}</span>
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[var(--viz-track)]" aria-hidden>
                <div
                  className="motion-bar h-full rounded-full"
                  style={{ width: `${Math.min(100, (dituntut / nilai) * 100)}%`, background: "var(--viz-1)" }}
                />
              </div>
            </div>
          )}
          <div className="flex flex-col gap-2.5 border-t border-border-table pt-3">
            <p className="text-caption-1-semibold text-text-secondary">Mengikut jenis kerja</p>
            <ul className="flex flex-col gap-2.5">
              {jenis.map(([label, g], i) => (
                <li
                  key={label}
                  className="flex flex-col gap-1"
                  title={`${label}: dibayar ${formatRM(g.paid)}, belum dibayar ${formatRM(g.unpaid)}`}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 text-caption-1-medium text-text-primary">{label}</span>
                    <span className="shrink-0 text-right text-caption-1-semibold text-text-primary tabular-nums">
                      {formatRM(g.paid + g.unpaid, true)}
                      <span className="ms-1 font-normal text-text-tertiary">· {g.count} kontrak</span>
                    </span>
                  </div>
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--viz-track)]" aria-hidden>
                    <div
                      className="motion-bar h-full"
                      style={{ width: `${top ? (g.paid / top) * 100 : 0}%`, background: "var(--viz-1)", animationDelay: `${i * 40}ms` }}
                    />
                    <div
                      className="motion-bar h-full"
                      style={{ width: `${top ? (g.unpaid / top) * 100 : 0}%`, background: "var(--viz-2)", animationDelay: `${i * 40}ms` }}
                    />
                  </div>
                  <span className="text-caption-2-regular text-text-tertiary tabular-nums">
                    Dibayar {formatRM(g.paid, true)} · Belum {formatRM(g.unpaid, true)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </ChartCard>
  )
}
