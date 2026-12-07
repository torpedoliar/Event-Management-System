'use client';

import { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import Card from '@/components/ui/Card';
import { Activity, MapPin, PieChart as PieIcon, ShieldCheck, Sparkles, X } from 'lucide-react';

export interface CheckinAnalyticsData {
  timeline: Array<{ time: string; count: number }>;
  byCategory: Array<{ category: string; count: number }>;
  byTable: Array<{ table: string; count: number }>;
  byOperator: Array<{ name: string; count: number }>;
  firstCheckinAt: string | null;
  latestCheckinAt: string | null;
  bucketMinutes: number;
}

interface StatsSummary {
  total: number;
  checkedIn: number;
  notCheckedIn: number;
}

const CATEGORY_META: Record<string, { label: string; color: string }> = {
  REGULAR: { label: 'Regular', color: '#94a3b8' },
  VIP: { label: 'VIP', color: '#fbbf24' },
  VVIP: { label: 'VVIP', color: '#d4a853' },
  MEDIA: { label: 'Media', color: '#60a5fa' },
  SPONSOR: { label: 'Sponsor', color: '#4ade80' },
  SPEAKER: { label: 'Speaker', color: '#f87171' },
  ORGANIZER: { label: 'Organizer', color: '#a78bfa' },
};

const formatTimeBucket = (iso: string) =>
  new Date(iso).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

export default function CheckinAnalyticsPanel({
  analytics,
  stats,
  activeTableFilter,
  onSelectTable,
}: {
  analytics: CheckinAnalyticsData | null;
  stats: StatsSummary | null;
  activeTableFilter: string;
  onSelectTable: (table: string) => void;
}) {
  const timelineData = useMemo(
    () =>
      (analytics?.timeline || []).map((pt) => ({
        label: formatTimeBucket(pt.time),
        count: pt.count,
      })),
    [analytics?.timeline],
  );

  const peakPoint = useMemo(() => {
    if (!timelineData.length) return null;
    return timelineData.reduce((best, cur) => (cur.count > best.count ? cur : best), timelineData[0]);
  }, [timelineData]);

  const checkedIn = stats?.checkedIn ?? 0;
  const total = stats?.total ?? 0;
  const notCheckedIn = Math.max(0, stats?.notCheckedIn ?? total - checkedIn);
  const pct = total > 0 ? Math.round((checkedIn / total) * 100) : 0;

  const donutData = useMemo(
    () =>
      total > 0
        ? [
            { name: 'Sudah Check-in', value: checkedIn, color: '#4ade80' },
            { name: 'Belum Check-in', value: notCheckedIn, color: '#272735' },
          ]
        : [{ name: 'Belum ada data', value: 1, color: '#272735' }],
    [checkedIn, notCheckedIn, total],
  );

  const maxTableCount = useMemo(
    () => Math.max(1, ...(analytics?.byTable || []).map((t) => t.count)),
    [analytics?.byTable],
  );

  const totalCatCount = useMemo(
    () => Math.max(1, (analytics?.byCategory || []).reduce((acc, c) => acc + c.count, 0)),
    [analytics?.byCategory],
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* 1. Arus Kedatangan Timeline */}
      <Card className="lg:col-span-6 p-4 sm:p-5 flex flex-col justify-between">
        <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-brand-text">
              <Activity size={16} className="text-brand-primary shrink-0" />
              <span>Arus Kedatangan Tamu</span>
            </div>
            <p className="text-xs text-brand-textMuted mt-0.5">
              Interval per {analytics?.bucketMinutes === 60 ? '1 jam' : '15 menit'} (realtime)
            </p>
          </div>
          {peakPoint && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-brand-primary/30 bg-brand-primary/10 px-2.5 py-1 text-xs font-medium text-brand-primary">
              <Sparkles size={12} />
              <span>
                Puncak {peakPoint.label} · <strong className="font-mono">{peakPoint.count}</strong> tamu
              </span>
            </div>
          )}
        </div>

        <div className="h-[220px] w-full">
          {timelineData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timelineData} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="checkinGoldGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#d4a853" stopOpacity={0.42} />
                    <stop offset="70%" stopColor="#4ade80" stopOpacity={0.12} />
                    <stop offset="100%" stopColor="#4ade80" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#a1a1aa', fontSize: 11 }}
                  axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
                  tickLine={false}
                  minTickGap={20}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#a1a1aa', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ stroke: 'rgba(212,168,83,0.45)', strokeWidth: 1 }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    return (
                      <div className="rounded-xl border border-brand-border bg-brand-bgElevated/95 px-3 py-2 shadow-panel backdrop-blur-md">
                        <div className="text-2xs uppercase tracking-wider text-brand-textMuted">
                          Pukul {label}
                        </div>
                        <div className="mt-0.5 text-base font-bold font-mono text-brand-primary">
                          {payload[0].value} tamu check-in
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="count"
                  stroke="#d4a853"
                  strokeWidth={2.2}
                  fill="url(#checkinGoldGrad)"
                  activeDot={{ r: 5, fill: '#4ade80', stroke: '#101017', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex flex-col items-center justify-center rounded-xl border border-dashed border-brand-border/70 text-center px-4">
              <Activity size={24} className="text-brand-textDim mb-2" />
              <div className="text-sm text-brand-textMuted">Belum ada arus check-in</div>
              <div className="text-xs text-brand-textDim mt-0.5">
                Grafik akan terisi otomatis saat tamu mulai check-in.
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* 2. Rasio Kehadiran & Distribusi Kategori */}
      <Card className="lg:col-span-3 p-4 sm:p-5 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-brand-text">
            <PieIcon size={16} className="text-brand-success shrink-0" />
            <span>Kehadiran &amp; Kategori</span>
          </div>
          <span className="text-xs font-mono text-brand-success font-semibold">{pct}%</span>
        </div>

        <div className="flex items-center justify-center gap-4 my-1">
          <div className="relative h-[126px] w-[126px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={donutData}
                  cx="50%"
                  cy="50%"
                  innerRadius={42}
                  outerRadius={58}
                  startAngle={90}
                  endAngle={-270}
                  paddingAngle={total > 0 && checkedIn > 0 && notCheckedIn > 0 ? 3 : 0}
                  dataKey="value"
                  stroke="none"
                >
                  {donutData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-bold font-mono text-brand-text leading-none">{pct}%</span>
              <span className="text-[10px] font-mono text-brand-textMuted mt-1">
                {checkedIn}/{total}
              </span>
            </div>
          </div>

          <div className="space-y-2 text-xs min-w-0">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-brand-success shrink-0" />
              <span className="text-brand-textMuted">Hadir:</span>
              <strong className="font-mono text-brand-text">{checkedIn}</strong>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#3f3f52] shrink-0" />
              <span className="text-brand-textMuted">Belum:</span>
              <strong className="font-mono text-brand-text">{notCheckedIn}</strong>
            </div>
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-brand-border/70 space-y-2">
          {(analytics?.byCategory || []).length > 0 ? (
            analytics!.byCategory.slice(0, 4).map((item) => {
              const meta = CATEGORY_META[item.category] || { label: item.category, color: '#d4a853' };
              const share = Math.round((item.count / totalCatCount) * 100);
              return (
                <div key={item.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-brand-textMuted flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
                      <span>{meta.label}</span>
                    </span>
                    <span className="font-mono text-brand-text">
                      {item.count} <span className="text-brand-textDim">({share}%)</span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${Math.max(4, share)}%`, backgroundColor: meta.color }}
                    />
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-xs text-brand-textDim text-center py-2">Belum ada kategori tercatat</div>
          )}
        </div>
      </Card>

      {/* 3. Distribusi Meja & Petugas */}
      <Card className="lg:col-span-3 p-4 sm:p-5 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-brand-text">
              <MapPin size={16} className="text-brand-primary shrink-0" />
              <span>Meja Paling Ramai</span>
            </div>
            {activeTableFilter && (
              <button
                type="button"
                onClick={() => onSelectTable('')}
                className="inline-flex items-center gap-1 rounded-full bg-brand-primary/15 px-2 py-0.5 text-[11px] font-medium text-brand-primary hover:bg-brand-primary/25 transition-colors"
              >
                <span>Reset</span>
                <X size={11} />
              </button>
            )}
          </div>

          <div className="space-y-2 max-h-[168px] overflow-y-auto pr-1">
            {(analytics?.byTable || []).length > 0 ? (
              analytics!.byTable.slice(0, 6).map((row) => {
                const isSelected =
                  activeTableFilter.trim().toLowerCase() === row.table.trim().toLowerCase();
                const widthPct = Math.max(8, Math.round((row.count / maxTableCount) * 100));
                const clickable = row.table !== 'Tanpa Meja';
                return (
                  <button
                    key={row.table}
                    type="button"
                    disabled={!clickable}
                    onClick={() => clickable && onSelectTable(isSelected ? '' : row.table)}
                    className={`w-full text-left rounded-lg px-2.5 py-1.5 transition-colors border ${
                      isSelected
                        ? 'border-brand-primary/50 bg-brand-primary/15'
                        : 'border-transparent bg-white/[0.03] hover:bg-white/[0.06]'
                    } ${!clickable ? 'cursor-default opacity-70' : ''}`}
                    title={clickable ? `Klik untuk filter meja ${row.table}` : undefined}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs mb-1">
                      <span className="font-medium text-brand-text truncate">{row.table}</span>
                      <span className="font-mono text-brand-primary shrink-0">{row.count}</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-brand-primary to-brand-success transition-all duration-500"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="text-xs text-brand-textDim text-center py-6">
                Belum ada distribusi lokasi meja
              </div>
            )}
          </div>
        </div>

        {(analytics?.byOperator || []).length > 0 && (
          <div className="mt-3 pt-3 border-t border-brand-border/70">
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-brand-textMuted mb-2">
              <ShieldCheck size={12} className="text-brand-primary" />
              <span>Petugas Aktif</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {analytics!.byOperator.slice(0, 4).map((op) => (
                <span
                  key={op.name}
                  className="inline-flex items-center gap-1.5 rounded-full border border-brand-border bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-brand-text"
                >
                  <span className="truncate max-w-[110px]">{op.name}</span>
                  <span className="font-mono text-brand-primary font-semibold">{op.count}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
