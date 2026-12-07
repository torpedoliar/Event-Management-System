'use client';

import { HelpCircle } from 'lucide-react';
import type { ScanLogItem } from '@/lib/checkin/types';

/**
 * Riwayat pemindaian terakhir di halaman kiosk.
 *
 * Diekstrak dari halaman check-in agar tidak menambah ukuran komponen utama
 * yang sudah besar, dan agar dapat diuji/diubah tanpa menyentuh logika
 * check-in.
 */
export default function ScanHistory({ logs }: { logs: ScanLogItem[] }) {
  if (logs.length === 0) return null;

  return (
    <div className="mt-4 surface-elevated p-3.5 sm:p-4 text-sm max-h-52 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <h3 className="text-brand-text font-semibold">Riwayat Scan</h3>
          <HelpCircle size={13} className="text-brand-textDim" aria-hidden="true" />
        </div>
        <span className="text-[11px] text-brand-textDim">
          Hijau = masuk · Kuning = duplikat · Merah = gagal
        </span>
      </div>
      <ul className="space-y-2">
        {logs.map((log) => (
          <li
            key={log.id}
            className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1 sm:gap-3 bg-brand-bgSubtle px-3 py-2 rounded-lg"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-xs font-mono text-brand-textMuted shrink-0">
                {log.timestamp.toLocaleTimeString()}
              </span>
              <strong className="text-brand-text truncate">{log.guestIdOrName}</strong>
            </div>
            <span
              className={`text-xs sm:text-sm font-medium break-words sm:text-right ${
                log.status === 'SUCCESS'
                  ? 'text-brand-success'
                  : log.status === 'DUPLICATE'
                    ? 'text-brand-warning'
                    : 'text-brand-danger'
              }`}
            >
              {log.message}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
