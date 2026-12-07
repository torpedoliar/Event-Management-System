import * as XLSX from 'xlsx';

export interface ReportEventInfo {
  name: string;
  date?: string;
  time?: string;
  location?: string;
  logoUrl?: string | null;
}

export function formatLocalTimeWib(date: Date | string | null | undefined): string {
  if (!date) return '';
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  });
}

function formatSource(source: string | null | undefined): string {
  switch (source) {
    case 'MANUAL':
      return 'Manual (Admin)';
    case 'IMPORT':
      return 'Import Excel';
    case 'WALKIN':
      return 'Walk-in (Check-in)';
    case 'PUBLIC':
      return 'Public (Registrasi)';
    default:
      return 'Manual (Admin)';
  }
}

function applyAutoFitAndFilter(ws: XLSX.WorkSheet, rows: Record<string, any>[], enableFilter = true) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  ws['!cols'] = headers.map((key) => {
    const maxDataLen = rows.reduce((max, row) => {
      const val = row[key] === null || row[key] === undefined ? '' : String(row[key]);
      return Math.max(max, val.length);
    }, key.length);
    return { wch: Math.min(Math.max(maxDataLen + 3, 10), 48) };
  });
  if (enableFilter && ws['!ref']) {
    ws['!autofilter'] = { ref: ws['!ref'] };
  }
}

export function buildSimpleGuestsXlsx(allGuests: any[]): Buffer {
  const rows = allGuests.map((g: any) => ({
    guest_id: g.guestId,
    name: g.name,
    table_location: g.tableLocation,
    email: g.email ?? '',
    company: g.company ?? '',
    department: g.department ?? '',
    division: g.division ?? '',
    category: g.category ?? 'REGULAR',
    registration_source: g.registrationSource ?? 'MANUAL',
    notes: g.notes ?? '',
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  applyAutoFitAndFilter(ws, rows, true);
  XLSX.utils.book_append_sheet(wb, ws, 'Guests');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export function buildFullEventReportXlsx(allGuests: any[], eventInfo: ReportEventInfo): Buffer {
  const totalGuests = allGuests.length;
  const checkedInGuests = allGuests.filter((g) => g.checkedIn);
  const checkedInCount = checkedInGuests.length;
  const notCheckedInCount = totalGuests - checkedInCount;
  const attendancePct = totalGuests > 0 ? Math.round((checkedInCount / totalGuests) * 100) : 0;
  const souvenirCount = allGuests.filter((g) => g.souvenirTaken || (g.souvenirTakes?.length ?? 0) > 0).length;
  const prizeWinners = allGuests.flatMap((g: any) =>
    (g.prizeWins || []).map((pw: any) => ({
      'Guest ID': g.guestId,
      'Nama Tamu': g.name,
      'Meja/Ruangan': g.tableLocation || '-',
      'Perusahaan': g.company || '-',
      'Hadiah': pw.prize?.name || '',
      'Kategori': pw.prize?.category === 'UTAMA' ? 'Hadiah Utama' : 'Hadiah Hiburan',
      'Waktu Menang': formatLocalTimeWib(pw.wonAt),
      'Status': pw.collection ? 'Sudah Diambil' : 'Belum Diambil',
      'Diambil Pada': pw.collection ? formatLocalTimeWib(pw.collection.collectedAt) : '',
      'Diambil Oleh': pw.collection?.collectedByName || '',
    })),
  );
  const souvenirTakes = allGuests.flatMap((g: any) =>
    (g.souvenirTakes || []).map((st: any) => ({
      'Guest ID': g.guestId,
      'Nama Tamu': g.name,
      'Meja/Ruangan': g.tableLocation || '-',
      'Perusahaan': g.company || '-',
      'Souvenir': st.souvenir?.name || '',
      'Waktu Ambil': formatLocalTimeWib(st.takenAt),
      'Diberikan Oleh': st.takenByName || '',
    })),
  );

  // Aggregations for Executive Summary Sheet
  const byCategory = new Map<string, { total: number; checkedIn: number }>();
  const byCompany = new Map<string, { total: number; checkedIn: number }>();
  const byTable = new Map<string, { total: number; checkedIn: number }>();
  const byOperator = new Map<string, number>();

  for (const g of allGuests) {
    const cat = g.category || 'REGULAR';
    const catRow = byCategory.get(cat) || { total: 0, checkedIn: 0 };
    catRow.total += 1;
    if (g.checkedIn) catRow.checkedIn += 1;
    byCategory.set(cat, catRow);

    const comp = (g.company || '').trim() || 'Umum / Tanpa Perusahaan';
    const compRow = byCompany.get(comp) || { total: 0, checkedIn: 0 };
    compRow.total += 1;
    if (g.checkedIn) compRow.checkedIn += 1;
    byCompany.set(comp, compRow);

    const tbl = (g.tableLocation || '').trim() || '-';
    const tblRow = byTable.get(tbl) || { total: 0, checkedIn: 0 };
    tblRow.total += 1;
    if (g.checkedIn) tblRow.checkedIn += 1;
    byTable.set(tbl, tblRow);

    if (g.checkedIn) {
      const op = (g.checkedInByName || '').trim() || 'Admin / Kiosk';
      byOperator.set(op, (byOperator.get(op) || 0) + 1);
    }
  }

  const summaryAoa: any[][] = [
    ['LAPORAN EKSEKUTIF EVENT'],
    ['Nama Event', eventInfo.name || '-'],
    ['Tanggal & Waktu', [eventInfo.date, eventInfo.time ? `${eventInfo.time} WIB` : ''].filter(Boolean).join(' • ') || '-'],
    ['Lokasi', eventInfo.location || '-'],
    ['Diekspor Pada', formatLocalTimeWib(new Date())],
    [],
    ['RINGKASAN KPI', 'Nilai', 'Keterangan'],
    ['Total Tamu Terdaftar', totalGuests, '100%'],
    ['Sudah Check-in', checkedInCount, `${attendancePct}% hadir`],
    ['Belum Check-in', notCheckedInCount, `${100 - attendancePct}% belum hadir`],
    ['Tamu Ambil Souvenir', souvenirCount, `${souvenirTakes.length} total pengambilan`],
    ['Total Pemenang Lucky Draw', prizeWinners.length, `${prizeWinners.filter((p) => p.Status === 'Sudah Diambil').length} sudah diambil`],
    [],
    ['DISTRIBUSI PER KATEGORI', 'Total', 'Sudah Check-in', 'Belum Check-in', '% Hadir'],
    ...Array.from(byCategory.entries())
      .sort((a, b) => b[1].total - a[1].total)
      .map(([cat, v]) => [
        cat,
        v.total,
        v.checkedIn,
        v.total - v.checkedIn,
        v.total > 0 ? `${Math.round((v.checkedIn / v.total) * 100)}%` : '0%',
      ]),
    [],
    ['DISTRIBUSI PER PERUSAHAAN', 'Total', 'Sudah Check-in', 'Belum Check-in', '% Hadir'],
    ...Array.from(byCompany.entries())
      .sort((a, b) => b[1].total - a[1].total)
      .map(([comp, v]) => [
        comp,
        v.total,
        v.checkedIn,
        v.total - v.checkedIn,
        v.total > 0 ? `${Math.round((v.checkedIn / v.total) * 100)}%` : '0%',
      ]),
    [],
    ['DISTRIBUSI PER LOKASI MEJA', 'Total', 'Sudah Check-in', 'Belum Check-in', '% Hadir'],
    ...Array.from(byTable.entries())
      .sort((a, b) => b[1].checkedIn - a[1].checkedIn || b[1].total - a[1].total)
      .map(([tbl, v]) => [
        tbl,
        v.total,
        v.checkedIn,
        v.total - v.checkedIn,
        v.total > 0 ? `${Math.round((v.checkedIn / v.total) * 100)}%` : '0%',
      ]),
    [],
    ['AKTIVITAS PETUGAS CHECK-IN', 'Jumlah Check-in'],
    ...Array.from(byOperator.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([op, count]) => [op, count]),
  ];

  // Sheet 2: Riwayat Check-in (sorted newest first)
  const checkinHistoryRows = [...checkedInGuests]
    .sort((a, b) => {
      const ta = a.checkedInAt ? new Date(a.checkedInAt).getTime() : 0;
      const tb = b.checkedInAt ? new Date(b.checkedInAt).getTime() : 0;
      return tb - ta;
    })
    .map((g: any, idx: number) => ({
      No: idx + 1,
      'No. Antrian': g.queueNumber ?? '',
      'Guest ID': g.guestId,
      Nama: g.name,
      Kategori: g.category ?? 'REGULAR',
      'Meja/Ruangan': g.tableLocation,
      Perusahaan: g.company ?? '',
      Divisi: g.division ?? '',
      Departemen: g.department ?? '',
      Email: g.email ?? '',
      'Waktu Check-in': formatLocalTimeWib(g.checkedInAt),
      'Jumlah Check-in': g.checkinCount ?? 1,
      'Check-in Oleh': g.checkins?.map((c: any) => c.checkinByName).filter(Boolean).join(', ') || g.checkedInByName || '',
      'Detail Check-in': g.checkins?.map((c: any) => `${c.checkinByName || 'Admin'}${c.counterName ? ` (${c.counterName})` : ''} - ${formatLocalTimeWib(c.checkinAt)}`).join('; ') || '',
    }));

  // Sheet 3: Semua Tamu (complete columns)
  const guestRows = allGuests.map((g: any) => ({
    'No. Antrian': g.queueNumber ?? '',
    'Guest ID': g.guestId,
    Nama: g.name,
    Email: g.email ?? '',
    Kategori: g.category ?? 'REGULAR',
    'Sumber Registrasi': formatSource(g.registrationSource),
    'Meja/Ruangan': g.tableLocation,
    Perusahaan: g.company ?? '',
    Departemen: g.department ?? '',
    Divisi: g.division ?? '',
    Catatan: g.notes ?? '',
    'Check-in': g.checkedIn ? 'Ya' : 'Tidak',
    'Jumlah Check-in': g.checkinCount ?? (g.checkedIn ? 1 : 0),
    'Waktu Check-in': formatLocalTimeWib(g.checkedInAt),
    'Check-in Oleh': g.checkins?.map((c: any) => c.checkinByName).filter(Boolean).join(', ') || g.checkedInByName || '',
    'Detail Check-in': g.checkins?.map((c: any) => `${c.checkinByName || 'Admin'} (${formatLocalTimeWib(c.checkinAt)})`).join('; ') || '',
    'Souvenir Diambil': g.souvenirTaken ? 'Ya' : 'Tidak',
    Souvenir: g.souvenirTakes?.map((st: any) => st.souvenir?.name).filter(Boolean).join(', ') || '',
    'Souvenir Diberikan Oleh': g.souvenirTakes?.map((st: any) => st.takenByName).filter(Boolean).join(', ') || '',
    'Waktu Ambil Souvenir': g.souvenirTakes?.map((st: any) => formatLocalTimeWib(st.takenAt)).filter(Boolean).join(', ') || '',
    'Hadiah Lucky Draw': g.prizeWins?.map((pw: any) => pw.prize?.name).filter(Boolean).join(', ') || '',
    'Status Hadiah': g.prizeWins?.map((pw: any) => (pw.collection ? 'Diambil' : 'Belum')).filter(Boolean).join(', ') || '',
    'Hadiah Diambil Oleh': g.prizeWins?.map((pw: any) => pw.collection?.collectedByName).filter(Boolean).join(', ') || '',
    'Waktu Ambil Hadiah': g.prizeWins?.map((pw: any) => (pw.collection ? formatLocalTimeWib(pw.collection.collectedAt) : '')).filter(Boolean).join(', ') || '',
    Event: eventInfo.name,
  }));

  const wb = XLSX.utils.book_new();

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoa);
  wsSummary['!cols'] = [{ wch: 34 }, { wch: 24 }, { wch: 20 }, { wch: 18 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan Event');

  if (checkinHistoryRows.length > 0) {
    const wsCheckins = XLSX.utils.json_to_sheet(checkinHistoryRows);
    applyAutoFitAndFilter(wsCheckins, checkinHistoryRows, true);
    XLSX.utils.book_append_sheet(wb, wsCheckins, 'Riwayat Check-in');
  }

  const wsGuests = XLSX.utils.json_to_sheet(guestRows);
  applyAutoFitAndFilter(wsGuests, guestRows, true);
  XLSX.utils.book_append_sheet(wb, wsGuests, 'Semua Tamu');

  if (prizeWinners.length > 0) {
    const wsPrizes = XLSX.utils.json_to_sheet(prizeWinners);
    applyAutoFitAndFilter(wsPrizes, prizeWinners, true);
    XLSX.utils.book_append_sheet(wb, wsPrizes, 'Pemenang Lucky Draw');
  }

  if (souvenirTakes.length > 0) {
    const wsSouvenirs = XLSX.utils.json_to_sheet(souvenirTakes);
    applyAutoFitAndFilter(wsSouvenirs, souvenirTakes, true);
    XLSX.utils.book_append_sheet(wb, wsSouvenirs, 'Pengambilan Souvenir');
  }

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
