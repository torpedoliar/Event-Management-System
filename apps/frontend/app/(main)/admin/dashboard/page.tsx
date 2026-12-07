"use client";
import RequireAuth from '@/components/RequireAuth';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useMemo, useCallback } from 'react';
import { apiFetch, apiBase, parseErrorMessage, toApiUrl } from '@/lib/api';
import { useGuestStats, useActiveEvent, useInvalidateQueries } from '@/lib/hooks/use-guests';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import Label from '@/components/ui/Label';
import Modal from '@/components/ui/Modal';
import Alert from '@/components/ui/Alert';
import StatusBadge from '@/components/ui/StatusBadge';
import CheckinAnalyticsPanel, {
  type CheckinAnalyticsData,
} from '@/components/checkin/CheckinAnalyticsPanel';
import {
  TrendingUp,
  BarChart3,
  Users,
  Dices,
  ExternalLink,
  UserPlus,
  Save,
  CheckCircle,
  XCircle,
  Activity,
  Trophy,
  UserCheck,
  Clock,
  MapPin,
  Package,
  CalendarDays,
  ArrowUpRight,
} from 'lucide-react';
import { useSSE } from '@/lib/sse-context';

interface RecentCheckinItem {
  id: string;
  queueNumber: number;
  guestId: string;
  name: string;
  photoUrl?: string | null;
  tableLocation?: string | null;
  company?: string | null;
  checkedInAt?: string | null;
}

const formatShortTime = (iso?: string | null) => {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
};

export default function DashboardPage() {
  const router = useRouter();
  const { data: stats, error: statsError, isLoading: statsLoading } = useGuestStats();
  const { data: event } = useActiveEvent();
  const { invalidateStats, invalidateAll } = useInvalidateQueries();

  const [analytics, setAnalytics] = useState<CheckinAnalyticsData | null>(null);
  const [recentCheckins, setRecentCheckins] = useState<RecentCheckinItem[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [guestId, setGuestId] = useState('');
  const [name, setName] = useState('');
  const [tableLocation, setTableLocation] = useState('');
  const [company, setCompany] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const [adminGuestId, setAdminGuestId] = useState('');
  const [busyAdminCheck, setBusyAdminCheck] = useState(false);
  const [busyAdminUncheck, setBusyAdminUncheck] = useState(false);

  const [showUncheckModal, setShowUncheckModal] = useState(false);
  const [uncheckGuestInfo, setUncheckGuestInfo] = useState<{ id: string; name: string } | null>(null);
  const [uncheckPassword, setUncheckPassword] = useState('');
  const [uncheckReason, setUncheckReason] = useState('');
  const [uncheckError, setUncheckError] = useState<string | null>(null);

  const { addEventListener, removeEventListener, connected } = useSSE();

  const loadLiveExtras = useCallback(async () => {
    try {
      const [analyticsResp, historyResp] = await Promise.all([
        apiFetch<CheckinAnalyticsData>('/guests/stats/checkins').catch(() => null),
        fetch(`${apiBase()}/public/guests/history?limit=6`)
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => []),
      ]);
      if (analyticsResp) setAnalytics(analyticsResp);
      if (Array.isArray(historyResp)) setRecentCheckins(historyResp);
    } catch {
      // ignore transient errors for supplemental widgets
    }
  }, []);

  useEffect(() => {
    loadLiveExtras();
  }, [loadLiveExtras]);

  useEffect(() => {
    if (statsError) setError((statsError as Error).message);
  }, [statsError]);

  useEffect(() => {
    const onChange = () => {
      invalidateStats();
      loadLiveExtras();
    };
    const onEventChange = () => {
      invalidateAll();
      loadLiveExtras();
    };
    addEventListener('checkin', onChange);
    addEventListener('uncheckin', onChange);
    addEventListener('guest-update', onChange);
    addEventListener('event_change', onEventChange);
    addEventListener('config', onEventChange);
    addEventListener('sync_complete', onChange);
    return () => {
      removeEventListener('checkin', onChange);
      removeEventListener('uncheckin', onChange);
      removeEventListener('guest-update', onChange);
      removeEventListener('event_change', onEventChange);
      removeEventListener('config', onEventChange);
      removeEventListener('sync_complete', onChange);
    };
  }, [addEventListener, removeEventListener, invalidateStats, invalidateAll, loadLiveExtras]);

  const checkinPercent = useMemo(
    () => (stats ? (stats.total > 0 ? Math.round((stats.checkedIn / stats.total) * 100) : 0) : 0),
    [stats],
  );

  const addGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('guestId', guestId);
      fd.append('name', name);
      fd.append('tableLocation', tableLocation);
      if (company) fd.append('company', company);
      if (photo) fd.append('photo', photo);
      const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
      const res = await fetch(`${apiBase()}/guests`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: fd,
      });
      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(parseErrorMessage(errorText));
      }
      setGuestId('');
      setName('');
      setTableLocation('');
      setCompany('');
      setPhoto(null);
      setMessage('Tamu berhasil ditambahkan.');
      invalidateStats();
      loadLiveExtras();
    } catch (e: any) {
      setError(e.message || 'Gagal menambahkan tamu');
    } finally {
      setSaving(false);
    }
  };

  const manualCheckin = async () => {
    setError(null); setMessage(null); setBusyAdminCheck(true);
    try {
      const r = await fetch(`${apiBase()}/public/guests/search?guestId=${encodeURIComponent(adminGuestId)}`);
      if (!r.ok) {
        const errorText = await r.text();
        throw new Error(parseErrorMessage(errorText));
      }
      const arr = await r.json();
      const g = arr && arr[0];
      if (!g) throw new Error('Tamu tidak ditemukan');
      await apiFetch(`/guests/${g.id}/checkin`, { method: 'POST' });
      setMessage(`Check-in berhasil untuk ${g.name}`);
      setAdminGuestId('');
      invalidateStats();
      loadLiveExtras();
    } catch (e: any) { setError(e.message || 'Gagal check-in'); }
    finally { setBusyAdminCheck(false); }
  };

  const openUncheck = async () => {
    setError(null); setMessage(null); setBusyAdminUncheck(true);
    try {
      const r = await fetch(`${apiBase()}/public/guests/search?guestId=${encodeURIComponent(adminGuestId)}`);
      if (!r.ok) {
        const errorText = await r.text();
        throw new Error(parseErrorMessage(errorText));
      }
      const arr = await r.json();
      const g = arr && arr[0];
      if (!g) throw new Error('Tamu tidak ditemukan');
      setUncheckGuestInfo({ id: g.id, name: g.name });
      setShowUncheckModal(true);
    } catch (e: any) { setError(e.message || 'Gagal mencari'); }
    finally { setBusyAdminUncheck(false); }
  };

  const confirmUncheck = async () => {
    if (!uncheckGuestInfo) return;
    setUncheckError(null); setBusyAdminUncheck(true);
    try {
      await apiFetch(`/guests/${uncheckGuestInfo.id}/uncheckin`, {
        method: 'POST',
        body: JSON.stringify({ password: uncheckPassword, reason: uncheckReason }),
      });
      setMessage(`Check-in dibatalkan untuk ${uncheckGuestInfo.name}`);
      setShowUncheckModal(false);
      setUncheckPassword('');
      setUncheckReason('');
      setUncheckGuestInfo(null);
      setAdminGuestId('');
      invalidateStats();
      loadLiveExtras();
    } catch (e: any) {
      setUncheckError(e?.message || 'Gagal membatalkan check-in');
    } finally { setBusyAdminUncheck(false); }
  };

  return (
    <RequireAuth>
      <main className="min-h-[100dvh] py-6 md:py-8">
        <div className="container-padded space-y-6">
          {/* Header */}
          <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="admin-title">Dashboard Operasional</h1>
                {event?.name && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-primary/30 bg-brand-primary/10 px-3 py-1 text-xs font-medium text-brand-primary">
                    <CalendarDays size={13} />
                    <span className="truncate max-w-[240px]">{event.name}</span>
                  </span>
                )}
              </div>
              <p className="text-body-sm text-brand-textMuted mt-1">
                Pantau kehadiran realtime, arus kedatangan tamu, dan tindakan cepat operasional.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusBadge status={connected ? 'success' : 'danger'} pulse={connected}>
                {connected ? 'Live SSE aktif' : 'Terputus dari server'}
              </StatusBadge>
              <Link href="/admin/checkins">
                <Button variant="outline" size="sm">
                  <UserCheck size={15} />
                  Riwayat Check-in
                </Button>
              </Link>
              <Link href="/checkin">
                <Button size="sm">
                  <ExternalLink size={15} />
                  Buka Kiosk
                </Button>
              </Link>
            </div>
          </header>

          {/* Alerts */}
          {(message || error) && (
            <div className="space-y-3">
              {message && <Alert variant="success"><CheckCircle size={18} className="shrink-0 mt-0.5" />{message}</Alert>}
              {error && <Alert variant="error"><XCircle size={18} className="shrink-0 mt-0.5" />{error}</Alert>}
            </div>
          )}

          {/* KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <Card className="p-4 sm:p-5 border-t-2 border-t-brand-success/70">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs uppercase tracking-wider text-brand-textMuted">Sudah Hadir</span>
                <UserCheck size={16} className="text-brand-success shrink-0" />
              </div>
              <div className="mt-2 flex items-baseline gap-2 flex-wrap">
                <span className="text-3xl sm:text-4xl font-bold text-brand-success font-mono tabular-nums">
                  {statsLoading ? '—' : stats?.checkedIn ?? 0}
                </span>
                <span className="text-xs sm:text-sm text-brand-textMuted font-mono tabular-nums">
                  / {statsLoading ? '—' : stats?.total ?? 0} tamu
                </span>
              </div>
              <div className="mt-1 text-xs text-brand-textDim">Tercatat check-in aktif</div>
            </Card>

            <Card className="p-4 sm:p-5 border-t-2 border-t-brand-warning/60">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs uppercase tracking-wider text-brand-textMuted">Belum Hadir</span>
                <Users size={16} className="text-brand-warning shrink-0" />
              </div>
              <div className="mt-2 text-3xl sm:text-4xl font-bold text-brand-text font-mono tabular-nums">
                {statsLoading ? '—' : stats?.notCheckedIn ?? 0}
              </div>
              <div className="mt-1 text-xs text-brand-textDim">Menunggu kedatangan</div>
            </Card>

            <Card className="p-4 sm:p-5 border-t-2 border-t-brand-primary/80">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs uppercase tracking-wider text-brand-textMuted">Tingkat Kehadiran</span>
                <TrendingUp size={16} className="text-brand-primary shrink-0" />
              </div>
              <div className="mt-2 text-3xl sm:text-4xl font-bold text-brand-primary font-mono tabular-nums">
                {statsLoading ? '—' : `${checkinPercent}%`}
              </div>
              <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-brand-primary to-brand-success transition-all duration-700"
                  style={{ width: `${checkinPercent}%` }}
                />
              </div>
            </Card>

            <Card className="p-4 sm:p-5 border-t-2 border-t-white/20">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs uppercase tracking-wider text-brand-textMuted">Check-in Terakhir</span>
                <Clock size={16} className="text-brand-primarySoft shrink-0" />
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-bold text-brand-text font-mono tabular-nums">
                {formatShortTime(analytics?.latestCheckinAt)}
              </div>
              <div className="mt-1 text-xs text-brand-textDim font-mono">
                {analytics?.firstCheckinAt
                  ? `Pertama: ${formatShortTime(analytics.firstCheckinAt)}`
                  : 'Belum ada aktivitas'}
              </div>
            </Card>
          </section>

          {/* Realtime Analytics Charts */}
          <CheckinAnalyticsPanel
            analytics={analytics}
            stats={stats ?? null}
            activeTableFilter=""
            onSelectTable={(tbl) => {
              if (tbl) router.push(`/admin/checkins?table=${encodeURIComponent(tbl)}`);
            }}
          />

          {/* Main content */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left column: Quick Links + Recent Check-ins Live Feed */}
            <div className="lg:col-span-2 space-y-6">
              <Card variant="elevated">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-heading-2 text-brand-text">Akses Cepat</h2>
                  <span className="text-xs text-brand-textDim">Navigasi operasional</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
                  <QuickLink href="/admin/checkins" icon={<UserCheck size={18} />}>Riwayat</QuickLink>
                  <QuickLink href="/admin/guests" icon={<Users size={18} />}>Tamu</QuickLink>
                  <QuickLink href="/admin/statistics" icon={<BarChart3 size={18} />}>Statistik</QuickLink>
                  <QuickLink href="/souvenir" icon={<Package size={18} />}>Souvenir</QuickLink>
                  <QuickLink href="/luckydraw" icon={<Dices size={18} />}>Lucky Draw</QuickLink>
                  <QuickLink href="/checkin" external icon={<ExternalLink size={18} />}>Kiosk</QuickLink>
                  {event?.enableTournament && (
                    <QuickLink href="/admin/tournaments" icon={<Trophy size={18} />}>Tournament</QuickLink>
                  )}
                </div>
              </Card>

              {/* Recent Check-ins Feed */}
              <Card>
                <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-brand-border/70">
                  <div className="flex items-center gap-2">
                    <Clock size={18} className="text-brand-primary shrink-0" />
                    <div>
                      <h2 className="text-base font-semibold text-brand-text">Check-in Terbaru</h2>
                      <p className="text-xs text-brand-textMuted">Diperbarui otomatis saat tamu masuk</p>
                    </div>
                  </div>
                  <Link
                    href="/admin/checkins"
                    className="inline-flex items-center gap-1 rounded-lg border border-brand-primary/30 bg-brand-primary/10 px-2.5 py-1 text-xs font-medium text-brand-primary hover:bg-brand-primary/20 transition-colors shrink-0"
                  >
                    <span>Lihat Semua</span>
                    <ArrowUpRight size={13} />
                  </Link>
                </div>

                {recentCheckins.length === 0 ? (
                  <div className="py-8 text-center text-sm text-brand-textMuted">
                    Belum ada tamu yang check-in pada event ini.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {recentCheckins.map((item) => (
                      <Link
                        key={item.id}
                        href={`/admin/guests/${item.id}`}
                        className="flex items-center gap-3 rounded-xl border border-brand-border/80 bg-white/[0.02] hover:bg-white/[0.05] p-3 transition-colors min-w-0"
                      >
                        <div className="h-10 w-10 rounded-full bg-brand-surface border border-brand-border overflow-hidden flex items-center justify-center shrink-0">
                          {item.photoUrl ? (
                            <img src={toApiUrl(item.photoUrl)} alt={item.name} className="h-full w-full object-cover" />
                          ) : (
                            <Users size={16} className="text-brand-textDim" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-sm font-medium text-brand-text truncate">{item.name}</div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-brand-textMuted">
                            <span className="font-mono text-brand-primary/80">{item.guestId}</span>
                            <span className="inline-flex items-center gap-1 rounded bg-white/[0.06] px-1.5 py-0.5 text-[11px] text-brand-text">
                              <MapPin size={10} className="text-brand-primary shrink-0" />
                              <span>{item.tableLocation || '—'}</span>
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono font-semibold text-brand-success">#{item.queueNumber}</div>
                          <div className="text-[11px] font-mono text-brand-textDim">
                            {item.checkedInAt
                              ? new Date(item.checkedInAt).toLocaleTimeString('id-ID', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  hour12: false,
                                })
                              : '—'}
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </Card>
            </div>

            {/* Right column */}
            <aside className="space-y-6">
              <Card>
                <h2 className="text-heading-2 text-brand-text mb-5 flex items-center gap-2">
                  <UserPlus size={18} className="text-brand-primary" />
                  Tambah Tamu
                </h2>
                <form onSubmit={addGuest} className="space-y-4">
                  <div>
                    <Label htmlFor="quick-guest-id">ID Tamu</Label>
                    <Input id="quick-guest-id" value={guestId} onChange={(e) => setGuestId(e.target.value)} required />
                  </div>
                  <div>
                    <Label htmlFor="quick-name">Nama Lengkap</Label>
                    <Input id="quick-name" value={name} onChange={(e) => setName(e.target.value)} required />
                  </div>
                  <div>
                    <Label htmlFor="quick-table">Meja / Ruangan</Label>
                    <Input id="quick-table" value={tableLocation} onChange={(e) => setTableLocation(e.target.value)} required />
                  </div>
                  <div>
                    <Label htmlFor="quick-company">Perusahaan</Label>
                    <Input id="quick-company" value={company} onChange={(e) => setCompany(e.target.value)} />
                  </div>
                  <Button type="submit" className="w-full" loading={saving}>
                    {!saving && <Save size={18} />}
                    {saving ? 'Menyimpan...' : 'Tambah Tamu'}
                  </Button>
                </form>
              </Card>

              <Card>
                <h2 className="text-heading-2 text-brand-text mb-5 flex items-center gap-2">
                  <Activity size={18} className="text-brand-danger" />
                  Tindakan Admin
                </h2>
                <div className="space-y-5">
                  <div>
                    <Label className="mb-2 block">Check-in Manual</Label>
                    <div className="flex gap-2">
                      <Input value={adminGuestId} onChange={(e) => setAdminGuestId(e.target.value)} placeholder="ID Tamu" />
                      <Button onClick={manualCheckin} disabled={busyAdminCheck || !adminGuestId} loading={busyAdminCheck}>
                        <CheckCircle size={16} />
                      </Button>
                    </div>
                  </div>
                  <div>
                    <Label className="mb-2 block">Batalkan Check-in</Label>
                    <div className="flex gap-2">
                      <Input value={adminGuestId} onChange={(e) => setAdminGuestId(e.target.value)} placeholder="ID Tamu" />
                      <Button variant="danger" onClick={openUncheck} disabled={busyAdminUncheck || !adminGuestId} loading={busyAdminUncheck}>
                        <XCircle size={16} />
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            </aside>
          </section>
        </div>
      </main>

      {/* Uncheck Modal */}
      <Modal
        open={showUncheckModal && !!uncheckGuestInfo}
        onClose={() => { setShowUncheckModal(false); setUncheckPassword(''); setUncheckReason(''); setUncheckError(null); }}
        title="Batalkan Check-in"
        description="Membatalkan check-in akan mencabut hak undian tamu."
      >
        <div className="space-y-4">
          <p className="text-body-sm text-brand-textMuted">
            Tamu: <strong className="text-brand-text">{uncheckGuestInfo?.name}</strong>
          </p>
          {uncheckError && (
            <Alert variant="error">{uncheckError}</Alert>
          )}
          <div>
            <Label>Password Admin</Label>
            <Input type="password" value={uncheckPassword} onChange={(e) => { setUncheckPassword(e.target.value); setUncheckError(null); }} />
          </div>
          <div>
            <Label>Alasan (min. 5 karakter)</Label>
            <Input value={uncheckReason} onChange={(e) => setUncheckReason(e.target.value)} />
          </div>
          <div className="flex gap-3 pt-2">
            <Button variant="outline" className="flex-1" onClick={() => { setShowUncheckModal(false); setUncheckPassword(''); setUncheckReason(''); setUncheckError(null); }}>
              Batal
            </Button>
            <Button variant="danger" className="flex-1" onClick={confirmUncheck} disabled={!uncheckPassword || uncheckReason.length < 5 || busyAdminUncheck} loading={busyAdminUncheck}>
              <XCircle size={16} />
              Konfirmasi
            </Button>
          </div>
        </div>
      </Modal>
    </RequireAuth>
  );
}

function QuickLink({ href, children, icon, external }: { href: string; children: React.ReactNode; icon: React.ReactNode; external?: boolean }) {
  const base = 'flex flex-col gap-2.5 p-3.5 surface-interactive rounded-xl text-brand-text transition-all duration-fast';
  const content = (
    <>
      <div className="text-brand-primary">{icon}</div>
      <span className="text-xs sm:text-sm font-medium">{children}</span>
    </>
  );
  if (external) {
    return <a href={href} target="_blank" rel="noreferrer" className={base}>{content}</a>;
  }
  return <Link href={href} className={base}>{content}</Link>;
}
