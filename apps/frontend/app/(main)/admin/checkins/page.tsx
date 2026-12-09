'use client';

import RequireAuth from '@/components/RequireAuth';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { apiFetch, toApiUrl } from '@/lib/api';
import { useSSE } from '@/lib/sse-context';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import Alert from '@/components/ui/Alert';
import CheckinAnalyticsPanel, {
  type CheckinAnalyticsData,
} from '@/components/checkin/CheckinAnalyticsPanel';
import ReportExportButtons from '@/components/ReportExportButtons';
import {
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Gift,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Radio,
  RefreshCw,
  Search,
  TrendingUp,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

type GuestCategory = 'REGULAR' | 'VIP' | 'VVIP' | 'MEDIA' | 'SPONSOR' | 'SPEAKER' | 'ORGANIZER';

const CATEGORY_CONFIG: Record<GuestCategory, { label: string; badgeCls: string }> = {
  REGULAR: { label: 'Regular', badgeCls: 'bg-brand-textMuted/10 text-brand-textMuted border-brand-textMuted/20' },
  VIP: { label: 'VIP', badgeCls: 'bg-brand-warning/20 text-brand-warning border-brand-warning/30' },
  VVIP: { label: 'VVIP', badgeCls: 'bg-brand-primary/20 text-brand-primary border-brand-primary/30' },
  MEDIA: { label: 'Media', badgeCls: 'bg-brand-primary/20 text-brand-primarySoft border-brand-primary/30' },
  SPONSOR: { label: 'Sponsor', badgeCls: 'bg-brand-success/20 text-brand-success border-brand-success/30' },
  SPEAKER: { label: 'Speaker', badgeCls: 'bg-brand-danger/20 text-brand-danger border-brand-danger/30' },
  ORGANIZER: { label: 'Organizer', badgeCls: 'bg-brand-info/20 text-brand-info border-brand-info/30' },
};

interface GuestCheckin {
  id: string;
  checkinAt: string;
  checkinByName?: string | null;
  counterName?: string | null;
  isOffline?: boolean;
}

interface CheckedInGuest {
  id: string;
  queueNumber: number;
  guestId: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  photoUrl?: string | null;
  tableLocation: string;
  company?: string | null;
  division?: string | null;
  department?: string | null;
  notes?: string | null;
  category: GuestCategory;
  checkedIn: boolean;
  checkedInAt?: string | null;
  checkedInByName?: string | null;
  checkinCount?: number;
  checkins?: GuestCheckin[];
  prizeWins?: Array<{ prize: { name: string }; collection?: { collectedAt: string } | null }>;
  souvenirTakes?: Array<{ souvenir: { name: string } }>;
}

interface StatsResponse {
  total: number;
  checkedIn: number;
  notCheckedIn: number;
}

const formatDateTime = (iso?: string | null) => {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
};

const formatShortTime = (iso?: string | null) => {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
};

export default function AdminCheckinHistoryPage() {
  const [q, setQ] = useState('');
  const [tableFilter, setTableFilter] = useState(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('table') || '';
  });
  const [statusFilter, setStatusFilter] = useState<'true' | 'false' | 'all'>('true');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [sortOption, setSortOption] = useState<'checkedInAt:desc' | 'checkedInAt:asc' | 'queueNumber:asc'>('checkedInAt:desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [guests, setGuests] = useState<CheckedInGuest[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [analytics, setAnalytics] = useState<CheckinAnalyticsData | null>(null);
  const [showCharts, setShowCharts] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { addEventListener, removeEventListener, connected } = useSSE();

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [sortBy, sortOrder] = sortOption.split(':');
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sortBy,
        sortOrder,
      });
      if (statusFilter !== 'all') params.set('checkedIn', statusFilter);
      if (categoryFilter) params.set('category', categoryFilter);
      if (q.trim()) params.set('q', q.trim());
      if (tableFilter.trim()) params.set('table', tableFilter.trim());

      const [guestResp, statsResp, analyticsResp] = await Promise.all([
        apiFetch<{ data: CheckedInGuest[]; total: number }>(`/guests?${params.toString()}`),
        apiFetch<StatsResponse>('/guests/stats').catch(() => null),
        apiFetch<CheckinAnalyticsData>('/guests/stats/checkins').catch(() => null),
      ]);
      setGuests(guestResp.data || []);
      setTotal(guestResp.total || 0);
      if (statsResp) setStats(statsResp);
      if (analyticsResp) setAnalytics(analyticsResp);
      setLastUpdated(new Date().toISOString());
    } catch (e: any) {
      setError(e?.message || 'Gagal memuat riwayat check-in');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [page, pageSize, q, tableFilter, statusFilter, categoryFilter, sortOption]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onChange = () => {
      load(true);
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
      'event_change',
      'sync_complete',
    ];
    events.forEach((ev) => addEventListener(ev, onChange));
    return () => {
      events.forEach((ev) => removeEventListener(ev, onChange));
    };
  }, [addEventListener, removeEventListener, load]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const attendancePct = stats && stats.total > 0 ? Math.round((stats.checkedIn / stats.total) * 100) : 0;
  const hasActiveFilter = Boolean(
    q.trim() || tableFilter.trim() || categoryFilter || statusFilter !== 'true',
  );
  const statusLabel =
    statusFilter === 'true'
      ? 'Sudah Check-in'
      : statusFilter === 'false'
        ? 'Belum Check-in'
        : 'Semua Tamu';

  return (
    <RequireAuth>
      <div className="min-h-screen w-full p-4 sm:p-6 lg:px-8 mx-auto max-w-[1800px] space-y-5 sm:space-y-6">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="admin-title flex items-center gap-2.5">
                <UserCheck className="text-brand-primary shrink-0" size={24} />
                <span>Riwayat Check-in Lengkap</span>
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
              {lastUpdated && (
                <span className="text-xs font-mono text-brand-textDim">
                  Update {formatShortTime(lastUpdated)}
                </span>
              )}
            </div>
            <p className="text-sm text-brand-textMuted mt-1">
              Pantau arus kedatangan realtime, distribusi meja, dan data lengkap tamu yang sudah check-in.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowCharts((prev) => !prev)}
            >
              <BarChart3 size={15} />
              {showCharts ? 'Sembunyikan Grafik' : 'Tampilkan Grafik'}
            </Button>
            <ReportExportButtons onError={(msg) => setError(msg)} />
            <Button variant="secondary" size="sm" onClick={() => load()} disabled={loading}>
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              Refresh
            </Button>
            <Link href="/checkin">
              <Button variant="outline" size="sm">
                Buka Kiosk Check-in
              </Button>
            </Link>
            <Link href="/admin/guests">
              <Button size="sm">Kelola Tamu</Button>
            </Link>
          </div>
        </div>

        {/* Summary Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <Card className="p-4 border-t-2 border-t-brand-success/60">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs uppercase tracking-wider text-brand-textMuted">Sudah Check-in</span>
              <UserCheck size={16} className="text-brand-success shrink-0" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-bold text-brand-success font-mono">
                {stats?.checkedIn ?? total}
              </span>
              {stats && (
                <span className="text-xs text-brand-textMuted font-mono">/ {stats.total} tamu</span>
              )}
            </div>
            <div className="mt-1 text-xs text-brand-textDim">
              {stats ? `${stats.notCheckedIn} tamu belum hadir` : 'Memuat statistik...'}
            </div>
          </Card>

          <Card className="p-4 border-t-2 border-t-brand-primary/70">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs uppercase tracking-wider text-brand-textMuted">Tingkat Kehadiran</span>
              <TrendingUp size={16} className="text-brand-primary shrink-0" />
            </div>
            <div className="mt-2 text-2xl sm:text-3xl font-bold text-brand-primary font-mono">
              {stats ? `${attendancePct}%` : '—'}
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-brand-primary to-brand-success transition-all duration-500"
                style={{ width: `${attendancePct}%` }}
              />
            </div>
          </Card>

          <Card className="p-4 border-t-2 border-t-white/20">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs uppercase tracking-wider text-brand-textMuted">Check-in Terakhir</span>
              <Clock size={16} className="text-brand-primarySoft shrink-0" />
            </div>
            <div className="mt-2 text-2xl sm:text-3xl font-bold text-brand-text font-mono">
              {formatShortTime(analytics?.latestCheckinAt)}
            </div>
            <div className="mt-1 text-xs text-brand-textDim font-mono">
              {analytics?.firstCheckinAt
                ? `Pertama: ${formatShortTime(analytics.firstCheckinAt)}`
                : 'Belum ada check-in'}
            </div>
          </Card>

          <Card className="p-4 border-t-2 border-t-white/20">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs uppercase tracking-wider text-brand-textMuted">Hasil Filter</span>
              <Users size={16} className="text-brand-textMuted shrink-0" />
            </div>
            <div className="mt-2 text-2xl sm:text-3xl font-bold text-brand-text font-mono">{total}</div>
            <div className="mt-1 flex items-center justify-between gap-2 text-xs text-brand-textDim">
              <span className="truncate">
                {[
                  statusLabel,
                  categoryFilter ? CATEGORY_CONFIG[categoryFilter as GuestCategory]?.label || categoryFilter : '',
                  tableFilter.trim() ? `Meja: ${tableFilter.trim()}` : '',
                  q.trim() ? `"${q.trim()}"` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setQ('');
                    setTableFilter('');
                    setStatusFilter('true');
                    setCategoryFilter('');
                    setPage(1);
                  }}
                  className="inline-flex items-center gap-0.5 text-brand-primary hover:underline shrink-0"
                >
                  <X size={11} />
                  Reset
                </button>
              )}
            </div>
          </Card>
        </div>

        {/* Analytics Charts */}
        {showCharts && (
          <CheckinAnalyticsPanel
            analytics={analytics}
            stats={stats}
            activeTableFilter={tableFilter}
            onSelectTable={(tbl) => {
              setTableFilter(tbl);
              setPage(1);
            }}
          />
        )}

        {/* Search & Filters */}
        <Card className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[1fr_170px_170px_170px_190px_120px_auto] gap-3 items-center">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-textMuted pointer-events-none" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setPage(1);
                    load();
                  }
                }}
                placeholder="Cari nama, ID tamu, perusahaan, divisi, departemen..."
                className="pl-9"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'true' | 'false' | 'all');
                setPage(1);
              }}
              aria-label="Filter status check-in"
              className="control h-10 rounded-lg px-3 text-sm bg-brand-surface border border-brand-border text-brand-text"
            >
              <option value="true">Sudah Check-in</option>
              <option value="false">Belum Check-in</option>
              <option value="all">Semua Tamu</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter kategori tamu"
              className="control h-10 rounded-lg px-3 text-sm bg-brand-surface border border-brand-border text-brand-text"
            >
              <option value="">Semua Kategori</option>
              {(Object.keys(CATEGORY_CONFIG) as GuestCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_CONFIG[cat].label}
                </option>
              ))}
            </select>

            <Input
              value={tableFilter}
              onChange={(e) => setTableFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setPage(1);
                  load();
                }
              }}
              placeholder="Filter lokasi meja..."
            />

            <select
              value={sortOption}
              onChange={(e) => {
                setSortOption(e.target.value as any);
                setPage(1);
              }}
              aria-label="Urutkan riwayat check-in"
              className="control h-10 rounded-lg px-3 text-sm bg-brand-surface border border-brand-border text-brand-text"
            >
              <option value="checkedInAt:desc">Terbaru Check-in</option>
              <option value="checkedInAt:asc">Terlama Check-in</option>
              <option value="queueNumber:asc">Nomor Antrian</option>
            </select>

            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              aria-label="Jumlah per halaman"
              className="control h-10 rounded-lg px-3 text-sm bg-brand-surface border border-brand-border text-brand-text"
            >
              <option value={25}>25 / hal</option>
              <option value={50}>50 / hal</option>
              <option value={100}>100 / hal</option>
            </select>

            <Button
              onClick={() => {
                setPage(1);
                load();
              }}
              disabled={loading}
              className="w-full xl:w-auto"
            >
              Terapkan
            </Button>
          </div>
        </Card>

        {error && <Alert variant="error">{error}</Alert>}

        {/* Desktop Dynamic Table */}
        <div className="hidden md:block admin-panel relative">
          {loading && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-brand-bgElevated/50 backdrop-blur-sm">
              <Loader2 className="animate-spin text-brand-primary" size={28} />
            </div>
          )}
          <div className="overflow-x-auto max-h-[72vh] overflow-y-auto">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Antrian</th>
                  <th>Tamu</th>
                  <th>Kategori</th>
                  <th>Lokasi Meja</th>
                  <th>Perusahaan / Unit</th>
                  <th>Kontak</th>
                  <th>Waktu Check-in</th>
                  <th>Petugas / Counter</th>
                  <th>Hadiah &amp; Souvenir</th>
                  <th className="right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-border">
                {guests.map((g) => {
                  const cat = CATEGORY_CONFIG[g.category] || CATEGORY_CONFIG.REGULAR;
                  const checkins = g.checkins && g.checkins.length > 0 ? g.checkins : null;
                  return (
                    <tr key={g.id} className="hover:bg-brand-bgSubtle transition-colors">
                      <td className="mono dim whitespace-nowrap">#{g.queueNumber}</td>
                      <td>
                        <div className="flex items-center gap-3 min-w-[200px]">
                          <div className="h-10 w-10 rounded-full overflow-hidden bg-brand-surface border border-brand-border flex items-center justify-center shrink-0">
                            {g.photoUrl ? (
                              <img src={toApiUrl(g.photoUrl)} alt={g.name} className="h-full w-full object-cover" />
                            ) : (
                              <Users size={16} className="text-brand-textDim" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="strong leading-snug">{g.name}</div>
                            <div className="mono text-xs">{g.guestId}</div>
                            {g.notes && (
                              <div className="text-2xs text-brand-warning/90 mt-0.5 truncate max-w-[220px]" title={g.notes}>
                                {g.notes}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap">
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium border ${cat.badgeCls}`}>
                          {cat.label}
                        </span>
                      </td>
                      <td className="whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-brand-primary/10 border border-brand-primary/25 px-2.5 py-1 text-xs font-semibold text-brand-text">
                          <MapPin size={13} className="text-brand-primary shrink-0" />
                          <span>{g.tableLocation || '—'}</span>
                        </span>
                      </td>
                      <td>
                        <div className="text-xs space-y-0.5 min-w-[140px]">
                          <div className="text-brand-text font-medium flex items-center gap-1">
                            <Building2 size={12} className="text-brand-textMuted shrink-0" />
                            <span>{g.company || '—'}</span>
                          </div>
                          {(g.division || g.department) && (
                            <div className="text-brand-textMuted">
                              {[g.division, g.department].filter(Boolean).join(' • ')}
                            </div>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="text-xs space-y-0.5 text-brand-textMuted">
                          {g.email && (
                            <div className="flex items-center gap-1">
                              <Mail size={12} className="text-brand-primary shrink-0" />
                              <span>{g.email}</span>
                            </div>
                          )}
                          {g.phone && (
                            <div className="flex items-center gap-1 font-mono">
                              <Phone size={12} className="text-brand-primary shrink-0" />
                              <span>{g.phone}</span>
                            </div>
                          )}
                          {!g.email && !g.phone && <span>—</span>}
                        </div>
                      </td>
                      <td className="whitespace-nowrap">
                        <div className="text-xs font-mono text-brand-success flex items-center gap-1.5">
                          <CheckCircle2 size={13} className="shrink-0" />
                          <span>{formatDateTime(g.checkedInAt)}</span>
                        </div>
                        {(g.checkinCount ?? 1) > 1 && (
                          <div className="text-2xs text-brand-textMuted mt-0.5">
                            Total {g.checkinCount}× check-in
                          </div>
                        )}
                      </td>
                      <td>
                        {checkins ? (
                          <div className="space-y-1 text-xs min-w-[160px]">
                            {checkins.map((c, i) => (
                              <div key={c.id || i} className="flex items-center justify-between gap-2 rounded bg-white/[0.03] px-2 py-0.5">
                                <span className="text-brand-text truncate">
                                  {c.checkinByName || 'Admin'}
                                  {c.counterName && <span className="text-brand-textMuted"> · {c.counterName}</span>}
                                </span>
                                <span className="font-mono text-2xs text-brand-textDim shrink-0">
                                  {new Date(c.checkinAt).toLocaleTimeString('id-ID', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    hour12: false,
                                  })}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-brand-textMuted">{g.checkedInByName || '—'}</span>
                        )}
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          {g.prizeWins?.map((pw, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs bg-brand-warning/15 text-brand-warning border border-brand-warning/25"
                            >
                              <Trophy size={11} />
                              {pw.prize.name}
                            </span>
                          ))}
                          {g.souvenirTakes?.map((st, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs bg-brand-primary/15 text-brand-primary border border-brand-primary/25"
                            >
                              <Gift size={11} />
                              {st.souvenir.name}
                            </span>
                          ))}
                          {!g.prizeWins?.length && !g.souvenirTakes?.length && (
                            <span className="text-xs text-brand-textDim">—</span>
                          )}
                        </div>
                      </td>
                      <td className="right whitespace-nowrap">
                        <Link
                          href={`/admin/guests/${g.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-brand-border px-2.5 py-1 text-xs text-brand-text hover:bg-white/[0.06] transition-colors"
                        >
                          <span>Detail</span>
                          <ExternalLink size={12} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
                {!loading && guests.length === 0 && (
                  <tr>
                    <td colSpan={10} className="text-center py-10 text-brand-textMuted">
                      Belum ada tamu yang cocok dengan filter check-in.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Mobile Card View */}
        <div className="md:hidden space-y-3">
          {loading && !guests.length ? (
            <Card className="p-8 flex justify-center">
              <Loader2 className="animate-spin text-brand-primary" size={24} />
            </Card>
          ) : guests.length === 0 ? (
            <Card className="p-8 text-center text-sm text-brand-textMuted">
              Belum ada tamu yang cocok dengan filter check-in.
            </Card>
          ) : (
            guests.map((g) => {
              const cat = CATEGORY_CONFIG[g.category] || CATEGORY_CONFIG.REGULAR;
              return (
                <Card key={g.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-11 w-11 rounded-full overflow-hidden bg-brand-surface border border-brand-border flex items-center justify-center shrink-0">
                        {g.photoUrl ? (
                          <img src={toApiUrl(g.photoUrl)} alt={g.name} className="h-full w-full object-cover" />
                        ) : (
                          <Users size={18} className="text-brand-textDim" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-brand-text break-words">{g.name}</div>
                        <div className="text-xs font-mono text-brand-primary">
                          #{g.queueNumber} · {g.guestId}
                        </div>
                      </div>
                    </div>
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-2xs font-medium border shrink-0 ${cat.badgeCls}`}>
                      {cat.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-brand-primary/10 border border-brand-primary/20 px-2.5 py-2">
                      <div className="text-2xs uppercase text-brand-textMuted">Lokasi Meja</div>
                      <div className="font-semibold text-brand-text flex items-center gap-1 mt-0.5">
                        <MapPin size={12} className="text-brand-primary shrink-0" />
                        <span>{g.tableLocation || '—'}</span>
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-2">
                      <div className="text-2xs uppercase text-brand-textMuted">Waktu Check-in</div>
                      <div className="font-mono text-brand-success flex items-center gap-1 mt-0.5">
                        <Clock size={12} className="shrink-0" />
                        <span className="truncate">{formatDateTime(g.checkedInAt)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-xs text-brand-textMuted space-y-1">
                    {(g.company || g.division || g.department) && (
                      <div>
                        Unit: <span className="text-brand-text">{[g.company, g.division, g.department].filter(Boolean).join(' • ')}</span>
                      </div>
                    )}
                    {(g.email || g.phone) && (
                      <div>
                        Kontak: <span className="text-brand-text">{[g.email, g.phone].filter(Boolean).join(' • ')}</span>
                      </div>
                    )}
                    {(g.checkins?.length || g.checkedInByName) && (
                      <div>
                        Petugas:{' '}
                        <span className="text-brand-text">
                          {g.checkins && g.checkins.length > 0
                            ? g.checkins
                                .map((c) => `${c.checkinByName || 'Admin'}${c.counterName ? ` (${c.counterName})` : ''}`)
                                .join(', ')
                            : g.checkedInByName}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="pt-1 flex justify-end">
                    <Link
                      href={`/admin/guests/${g.id}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-brand-border px-3 py-1.5 text-xs text-brand-text"
                    >
                      <span>Lihat Detail Tamu</span>
                      <ExternalLink size={12} />
                    </Link>
                  </div>
                </Card>
              );
            })
          )}
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-brand-textMuted">
            Halaman <span className="font-mono text-brand-text">{page}</span> dari{' '}
            <span className="font-mono text-brand-text">{totalPages}</span> ({total} tamu sudah check-in)
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Sebelumnya
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              Berikutnya
            </Button>
          </div>
        </div>
      </div>
    </RequireAuth>
  );
}
