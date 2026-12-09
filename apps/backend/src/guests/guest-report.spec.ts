import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { buildFullEventReportXlsx, buildSimpleGuestsXlsx } from './guest-report-xlsx';
import { renderEventReportPdf } from './guest-report-pdf';

const sampleGuests = [
  {
    id: 'g1',
    queueNumber: 1,
    guestId: 'G001',
    name: 'Budi Santoso',
    email: 'budi@example.com',
    category: 'VVIP',
    registrationSource: 'IMPORT',
    tableLocation: 'VVIP 1',
    company: 'PT Maju Bersama',
    department: 'Direksi',
    division: 'Executive',
    notes: '',
    checkedIn: true,
    checkinCount: 1,
    checkedInAt: '2026-12-07T02:15:00.000Z',
    checkedInByName: 'Admin A',
    checkins: [{ checkinByName: 'Admin A', counterName: 'Meja 1', checkinAt: '2026-12-07T02:15:00.000Z' }],
    souvenirTaken: true,
    souvenirTakes: [{ souvenir: { name: 'Tumbler Gold' }, takenAt: '2026-12-07T02:20:00.000Z', takenByName: 'Admin B' }],
    prizeWins: [
      {
        prize: { name: 'Laptop Pro', category: 'UTAMA' },
        wonAt: '2026-12-07T04:00:00.000Z',
        collection: { collectedAt: '2026-12-07T04:10:00.000Z', collectedByName: 'Admin A' },
      },
    ],
  },
  {
    id: 'g2',
    queueNumber: 2,
    guestId: 'G002',
    name: 'Siti Rahayu',
    email: '',
    category: 'REGULAR',
    registrationSource: 'MANUAL',
    tableLocation: '23',
    company: 'PT Maju Bersama',
    department: 'Operasional',
    division: '',
    notes: '',
    checkedIn: false,
    checkinCount: 0,
    checkedInAt: null,
    checkedInByName: null,
    checkins: [],
    souvenirTaken: false,
    souvenirTakes: [],
    prizeWins: [],
  },
];

describe('Guest Executive Reports (ExcelJS & PDFKit)', () => {
  it('builds styled simple Excel export with autofilter and category pill styling', async () => {
    const buf = await buildSimpleGuestsXlsx(sampleGuests);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as any);
    const ws = wb.getWorksheet('Guests');
    expect(ws).toBeDefined();
    expect(ws?.autoFilter).toBeDefined();
    // Header row has navy fill
    const headerFill = ws?.getRow(1).getCell(1).fill as ExcelJS.FillPattern;
    expect(headerFill?.fgColor?.argb).toBe('FF1E293B');
  });

  it('builds styled multi-sheet Executive Event Excel report', async () => {
    const buf = await buildFullEventReportXlsx(sampleGuests, {
      name: 'Gala Apresiasi 2026',
      date: 'Senin, 7 Desember 2026',
      time: '09:00',
      location: 'Ballroom Utama',
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as any);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      'Ringkasan Event',
      'Riwayat Check-in',
      'Semua Tamu',
      'Pemenang Lucky Draw',
      'Pengambilan Souvenir',
    ]);
    const summary = wb.getWorksheet('Ringkasan Event');
    expect(summary?.getCell(1, 1).value).toContain('Gala Apresiasi 2026');
    const allSheet = wb.getWorksheet('Semua Tamu');
    const checkinCellFill = allSheet?.getRow(4).getCell(12).fill as ExcelJS.FillPattern;
    expect(checkinCellFill?.fgColor?.argb).toBe('FFDCFCE7');
  });

  it('renders a valid multi-page Executive PDF report with donut chart and tables', async () => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));

    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });

    renderEventReportPdf(doc, sampleGuests, {
      name: 'Gala Apresiasi 2026',
      date: 'Senin, 7 Desember 2026',
      time: '09:00',
      location: 'Ballroom Utama',
    });
    // Exact page count: 1 executive dashboard + 1 guest table + 1 prize winners + 1 souvenir distribution (no trailing blank pages)
    expect(doc.bufferedPageRange().count).toBe(4);
    doc.end();

    const pdfBuf = await done;
    expect(pdfBuf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(pdfBuf.length).toBeGreaterThan(2500);
  });

  it('does not append trailing blank pages when rendering multi-page guest list', async () => {
    const manyGuests = Array.from({ length: 45 }, (_, i) => ({
      ...sampleGuests[1],
      id: `g-${i + 1}`,
      queueNumber: i + 1,
      guestId: `G${String(i + 1).padStart(3, '0')}`,
      name: `Tamu Uji ${i + 1}`,
      checkedIn: i % 2 === 0,
      checkinCount: i % 2 === 0 ? 1 : 0,
      checkedInAt: i % 2 === 0 ? '2026-12-07T02:15:00.000Z' : null,
      checkedInByName: i % 2 === 0 ? 'Admin A' : null,
    }));

    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });

    renderEventReportPdf(doc, manyGuests, {
      name: 'Gala Apresiasi 2026',
      date: 'Senin, 7 Desember 2026',
      time: '09:00',
      location: 'Ballroom Utama',
    });

    // 1 dashboard page + ceil(45 / 19) = 3 guest table pages = 4 total pages
    expect(doc.bufferedPageRange().count).toBe(4);
    doc.end();
    const pdfBuf = await done;
    expect(pdfBuf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });
});
