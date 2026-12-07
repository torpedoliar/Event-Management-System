"use client";

import RequireAuth from '@/components/RequireAuth';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useSSE } from '@/lib/sse-context';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Alert from '@/components/ui/Alert';
import CompanyStatsChart from '@/components/CompanyStatsChart';
import CheckinAnalyticsPanel, {
  type CheckinAnalyticsData,
} from '@/components/checkin/CheckinAnalyticsPanel';
import ReportExportButtons from '@/components/ReportExportButtons';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeft,
  Users,
  CheckCircle,
  Clock,
  Loader2,
  BarChart3,
  Radio,
  Building2,
  Gift,
  Trophy,
  Package,
  RefreshCw,
  UserCheck,
} from 'lucide-react';

type Stats = { total: number; checkedIn: number; notCheckedIn: number };
type CompanyStats = {
  company: string;
  total: number;
  checkedIn: number;
  notCheckedIn: number;
};

type SouvenirStats = {
  totalSouvenirs: number;
  totalQuantity: number;
  totalTaken: number;
  totalRemaining: number;
  souvenirs: Array<{
    id: string;
    name: string;
    quantity: number;
    taken: number;
    remaining: number;
  }>;
};

type PrizeStats = {
  totalPrizes: number;
  totalQuantity: number;
  totalWon: number;
  totalRemaining: number;
  totalCollected: number;
  totalUncollected: number;
  prizes: Array<{
    id: string;
    name: string;
    category: string;
    quantity: number;
    won: number;
    remaining: number;
    collected: number;
    uncollected: number;
  }>;
};

export default function StatisticsPage() {
  const router = useRouter();
  const [stats, setStats] = useState<Stats | null>(null);
  const [analytics, setAnalytics] = useState<CheckinAnalyticsData | null>(null);
  const [companyStats, setCompanyStats] = useState<CompanyStats[]>([]);
  const [souvenirStats, setSouvenirStats] = useState<SouvenirStats | null>(null);
  const [prizeStats, setPrizeStats] = useState<PrizeStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { addEventListener, removeEventListener, connected } = useSSE();

  const fetchAllData = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    setError(null);
    try {
      const [s, a, c, souv, prize] = await Promise.all([
        apiFetch<Stats>('/guests/stats'),
        apiFetch<CheckinAnalyticsData>('/guests/stats/checkins').catch(() => null),
        apiFetch<CompanyStats[]>('/guests/stats/company'),
        apiFetch<SouvenirStats>('/souvenirs/stats').catch(() => null),
        apiFetch<PrizeStats>('/prizes/stats').catch(() => null),
      ]);
      setStats(s);
      if (a) setAnalytics(a);
      setCompanyStats(c || []);
      setSouvenirStats(souv);
      setPrizeStats(prize);
    } catch (e: any) {
      setError(e?.message || 'Gagal memuat data statistik');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAllData(true);

    let timeout: NodeJS.Timeout;
    const onChange = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => fetchAllData(true), 800);
    };
    const onEventChange = () => {
      setLoading(true);
      fetchAllData(true);
    };

    const events = [
      'checkin',
      'uncheckin',
      'guest-update',
      'guest_created_souvenir',
      'souvenir_given',
      'souvenir_removed',
      'souvenir_reset',
      'prize_draw',
      'prize_reset',
      'prize_collected',
      'prize_uncollected',
      'sync_complete',
    ];
    events.forEach((ev) => addEventListener(ev, onChange));
    addEventListener('event_change', onEventChange);
    addEventListener('config', onEventChange);

    return () => {
      events.forEach((ev) => removeEventListener(ev, onChange));
      removeEventListener('event_change', onEventChange);
      removeEventListener('config', onEventChange);
      clearTimeout(timeout);
    };
  }, [addEventListener, removeEventListener, fetchAllData]);

  const checkinPercent = stats
    ? stats.total > 0
      ? Math.round((stats.checkedIn / stats.total) * 100)
      : 0
    : 0;

  const topCompaniesChart = useMemo(
    () =>
      [...companyStats]
        .filter((c) => c.total > 0)
        .sort((a, b) => b.total - a.total)
        .slice(0, 10)
        .map((c) => ({
          name: c.company.length > 18 ? `${c.company.slice(0, 16)}…` : c.company,
          fullName: c.company,
          checkedIn: c.checkedIn,
          notCheckedIn: c.notCheckedIn,
          total: c.total,
        })),
    [companyStats],
  );

  return (
    <RequireAuth>
      <div className="min-h-screen p-4 sm:p-6 lg:px-8">
        <div className="mx-auto w-full max-w-[1720px] space-y-6">
          {/* Header */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Link
                href="/admin/dashboard"
                aria-label="Kembali ke Dashboard"
                className="p-2.5 rounded-xl bg-brand-surface hover:bg-white/[0.08] text-brand-text transition-colors border border-brand-border shrink-0"
              >
                <ArrowLeft size={18} />
              </Link>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="admin-title flex items-center gap-2">
                    <BarChart3 size={22} className="text-brand-primary shrink-0" />
                    <span>Statistik &amp; Analitik Event</span>
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
                      connected
                        ? 'border-brand-success/30 bg-brand-success/10 text-brand-success'
                        : 'border-brand-warning/30 bg-brand-warning/10 text-brand-warning'
                    }`}
                  >
                    <Radio size={11} className={connected ? 'animate-pulse' : ''} />
                    <span>{connected ? 'Live SSE' : 'Menyambung...'}</span>
                  </span>
                </div>
                <p className="text-sm text-brand-textMuted mt-0.5">
                  Ringkasan kehadiran realtime, perbandingan perusahaan, souvenir, dan undian.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <ReportExportButtons onError={(msg) => setError(msg)} />
              <Button variant="secondary" size="sm" onClick={() => fetchAllData(false)} disabled={refreshing}>
                <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
                Refresh
              </Button>
              <Link href="/admin/checkins">
                <Button variant="outline" size="sm">
                  <UserCheck size={15} />
                  Riwayat Check-in
                </Button>
              </Link>
              <Link href="/admin/guests">
                <Button size="sm">Kelola Tamu</Button>
              </Link>
            </div>
          </div>

          {error && <Alert variant="error">{error}</Alert>}

          {loading ? (
            <div className="flex flex-col items-center justify-center h-64 gap-3">
              <Loader2 className="animate-spin text-brand-primary" size={40} />
              <span className="text-sm text-brand-textMuted">Memuat statistik...</span>
            </div>
          ) : (
            <>
              {/* KPI Cards */}
              {stats && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                  <KpiCard
                    title="Total Tamu"
                    value={stats.total}
                    subtitle="Terdaftar di event"
                    icon={<Users size={18} />}
                    accent="primary"
                  />
                  <KpiCard
                    title="Sudah Check-in"
                    value={stats.checkedIn}
                    subtitle={`${checkinPercent}% kehadiran`}
                    icon={<CheckCircle size={18} />}
                    accent="success"
                    progress={checkinPercent}
                  />
                  <KpiCard
                    title="Belum Check-in"
                    value={stats.notCheckedIn}
                    subtitle="Menunggu kedatangan"
                    icon={<Clock size={18} />}
                    accent="warning"
                  />
                  <KpiCard
                    title="Perusahaan / Unit"
                    value={companyStats.length}
                    subtitle="Instansi terdaftar"
                    icon={<Building2 size={18} />}
                    accent="neutral"
                  />
                </div>
              )}

              {/* Check-in Timeline + Category + Top Tables + Operators */}
              <CheckinAnalyticsPanel
                analytics={analytics}
                stats={stats}
                activeTableFilter=""
                onSelectTable={(tbl) => {
                  if (tbl) router.push(`/admin/checkins?table=${encodeURIComponent(tbl)}`);
                }}
              />

              {/* Company Analytics: Stacked BarChart + Donut */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                <Card className="xl:col-span-7 p-4 sm:p-5 flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-brand-border/70">
                    <div>
                      <h2 className="text-base font-semibold text-brand-text flex items-center gap-2">
                        <Building2 size={17} className="text-brand-primary" />
                        <span>Kehadiran per Perusahaan (Top 10)</span>
                      </h2>
                      <p className="text-xs text-brand-textMuted mt-0.5">
                        Perbandingan tamu hadir vs belum hadir di tiap instansi
                      </p>
                    </div>
                  </div>

                  {topCompaniesChart.length > 0 ? (
                    <div className="h-[300px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={topCompaniesChart} margin={{ top: 8, right: 12, left: -16, bottom: 24 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                          <XAxis
                            dataKey="name"
                            tick={{ fill: '#a1a1aa', fontSize: 11 }}
                            axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
                            tickLine={false}
                            angle={-20}
                            textAnchor="end"
                            interval={0}
                            height={52}
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={{ fill: '#a1a1aa', fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                            content={({ active, payload }) => {
                              if (!active || !payload?.length) return null;
                              const row = payload[0].payload as {
                                fullName: string;
                                checkedIn: number;
                                notCheckedIn: number;
                                total: number;
                              };
                              const pct = row.total > 0 ? Math.round((row.checkedIn / row.total) * 100) : 0;
                              return (
                                <div className="rounded-xl border border-brand-border bg-brand-bgElevated/95 p-3 shadow-panel backdrop-blur-md text-xs space-y-1">
                                  <div className="font-semibold text-brand-text border-b border-brand-border pb-1 mb-1">
                                    {row.fullName}
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span className="text-brand-success">Sudah Check-in:</span>
                                    <span className="font-mono font-bold text-brand-success">
                                      {row.checkedIn} ({pct}%)
                                    </span>
                                  </div>
                                  <div className="flex justify-between gap-4">
                                    <span className="text-brand-textMuted">Belum Check-in:</span>
                                    <span className="font-mono text-brand-text">{row.notCheckedIn}</span>
                                  </div>
                                  <div className="flex justify-between gap-4 pt-1 border-t border-brand-border/60">
                                    <span className="text-brand-textMuted">Total:</span>
                                    <span className="font-mono font-bold text-brand-primary">{row.total}</span>
                                  </div>
                                </div>
                              );
                            }}
                          />
                          <Legend
                            wrapperStyle={{ fontSize: '12px', paddingTop: '4px' }}
                            formatter={(val) =>
                              val === 'checkedIn' ? 'Sudah Check-in' : 'Belum Check-in'
                            }
                          />
                          <Bar dataKey="checkedIn" stackId="a" fill="#4ade80" radius={[0, 0, 4, 4]} />
                          <Bar dataKey="notCheckedIn" stackId="a" fill="#3f3f52" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="h-[240px] flex flex-col items-center justify-center text-brand-textMuted gap-2">
                      <Building2 size={32} className="opacity-40" />
                      <span className="text-sm">Belum ada data perusahaan</span>
                    </div>
                  )}
                </Card>

                <div className="xl:col-span-5">
                  {companyStats.length > 0 ? (
                    <CompanyStatsChart stats={companyStats} />
                  ) : (
                    <Card className="p-8 flex flex-col items-center justify-center h-full text-brand-textMuted gap-3">
                      <Building2 size={36} className="opacity-30" />
                      <span className="text-sm">Belum ada distribusi perusahaan</span>
                    </Card>
                  )}
                </div>
              </div>

              {/* Souvenir Stats Section */}
              {souvenirStats && souvenirStats.totalSouvenirs > 0 && (
                <section className="space-y-4 pt-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-xl bg-brand-primary/15 text-brand-primary border border-brand-primary/25">
                        <Gift size={18} />
                      </div>
                      <div>
                        <h2 className="text-lg font-semibold text-brand-text">Statistik Souvenir</h2>
                        <p className="text-xs text-brand-textMuted">{souvenirStats.totalSouvenirs} jenis souvenir tersedia</p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                    <KpiCard
                      title="Total Stok Souvenir"
                      value={souvenirStats.totalQuantity}
                      subtitle={`${souvenirStats.totalSouvenirs} jenis`}
                      icon={<Package size={18} />}
                      accent="primary"
                    />
                    <KpiCard
                      title="Sudah Diambil"
                      value={souvenirStats.totalTaken}
                      subtitle={`${souvenirStats.totalQuantity > 0 ? Math.round((souvenirStats.totalTaken / souvenirStats.totalQuantity) * 100) : 0}% terdistribusi`}
                      icon={<CheckCircle size={18} />}
                      accent="success"
                    />
                    <KpiCard
                      title="Sisa Souvenir"
                      value={souvenirStats.totalRemaining}
                      subtitle="Belum diambil"
                      icon={<Clock size={18} />}
                      accent="warning"
                    />
                  </div>

                  <Card className="p-5">
                    <h3 className="text-sm font-semibold text-brand-text mb-4 flex items-center gap-2">
                      <Gift size={16} className="text-brand-primary" />
                      <span>Rincian per Jenis Souvenir</span>
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {souvenirStats.souvenirs.map((s) => {
                        const pct = s.quantity > 0 ? Math.round((s.taken / s.quantity) * 100) : 0;
                        return (
                          <div key={s.id} className="rounded-xl border border-brand-border/80 bg-white/[0.02] p-3.5 space-y-2">
                            <div className="flex items-center justify-between gap-2 text-sm">
                              <span className="font-medium text-brand-text truncate">{s.name}</span>
                              <span className="font-mono text-xs text-brand-primary shrink-0">
                                {s.taken}/{s.quantity} ({pct}%)
                              </span>
                            </div>
                            <div className="h-2 bg-white/[0.08] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-brand-primary to-brand-success rounded-full transition-all duration-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                </section>
              )}

              {/* Prize Stats Section */}
              {prizeStats && prizeStats.totalPrizes > 0 && (
                <section className="space-y-4 pt-2">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-brand-warning/15 text-brand-warning border border-brand-warning/25">
                      <Trophy size={18} />
                    </div>
                    <div>
                      <h2 className="text-lg font-semibold text-brand-text">Statistik Lucky Draw</h2>
                      <p className="text-xs text-brand-textMuted">{prizeStats.totalPrizes} kategori hadiah terdaftar</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <KpiCard
                      title="Total Hadiah"
                      value={prizeStats.totalQuantity}
                      subtitle={`${prizeStats.totalPrizes} jenis`}
                      icon={<Trophy size={18} />}
                      accent="primary"
                    />
                    <KpiCard
                      title="Sudah Diundi"
                      value={prizeStats.totalWon}
                      subtitle={`${prizeStats.totalQuantity > 0 ? Math.round((prizeStats.totalWon / prizeStats.totalQuantity) * 100) : 0}% terundi`}
                      icon={<CheckCircle size={18} />}
                      accent="success"
                    />
                    <KpiCard
                      title="Sudah Diambil"
                      value={prizeStats.totalCollected}
                      subtitle={`${prizeStats.totalWon > 0 ? Math.round((prizeStats.totalCollected / prizeStats.totalWon) * 100) : 0}% dari pemenang`}
                      icon={<Gift size={18} />}
                      accent="success"
                    />
                    <KpiCard
                      title="Belum Diambil"
                      value={prizeStats.totalUncollected}
                      subtitle="Menunggu pengambilan"
                      icon={<Clock size={18} />}
                      accent="warning"
                    />
                  </div>

                  <Card className="p-5">
                    <h3 className="text-sm font-semibold text-brand-text mb-4 flex items-center gap-2">
                      <Trophy size={16} className="text-brand-warning" />
                      <span>Rincian per Hadiah</span>
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {prizeStats.prizes.map((p) => (
                        <div key={p.id} className="rounded-xl border border-brand-border/80 bg-white/[0.02] p-3.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-1.5 text-sm">
                            <span className="font-medium text-brand-text min-w-0 break-words">
                              {p.name}{' '}
                              <span className="text-brand-textDim text-xs font-normal">({p.category})</span>
                            </span>
                            <div className="flex items-center gap-2 text-xs font-mono">
                              <span className="text-brand-success">{p.collected} diambil</span>
                              <span className="text-brand-warning">{p.uncollected} pending</span>
                              <span className="text-brand-textMuted">{p.won}/{p.quantity}</span>
                            </div>
                          </div>
                          <div className="h-2 bg-white/[0.08] rounded-full overflow-hidden flex">
                            <div
                              className="h-full bg-brand-success transition-all duration-500"
                              style={{ width: `${p.quantity > 0 ? (p.collected / p.quantity) * 100 : 0}%` }}
                            />
                            <div
                              className="h-full bg-brand-warning transition-all duration-500"
                              style={{ width: `${p.quantity > 0 ? (p.uncollected / p.quantity) * 100 : 0}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </RequireAuth>
  );
}

const ACCENT_MAP = {
  primary: {
    border: 'border-t-2 border-t-brand-primary/80',
    icon: 'text-brand-primary',
    value: 'text-brand-text',
  },
  success: {
    border: 'border-t-2 border-t-brand-success/70',
    icon: 'text-brand-success',
    value: 'text-brand-success',
  },
  warning: {
    border: 'border-t-2 border-t-brand-warning/70',
    icon: 'text-brand-warning',
    value: 'text-brand-text',
  },
  neutral: {
    border: 'border-t-2 border-t-white/20',
    icon: 'text-brand-primarySoft',
    value: 'text-brand-text',
  },
};

function KpiCard({
  title,
  value,
  subtitle,
  icon,
  accent = 'primary',
  progress,
}: {
  title: string;
  value: number;
  subtitle?: string;
  icon: React.ReactNode;
  accent?: keyof typeof ACCENT_MAP;
  progress?: number;
}) {
  const style = ACCENT_MAP[accent];
  return (
    <Card className={`p-4 sm:p-5 ${style.border}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs uppercase tracking-wider text-brand-textMuted">{title}</span>
        <span className={`${style.icon} shrink-0`}>{icon}</span>
      </div>
      <div className={`mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums ${style.value}`}>
        {value}
      </div>
      {typeof progress === 'number' ? (
        <div className="mt-2.5 space-y-1">
          <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-brand-primary to-brand-success transition-all duration-700"
              style={{ width: `${progress}%` }}
            />
          </div>
          {subtitle && <div className="text-xs text-brand-textDim">{subtitle}</div>}
        </div>
      ) : (
        subtitle && <div className="mt-1 text-xs text-brand-textDim">{subtitle}</div>
      )}
    </Card>
  );
}
