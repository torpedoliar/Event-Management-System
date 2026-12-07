'use client';

import { useState } from 'react';
import { apiBase } from '@/lib/api';
import Button from '@/components/ui/Button';
import { FileSpreadsheet, FileText, Loader2 } from 'lucide-react';

export default function ReportExportButtons({
  onError,
}: {
  onError?: (msg: string) => void;
}) {
  const [busy, setBusy] = useState<'pdf' | 'xlsx' | null>(null);

  const download = async (type: 'pdf' | 'xlsx') => {
    setBusy(type);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
      const endpoint = type === 'pdf' ? '/guests/export/pdf' : '/guests/export/full';
      const fallback = type === 'pdf' ? 'laporan_event.pdf' : 'laporan_event.xlsx';
      const res = await fetch(`${apiBase()}${endpoint}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) {
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.message || data.error || 'Gagal export laporan');
        }
        throw new Error((await res.text()) || 'Gagal export laporan');
      }
      const blob = await res.blob();
      const cd = res.headers.get('content-disposition') || '';
      const match = cd.match(/filename="?([^";]+)"?/i);
      const filename = match?.[1] || fallback;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      onError?.(err?.message || 'Gagal mengunduh laporan');
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        disabled={busy !== null}
        onClick={() => download('xlsx')}
      >
        {busy === 'xlsx' ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} className="text-brand-success" />}
        <span>{busy === 'xlsx' ? 'Export...' : 'Excel'}</span>
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={busy !== null}
        onClick={() => download('pdf')}
      >
        {busy === 'pdf' ? <Loader2 size={15} className="animate-spin" /> : <FileText size={15} className="text-brand-primary" />}
        <span>{busy === 'pdf' ? 'Export...' : 'PDF'}</span>
      </Button>
    </>
  );
}
