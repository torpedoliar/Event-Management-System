'use client';

import { useState, useEffect, useCallback } from 'react';
import RequireAuth from '@/components/RequireAuth';
import {
  Activity,
  Database,
  FileText,
  Server,
  Clock,
  HardDrive,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  AlertTriangle,
  Search,
  Trash2,
  Loader2,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { indexedDBService } from '@/lib/indexeddb';
import { SkeletonStats, SkeletonTable } from '@/components/ui/Skeleton';
import Alert from '@/components/ui/Alert';
import { ErrorBoundary } from '@/components/ErrorBoundary';

interface HealthStatus {
  status: 'healthy' | 'unhealthy' | 'degraded';
  timestamp: string;
  uptime: number;
  version: string;
  checks: {
    database: {
      status: string;
      responseTime: number;
      details?: any;
    };
    memory: {
      status: string;
      heapUsed: number;
      heapTotal: number;
      heapLimit?: number;
      rss: number;
      percentUsed: number;
    };
  };
}

interface LogFile {
  name: string;
  size: number;
  date: string;
}

interface LogEntry {
  timestamp: string;
  level: string;
  message: string;
  context?: string;
  metadata?: Record<string, any>;
}

interface AuditLog {
  id: string;
  action: string;
  metadata: any;
  adminUserId: string;
  createdAt: string;
}

interface LogStats {
  total: number;
  byLevel: Record<string, number>;
  byDate: Record<string, number>;
}

interface AuditStats {
  total: number;
  byAction: Record<string, number>;
  byDate: Record<string, number>;
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);

  const parts = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0) parts.push(`${mins}m`);
  return parts.join(' ') || '< 1m';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1048576).toFixed(1) + ' MB';
}

function formatAuditDetails(meta: any): string {
  if (!meta || typeof meta !== 'object') return '—';
  const parts: string[] = [];
  if (meta.targetName) parts.push(`Target: ${meta.targetName}`);
  if (meta.guestName) parts.push(`Tamu: ${meta.guestName}`);
  if (meta.guestId) parts.push(`ID: ${meta.guestId}`);
  if (meta.username) parts.push(`User: ${meta.username}`);
  if (meta.eventName) parts.push(`Event: ${meta.eventName}`);
  if (meta.reason) parts.push(`Alasan: ${meta.reason}`);
  if (parts.length > 0) return parts.join(' · ');

  const rest = Object.entries(meta)
    .filter(([k, v]) => k !== 'adminUsername' && v !== null && v !== undefined && v !== '')
    .slice(0, 3)
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`);
  return rest.length > 0 ? rest.join(' · ') : '—';
}

function SystemPage() {
  const [tab, setTab] = useState<'health' | 'logs' | 'audit'>('health');
  const [healthLoading, setHealthLoading] = useState(true);
  const [logsLoading, setLogsLoading] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [logFiles, setLogFiles] = useState<LogFile[]>([]);
  const [logStats, setLogStats] = useState<LogStats | null>(null);
  const [selectedLogFile, setSelectedLogFile] = useState<string>('');
  const [logEntries, setLogEntries] = useState<LogEntry[]>([]);
  const [logLevel, setLogLevel] = useState<string>('');
  const [logSearch, setLogSearch] = useState<string>('');
  const [debouncedLogSearch, setDebouncedLogSearch] = useState<string>('');

  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditStats, setAuditStats] = useState<AuditStats | null>(null);
  const [auditActions, setAuditActions] = useState<string[]>([]);
  const [auditActionFilter, setAuditActionFilter] = useState<string>('');
  const [auditSearch, setAuditSearch] = useState<string>('');
  const [debouncedAuditSearch, setDebouncedAuditSearch] = useState<string>('');
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotal, setAuditTotal] = useState(0);
  const [isClearingCache, setIsClearingCache] = useState(false);

  // Debounce search inputs
  useEffect(() => {
    const t = setTimeout(() => setDebouncedLogSearch(logSearch), 350);
    return () => clearTimeout(t);
  }, [logSearch]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedAuditSearch(auditSearch);
      setAuditPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [auditSearch]);

  const loadHealthData = useCallback(async () => {
    try {
      setHealthLoading(true);
      setError(null);
      const data = await apiFetch<HealthStatus>('/health');
      setHealth(data);
    } catch (err: any) {
      setError(err?.message || 'Gagal memuat status kesehatan sistem.');
    } finally {
      setHealthLoading(false);
    }
  }, []);

  const loadLogContent = useCallback(async (file: string, level: string, search: string) => {
    if (!file) {
      setLogEntries([]);
      return;
    }
    try {
      setLogsLoading(true);
      setError(null);
      const params = new URLSearchParams({ file, lines: '200' });
      if (level) params.set('level', level);
      if (search.trim()) params.set('search', search.trim());
      const data = await apiFetch<LogEntry[]>(`/admin/logs/content?${params}`);
      setLogEntries(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setError(err?.message || 'Gagal memuat isi file log.');
    } finally {
      setLogsLoading(false);
    }
  }, []);

  const loadLogOverview = useCallback(async () => {
    try {
      setLogsLoading(true);
      setError(null);
      const [files, stats] = await Promise.all([
        apiFetch<LogFile[]>('/admin/logs/files'),
        apiFetch<LogStats>('/admin/logs/stats').catch(() => null),
      ]);
      const safeFiles = Array.isArray(files) ? files : [];
      setLogFiles(safeFiles);
      if (stats) setLogStats(stats);
      if (safeFiles.length > 0) {
        setSelectedLogFile((prev) =>
          prev && safeFiles.some((f) => f.name === prev) ? prev : safeFiles[0].name,
        );
      } else {
        setSelectedLogFile('');
        setLogEntries([]);
      }
    } catch (err: any) {
      setError(err?.message || 'Gagal memuat daftar log sistem.');
    } finally {
      setLogsLoading(false);
    }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    try {
      setAuditLoading(true);
      setError(null);
      const params = new URLSearchParams({ page: String(auditPage), pageSize: '50' });
      if (auditActionFilter) params.set('action', auditActionFilter);
      if (debouncedAuditSearch.trim()) params.set('search', debouncedAuditSearch.trim());
      const data = await apiFetch<{ data: AuditLog[]; total: number }>(`/admin/audit?${params}`);
      setAuditLogs(Array.isArray(data?.data) ? data.data : []);
      setAuditTotal(data?.total ?? 0);
    } catch (err: any) {
      setError(err?.message || 'Gagal memuat audit trail.');
    } finally {
      setAuditLoading(false);
    }
  }, [auditPage, auditActionFilter, debouncedAuditSearch]);

  const loadAuditMeta = useCallback(async () => {
    try {
      const [stats, actions] = await Promise.all([
        apiFetch<AuditStats>('/admin/audit/stats').catch(() => null),
        apiFetch<string[]>('/admin/audit/actions').catch(() => []),
      ]);
      if (stats) setAuditStats(stats);
      if (Array.isArray(actions)) setAuditActions(actions);
    } catch {
      // non-fatal
    }
  }, []);

  // Load initial health
  useEffect(() => {
    loadHealthData();
  }, [loadHealthData]);

  // Switch tab triggers
  useEffect(() => {
    setError(null);
    if (tab === 'logs') {
      loadLogOverview();
    } else if (tab === 'audit') {
      loadAuditMeta();
    }
  }, [tab, loadLogOverview, loadAuditMeta]);

  // Load log file content whenever file or filters change on Logs tab
  useEffect(() => {
    if (tab === 'logs' && selectedLogFile) {
      loadLogContent(selectedLogFile, logLevel, debouncedLogSearch);
    }
  }, [tab, selectedLogFile, logLevel, debouncedLogSearch, loadLogContent]);

  // Load audit entries whenever page or filters change on Audit tab
  useEffect(() => {
    if (tab === 'audit') {
      loadAuditLogs();
    }
  }, [tab, loadAuditLogs]);

  async function handleClearLocalCache() {
    if (
      !confirm(
        'Apakah Anda yakin ingin menghapus seluruh cache lokal? Ini akan menghapus data offline yang belum tersinkronisasi, pengaturan station, dan data tamu yang tersimpan di browser ini.',
      )
    ) {
      return;
    }

    try {
      setIsClearingCache(true);
      await indexedDBService.clearAll();
      localStorage.clear();
      alert('Cache lokal berhasil dihapus. Halaman akan dimuat ulang.');
      window.location.reload();
    } catch (err: any) {
      alert('Gagal menghapus cache: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsClearingCache(false);
    }
  }

  const handleRefresh = () => {
    if (tab === 'health') {
      loadHealthData();
    } else if (tab === 'logs') {
      loadLogOverview();
      if (selectedLogFile) loadLogContent(selectedLogFile, logLevel, debouncedLogSearch);
    } else {
      loadAuditLogs();
      loadAuditMeta();
    }
  };

  const getLevelColor = (level: string) => {
    switch (level) {
      case 'error': return 'text-brand-danger bg-brand-danger/20';
      case 'warn': return 'text-brand-warning bg-brand-warning/20';
      case 'info': return 'text-brand-primary bg-brand-primary/20';
      case 'debug': return 'text-brand-textMuted bg-white/10';
      default: return 'text-brand-textMuted bg-white/10';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'healthy': return <CheckCircle className="w-5 h-5 text-brand-success drop-shadow-[0_0_8px_rgba(74,222,128,0.4)]" />;
      case 'unhealthy': return <AlertCircle className="w-5 h-5 text-brand-danger drop-shadow-[0_0_8px_rgba(248,113,113,0.4)]" />;
      case 'degraded': return <AlertTriangle className="w-5 h-5 text-brand-warning drop-shadow-[0_0_8px_rgba(251,191,36,0.4)]" />;
      default: return <Activity className="w-5 h-5 text-brand-textMuted" />;
    }
  };

  const isTabBusy =
    (tab === 'health' && healthLoading) ||
    (tab === 'logs' && logsLoading) ||
    (tab === 'audit' && auditLoading);

  return (
    <RequireAuth>
      <main className="min-h-screen py-5 sm:py-8 px-4 sm:px-6 lg:px-8">
        <div className="w-full max-w-[1680px] mx-auto space-y-5 sm:space-y-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="admin-title flex items-center gap-2.5">
                <Activity className="w-6 h-6 text-brand-primary shrink-0" />
                <span>System Monitor</span>
              </h1>
              <p className="text-brand-textMuted text-sm mt-1">
                Kesehatan server, log aplikasi, dan audit trail aktivitas admin.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleClearLocalCache}
                disabled={isClearingCache}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-brand-danger/15 hover:bg-brand-danger/25 text-brand-danger border border-brand-danger/30 text-sm font-medium transition-colors disabled:opacity-50"
                title="Hapus IndexedDB & LocalStorage"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                {isClearingCache ? 'Clearing...' : 'Clear Local Cache'}
              </button>
              <button
                onClick={handleRefresh}
                disabled={isTabBusy}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-brand-surface hover:bg-white/[0.08] text-brand-text border border-brand-border text-sm font-medium transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 shrink-0 text-brand-primary ${isTabBusy ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-2 border-b border-brand-border pb-2.5 overflow-x-auto scrollbar-hide">
            {[
              { id: 'health' as const, label: 'Health', icon: <Activity className="w-4 h-4" /> },
              { id: 'logs' as const, label: 'Logs', icon: <FileText className="w-4 h-4" /> },
              { id: 'audit' as const, label: 'Audit Trail', icon: <Clock className="w-4 h-4" /> },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors shrink-0 border ${
                  tab === t.id
                    ? 'bg-brand-primary/15 text-brand-primary border-brand-primary/35'
                    : 'text-brand-textMuted border-transparent hover:text-brand-text hover:bg-white/[0.04]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          {error && <Alert variant="error">{error}</Alert>}

          {/* Health Tab */}
          {tab === 'health' && (
            healthLoading && !health ? (
              <div className="space-y-6">
                <SkeletonStats />
                <SkeletonTable rows={4} />
              </div>
            ) : health ? (
              <div className="space-y-6">
                {/* Status Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="surface p-5 border-t-2 border-t-brand-success/70">
                    <div className="flex items-center justify-between mb-3">
                      {getStatusIcon(health.status)}
                      <span className={`text-xs font-mono px-2.5 py-0.5 rounded-full border ${
                        health.status === 'healthy' ? 'bg-brand-success/15 text-brand-success border-brand-success/30' :
                        health.status === 'degraded' ? 'bg-brand-warning/15 text-brand-warning border-brand-warning/30' :
                        'bg-brand-danger/15 text-brand-danger border-brand-danger/30'
                      }`}>
                        {health.status.toUpperCase()}
                      </span>
                    </div>
                    <p className="text-brand-textMuted text-xs uppercase tracking-wider">System Status</p>
                    <p className="text-2xl font-bold text-brand-text capitalize mt-1">{health.status}</p>
                  </div>

                  <div className="surface p-5 border-t-2 border-t-brand-primary/70">
                    <div className="flex items-center justify-between mb-3">
                      <Server className="w-5 h-5 text-brand-primary" />
                      <span className="text-xs font-mono text-brand-textDim">v{health.version}</span>
                    </div>
                    <p className="text-brand-textMuted text-xs uppercase tracking-wider">Uptime</p>
                    <p className="text-2xl font-bold text-brand-text font-mono mt-1">{formatUptime(health.uptime)}</p>
                  </div>

                  <div className="surface p-5 border-t-2 border-t-brand-primary/70">
                    <div className="flex items-center justify-between mb-3">
                      <Database className="w-5 h-5 text-brand-primary" />
                      <span className={`text-xs font-mono px-2.5 py-0.5 rounded-full border ${
                        health.checks.database.status === 'healthy'
                          ? 'bg-brand-success/15 text-brand-success border-brand-success/30'
                          : 'bg-brand-danger/15 text-brand-danger border-brand-danger/30'
                      }`}>
                        {health.checks.database.responseTime}ms
                      </span>
                    </div>
                    <p className="text-brand-textMuted text-xs uppercase tracking-wider">Database</p>
                    <p className="text-2xl font-bold text-brand-text capitalize mt-1">{health.checks.database.status}</p>
                  </div>

                  <div className="surface p-5 border-t-2 border-t-brand-warning/70">
                    <div className="flex items-center justify-between mb-3">
                      <HardDrive className="w-5 h-5 text-brand-warning" />
                      <span className={`text-xs font-mono px-2.5 py-0.5 rounded-full border ${
                        health.checks.memory.percentUsed > 90 ? 'bg-brand-danger/15 text-brand-danger border-brand-danger/30' :
                        health.checks.memory.percentUsed > 70 ? 'bg-brand-warning/15 text-brand-warning border-brand-warning/30' :
                        'bg-brand-success/15 text-brand-success border-brand-success/30'
                      }`}>
                        {health.checks.memory.percentUsed}%
                      </span>
                    </div>
                    <p className="text-brand-textMuted text-xs uppercase tracking-wider">Memory Heap</p>
                    <p className="text-xl font-bold text-brand-text font-mono mt-1">
                      {health.checks.memory.heapUsed} / {health.checks.memory.heapLimit ?? health.checks.memory.heapTotal} MB
                    </p>
                    <div className="mt-2.5 h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          health.checks.memory.percentUsed > 90 ? 'bg-brand-danger' :
                          health.checks.memory.percentUsed > 70 ? 'bg-brand-warning' :
                          'bg-brand-success'
                        }`}
                        style={{ width: `${Math.min(100, health.checks.memory.percentUsed)}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* System Info */}
                <div className="surface p-6">
                  <h3 className="text-base font-semibold text-brand-text mb-4 pb-3 border-b border-brand-border/70">
                    System Information
                  </h3>
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                    <div className="rounded-xl bg-brand-bgSubtle border border-brand-border p-3.5">
                      <p className="text-brand-textMuted text-xs uppercase tracking-wider">Version</p>
                      <p className="text-brand-text font-mono font-medium mt-1">{health.version}</p>
                    </div>
                    <div className="rounded-xl bg-brand-bgSubtle border border-brand-border p-3.5">
                      <p className="text-brand-textMuted text-xs uppercase tracking-wider">Last Check</p>
                      <p className="text-brand-text font-mono text-sm mt-1">
                        {new Date(health.timestamp).toLocaleString('id-ID')}
                      </p>
                    </div>
                    <div className="rounded-xl bg-brand-bgSubtle border border-brand-border p-3.5">
                      <p className="text-brand-textMuted text-xs uppercase tracking-wider">Heap Allocated</p>
                      <p className="text-brand-text font-mono font-medium mt-1">{health.checks.memory.heapTotal} MB</p>
                    </div>
                    <div className="rounded-xl bg-brand-bgSubtle border border-brand-border p-3.5">
                      <p className="text-brand-textMuted text-xs uppercase tracking-wider">RSS Memory</p>
                      <p className="text-brand-text font-mono font-medium mt-1">{health.checks.memory.rss} MB</p>
                    </div>
                    <div className="rounded-xl bg-brand-bgSubtle border border-brand-border p-3.5">
                      <p className="text-brand-textMuted text-xs uppercase tracking-wider">DB Response</p>
                      <p className="text-brand-text font-mono font-medium mt-1">{health.checks.database.responseTime} ms</p>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="surface p-8 text-center text-sm text-brand-textMuted">
                Status kesehatan sistem tidak tersedia. Klik Refresh untuk mencoba lagi.
              </div>
            )
          )}

          {/* Logs Tab */}
          {tab === 'logs' && (
            <div className="space-y-4">
              {/* Log Stats */}
              {logStats && (
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3 sm:gap-4">
                  <div className="surface p-4 border-t-2 border-t-brand-primary/60">
                    <p className="text-brand-textMuted text-xs uppercase tracking-wider">Total (7 days)</p>
                    <p className="text-2xl font-bold text-brand-text font-mono mt-1">{logStats.total.toLocaleString()}</p>
                  </div>
                  {Object.entries(logStats.byLevel).slice(0, 4).map(([level, count]) => (
                    <div key={level} className="surface p-4">
                      <p className={`text-xs uppercase tracking-wider font-medium ${getLevelColor(level).split(' ')[0]}`}>{level}</p>
                      <p className="text-2xl font-bold text-brand-text font-mono mt-1">{count.toLocaleString()}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* Filters */}
              <div className="surface p-3.5 flex flex-wrap gap-3">
                <select
                  value={selectedLogFile}
                  onChange={(e) => setSelectedLogFile(e.target.value)}
                  disabled={logFiles.length === 0}
                  className="control w-full sm:w-auto max-w-full px-3 py-2 rounded-lg bg-brand-surface text-brand-text border border-brand-border text-sm"
                >
                  {logFiles.length === 0 ? (
                    <option value="">Belum ada file log</option>
                  ) : (
                    logFiles.map((f) => (
                      <option key={f.name} value={f.name} className="bg-brand-bgElevated">
                        {f.name} ({formatBytes(f.size)})
                      </option>
                    ))
                  )}
                </select>

                <select
                  value={logLevel}
                  onChange={(e) => setLogLevel(e.target.value)}
                  className="control px-3 py-2 rounded-lg bg-brand-surface text-brand-text border border-brand-border text-sm"
                >
                  <option value="" className="bg-brand-bgElevated">All Levels</option>
                  <option value="error" className="bg-brand-bgElevated">Error</option>
                  <option value="warn" className="bg-brand-bgElevated">Warning</option>
                  <option value="info" className="bg-brand-bgElevated">Info</option>
                  <option value="debug" className="bg-brand-bgElevated">Debug</option>
                </select>

                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-textDim" />
                  <input
                    type="text"
                    placeholder="Cari di logs..."
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    className="control w-full pl-10 pr-4 py-2 rounded-lg bg-brand-surface text-brand-text border border-brand-border placeholder:text-brand-textDim text-sm"
                  />
                </div>
              </div>

              {/* Log Entries */}
              <div className="admin-panel relative">
                {logsLoading && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center bg-brand-bgElevated/50 backdrop-blur-sm">
                    <Loader2 className="w-6 h-6 animate-spin text-brand-primary" />
                  </div>
                )}
                <div className="max-h-[540px] overflow-auto font-mono bg-brand-bgSubtle">
                  {logEntries.length === 0 && !logsLoading ? (
                    <div className="p-8 text-center text-brand-textDim text-sm">
                      Tidak ada log entries
                    </div>
                  ) : (
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Timestamp</th>
                          <th>Level</th>
                          <th>Context</th>
                          <th>Message</th>
                        </tr>
                      </thead>
                      <tbody>
                        {logEntries.map((entry, i) => (
                          <tr key={i}>
                            <td className="mono dim whitespace-nowrap">{entry.timestamp}</td>
                            <td className="whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded text-xs ${getLevelColor(entry.level)}`}>
                                {entry.level}
                              </span>
                            </td>
                            <td className="dim">{entry.context || '-'}</td>
                            <td className="strong">{entry.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Audit Tab */}
          {tab === 'audit' && (
            <div className="space-y-4">
              {/* Audit Stats */}
              {auditStats && (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
                  <div className="surface p-4 border-t-2 border-t-brand-primary/60">
                    <p className="text-brand-textMuted text-xs uppercase tracking-wider">Total (7 days)</p>
                    <p className="text-2xl font-bold text-brand-text font-mono mt-1">{auditStats.total.toLocaleString()}</p>
                  </div>
                  {Object.entries(auditStats.byAction)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 3)
                    .map(([action, count]) => (
                      <div key={action} className="surface p-4">
                        <p className="text-brand-textMuted text-xs uppercase tracking-wider truncate">{action.replace(/_/g, ' ')}</p>
                        <p className="text-2xl font-bold text-brand-primary font-mono mt-1">{count}</p>
                      </div>
                    ))}
                </div>
              )}

              {/* Audit Filters */}
              <div className="surface p-3.5 flex flex-wrap gap-3">
                <select
                  value={auditActionFilter}
                  onChange={(e) => {
                    setAuditActionFilter(e.target.value);
                    setAuditPage(1);
                  }}
                  className="control w-full sm:w-auto px-3 py-2 rounded-lg bg-brand-surface text-brand-text border border-brand-border text-sm"
                >
                  <option value="" className="bg-brand-bgElevated">Semua Action</option>
                  {auditActions.map((act) => (
                    <option key={act} value={act} className="bg-brand-bgElevated">
                      {act}
                    </option>
                  ))}
                </select>

                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-brand-textDim" />
                  <input
                    type="text"
                    placeholder="Cari user, tamu, atau alasan di audit trail..."
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    className="control w-full pl-10 pr-4 py-2 rounded-lg bg-brand-surface text-brand-text border border-brand-border placeholder:text-brand-textDim text-sm"
                  />
                </div>
              </div>

              {/* Audit Entries */}
              <div className="admin-panel relative">
                {auditLoading && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center bg-brand-bgElevated/50 backdrop-blur-sm">
                    <Loader2 className="w-6 h-6 animate-spin text-brand-primary" />
                  </div>
                )}
                <div className="max-h-[540px] overflow-auto">
                  {auditLogs.length === 0 && !auditLoading ? (
                    <div className="p-8 text-center text-brand-textDim text-sm">
                      Tidak ada audit logs
                    </div>
                  ) : (
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Waktu</th>
                          <th>Action</th>
                          <th>User</th>
                          <th>Details</th>
                        </tr>
                      </thead>
                      <tbody>
                        {auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="dim mono whitespace-nowrap">
                              {new Date(log.createdAt).toLocaleString('id-ID')}
                            </td>
                            <td className="whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded text-xs bg-brand-primary/15 text-brand-primary border border-brand-primary/25 font-mono">
                                {log.action}
                              </span>
                            </td>
                            <td className="dim">
                              {log.metadata?.adminUsername || log.adminUserId || 'System'}
                            </td>
                            <td className="text-brand-textMuted text-xs">
                              {formatAuditDetails(log.metadata)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                {/* Pagination */}
                {auditTotal > 50 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 p-4 border-t border-brand-border">
                    <p className="text-brand-textMuted text-xs font-mono">
                      Showing {(auditPage - 1) * 50 + 1} – {Math.min(auditPage * 50, auditTotal)} of {auditTotal}
                    </p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                        disabled={auditPage === 1 || auditLoading}
                        className="px-3 py-1.5 rounded-lg bg-brand-surface border border-brand-border text-brand-text text-xs hover:bg-white/[0.06] disabled:opacity-40"
                      >
                        Prev
                      </button>
                      <button
                        onClick={() => setAuditPage((p) => p + 1)}
                        disabled={auditPage * 50 >= auditTotal || auditLoading}
                        className="px-3 py-1.5 rounded-lg bg-brand-surface border border-brand-border text-brand-text text-xs hover:bg-white/[0.06] disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </RequireAuth>
  );
}

export default function SystemPageWithErrorBoundary() {
  return (
    <ErrorBoundary>
      <SystemPage />
    </ErrorBoundary>
  );
}
