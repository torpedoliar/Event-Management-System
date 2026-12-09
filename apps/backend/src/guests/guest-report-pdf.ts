import * as fs from 'fs';
import * as path from 'path';
import type PDFKit from 'pdfkit';
import { formatLocalTimeWib, type ReportEventInfo } from './guest-report-xlsx';

const PALETTE = {
  navy: '#0f172a',
  navySoft: '#1e293b',
  gold: '#d4a853',
  goldDark: '#b48327',
  goldBg: '#fef3c7',
  emerald: '#16a34a',
  emeraldBg: '#dcfce7',
  amber: '#d97706',
  amberBg: '#fef9c3',
  sky: '#0284c7',
  skyBg: '#e0f2fe',
  rose: '#e11d48',
  roseBg: '#ffe4e6',
  violet: '#7c3aed',
  violetBg: '#f3e8ff',
  slateText: '#0f172a',
  slateMuted: '#475569',
  slateLight: '#94a3b8',
  border: '#e2e8f0',
  shadow: '#f1f5f9',
  rowAlt: '#f8fafc',
  white: '#ffffff',
};

function cleanStr(text: string | null | undefined): string {
  if (!text) return '-';
  return String(text).replace(/\s+/g, ' ').trim() || '-';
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

/**
 * Draws a crisp vector ring/donut chart segment using polygon approximation (100% PDFKit native).
 */
function drawDonutArc(
  doc: PDFKit.PDFDocument,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startDeg: number,
  endDeg: number,
  fillColor: string,
) {
  const sweep = endDeg - startDeg;
  if (sweep <= 0.1) return;
  const steps = Math.max(12, Math.ceil(sweep / 4));
  const toRad = (deg: number) => ((deg - 90) * Math.PI) / 180;

  doc.save();
  doc.moveTo(
    cx + outerR * Math.cos(toRad(startDeg)),
    cy + outerR * Math.sin(toRad(startDeg)),
  );
  for (let i = 1; i <= steps; i++) {
    const a = toRad(startDeg + (sweep * i) / steps);
    doc.lineTo(cx + outerR * Math.cos(a), cy + outerR * Math.sin(a));
  }
  for (let i = steps; i >= 0; i--) {
    const a = toRad(startDeg + (sweep * i) / steps);
    doc.lineTo(cx + innerR * Math.cos(a), cy + innerR * Math.sin(a));
  }
  doc.closePath().fill(fillColor);
  doc.restore();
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

  const drawHeader = (sectionTitle: string, rightPill?: string) => {
    doc.save();
    doc.rect(0, 0, doc.page.width, 78).fill(PALETTE.navy);
    // Subtle decorative gold accent geometry on right
    doc.polygon([doc.page.width - 150, 0], [doc.page.width, 0], [doc.page.width, 78], [doc.page.width - 110, 78])
      .fill('#162033');
    doc.rect(0, 78, doc.page.width, 3).fill(PALETTE.gold);
    doc.restore();

    let textX = marginLeft;
    if (logoPath) {
      try {
        doc.save();
        doc.roundedRect(marginLeft, 15, 48, 48, 8).fill(PALETTE.white);
        doc.image(logoPath, marginLeft + 4, 19, { fit: [40, 40], align: 'center', valign: 'center' });
        doc.restore();
        textX = marginLeft + 60;
      } catch {
        // Ignore unreadable image format cleanly
      }
    }

    doc.fontSize(8).font('Helvetica-Bold').fillColor(PALETTE.gold)
      .text(sectionTitle.toUpperCase(), textX, 15, { width: pageWidth - 240, lineBreak: false, ellipsis: true });

    doc.fontSize(17).font('Helvetica-Bold').fillColor(PALETTE.white)
      .text(eventInfo.name || 'Event Management Report', textX, 28, { width: pageWidth - 240, lineBreak: false, ellipsis: true });

    const metaParts = [
      eventInfo.date,
      eventInfo.time ? `${eventInfo.time} WIB` : '',
      eventInfo.location,
    ].filter(Boolean);
    if (metaParts.length > 0) {
      doc.fontSize(8.5).font('Helvetica').fillColor('#cbd5e1')
        .text(metaParts.join('  •  '), textX, 54, { width: pageWidth - 250, lineBreak: false, ellipsis: true });
    }

    if (rightPill) {
      doc.save();
      doc.roundedRect(doc.page.width - 175, 16, 145, 22, 11).fill('#1e293b').stroke(PALETTE.gold);
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor(PALETTE.gold)
        .text(rightPill, doc.page.width - 175, 23, { width: 145, align: 'center', lineBreak: false });
      doc.restore();
    }

    doc.fontSize(7.5).font('Helvetica').fillColor('#94a3b8')
      .text(`Diekspor: ${exportedAt} WIB`, doc.page.width - 210, 54, { width: 180, align: 'right', lineBreak: false });
  };

  const drawCard = (x: number, y: number, w: number, h: number) => {
    doc.save();
    doc.roundedRect(x + 1.5, y + 1.5, w, h, 8).fill(PALETTE.shadow);
    doc.roundedRect(x, y, w, h, 8).fillAndStroke(PALETTE.white, PALETTE.border);
    doc.restore();
  };

  const drawSectionCardHeader = (x: number, y: number, w: number, title: string, subtitle: string, badge?: string) => {
    doc.fontSize(9.5).font('Helvetica-Bold').fillColor(PALETTE.slateText)
      .text(title, x + 12, y + 10, { width: w - 95, lineBreak: false, ellipsis: true });
    doc.fontSize(7.2).font('Helvetica').fillColor(PALETTE.slateLight)
      .text(subtitle, x + 12, y + 22, { width: w - 24, lineBreak: false, ellipsis: true });
    if (badge) {
      doc.save();
      doc.roundedRect(x + w - 92, y + 9, 80, 15, 7.5).fill(PALETTE.goldBg);
      doc.fontSize(6.8).font('Helvetica-Bold').fillColor(PALETTE.goldDark)
        .text(badge, x + w - 92, y + 13, { width: 80, align: 'center', lineBreak: false });
      doc.restore();
    }
    doc.save();
    doc.moveTo(x + 12, y + 34).lineTo(x + w - 12, y + 34).stroke(PALETTE.border);
    doc.restore();
  };

  // ===== PAGE 1: EXECUTIVE ANALYTICS DASHBOARD =====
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

  drawHeader('Laporan Eksekutif & Analitik Event', `${checkinPercent}% KEHADIRAN`);

  // Row 1: 5 KPI Cards
  const kpiY = 93;
  const kpiH = 58;
  const kpiGap = 10;
  const kpiW = (pageWidth - kpiGap * 4) / 5;

  const drawKpi = (idx: number, label: string, val: string | number, sub: string, accent: string, tintBg: string) => {
    const x = marginLeft + idx * (kpiW + kpiGap);
    drawCard(x, kpiY, kpiW, kpiH);
    doc.save();
    doc.roundedRect(x, kpiY, kpiW, 4, 2).fill(accent);
    doc.roundedRect(x + kpiW - 26, kpiY + 11, 16, 16, 4).fill(tintBg);
    doc.circle(x + kpiW - 18, kpiY + 19, 3.2).fill(accent);
    doc.fontSize(7.2).font('Helvetica-Bold').fillColor(PALETTE.slateMuted)
      .text(label.toUpperCase(), x + 10, kpiY + 12, { width: kpiW - 40, lineBreak: false });
    doc.fontSize(20).font('Helvetica-Bold').fillColor(PALETTE.slateText)
      .text(String(val), x + 10, kpiY + 23, { width: kpiW - 20, lineBreak: false });
    doc.fontSize(7.2).font('Helvetica-Bold').fillColor(accent)
      .text(sub, x + 10, kpiY + 45, { width: kpiW - 20, lineBreak: false, ellipsis: true });
    doc.restore();
  };

  drawKpi(0, 'Total Tamu', totalGuests, 'Terdaftar di event', PALETTE.navySoft, PALETTE.shadow);
  drawKpi(1, 'Sudah Check-in', checkedInCount, `${checkinPercent}% telah hadir`, PALETTE.emerald, PALETTE.emeraldBg);
  drawKpi(2, 'Belum Check-in', notCheckedInCount, `${100 - checkinPercent}% menunggu`, PALETTE.rose, PALETTE.roseBg);
  drawKpi(3, 'Ambil Souvenir', souvenirCount, `${souvenirTakesList.length} total ambil`, PALETTE.sky, PALETTE.skyBg);
  drawKpi(4, 'Pemenang Hadiah', prizeWinnersList.length, `${prizeWinnersList.filter((x) => x.pw.collection).length} sudah diambil`, PALETTE.goldDark, PALETTE.goldBg);

  // Analytics calculations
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
    .slice(-11);
  const peakBucket = timelineBuckets.length
    ? timelineBuckets.reduce((best, cur) => (cur[1] > best[1] ? cur : best), timelineBuckets[0])
    : null;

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
    .slice(0, 6);
  const topOperators = Array.from(operatorMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  // Row 2: 3-Column Visual Row (Donut + Timeline Bar Chart + Categories & Operators)
  const row2Y = kpiY + kpiH + 12;
  const row2H = 188;
  const gap = 11;
  const col1W = 195;
  const col3W = 215;
  const col2W = pageWidth - col1W - col3W - gap * 2;

  // Card 1: Attendance Donut Chart
  drawCard(marginLeft, row2Y, col1W, row2H);
  drawSectionCardHeader(marginLeft, row2Y, col1W, 'Rasio Kehadiran', 'Tamu hadir vs menunggu');
  const cx = marginLeft + col1W / 2;
  const cy = row2Y + 95;
  if (totalGuests > 0) {
    const hadirDeg = (checkedInCount / totalGuests) * 360;
    drawDonutArc(doc, cx, cy, 46, 30, 0, 360, '#e2e8f0');
    if (hadirDeg > 0) {
      drawDonutArc(doc, cx, cy, 46, 30, 0, Math.min(359.9, hadirDeg), PALETTE.emerald);
    }
  } else {
    drawDonutArc(doc, cx, cy, 46, 30, 0, 360, '#e2e8f0');
  }
  doc.fontSize(17).font('Helvetica-Bold').fillColor(PALETTE.slateText)
    .text(`${checkinPercent}%`, cx - 32, cy - 11, { width: 64, align: 'center', lineBreak: false });
  doc.fontSize(7).font('Helvetica').fillColor(PALETTE.slateMuted)
    .text(`${checkedInCount} / ${totalGuests}`, cx - 32, cy + 8, { width: 64, align: 'center', lineBreak: false });

  // Donut Legend
  const legY = row2Y + 153;
  doc.save();
  doc.circle(marginLeft + 26, legY + 4, 3.5).fill(PALETTE.emerald);
  doc.fontSize(7.5).font('Helvetica-Bold').fillColor(PALETTE.slateText)
    .text(`Hadir: ${checkedInCount}`, marginLeft + 34, legY, { width: 70, lineBreak: false });
  doc.circle(marginLeft + 112, legY + 4, 3.5).fill('#cbd5e1');
  doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateMuted)
    .text(`Belum: ${notCheckedInCount}`, marginLeft + 120, legY, { width: 70, lineBreak: false });
  doc.restore();

  // Card 2: Arus Kedatangan Vertical Bar Chart
  const col2X = marginLeft + col1W + gap;
  drawCard(col2X, row2Y, col2W, row2H);
  drawSectionCardHeader(
    col2X,
    row2Y,
    col2W,
    'Arus Kedatangan Tamu',
    `Interval per ${bucketMin === 60 ? '1 jam' : '15 menit'} (WIB)`,
    peakBucket ? `Puncak ${formatWibTimeShort(peakBucket[0])}` : undefined,
  );
  if (timelineBuckets.length === 0) {
    doc.fontSize(8.5).font('Helvetica').fillColor(PALETTE.slateLight)
      .text('Belum ada data arus kedatangan.', col2X + 12, row2Y + 102, { width: col2W - 24, align: 'center' });
  } else {
    const plotX = col2X + 18;
    const plotY = row2Y + 48;
    const plotW = col2W - 36;
    const plotH = row2H - 76;
    const maxVal = Math.max(1, ...timelineBuckets.map((b) => b[1]));
    const slotW = plotW / timelineBuckets.length;
    const barW = Math.min(24, Math.max(8, slotW - 7));

    doc.save();
    // Subtle horizontal reference gridlines
    for (let gIdx = 0; gIdx <= 3; gIdx++) {
      const gy = plotY + (plotH * gIdx) / 3;
      doc.moveTo(plotX, gy).lineTo(plotX + plotW, gy)
        .strokeColor(gIdx === 3 ? '#cbd5e1' : '#f1f5f9')
        .lineWidth(0.75)
        .stroke();
    }
    timelineBuckets.forEach(([ms, cnt], i) => {
      const isPeak = peakBucket && peakBucket[0] === ms;
      const h = Math.max(5, (cnt / maxVal) * (plotH - 16));
      const bx = plotX + i * slotW + (slotW - barW) / 2;
      const by = plotY + plotH - h;
      doc.roundedRect(bx, by, barW, h, 3).fill(isPeak ? PALETTE.emerald : PALETTE.gold);
      doc.fontSize(7).font('Helvetica-Bold').fillColor(isPeak ? PALETTE.emerald : PALETTE.slateText)
        .text(String(cnt), bx - 5, by - 10, { width: barW + 10, align: 'center', lineBreak: false });
      doc.fontSize(6.4).font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(formatWibTimeShort(ms), bx - 7, plotY + plotH + 5, { width: barW + 14, align: 'center', lineBreak: false });
    });
    doc.restore();
  }

  // Card 3: Kategori & Petugas Aktif
  const col3X = col2X + col2W + gap;
  drawCard(col3X, row2Y, col3W, row2H);
  drawSectionCardHeader(col3X, row2Y, col3W, 'Kategori & Petugas', 'Distribusi tamu yang hadir');
  const catColors: Record<string, string> = {
    VVIP: PALETTE.goldDark,
    VIP: PALETTE.amber,
    ORGANIZER: PALETTE.sky,
    SPONSOR: PALETTE.emerald,
    SPEAKER: PALETTE.rose,
    MEDIA: PALETTE.violet,
    REGULAR: '#64748b',
  };
  if (topCategories.length === 0) {
    doc.fontSize(8).font('Helvetica').fillColor(PALETTE.slateLight)
      .text('Belum ada data kategori.', col3X + 12, row2Y + 70, { width: col3W - 24, align: 'center' });
  } else {
    let ky = row2Y + 42;
    const barMax = col3W - 115;
    for (const [cat, cnt] of topCategories.slice(0, 4)) {
      const share = checkedInCount > 0 ? Math.round((cnt / checkedInCount) * 100) : 0;
      const col = catColors[cat] || PALETTE.navySoft;
      doc.fontSize(7.2).font('Helvetica-Bold').fillColor(PALETTE.slateText)
        .text(cat, col3X + 12, ky + 1, { width: 52, lineBreak: false, ellipsis: true });
      doc.save();
      doc.roundedRect(col3X + 66, ky + 2, barMax, 7, 3.5).fill('#f1f5f9');
      doc.roundedRect(col3X + 66, ky + 2, Math.max(5, (barMax * share) / 100), 7, 3.5).fill(col);
      doc.restore();
      doc.fontSize(7).font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(`${cnt} (${share}%)`, col3X + 66 + barMax + 4, ky + 1, { width: 38, align: 'right', lineBreak: false });
      ky += 17;
    }
  }

  // Petugas mini-section inside Card 3
  const opStartY = row2Y + 118;
  doc.save();
  doc.moveTo(col3X + 12, opStartY).lineTo(col3X + col3W - 12, opStartY).stroke(PALETTE.border);
  doc.restore();
  doc.fontSize(7).font('Helvetica-Bold').fillColor(PALETTE.slateMuted)
    .text('PETUGAS CHECK-IN TERAKTIF', col3X + 12, opStartY + 6, { width: col3W - 24, lineBreak: false });
  if (topOperators.length === 0) {
    doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateLight)
      .text('Belum ada aktivitas petugas', col3X + 12, opStartY + 24);
  } else {
    let oy = opStartY + 19;
    for (const [op, cnt] of topOperators.slice(0, 3)) {
      doc.fontSize(7.4).font('Helvetica').fillColor(PALETTE.slateText)
        .text(op, col3X + 12, oy, { width: col3W - 60, lineBreak: false, ellipsis: true });
      doc.fontSize(7.4).font('Helvetica-Bold').fillColor(PALETTE.emerald)
        .text(`${cnt}×`, col3X + col3W - 44, oy, { width: 32, align: 'right', lineBreak: false });
      oy += 15;
    }
  }

  // Row 3: 2-Column Breakdown (Top Companies + Top Tables)
  const row3Y = row2Y + row2H + 12;
  const row3H = 162;
  const halfW = (pageWidth - gap) / 2;

  // Left: Kehadiran per Perusahaan
  drawCard(marginLeft, row3Y, halfW, row3H);
  drawSectionCardHeader(marginLeft, row3Y, halfW, 'Kehadiran per Perusahaan (Top 6)', 'Hijau = Hadir  •  Abu = Belum Hadir');
  if (topCompanies.length === 0) {
    doc.fontSize(8.5).font('Helvetica').fillColor(PALETTE.slateLight)
      .text('Belum ada data perusahaan.', marginLeft + 12, row3Y + 86, { width: halfW - 24, align: 'center' });
  } else {
    const maxComp = Math.max(1, ...topCompanies.map((c) => c[1].total));
    let cy2 = row3Y + 44;
    const labelW = 122;
    const barMaxW = halfW - labelW - 82;
    for (const [comp, st] of topCompanies) {
      const totalW = Math.max(6, (st.total / maxComp) * barMaxW);
      const hadirW = st.total > 0 ? (st.checkedIn / st.total) * totalW : 0;
      const pct = st.total > 0 ? Math.round((st.checkedIn / st.total) * 100) : 0;

      doc.fontSize(7.6).font('Helvetica-Bold').fillColor(PALETTE.slateText)
        .text(comp, marginLeft + 12, cy2 + 1, { width: labelW - 14, lineBreak: false, ellipsis: true });
      doc.save();
      doc.roundedRect(marginLeft + labelW, cy2 + 2.5, totalW, 8.5, 4).fill('#cbd5e1');
      if (hadirW > 0) {
        doc.roundedRect(marginLeft + labelW, cy2 + 2.5, Math.max(5, hadirW), 8.5, 4).fill(PALETTE.emerald);
      }
      doc.restore();
      doc.fontSize(7.2).font('Helvetica-Bold').fillColor(PALETTE.slateMuted)
        .text(`${st.checkedIn}/${st.total} (${pct}%)`, marginLeft + labelW + barMaxW + 6, cy2 + 1, { width: 64, align: 'right', lineBreak: false });
      cy2 += 19;
    }
  }

  // Right: Top Lokasi Meja
  const rightColX = marginLeft + halfW + gap;
  drawCard(rightColX, row3Y, halfW, row3H);
  drawSectionCardHeader(rightColX, row3Y, halfW, 'Lokasi Meja Paling Ramai (Top 6)', 'Jumlah tamu check-in per meja / ruangan');
  if (topTables.length === 0) {
    doc.fontSize(8.5).font('Helvetica').fillColor(PALETTE.slateLight)
      .text('Belum ada distribusi lokasi meja.', rightColX + 12, row3Y + 86, { width: halfW - 24, align: 'center' });
  } else {
    const maxTbl = Math.max(1, ...topTables.map((t) => t[1]));
    let ty = row3Y + 44;
    const tLabelW = 100;
    const tBarMax = halfW - tLabelW - 60;
    for (const [tbl, cnt] of topTables) {
      const bw = Math.max(6, (cnt / maxTbl) * tBarMax);
      doc.fontSize(7.6).font('Helvetica-Bold').fillColor(PALETTE.slateText)
        .text(tbl, rightColX + 12, ty + 1, { width: tLabelW - 14, lineBreak: false, ellipsis: true });
      doc.save();
      doc.roundedRect(rightColX + tLabelW, ty + 2.5, tBarMax, 8.5, 4).fill('#f1f5f9');
      doc.roundedRect(rightColX + tLabelW, ty + 2.5, bw, 8.5, 4).fill(PALETTE.sky);
      doc.restore();
      doc.fontSize(7.5).font('Helvetica-Bold').fillColor(PALETTE.sky)
        .text(`${cnt} tamu`, rightColX + tLabelW + tBarMax + 6, ty + 1, { width: 44, align: 'right', lineBreak: false });
      ty += 19;
    }
  }

  // ===== PAGE 2+: GUEST DIRECTORY TABLE =====
  doc.addPage();
  drawHeader('Daftar Lengkap Tamu Event', `${totalGuests} TAMU`);

  const fixedColsSum = 28 + 62 + 134 + 90 + 54 + 54 + 46 + 50 + 24 + 90 + 100;
  const cols = [
    { label: 'No', width: 28, align: 'center' as const },
    { label: 'ID Tamu', width: 62, align: 'left' as const },
    { label: 'Nama Lengkap', width: 134, align: 'left' as const },
    { label: 'Perusahaan', width: 90, align: 'left' as const },
    { label: 'Meja', width: 54, align: 'center' as const },
    { label: 'Kategori', width: 54, align: 'center' as const },
    { label: 'Sumber', width: 46, align: 'center' as const },
    { label: 'Status', width: 50, align: 'center' as const },
    { label: 'CI', width: 24, align: 'center' as const },
    { label: 'Waktu Check-in', width: 90, align: 'center' as const },
    { label: 'Petugas', width: 100, align: 'left' as const },
    { label: 'Souvenir', width: pageWidth - fixedColsSum, align: 'center' as const },
  ];

  const headerH = 26;
  const rowH = 22;

  const drawGuestTableHeader = (y: number) => {
    doc.save();
    doc.roundedRect(marginLeft, y, pageWidth, headerH, 4).fill(PALETTE.navySoft);
    doc.rect(marginLeft, y + headerH - 2, pageWidth, 2).fill(PALETTE.gold);
    doc.restore();

    let x = marginLeft;
    doc.fontSize(7.5).font('Helvetica-Bold').fillColor(PALETTE.white);
    for (const col of cols) {
      doc.text(col.label, x + 4, y + 8.5, { width: col.width - 8, align: col.align, lineBreak: false });
      x += col.width;
    }
    return y + headerH;
  };

  let tableY = drawGuestTableHeader(94);

  for (let i = 0; i < allGuests.length; i++) {
    const guest = allGuests[i];
    if (tableY + rowH > doc.page.height - 46) {
      doc.addPage();
      drawHeader('Daftar Lengkap Tamu Event', `${totalGuests} TAMU`);
      tableY = drawGuestTableHeader(94);
    }

    doc.save();
    doc.rect(marginLeft, tableY, pageWidth, rowH).fill(i % 2 === 0 ? PALETTE.rowAlt : PALETTE.white);
    doc.moveTo(marginLeft, tableY + rowH).lineTo(marginLeft + pageWidth, tableY + rowH).stroke(PALETTE.border);
    doc.restore();

    let x = marginLeft;
    const textY = tableY + 7;

    doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateMuted)
      .text(String(guest.queueNumber || i + 1), x + 3, textY, { width: cols[0].width - 6, align: 'center', lineBreak: false });
    x += cols[0].width;

    doc.font('Helvetica-Bold').fillColor(PALETTE.sky)
      .text(cleanStr(guest.guestId), x + 4, textY, { width: cols[1].width - 8, lineBreak: false, ellipsis: true });
    x += cols[1].width;

    doc.font('Helvetica-Bold').fillColor(PALETTE.slateText)
      .text(cleanStr(guest.name), x + 4, textY, { width: cols[2].width - 8, lineBreak: false, ellipsis: true });
    x += cols[2].width;

    doc.font('Helvetica').fillColor(PALETTE.slateMuted)
      .text(cleanStr(guest.company), x + 4, textY, { width: cols[3].width - 8, lineBreak: false, ellipsis: true });
    x += cols[3].width;

    doc.font('Helvetica-Bold').fillColor(PALETTE.slateText)
      .text(cleanStr(guest.tableLocation), x + 3, textY, { width: cols[4].width - 6, align: 'center', lineBreak: false, ellipsis: true });
    x += cols[4].width;

    // Category pill
    const cat = String(guest.category || 'REGULAR').toUpperCase();
    const catBg =
      cat === 'VVIP' ? PALETTE.goldBg :
      cat === 'VIP' ? PALETTE.amberBg :
      cat === 'ORGANIZER' ? PALETTE.skyBg :
      PALETTE.shadow;
    const catFg =
      cat === 'VVIP' ? PALETTE.goldDark :
      cat === 'VIP' ? PALETTE.amber :
      cat === 'ORGANIZER' ? PALETTE.sky :
      PALETTE.slateMuted;
    doc.save();
    doc.roundedRect(x + 4, tableY + 4.5, cols[5].width - 8, 13, 6).fill(catBg);
    doc.fontSize(6.3).font('Helvetica-Bold').fillColor(catFg)
      .text(cat, x + 4, tableY + 7.5, { width: cols[5].width - 8, align: 'center', lineBreak: false, ellipsis: true });
    doc.restore();
    x += cols[5].width;

    doc.fontSize(7.2).font('Helvetica').fillColor(PALETTE.slateMuted)
      .text(formatSourceShort(guest.registrationSource), x + 3, textY, { width: cols[6].width - 6, align: 'center', lineBreak: false });
    x += cols[6].width;

    // Status pill
    doc.save();
    if (guest.checkedIn) {
      doc.roundedRect(x + 4, tableY + 4.5, cols[7].width - 8, 13, 6).fill(PALETTE.emeraldBg);
      doc.fontSize(6.4).font('Helvetica-Bold').fillColor(PALETTE.emerald)
        .text('HADIR', x + 4, tableY + 7.5, { width: cols[7].width - 8, align: 'center', lineBreak: false });
    } else {
      doc.roundedRect(x + 4, tableY + 4.5, cols[7].width - 8, 13, 6).fill(PALETTE.roseBg);
      doc.fontSize(6.4).font('Helvetica-Bold').fillColor(PALETTE.rose)
        .text('BELUM', x + 4, tableY + 7.5, { width: cols[7].width - 8, align: 'center', lineBreak: false });
    }
    doc.restore();
    x += cols[7].width;

    const ciCount = guest.checkinCount ?? (guest.checkedIn ? 1 : 0);
    doc.fontSize(7.5).font('Helvetica-Bold').fillColor(ciCount > 1 ? PALETTE.violet : PALETTE.slateMuted)
      .text(String(ciCount), x + 2, textY, { width: cols[8].width - 4, align: 'center', lineBreak: false });
    x += cols[8].width;

    doc.fontSize(6.9).font('Helvetica').fillColor(PALETTE.slateMuted)
      .text(guest.checkedInAt ? formatLocalTimeWib(guest.checkedInAt) : '-', x + 3, textY + 0.5, { width: cols[9].width - 6, align: 'center', lineBreak: false });
    x += cols[9].width;

    const admins = guest.checkins?.map((c: any) => c.checkinByName).filter(Boolean).join(', ') || guest.checkedInByName || '-';
    doc.fontSize(7.4).fillColor(PALETTE.slateMuted)
      .text(cleanStr(admins), x + 4, textY, { width: cols[10].width - 8, lineBreak: false, ellipsis: true });
    x += cols[10].width;

    const hasSouvenir = guest.souvenirTaken || (guest.souvenirTakes?.length ?? 0) > 0;
    if (hasSouvenir) {
      doc.save();
      doc.roundedRect(x + 8, tableY + 4.5, cols[11].width - 16, 13, 6).fill(PALETTE.skyBg);
      doc.fontSize(6.4).font('Helvetica-Bold').fillColor(PALETTE.sky)
        .text('YA', x + 8, tableY + 7.5, { width: cols[11].width - 16, align: 'center', lineBreak: false });
      doc.restore();
    } else {
      doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateLight)
        .text('-', x + 3, textY, { width: cols[11].width - 6, align: 'center', lineBreak: false });
    }

    tableY += rowH;
  }

  // ===== PRIZE WINNERS SECTION =====
  if (prizeWinnersList.length > 0) {
    const drawPrizeHeader = (y: number) => {
      doc.save();
      doc.roundedRect(marginLeft, y, pageWidth, 25, 4).fill(PALETTE.navySoft);
      doc.rect(marginLeft, y + 23, pageWidth, 2).fill(PALETTE.gold);
      doc.fontSize(7.8).font('Helvetica-Bold').fillColor(PALETTE.white);
      doc.text('No', marginLeft + 4, y + 8, { width: 28, align: 'center', lineBreak: false });
      doc.text('Guest ID', marginLeft + 34, y + 8, { width: 78, lineBreak: false });
      doc.text('Nama Pemenang', marginLeft + 114, y + 8, { width: 165, lineBreak: false });
      doc.text('Meja', marginLeft + 282, y + 8, { width: 65, align: 'center', lineBreak: false });
      doc.text('Hadiah', marginLeft + 350, y + 8, { width: 165, lineBreak: false });
      doc.text('Kategori', marginLeft + 518, y + 8, { width: 68, align: 'center', lineBreak: false });
      doc.text('Waktu Menang', marginLeft + 590, y + 8, { width: 105, align: 'center', lineBreak: false });
      doc.text('Status', marginLeft + 700, y + 8, { width: 75, align: 'center', lineBreak: false });
      doc.restore();
      return y + 25;
    };

    doc.addPage();
    drawHeader('Daftar Pemenang Lucky Draw', `${prizeWinnersList.length} PEMENANG`);
    let py = drawPrizeHeader(94);

    prizeWinnersList.forEach(({ guest, pw }, idx) => {
      if (py + 23 > doc.page.height - 46) {
        doc.addPage();
        drawHeader('Daftar Pemenang Lucky Draw', `${prizeWinnersList.length} PEMENANG`);
        py = drawPrizeHeader(94);
      }
      doc.save();
      doc.rect(marginLeft, py, pageWidth, 23).fill(idx % 2 === 0 ? '#fffbeb' : PALETTE.white);
      doc.moveTo(marginLeft, py + 23).lineTo(marginLeft + pageWidth, py + 23).stroke('#fde68a');
      doc.restore();

      const ty = py + 7.5;
      doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(String(idx + 1), marginLeft + 4, ty, { width: 28, align: 'center', lineBreak: false });
      doc.font('Helvetica-Bold').fillColor(PALETTE.sky)
        .text(cleanStr(guest.guestId), marginLeft + 34, ty, { width: 78, lineBreak: false, ellipsis: true });
      doc.font('Helvetica-Bold').fillColor(PALETTE.slateText)
        .text(cleanStr(guest.name), marginLeft + 114, ty, { width: 165, lineBreak: false, ellipsis: true });
      doc.font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(cleanStr(guest.tableLocation), marginLeft + 282, ty, { width: 65, align: 'center', lineBreak: false, ellipsis: true });
      doc.font('Helvetica-Bold').fillColor(PALETTE.amber)
        .text(cleanStr(pw.prize?.name), marginLeft + 350, ty, { width: 165, lineBreak: false, ellipsis: true });
      doc.font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(pw.prize?.category === 'UTAMA' ? 'Utama' : 'Hiburan', marginLeft + 518, ty, { width: 68, align: 'center', lineBreak: false });
      doc.text(formatLocalTimeWib(pw.wonAt), marginLeft + 590, ty, { width: 105, align: 'center', lineBreak: false });

      doc.save();
      if (pw.collection) {
        doc.roundedRect(marginLeft + 706, py + 5, 62, 13.5, 6).fill(PALETTE.emeraldBg);
        doc.fontSize(6.5).font('Helvetica-Bold').fillColor(PALETTE.emerald)
          .text('DIAMBIL', marginLeft + 706, py + 8, { width: 62, align: 'center', lineBreak: false });
      } else {
        doc.roundedRect(marginLeft + 706, py + 5, 62, 13.5, 6).fill(PALETTE.amberBg);
        doc.fontSize(6.5).font('Helvetica-Bold').fillColor(PALETTE.amber)
          .text('PENDING', marginLeft + 706, py + 8, { width: 62, align: 'center', lineBreak: false });
      }
      doc.restore();
      py += 23;
    });
  }

  // ===== SOUVENIR DISTRIBUTION SECTION =====
  if (souvenirTakesList.length > 0) {
    const drawSouvenirHeader = (y: number) => {
      doc.save();
      doc.roundedRect(marginLeft, y, pageWidth, 25, 4).fill(PALETTE.navySoft);
      doc.rect(marginLeft, y + 23, pageWidth, 2).fill(PALETTE.sky);
      doc.fontSize(7.8).font('Helvetica-Bold').fillColor(PALETTE.white);
      doc.text('No', marginLeft + 4, y + 8, { width: 28, align: 'center', lineBreak: false });
      doc.text('Guest ID', marginLeft + 34, y + 8, { width: 85, lineBreak: false });
      doc.text('Nama Tamu', marginLeft + 122, y + 8, { width: 185, lineBreak: false });
      doc.text('Meja', marginLeft + 310, y + 8, { width: 70, align: 'center', lineBreak: false });
      doc.text('Souvenir', marginLeft + 384, y + 8, { width: 155, lineBreak: false });
      doc.text('Waktu Ambil', marginLeft + 544, y + 8, { width: 115, align: 'center', lineBreak: false });
      doc.text('Petugas', marginLeft + 664, y + 8, { width: 112, lineBreak: false });
      doc.restore();
      return y + 25;
    };

    doc.addPage();
    drawHeader('Distribusi Pengambilan Souvenir', `${souvenirTakesList.length} DIAMBIL`);
    let sy = drawSouvenirHeader(94);

    souvenirTakesList.forEach(({ guest, st }, idx) => {
      if (sy + 23 > doc.page.height - 46) {
        doc.addPage();
        drawHeader('Distribusi Pengambilan Souvenir', `${souvenirTakesList.length} DIAMBIL`);
        sy = drawSouvenirHeader(94);
      }
      doc.save();
      doc.rect(marginLeft, sy, pageWidth, 23).fill(idx % 2 === 0 ? PALETTE.rowAlt : PALETTE.white);
      doc.moveTo(marginLeft, sy + 23).lineTo(marginLeft + pageWidth, sy + 23).stroke(PALETTE.border);
      doc.restore();

      const ty = sy + 7.5;
      doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(String(idx + 1), marginLeft + 4, ty, { width: 28, align: 'center', lineBreak: false });
      doc.font('Helvetica-Bold').fillColor(PALETTE.sky)
        .text(cleanStr(guest.guestId), marginLeft + 34, ty, { width: 85, lineBreak: false, ellipsis: true });
      doc.font('Helvetica-Bold').fillColor(PALETTE.slateText)
        .text(cleanStr(guest.name), marginLeft + 122, ty, { width: 185, lineBreak: false, ellipsis: true });
      doc.font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(cleanStr(guest.tableLocation), marginLeft + 310, ty, { width: 70, align: 'center', lineBreak: false, ellipsis: true });
      doc.font('Helvetica-Bold').fillColor(PALETTE.slateText)
        .text(cleanStr(st.souvenir?.name), marginLeft + 384, ty, { width: 155, lineBreak: false, ellipsis: true });
      doc.font('Helvetica').fillColor(PALETTE.slateMuted)
        .text(formatLocalTimeWib(st.takenAt), marginLeft + 544, ty, { width: 115, align: 'center', lineBreak: false });
      doc.text(cleanStr(st.takenByName), marginLeft + 664, ty, { width: 112, lineBreak: false, ellipsis: true });
      sy += 23;
    });
  }

  // ===== FOOTERS ON EVERY PAGE =====
  const pageCount = doc.bufferedPageRange().count;
  for (let i = 0; i < pageCount; i++) {
    doc.switchToPage(i);
    // Temporarily zero bottom margin so footer text below margin=30 never triggers PDFKit auto-addPage()
    const prevBottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const footY = doc.page.height - 24;
    doc.save();
    doc.moveTo(marginLeft, footY - 5).lineTo(marginLeft + pageWidth, footY - 5).stroke(PALETTE.border);
    doc.fontSize(7.5).font('Helvetica').fillColor(PALETTE.slateLight)
      .text(`${eventInfo.name || 'Event Management System'}  •  Laporan Eksekutif`, marginLeft, footY, { width: pageWidth / 2, lineBreak: false });
    doc.fontSize(7.5).font('Helvetica-Bold').fillColor(PALETTE.slateMuted)
      .text(`Halaman ${i + 1} dari ${pageCount}`, marginLeft + pageWidth / 2, footY, { width: pageWidth / 2, align: 'right', lineBreak: false });
    doc.restore();
    doc.page.margins.bottom = prevBottomMargin;
  }
}
