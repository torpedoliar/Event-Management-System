import ExcelJS from 'exceljs';

export interface ReportEventInfo {
  name: string;
  date?: string;
  time?: string;
  location?: string;
  logoUrl?: string | null;
}

const COLORS = {
  navy: 'FF0F172A',
  navySoft: 'FF1E293B',
  gold: 'FFD4A853',
  goldBg: 'FFFEF3C7',
  goldText: 'FF92400E',
  amberBg: 'FFFEF9C3',
  amberText: 'FFA16207',
  emeraldBg: 'FFDCFCE7',
  emeraldText: 'FF15803D',
  roseBg: 'FFFFE4E6',
  roseText: 'FFBE123C',
  skyBg: 'FFE0F2FE',
  skyText: 'FF0369A1',
  purpleBg: 'FFF3E8FF',
  purpleText: 'FF6B21A8',
  zebra: 'FFF8FAFC',
  white: 'FFFFFFFF',
  border: 'FFCBD5E1',
  text: 'FF0F172A',
  muted: 'FF475569',
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLORS.border } },
  left: { style: 'thin', color: { argb: COLORS.border } },
  bottom: { style: 'thin', color: { argb: COLORS.border } },
  right: { style: 'thin', color: { argb: COLORS.border } },
};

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

function styleBanner(
  ws: ExcelJS.Worksheet,
  colCount: number,
  title: string,
  subtitle: string,
) {
  ws.mergeCells(1, 1, 1, colCount);
  const titleRow = ws.getRow(1);
  titleRow.height = 32;
  const titleCell = ws.getCell(1, 1);
  titleCell.value = title;
  titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: COLORS.white } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.navy } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  titleCell.border = { bottom: { style: 'medium', color: { argb: COLORS.gold } } };

  ws.mergeCells(2, 1, 2, colCount);
  const subRow = ws.getRow(2);
  subRow.height = 20;
  const subCell = ws.getCell(2, 1);
  subCell.value = subtitle;
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: COLORS.muted } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.zebra } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
}

function styleHeaderRow(row: ExcelJS.Row, colCount: number) {
  row.height = 26;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.navySoft } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: COLORS.navySoft } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
      bottom: { style: 'medium', color: { argb: COLORS.gold } },
    };
  }
}

function applyStatusPill(cell: ExcelJS.Cell, value: string) {
  const v = value.trim().toUpperCase();
  if (v === 'YA' || v === 'HADIR' || v === 'SUDAH DIAMBIL' || v === 'DIAMBIL') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.emeraldBg } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.emeraldText } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  } else if (v === 'TIDAK' || v === 'BELUM' || v === 'BELUM DIAMBIL') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.roseBg } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.roseText } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  } else if (v === 'VVIP') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.goldBg } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.goldText } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  } else if (v === 'VIP') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.amberBg } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.amberText } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  } else if (v === 'ORGANIZER') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.skyBg } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.skyText } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  } else if (v === 'MEDIA' || v === 'SPEAKER' || v === 'SPONSOR') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.purpleBg } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.purpleText } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  }
}

function autoFitColumns(ws: ExcelJS.Worksheet, headers: string[], startRow: number) {
  headers.forEach((h, idx) => {
    const col = ws.getColumn(idx + 1);
    let maxLen = h.length;
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber < startRow) return;
      const val = row.getCell(idx + 1).value;
      const str = val === null || val === undefined ? '' : String(val);
      if (str.length > maxLen) maxLen = str.length;
    });
    col.width = Math.min(Math.max(maxLen + 4, 11), 44);
  });
}

function addStyledDataSheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  title: string,
  subtitle: string,
  headers: string[],
  rows: any[][],
  options: {
    pillCols?: number[];
    centerCols?: number[];
    includeBanner?: boolean;
  } = {},
) {
  const { pillCols = [], centerCols = [], includeBanner = true } = options;
  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: includeBanner ? 3 : 1 }],
  });

  let headerRowIdx = 1;
  if (includeBanner) {
    styleBanner(ws, headers.length, title, subtitle);
    headerRowIdx = 3;
  }

  const headerRow = ws.getRow(headerRowIdx);
  headerRow.values = headers;
  styleHeaderRow(headerRow, headers.length);

  rows.forEach((vals, idx) => {
    const r = ws.getRow(headerRowIdx + 1 + idx);
    r.values = vals;
    r.height = 22;
    const isAlt = idx % 2 === 0;
    for (let c = 1; c <= headers.length; c++) {
      const cell = r.getCell(c);
      cell.font = { name: 'Calibri', size: 10, color: { argb: COLORS.text } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isAlt ? COLORS.zebra : COLORS.white },
      };
      cell.border = THIN_BORDER;
      cell.alignment = {
        vertical: 'middle',
        horizontal: centerCols.includes(c) ? 'center' : 'left',
        wrapText: true,
      };
      if (pillCols.includes(c) && cell.value !== null && cell.value !== undefined) {
        applyStatusPill(cell, String(cell.value));
      }
    }
  });

  ws.autoFilter = {
    from: { row: headerRowIdx, column: 1 },
    to: { row: headerRowIdx + Math.max(rows.length, 1), column: headers.length },
  };
  autoFitColumns(ws, headers, headerRowIdx);
  return ws;
}

/**
 * Simple import-compatible guest export (header row 1 matches import template columns).
 */
export async function buildSimpleGuestsXlsx(allGuests: any[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Event Management System';
  wb.created = new Date();

  const headers = [
    'guest_id',
    'name',
    'table_location',
    'email',
    'company',
    'department',
    'division',
    'category',
    'registration_source',
    'notes',
  ];

  const rows = allGuests.map((g: any) => [
    g.guestId ?? '',
    g.name ?? '',
    g.tableLocation ?? '',
    g.email ?? '',
    g.company ?? '',
    g.department ?? '',
    g.division ?? '',
    g.category ?? 'REGULAR',
    g.registrationSource ?? 'MANUAL',
    g.notes ?? '',
  ]);

  addStyledDataSheet(wb, 'Guests', '', '', headers, rows, {
    includeBanner: false,
    pillCols: [8],
    centerCols: [3, 8, 9],
  });

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

/**
 * Executive multi-sheet Event Report with full Excel styling.
 */
export async function buildFullEventReportXlsx(
  allGuests: any[],
  eventInfo: ReportEventInfo,
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Event Management System';
  wb.created = new Date();

  const exportedAt = formatLocalTimeWib(new Date());
  const eventMeta = [
    eventInfo.name || 'Event',
    eventInfo.date,
    eventInfo.time ? `${eventInfo.time} WIB` : '',
    eventInfo.location,
    `Diekspor: ${exportedAt} WIB`,
  ]
    .filter(Boolean)
    .join('  •  ');

  const totalGuests = allGuests.length;
  const checkedInGuests = allGuests.filter((g) => g.checkedIn);
  const checkedInCount = checkedInGuests.length;
  const notCheckedInCount = totalGuests - checkedInCount;
  const attendancePct = totalGuests > 0 ? Math.round((checkedInCount / totalGuests) * 100) : 0;
  const souvenirCount = allGuests.filter((g) => g.souvenirTaken || (g.souvenirTakes?.length ?? 0) > 0).length;

  const prizeWinners = allGuests.flatMap((g: any) =>
    (g.prizeWins || []).map((pw: any) => [
      g.guestId,
      g.name,
      g.tableLocation || '-',
      g.company || '-',
      pw.prize?.name || '',
      pw.prize?.category === 'UTAMA' ? 'Hadiah Utama' : 'Hadiah Hiburan',
      formatLocalTimeWib(pw.wonAt),
      pw.collection ? 'Sudah Diambil' : 'Belum Diambil',
      pw.collection ? formatLocalTimeWib(pw.collection.collectedAt) : '-',
      pw.collection?.collectedByName || '-',
    ]),
  );

  const souvenirTakes = allGuests.flatMap((g: any) =>
    (g.souvenirTakes || []).map((st: any) => [
      g.guestId,
      g.name,
      g.tableLocation || '-',
      g.company || '-',
      st.souvenir?.name || '',
      formatLocalTimeWib(st.takenAt),
      st.takenByName || '-',
    ]),
  );

  // ===== SHEET 1: RINGKASAN EVENT (EXECUTIVE SUMMARY) =====
  const wsSummary = wb.addWorksheet('Ringkasan Event', {
    views: [{ showGridLines: true }],
  });
  styleBanner(wsSummary, 5, `LAPORAN EKSEKUTIF — ${eventInfo.name || 'EVENT'}`, eventMeta);

  // KPI Strip (Rows 4-6)
  const kpis = [
    { label: 'TOTAL TAMU', value: totalGuests, sub: '100% terdaftar', bg: COLORS.zebra, fg: COLORS.navy },
    { label: 'SUDAH CHECK-IN', value: checkedInCount, sub: `${attendancePct}% hadir`, bg: COLORS.emeraldBg, fg: COLORS.emeraldText },
    { label: 'BELUM CHECK-IN', value: notCheckedInCount, sub: `${100 - attendancePct}% menunggu`, bg: COLORS.roseBg, fg: COLORS.roseText },
    { label: 'AMBIL SOUVENIR', value: souvenirCount, sub: `${souvenirTakes.length} total ambil`, bg: COLORS.skyBg, fg: COLORS.skyText },
    { label: 'PEMENANG HADIAH', value: prizeWinners.length, sub: `${prizeWinners.filter((p) => p[7] === 'Sudah Diambil').length} sudah diambil`, bg: COLORS.goldBg, fg: COLORS.goldText },
  ];

  wsSummary.getRow(4).height = 20;
  wsSummary.getRow(5).height = 30;
  wsSummary.getRow(6).height = 18;
  kpis.forEach((k, idx) => {
    const col = idx + 1;
    const cLabel = wsSummary.getCell(4, col);
    const cVal = wsSummary.getCell(5, col);
    const cSub = wsSummary.getCell(6, col);

    cLabel.value = k.label;
    cLabel.font = { name: 'Calibri', size: 9, bold: true, color: { argb: COLORS.muted } };
    cLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: k.bg } };
    cLabel.alignment = { vertical: 'middle', horizontal: 'center' };
    cLabel.border = { top: { style: 'medium', color: { argb: k.fg } }, left: THIN_BORDER.left, right: THIN_BORDER.right };

    cVal.value = k.value;
    cVal.font = { name: 'Calibri', size: 18, bold: true, color: { argb: k.fg } };
    cVal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: k.bg } };
    cVal.alignment = { vertical: 'middle', horizontal: 'center' };
    cVal.border = { left: THIN_BORDER.left, right: THIN_BORDER.right };

    cSub.value = k.sub;
    cSub.font = { name: 'Calibri', size: 9, italic: true, color: { argb: COLORS.muted } };
    cSub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: k.bg } };
    cSub.alignment = { vertical: 'middle', horizontal: 'center' };
    cSub.border = { bottom: THIN_BORDER.bottom, left: THIN_BORDER.left, right: THIN_BORDER.right };
  });

  // Breakdown helpers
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

  let curRow = 8;
  const writeBreakdownTable = (
    sectionTitle: string,
    headers: string[],
    tableRows: any[][],
  ) => {
    const hRow = wsSummary.getRow(curRow);
    hRow.values = [sectionTitle, ...headers.slice(1)];
    styleHeaderRow(hRow, headers.length);
    curRow += 1;

    tableRows.forEach((vals, i) => {
      const r = wsSummary.getRow(curRow);
      r.values = vals;
      r.height = 20;
      for (let c = 1; c <= headers.length; c++) {
        const cell = r.getCell(c);
        cell.font = { name: 'Calibri', size: 10, bold: c === 1, color: { argb: COLORS.text } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: i % 2 === 0 ? COLORS.zebra : COLORS.white },
        };
        cell.border = THIN_BORDER;
        cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center' };
      }
      curRow += 1;
    });
    curRow += 1;
  };

  writeBreakdownTable(
    'DISTRIBUSI PER KATEGORI',
    ['Kategori', 'Total', 'Sudah Check-in', 'Belum Check-in', '% Hadir'],
    Array.from(byCategory.entries())
      .sort((a, b) => b[1].total - a[1].total)
      .map(([cat, v]) => [
        cat,
        v.total,
        v.checkedIn,
        v.total - v.checkedIn,
        v.total > 0 ? `${Math.round((v.checkedIn / v.total) * 100)}%` : '0%',
      ]),
  );

  writeBreakdownTable(
    'DISTRIBUSI PER PERUSAHAAN',
    ['Perusahaan', 'Total', 'Sudah Check-in', 'Belum Check-in', '% Hadir'],
    Array.from(byCompany.entries())
      .sort((a, b) => b[1].total - a[1].total)
      .map(([comp, v]) => [
        comp,
        v.total,
        v.checkedIn,
        v.total - v.checkedIn,
        v.total > 0 ? `${Math.round((v.checkedIn / v.total) * 100)}%` : '0%',
      ]),
  );

  writeBreakdownTable(
    'DISTRIBUSI PER LOKASI MEJA',
    ['Meja / Ruangan', 'Total', 'Sudah Check-in', 'Belum Check-in', '% Hadir'],
    Array.from(byTable.entries())
      .sort((a, b) => b[1].checkedIn - a[1].checkedIn || b[1].total - a[1].total)
      .map(([tbl, v]) => [
        tbl,
        v.total,
        v.checkedIn,
        v.total - v.checkedIn,
        v.total > 0 ? `${Math.round((v.checkedIn / v.total) * 100)}%` : '0%',
      ]),
  );

  if (byOperator.size > 0) {
    writeBreakdownTable(
      'AKTIVITAS PETUGAS CHECK-IN',
      ['Petugas', 'Jumlah Check-in'],
      Array.from(byOperator.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([op, cnt]) => [op, cnt]),
    );
  }

  wsSummary.getColumn(1).width = 34;
  wsSummary.getColumn(2).width = 20;
  wsSummary.getColumn(3).width = 20;
  wsSummary.getColumn(4).width = 20;
  wsSummary.getColumn(5).width = 20;

  // ===== SHEET 2: RIWAYAT CHECK-IN =====
  const checkinHistoryRows = [...checkedInGuests]
    .sort((a, b) => {
      const ta = a.checkedInAt ? new Date(a.checkedInAt).getTime() : 0;
      const tb = b.checkedInAt ? new Date(b.checkedInAt).getTime() : 0;
      return tb - ta;
    })
    .map((g: any, idx: number) => [
      idx + 1,
      g.queueNumber ?? '',
      g.guestId,
      g.name,
      g.category ?? 'REGULAR',
      g.tableLocation || '-',
      g.company ?? '',
      g.division ?? '',
      g.department ?? '',
      g.email ?? '',
      formatLocalTimeWib(g.checkedInAt),
      g.checkinCount ?? 1,
      g.checkins?.map((c: any) => c.checkinByName).filter(Boolean).join(', ') || g.checkedInByName || '-',
      g.checkins?.map((c: any) => `${c.checkinByName || 'Admin'}${c.counterName ? ` (${c.counterName})` : ''} - ${formatLocalTimeWib(c.checkinAt)}`).join('; ') || '-',
    ]);

  if (checkinHistoryRows.length > 0) {
    addStyledDataSheet(
      wb,
      'Riwayat Check-in',
      `RIWAYAT CHECK-IN — ${eventInfo.name || 'EVENT'}`,
      `${checkinHistoryRows.length} tamu hadir (diurutkan terbaru)  •  ${eventMeta}`,
      [
        'No',
        'Antrian',
        'Guest ID',
        'Nama Lengkap',
        'Kategori',
        'Meja/Ruangan',
        'Perusahaan',
        'Divisi',
        'Departemen',
        'Email',
        'Waktu Check-in',
        'Jml CI',
        'Petugas',
        'Detail Riwayat',
      ],
      checkinHistoryRows,
      { pillCols: [5], centerCols: [1, 2, 5, 6, 11, 12] },
    );
  }

  // ===== SHEET 3: SEMUA TAMU =====
  const guestRows = allGuests.map((g: any) => [
    g.queueNumber ?? '',
    g.guestId,
    g.name,
    g.email ?? '',
    g.category ?? 'REGULAR',
    formatSource(g.registrationSource),
    g.tableLocation || '-',
    g.company ?? '',
    g.department ?? '',
    g.division ?? '',
    g.notes ?? '',
    g.checkedIn ? 'Ya' : 'Tidak',
    g.checkinCount ?? (g.checkedIn ? 1 : 0),
    formatLocalTimeWib(g.checkedInAt),
    g.checkins?.map((c: any) => c.checkinByName).filter(Boolean).join(', ') || g.checkedInByName || '',
    g.checkins?.map((c: any) => `${c.checkinByName || 'Admin'} (${formatLocalTimeWib(c.checkinAt)})`).join('; ') || '',
    g.souvenirTaken ? 'Ya' : 'Tidak',
    g.souvenirTakes?.map((st: any) => st.souvenir?.name).filter(Boolean).join(', ') || '',
    g.souvenirTakes?.map((st: any) => st.takenByName).filter(Boolean).join(', ') || '',
    g.souvenirTakes?.map((st: any) => formatLocalTimeWib(st.takenAt)).filter(Boolean).join(', ') || '',
    g.prizeWins?.map((pw: any) => pw.prize?.name).filter(Boolean).join(', ') || '',
    g.prizeWins?.map((pw: any) => (pw.collection ? 'Diambil' : 'Belum')).filter(Boolean).join(', ') || '',
    g.prizeWins?.map((pw: any) => pw.collection?.collectedByName).filter(Boolean).join(', ') || '',
    g.prizeWins?.map((pw: any) => (pw.collection ? formatLocalTimeWib(pw.collection.collectedAt) : '')).filter(Boolean).join(', ') || '',
    eventInfo.name,
  ]);

  addStyledDataSheet(
    wb,
    'Semua Tamu',
    `DAFTAR LENGKAP TAMU — ${eventInfo.name || 'EVENT'}`,
    `${totalGuests} total tamu (${checkedInCount} hadir, ${notCheckedInCount} belum)  •  ${eventMeta}`,
    [
      'No. Antrian',
      'Guest ID',
      'Nama',
      'Email',
      'Kategori',
      'Sumber Registrasi',
      'Meja/Ruangan',
      'Perusahaan',
      'Departemen',
      'Divisi',
      'Catatan',
      'Check-in',
      'Jumlah Check-in',
      'Waktu Check-in',
      'Check-in Oleh',
      'Detail Check-in',
      'Souvenir Diambil',
      'Souvenir',
      'Souvenir Diberikan Oleh',
      'Waktu Ambil Souvenir',
      'Hadiah Lucky Draw',
      'Status Hadiah',
      'Hadiah Diambil Oleh',
      'Waktu Ambil Hadiah',
      'Event',
    ],
    guestRows,
    { pillCols: [5, 12, 17, 22], centerCols: [1, 5, 6, 7, 12, 13, 14, 17, 22] },
  );

  // ===== SHEET 4: PEMENANG LUCKY DRAW =====
  if (prizeWinners.length > 0) {
    addStyledDataSheet(
      wb,
      'Pemenang Lucky Draw',
      `DAFTAR PEMENANG LUCKY DRAW — ${eventInfo.name || 'EVENT'}`,
      `${prizeWinners.length} pemenang  •  ${eventMeta}`,
      [
        'Guest ID',
        'Nama Tamu',
        'Meja/Ruangan',
        'Perusahaan',
        'Hadiah',
        'Kategori',
        'Waktu Menang',
        'Status',
        'Diambil Pada',
        'Diambil Oleh',
      ],
      prizeWinners,
      { pillCols: [8], centerCols: [3, 6, 7, 8, 9] },
    );
  }

  // ===== SHEET 5: PENGAMBILAN SOUVENIR =====
  if (souvenirTakes.length > 0) {
    addStyledDataSheet(
      wb,
      'Pengambilan Souvenir',
      `DISTRIBUSI PENGAMBILAN SOUVENIR — ${eventInfo.name || 'EVENT'}`,
      `${souvenirTakes.length} pengambilan souvenir  •  ${eventMeta}`,
      [
        'Guest ID',
        'Nama Tamu',
        'Meja/Ruangan',
        'Perusahaan',
        'Souvenir',
        'Waktu Ambil',
        'Diberikan Oleh',
      ],
      souvenirTakes,
      { centerCols: [3, 6] },
    );
  }

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}
