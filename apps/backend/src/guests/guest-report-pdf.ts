import * as fs from 'fs';
import * as path from 'path';
import type PDFKit from 'pdfkit';
import { formatLocalTimeWib, type ReportEventInfo } from './guest-report-xlsx';

const PALETTE = {
  navy: '#0f172a',
  navySoft: '#1e293b',
  gold: '#d4a853',
  goldLight: '#fef3c7',
  emerald: '#16a34a',
  emeraldLight: '#dcfce7',
  amber: '#d97706',
  amberLight: '#fef3c7',
  sky: '#0284c7',
  skyLight: '#e0f2fe',
  rose: '#e11d48',
  roseLight: '#ffe4e6',
  violet: '#7c3aed',
  slateText: '#0f172a',
  slateMuted: '#475569',
  slateLight: '#94a3b8',
  border: '#e2e8f0',
  rowAlt: '#f8fafc',
  white: '#ffffff',
};

function truncate(text: string | null | undefined, maxLen: number): string {
  if (!text) return '-';
  const clean = String(text).replace(/\s+/g, ' ').trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

function formatSourceShort(source: string | null | undefined): string {
  switch (source) {
    case 'MANUAL':
      return 'Manual';
    case 'IMPORT':
      return 'Import';
    case 'WALKIN':
      return 'Walk-in';
    case 'PUBLIC':
      return 'Public';
    default:
      return 'Manual';
  }
}

function resolveLogoFile(logoUrl?: string | null): string | null {
  if (!logoUrl) return null;
  const normalized = logoUrl.replace(/^\/api\//, '/').replace(/^\/+/, '');
  if (!normalized.startsWith('uploads/')) return null;
  const ext = path.extname(normalized).toLowerCase();
  if (!['.png', '.jpg', '.jpeg'].includes(ext)) return null;
  const fullPath = path.join(process.cwd(), normalized);
  return fs.existsSync(fullPath) ? fullPath : null;
}

function formatWibTimeShort(ms: number): string {
  return new Date(ms).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  });
}

export function renderEventReportPdf(
  doc: PDFKit.PDFDocument,
  allGuests: any[],
  eventInfo: ReportEventInfo,
) {
  const marginLeft = 30;
  const pageWidth = doc.page.width - marginLeft * 2;
  const logoPath = resolveLogoFile(eventInfo.logoUrl);
  const exportedAt = formatLocalTimeWib(new Date());

  const drawHeader = (subtitle?: string) => {
    doc.save();
    doc.rect(0, 0, doc.page.width, 76).fill(PALETTE.navy);
    doc.rect(0, 76, doc.page.width, 3).fill(PALETTE.gold);
    doc.restore();

    let textX = marginLeft;
    if (logoPath) {
      try {
        doc.save();
        doc.roundedRect(marginLeft, 14, 48, 48, 6).fill('#ffffff');
        doc.image(logoPath, marginLeft + 4, 18, { fit: [40, 40], align: 'center', valign: 'center' });
        doc.restore();
        textX = marginLeft + 60;
      } catch {
        // Ignore unreadable image format cleanly
      }
    }

    doc.fontSize(18).font('Helvetica-Bold').fillColor(PALETTE.white)
      .text(subtitle || 'LAPORAN EKSEKUTIF EVENT', textX, 16, { width: pageWidth - 220 });

    doc.fontSize(11).font('Helvetica-Bold').fillColor(PALETTE.gold)
      .text(eventInfo.name || 'Event', textX, 39, { width: pageWidth - 220 });

    const metaParts = [
      eventInfo.date,
      eventInfo.time ? `${eventInfo.time} WIB` : '',
      eventInfo.location,
    ].filter(Boolean);
    if (metaParts.length > 0) {
      doc.fontSize(8.5).font('Helvetica').fillColor('#cbd5e1')
        .text(metaParts.join('  •  '), textX, 56, { width: pageWidth - 230 });
    }

    doc.fontSize(8).font('Helvetica').fillColor('#94a3b8')
      .text(`Diekspor: ${exportedAt} WIB`, doc.page.width - 210, 56, { width: 180, align: 'right' });
  };

  // ===== PAGE 1: EXECUTIVE SUMMARY & VISUAL CHARTS =====
  drawHeader('LAPORAN EKSEKUTIF & ANALITIK EVENT');

  const totalGuests = allGuests.length;
  const checkedInGuests = allGuests.filter((g) => g.checkedIn);
  const checkedInCount = checkedInGuests.length;
  const notCheckedInCount = totalGuests - checkedInCount;
  const checkinPercent = totalGuests > 0 ? Math.round((checkedInCount / totalGuests) * 100) : 0;
  const souvenirCount = allGuests.filter((g) => g.souvenirTaken || (g.souvenirTakes?.length ?? 0) > 0).length;
  const prizeWinnersList = allGuests.flatMap((g) =>
    (g.prizeWins || []).map((pw: any) => ({ guest: g, pw })),
  );
  const souvenirTakesList = allGuests.flatMap((g) =>
    (g.souvenirTakes || []).map((st: any) => ({ guest: g, st })),
  );

  // KPI Cards Row
  const kpiY = 92;
  const kpiH = 56;
  const kpiGap = 10;
  const kpiW = (pageWidth - kpiGap * 4) / 5;

  const drawKpiCard = (
    idx: number,
    label: string,
    value: string | number,
    subtext: string,
    accent: string,
  ) => {
    const x = marginLeft + idx * (kpiW + kpiGap);
    doc.save();
    doc.roundedRect(x, kpiY, kpiW, kpiH, 6).fillAndStroke(PALETTE.white, PALETTE.border);
    doc.rect(x, kpiY, kpiW, 3.5).fill(accent);
    doc.fontSize(7.5).font('Helvetica-Bold').fillColor(PALETTE.slateMuted)
      .text(label.toUpperCase(), x + 10, kpiY + 10, { width: kpiW - 20 });
    doc.fontSize(20).font('Helvetica-Bold').fillColor(PALETTE.slateText)
      .text(String(value), x + 10, kpiY + 21, { width: kpiW - 20 });
    doc.fontSize(7.5).font('Helvetica').fillColor(accent)
      .text(subtext, x + 10, kpiY + 43, { width: kpiW - 20 });
    doc.restore();
  };

  drawKpiCard(0, 'Total Tamu', totalGuests, 'Terdaftar di event', PALETTE.navySoft);
  drawKpiCard(1, 'Sudah Check-in', checkedInCount, `${checkinPercent}% kehadiran`, PALETTE.emerald);
  drawKpiCard(2, 'Belum Check-in', notCheckedInCount, `${100 - checkinPercent}% menunggu`, PALETTE.amber);
  drawKpiCard(3, 'Ambil Souvenir', souvenirCount, `${souvenirTakesList.length} kali diambil`, PALETTE.sky);
  drawKpiCard(4, 'Pemenang Hadiah', prizeWinnersList.length, `${prizeWinnersList.filter((x) => x.pw.collection).length} sudah diambil`, PALETTE.gold);

  // Attendance Progress Bar
  const progY = kpiY + kpiH + 10;
  doc.save();
  doc.roundedRect(marginLeft, progY, pageWidth, 26, 6).fillAndStroke(PALETTE.rowAlt, PALETTE.border);
  doc.fontSize(8.5).font('Helvetica-Bold').fillColor(PALETTE.slateText)
    .text('Progress Kehadiran Keseluruhan', marginLeft + 10, progY + 8);
  const barX = marginLeft + 170;
  const barW = pageWidth - 260;
  doc.roundedRect(barX, progY + 9, barW, 8, 4).fill('#e2e8f0');
  if (checkinPercent > 0) {
    doc.roundedRect(barX, progY + 9, Math.max(8, (barW * checkinPercent) / 100), 8, 4).fill(PALETTE.emerald);
  }
  doc.fontSize(9.5).font('Helvetica-Bold').fillColor(PALETTE.emerald)
    .text(`${checkinPercent}% (${checkedInCount}/${totalGuests})`, barX + barW + 10, progY + 7, { width: 75, align: 'right' });
  doc.restore();

  // Compute Analytics for 2x2 Vector Charts
  const timestamps = checkedInGuests
    .map((g) => (g.checkedInAt ? new Date(g.checkedInAt).getTime() : null))
    .filter((t): t is number => t !== null && !Number.isNaN(t))
    .sort((a, b) => a - b);
  const spanMs = timestamps.length > 1 ? timestamps[timestamps.length - 1] - timestamps[0] : 0;
  const bucketMin = spanMs > 6 * 60 * 60 * 1000 ? 60 : 15;
  const bucketMs = bucketMin * 60 * 1000;
  const timelineMap = new Map<number, number>();
  for (const ms of timestamps) {
    const k = Math.floor(ms / bucketMs) * bucketMs;
    timelineMap.set(k, (timelineMap.get(k) || 0) + 1);
  }
  const timelineBuckets = Array.from(timelineMap.entries())
    .sort((a, b) => a[0] - b[0])
    .slice(-12);

  const companyMap = new Map<string, { total: number; checkedIn: number }>();
  const categoryMap = new Map<string, number>();
  const tableMap = new Map<string, number>();
  const operatorMap = new Map<string, number>();

  for (const g of allGuests) {
    const comp = (g.company || '').trim() || 'Umum / Lainnya';
    const cRow = companyMap.get(comp) || { total: 0, checkedIn: 0 };
    cRow.total += 1;
    if (g.checkedIn) cRow.checkedIn += 1;
    companyMap.set(comp, cRow);

    if (g.checkedIn) {
      const cat = g.category || 'REGULAR';
      categoryMap.set(cat, (categoryMap.get(cat) || 0) + 1);
      const tbl = (g.tableLocation || '').trim() || '-';
      tableMap.set(tbl, (tableMap.get(tbl) || 0) + 1);
      const op = (g.checkedInByName || '').trim() || 'Admin / Kiosk';
      operatorMap.set(op, (operatorMap.get(op) || 0) + 1);
    }
  }

  const topCompanies = Array.from(companyMap.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 6);
  const topCategories = Array.from(categoryMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const topTables = Array.from(tableMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const topOperators = Array.from(operatorMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  const gridY1 = progY + 36;
  const cardGap = 12;
  const halfW = (pageWidth - cardGap) / 2;
  const cardH = 170;

  // Chart 1 (Top-Left): Arus Kedatangan Vertical Bar Chart
  const drawChartCardFrame = (x: number, y: number, w: number, h: number, title: string, sub: string) => {
    doc.save();
    doc.roundedRect(x, y, w, h, 6).fillAndStroke(PALETTE.white, PALETTE.border);
    doc.fontSize(9.5).font('Helvetica-Bold').fillColor(PALETTE.slateText)
      .text(title, x + 12, y + 10, { width: w - 24 });
    doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateLight)
      .text(sub, x + 12, y + 22, { width: w - 24 });
    doc.moveTo(x + 12, y + 34).lineTo(x + w - 12, y + 34).stroke(PALETTE.border);
    doc.restore();
  };

  drawChartCardFrame(
    marginLeft,
    gridY1,
    halfW,
    cardH,
    'Arus Kedatangan Tamu',
    `Jumlah check-in per interval ${bucketMin === 60 ? '1 jam' : '15 menit'} (WIB)`,
  );
  if (timelineBuckets.length === 0) {
    doc.fontSize(8.5).font('Helvetica').fillColor(PALETTE.slateLight)
      .text('Belum ada data kedatangan check-in.', marginLeft + 12, gridY1 + 90, { width: halfW - 24, align: 'center' });
  } else {
    const plotX = marginLeft + 18;
    const plotY = gridY1 + 46;
    const plotW = halfW - 36;
    const plotH = cardH - 72;
    const maxVal = Math.max(1, ...timelineBuckets.map((b) => b[1]));
    const slotW = plotW / timelineBuckets.length;
    const barWPlot = Math.min(24, Math.max(8, slotW - 8));

    doc.save();
    doc.moveTo(plotX, plotY + plotH).lineTo(plotX + plotW, plotY + plotH).stroke('#cbd5e1');
    timelineBuckets.forEach(([ms, count], i) => {
      const h = Math.max(4, (count / maxVal) * (plotH - 16));
      const bx = plotX + i * slotW + (slotW - barWPlot) / 2;
      const by = plotY + plotH - h;
      doc.roundedRect(bx, by, barWPlot, h, 3).fill(PALETTE.gold);
      doc.fontSize(7).font('Helvetica-Bold').fillColor(PALETTE.slateText)
        .text(String(count), bx - 4, by - 10, { width: barWPlot + 8, align: 'center' });
      doc.fontSize(6.5).font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(formatWibTimeShort(ms), bx - 6, plotY + plotH + 4, { width: barWPlot + 12, align: 'center' });
    });
    doc.restore();
  }

  // Chart 2 (Top-Right): Kehadiran per Perusahaan (Top 6)
  const rightX = marginLeft + halfW + cardGap;
  drawChartCardFrame(
    rightX,
    gridY1,
    halfW,
    cardH,
    'Kehadiran per Perusahaan (Top 6)',
    'Hijau = Sudah Check-in  •  Abu = Belum Check-in',
  );
  if (topCompanies.length === 0) {
    doc.fontSize(8.5).font('Helvetica').fillColor(PALETTE.slateLight)
      .text('Belum ada data perusahaan.', rightX + 12, gridY1 + 90, { width: halfW - 24, align: 'center' });
  } else {
    const maxComp = Math.max(1, ...topCompanies.map((c) => c[1].total));
    let cy = gridY1 + 44;
    const labelW = 115;
    const barMaxW = halfW - labelW - 76;
    for (const [comp, stat] of topCompanies) {
      const totalW = Math.max(6, (stat.total / maxComp) * barMaxW);
      const hadirW = stat.total > 0 ? (stat.checkedIn / stat.total) * totalW : 0;
      const pct = stat.total > 0 ? Math.round((stat.checkedIn / stat.total) * 100) : 0;

      doc.fontSize(7.5).font('Helvetica-Bold').fillColor(PALETTE.slateText)
        .text(truncate(comp, 20), rightX + 12, cy + 2, { width: labelW - 6 });
      doc.save();
      doc.roundedRect(rightX + labelW, cy + 3, totalW, 9, 3).fill('#cbd5e1');
      if (hadirW > 0) {
        doc.roundedRect(rightX + labelW, cy + 3, Math.max(4, hadirW), 9, 3).fill(PALETTE.emerald);
      }
      doc.restore();
      doc.fontSize(7).font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(`${stat.checkedIn}/${stat.total} (${pct}%)`, rightX + labelW + barMaxW + 6, cy + 2, { width: 58, align: 'right' });
      cy += 20;
    }
  }

  // Row 2 of Charts (Bottom)
  const gridY2 = gridY1 + cardH + 12;
  const cardH2 = 148;

  // Chart 3 (Bottom-Left): Distribusi Kategori Hadir
  drawChartCardFrame(
    marginLeft,
    gridY2,
    halfW,
    cardH2,
    'Distribusi Kategori (Tamu Hadir)',
    'Proporsi tamu yang sudah check-in berdasarkan kategori',
  );
  if (topCategories.length === 0) {
    doc.fontSize(8.5).font('Helvetica').fillColor(PALETTE.slateLight)
      .text('Belum ada tamu check-in.', marginLeft + 12, gridY2 + 78, { width: halfW - 24, align: 'center' });
  } else {
    const catColors: Record<string, string> = {
      VVIP: PALETTE.gold,
      VIP: PALETTE.amber,
      ORGANIZER: PALETTE.sky,
      SPONSOR: PALETTE.emerald,
      SPEAKER: PALETTE.rose,
      MEDIA: PALETTE.violet,
      REGULAR: '#64748b',
    };
    let ky = gridY2 + 44;
    const catLabelW = 85;
    const catBarMax = halfW - catLabelW - 72;
    for (const [cat, count] of topCategories) {
      const share = checkedInCount > 0 ? Math.round((count / checkedInCount) * 100) : 0;
      const bw = Math.max(6, (share / 100) * catBarMax);
      const col = catColors[cat] || PALETTE.navySoft;
      doc.fontSize(7.5).font('Helvetica-Bold').fillColor(PALETTE.slateText)
        .text(cat, marginLeft + 12, ky + 1, { width: catLabelW - 6 });
      doc.save();
      doc.roundedRect(marginLeft + catLabelW, ky + 2, catBarMax, 8, 3).fill('#f1f5f9');
      doc.roundedRect(marginLeft + catLabelW, ky + 2, bw, 8, 3).fill(col);
      doc.restore();
      doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(`${count} (${share}%)`, marginLeft + catLabelW + catBarMax + 6, ky + 1, { width: 54, align: 'right' });
      ky += 19;
    }
  }

  // Chart 4 (Bottom-Right): Top Meja & Petugas Check-in
  drawChartCardFrame(
    rightX,
    gridY2,
    halfW,
    cardH2,
    'Top Lokasi Meja & Petugas Aktif',
    'Lokasi meja paling ramai dan ringkasan petugas check-in',
  );
  if (topTables.length === 0) {
    doc.fontSize(8.5).font('Helvetica').fillColor(PALETTE.slateLight)
      .text('Belum ada distribusi meja.', rightX + 12, gridY2 + 78, { width: halfW - 24, align: 'center' });
  } else {
    const subColW = (halfW - 36) / 2;
    const maxTbl = Math.max(1, ...topTables.map((t) => t[1]));
    let ty = gridY2 + 44;
    for (const [tbl, cnt] of topTables) {
      const bw = Math.max(6, (cnt / maxTbl) * (subColW - 74));
      doc.fontSize(7.5).font('Helvetica-Bold').fillColor(PALETTE.slateText)
        .text(truncate(tbl, 13), rightX + 12, ty + 1, { width: 58 });
      doc.save();
      doc.roundedRect(rightX + 72, ty + 2, bw, 8, 3).fill(PALETTE.sky);
      doc.restore();
      doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(String(cnt), rightX + 72 + (subColW - 74) + 4, ty + 1, { width: 22, align: 'right' });
      ty += 19;
    }

    // Operators right sub-column
    const opX = rightX + subColW + 24;
    doc.save();
    doc.moveTo(opX - 8, gridY2 + 42).lineTo(opX - 8, gridY2 + cardH2 - 12).stroke(PALETTE.border);
    doc.restore();
    doc.fontSize(7.5).font('Helvetica-Bold').fillColor(PALETTE.slateMuted)
      .text('PETUGAS CHECK-IN', opX, gridY2 + 42, { width: subColW });
    let oy = gridY2 + 58;
    for (const [op, cnt] of topOperators) {
      doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateText)
        .text(truncate(op, 18), opX, oy, { width: subColW - 32 });
      doc.fontSize(7.5).font('Helvetica-Bold').fillColor(PALETTE.emerald)
        .text(`${cnt}×`, opX + subColW - 30, oy, { width: 30, align: 'right' });
      oy += 19;
    }
  }

  // ===== PAGE 2+: GUEST DIRECTORY TABLE =====
  doc.addPage();
  drawHeader('DAFTAR LENGKAP TAMU EVENT');

  const cols = [
    { label: 'No', width: 28, align: 'center' as const },
    { label: 'ID Tamu', width: 62, align: 'left' as const },
    { label: 'Nama Lengkap', width: 132, align: 'left' as const },
    { label: 'Perusahaan', width: 88, align: 'left' as const },
    { label: 'Meja', width: 54, align: 'center' as const },
    { label: 'Kategori', width: 52, align: 'center' as const },
    { label: 'Sumber', width: 48, align: 'center' as const },
    { label: 'Status', width: 50, align: 'center' as const },
    { label: 'CI', width: 24, align: 'center' as const },
    { label: 'Waktu Check-in', width: 92, align: 'center' as const },
    { label: 'Petugas', width: 102, align: 'left' as const },
    { label: 'Souvenir', width: pageWidth - (28 + 62 + 132 + 88 + 54 + 52 + 48 + 50 + 24 + 92 + 102), align: 'center' as const },
  ];

  const headerH = 26;
  const rowH = 21;

  const drawGuestTableHeader = (y: number) => {
    doc.save();
    doc.rect(marginLeft, y, pageWidth, headerH).fill(PALETTE.navySoft);
    doc.rect(marginLeft, y + headerH - 2, pageWidth, 2).fill(PALETTE.gold);
    doc.restore();

    let x = marginLeft;
    doc.fontSize(7.5).font('Helvetica-Bold').fillColor(PALETTE.white);
    for (const col of cols) {
      doc.text(col.label, x + 4, y + 8, { width: col.width - 8, align: col.align });
      x += col.width;
    }
    return y + headerH;
  };

  let tableY = drawGuestTableHeader(92);

  for (let i = 0; i < allGuests.length; i++) {
    const guest = allGuests[i];
    if (tableY + rowH > doc.page.height - 46) {
      doc.addPage();
      drawHeader('DAFTAR LENGKAP TAMU EVENT');
      tableY = drawGuestTableHeader(92);
    }

    doc.save();
    doc.rect(marginLeft, tableY, pageWidth, rowH).fill(i % 2 === 0 ? PALETTE.rowAlt : PALETTE.white);
    doc.moveTo(marginLeft, tableY + rowH).lineTo(marginLeft + pageWidth, tableY + rowH).stroke(PALETTE.border);
    doc.restore();

    let x = marginLeft;
    doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateMuted)
      .text(String(guest.queueNumber || i + 1), x + 3, tableY + 6.5, { width: cols[0].width - 6, align: 'center' });
    x += cols[0].width;

    doc.font('Helvetica-Bold').fillColor(PALETTE.sky)
      .text(truncate(guest.guestId, 12), x + 4, tableY + 6.5, { width: cols[1].width - 8 });
    x += cols[1].width;

    doc.font('Helvetica-Bold').fillColor(PALETTE.slateText)
      .text(truncate(guest.name, 26), x + 4, tableY + 6.5, { width: cols[2].width - 8 });
    x += cols[2].width;

    doc.font('Helvetica').fillColor(PALETTE.slateMuted)
      .text(truncate(guest.company || '-', 18), x + 4, tableY + 6.5, { width: cols[3].width - 8 });
    x += cols[3].width;

    doc.font('Helvetica-Bold').fillColor(PALETTE.slateText)
      .text(truncate(guest.tableLocation || '-', 10), x + 3, tableY + 6.5, { width: cols[4].width - 6, align: 'center' });
    x += cols[4].width;

    const catColor =
      guest.category === 'VVIP' ? PALETTE.gold :
      guest.category === 'VIP' ? PALETTE.amber :
      guest.category === 'ORGANIZER' ? PALETTE.sky :
      PALETTE.slateMuted;
    doc.font('Helvetica-Bold').fillColor(catColor)
      .text(truncate(guest.category || 'REGULAR', 10), x + 3, tableY + 6.5, { width: cols[5].width - 6, align: 'center' });
    x += cols[5].width;

    doc.font('Helvetica').fillColor(PALETTE.slateMuted)
      .text(formatSourceShort(guest.registrationSource), x + 3, tableY + 6.5, { width: cols[6].width - 6, align: 'center' });
    x += cols[6].width;

    // Status pill
    doc.save();
    if (guest.checkedIn) {
      doc.roundedRect(x + 5, tableY + 4, cols[7].width - 10, 13, 3).fill(PALETTE.emeraldLight);
      doc.fontSize(6.5).font('Helvetica-Bold').fillColor(PALETTE.emerald)
        .text('HADIR', x + 5, tableY + 7, { width: cols[7].width - 10, align: 'center' });
    } else {
      doc.roundedRect(x + 5, tableY + 4, cols[7].width - 10, 13, 3).fill(PALETTE.roseLight);
      doc.fontSize(6.5).font('Helvetica-Bold').fillColor(PALETTE.rose)
        .text('BELUM', x + 5, tableY + 7, { width: cols[7].width - 10, align: 'center' });
    }
    doc.restore();
    x += cols[7].width;

    const ciCount = guest.checkinCount ?? (guest.checkedIn ? 1 : 0);
    doc.fontSize(7.5).font('Helvetica-Bold').fillColor(ciCount > 1 ? PALETTE.violet : PALETTE.slateMuted)
      .text(String(ciCount), x + 2, tableY + 6.5, { width: cols[8].width - 4, align: 'center' });
    x += cols[8].width;

    doc.fontSize(7).font('Helvetica').fillColor(PALETTE.slateMuted)
      .text(guest.checkedInAt ? formatLocalTimeWib(guest.checkedInAt) : '-', x + 3, tableY + 7, { width: cols[9].width - 6, align: 'center' });
    x += cols[9].width;

    const admins = guest.checkins?.map((c: any) => c.checkinByName).filter(Boolean).join(', ') || guest.checkedInByName || '-';
    doc.fontSize(7.5).fillColor(PALETTE.slateMuted)
      .text(truncate(admins, 20), x + 4, tableY + 6.5, { width: cols[10].width - 8 });
    x += cols[10].width;

    const hasSouvenir = guest.souvenirTaken || (guest.souvenirTakes?.length ?? 0) > 0;
    if (hasSouvenir) {
      doc.save();
      doc.roundedRect(x + 8, tableY + 4, cols[11].width - 16, 13, 3).fill(PALETTE.skyLight);
      doc.fontSize(6.5).font('Helvetica-Bold').fillColor(PALETTE.sky)
        .text('YA', x + 8, tableY + 7, { width: cols[11].width - 16, align: 'center' });
      doc.restore();
    } else {
      doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateLight)
        .text('-', x + 3, tableY + 6.5, { width: cols[11].width - 6, align: 'center' });
    }

    tableY += rowH;
  }

  // ===== PRIZE WINNERS SECTION =====
  if (prizeWinnersList.length > 0) {
    const drawPrizeHeader = (y: number) => {
      doc.save();
      doc.rect(marginLeft, y, pageWidth, 24).fill(PALETTE.navySoft);
      doc.rect(marginLeft, y + 22, pageWidth, 2).fill(PALETTE.gold);
      doc.fontSize(8).font('Helvetica-Bold').fillColor(PALETTE.white);
      doc.text('No', marginLeft + 4, y + 7, { width: 28, align: 'center' });
      doc.text('Guest ID', marginLeft + 34, y + 7, { width: 78 });
      doc.text('Nama Pemenang', marginLeft + 114, y + 7, { width: 165 });
      doc.text('Meja', marginLeft + 282, y + 7, { width: 65, align: 'center' });
      doc.text('Hadiah', marginLeft + 350, y + 7, { width: 165 });
      doc.text('Kategori', marginLeft + 518, y + 7, { width: 68, align: 'center' });
      doc.text('Waktu Menang', marginLeft + 590, y + 7, { width: 105, align: 'center' });
      doc.text('Status', marginLeft + 700, y + 7, { width: 75, align: 'center' });
      doc.restore();
      return y + 24;
    };

    doc.addPage();
    drawHeader('DAFTAR PEMENANG LUCKY DRAW');
    let py = drawPrizeHeader(92);

    prizeWinnersList.forEach(({ guest, pw }, idx) => {
      if (py + 22 > doc.page.height - 46) {
        doc.addPage();
        drawHeader('DAFTAR PEMENANG LUCKY DRAW');
        py = drawPrizeHeader(92);
      }
      doc.save();
      doc.rect(marginLeft, py, pageWidth, 22).fill(idx % 2 === 0 ? '#fffbeb' : PALETTE.white);
      doc.moveTo(marginLeft, py + 22).lineTo(marginLeft + pageWidth, py + 22).stroke('#fde68a');
      doc.restore();

      doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(String(idx + 1), marginLeft + 4, py + 7, { width: 28, align: 'center' });
      doc.font('Helvetica-Bold').fillColor(PALETTE.sky)
        .text(truncate(guest.guestId, 14), marginLeft + 34, py + 7, { width: 78 });
      doc.font('Helvetica-Bold').fillColor(PALETTE.slateText)
        .text(truncate(guest.name, 30), marginLeft + 114, py + 7, { width: 165 });
      doc.font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(truncate(guest.tableLocation || '-', 12), marginLeft + 282, py + 7, { width: 65, align: 'center' });
      doc.font('Helvetica-Bold').fillColor(PALETTE.amber)
        .text(truncate(pw.prize?.name || '-', 28), marginLeft + 350, py + 7, { width: 165 });
      doc.font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(pw.prize?.category === 'UTAMA' ? 'Utama' : 'Hiburan', marginLeft + 518, py + 7, { width: 68, align: 'center' });
      doc.text(formatLocalTimeWib(pw.wonAt), marginLeft + 590, py + 7, { width: 105, align: 'center' });

      doc.save();
      if (pw.collection) {
        doc.roundedRect(marginLeft + 706, py + 4, 62, 14, 3).fill(PALETTE.emeraldLight);
        doc.fontSize(6.5).font('Helvetica-Bold').fillColor(PALETTE.emerald)
          .text('DIAMBIL', marginLeft + 706, py + 7.5, { width: 62, align: 'center' });
      } else {
        doc.roundedRect(marginLeft + 706, py + 4, 62, 14, 3).fill(PALETTE.amberLight);
        doc.fontSize(6.5).font('Helvetica-Bold').fillColor(PALETTE.amber)
          .text('PENDING', marginLeft + 706, py + 7.5, { width: 62, align: 'center' });
      }
      doc.restore();
      py += 22;
    });
  }

  // ===== SOUVENIR DISTRIBUTION SECTION =====
  if (souvenirTakesList.length > 0) {
    const drawSouvenirHeader = (y: number) => {
      doc.save();
      doc.rect(marginLeft, y, pageWidth, 24).fill(PALETTE.navySoft);
      doc.rect(marginLeft, y + 22, pageWidth, 2).fill(PALETTE.sky);
      doc.fontSize(8).font('Helvetica-Bold').fillColor(PALETTE.white);
      doc.text('No', marginLeft + 4, y + 7, { width: 28, align: 'center' });
      doc.text('Guest ID', marginLeft + 34, y + 7, { width: 85 });
      doc.text('Nama Tamu', marginLeft + 122, y + 7, { width: 185 });
      doc.text('Meja', marginLeft + 310, y + 7, { width: 70, align: 'center' });
      doc.text('Souvenir', marginLeft + 384, y + 7, { width: 155 });
      doc.text('Waktu Ambil', marginLeft + 544, y + 7, { width: 115, align: 'center' });
      doc.text('Petugas', marginLeft + 664, y + 7, { width: 112 });
      doc.restore();
      return y + 24;
    };

    doc.addPage();
    drawHeader('DISTRIBUSI PENGAMBILAN SOUVENIR');
    let sy = drawSouvenirHeader(92);

    souvenirTakesList.forEach(({ guest, st }, idx) => {
      if (sy + 22 > doc.page.height - 46) {
        doc.addPage();
        drawHeader('DISTRIBUSI PENGAMBILAN SOUVENIR');
        sy = drawSouvenirHeader(92);
      }
      doc.save();
      doc.rect(marginLeft, sy, pageWidth, 22).fill(idx % 2 === 0 ? PALETTE.rowAlt : PALETTE.white);
      doc.moveTo(marginLeft, sy + 22).lineTo(marginLeft + pageWidth, sy + 22).stroke(PALETTE.border);
      doc.restore();

      doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(String(idx + 1), marginLeft + 4, sy + 7, { width: 28, align: 'center' });
      doc.font('Helvetica-Bold').fillColor(PALETTE.sky)
        .text(truncate(guest.guestId, 14), marginLeft + 34, sy + 7, { width: 85 });
      doc.font('Helvetica-Bold').fillColor(PALETTE.slateText)
        .text(truncate(guest.name, 34), marginLeft + 122, sy + 7, { width: 185 });
      doc.font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(truncate(guest.tableLocation || '-', 12), marginLeft + 310, sy + 7, { width: 70, align: 'center' });
      doc.font('Helvetica-Bold').fillColor(PALETTE.slateText)
        .text(truncate(st.souvenir?.name || '-', 28), marginLeft + 384, sy + 7, { width: 155 });
      doc.font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(formatLocalTimeWib(st.takenAt), marginLeft + 544, sy + 7, { width: 115, align: 'center' });
      doc.text(truncate(st.takenByName || '-', 20), marginLeft + 664, sy + 7, { width: 112 });
      sy += 22;
    });
  }

  // ===== FOOTERS ON EVERY PAGE =====
  const pageCount = doc.bufferedPageRange().count;
  for (let i = 0; i < pageCount; i++) {
    doc.switchToPage(i);
    const footY = doc.page.height - 28;
    doc.save();
    doc.moveTo(marginLeft, footY - 4).lineTo(marginLeft + pageWidth, footY - 4).stroke(PALETTE.border);
    doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateLight)
      .text(`${eventInfo.name || 'Event Management System'}  •  Laporan Resmi`, marginLeft, footY, { width: pageWidth / 2 });
    doc.fontSize(7.5).font('Helvetica-Bold').fillColor(PALETTE.slateMuted)
      .text(`Halaman ${i + 1} dari ${pageCount}`, marginLeft + pageWidth / 2, footY, { width: pageWidth / 2, align: 'right' });
    doc.restore();
  }
}
