import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  Patch,
  Request,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthService } from '../auth/auth.service';
import { photosStorage } from '../common/storage';
import { CreateGuestDto, BulkDeleteGuestsDto, BulkUpdateGuestsDto, GuestCategory } from './dto/create-guest.dto';
import { QueryGuestsDto } from './dto/query-guests.dto';
import { UpdateGuestDto } from './dto/update-guest.dto';
import { GuestsService } from './guests.service';
import {
  buildFullEventReportXlsx,
  buildSimpleGuestsXlsx,
  type ReportEventInfo,
} from './guest-report-xlsx';
import { renderEventReportPdf } from './guest-report-pdf';
import * as multer from 'multer';
import { parseString } from '@fast-csv/parse';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request as ExpressRequest } from 'express';
import { emitEvent } from '../common/sse';
import * as XLSX from 'xlsx';
import PDFDocument from 'pdfkit';
import * as fs from 'fs';
import * as path from 'path';

@Controller()
export class GuestsController {
  constructor(
    private readonly guests: GuestsService,
    private readonly auth: AuthService,
  ) { }

  @SkipThrottle({ default: true, short: true, medium: true, long: true })
  @UseGuards(JwtAuthGuard)
  @Get('guests')
  list(@Query() query: QueryGuestsDto) {
    return this.guests.list(query);
  }

  @SkipThrottle({ default: true, short: true, medium: true, long: true })
  @UseGuards(JwtAuthGuard)
  @Get('guests/cursor')
  listCursor(@Query() query: QueryGuestsDto) {
    return this.guests.listCursor(query);
  }

  @UseGuards(JwtAuthGuard)
  @Get('guests/stats')
  stats(@Query('eventId') eventId?: string) {
    return this.guests.stats(eventId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('guests/stats/company')
  companyStats(@Query('eventId') eventId?: string) {
    return this.guests.companyStats(eventId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('guests/stats/checkins')
  checkinAnalytics(@Query('eventId') eventId?: string) {
    return this.guests.checkinAnalytics(eventId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('guests/template')
  async downloadTemplate(@Res() res: Response) {
    try {
      const headers = ['guest_id', 'name', 'table_location', 'email', 'company', 'department', 'division', 'category', 'notes'];
      const example1 = ['G001', 'Budi Santoso', 'Meja 1', 'budi@email.com', 'PT Contoh', 'IT', 'Engineering', 'VIP', 'Catatan opsional'];
      const example2 = ['G002', 'Siti Rahayu', '-', '', 'PT Lainnya', '', '', 'REGULAR', ''];

      const ws = XLSX.utils.aoa_to_sheet([headers, example1, example2]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Template Import Tamu');

      // Auto-width columns
      ws['!cols'] = headers.map(h => ({ wch: Math.max(h.length, 15) }));

      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

      res.set({
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="template_import_tamu.xlsx"',
        'Content-Length': buffer.length,
      });

      res.send(buffer);
    } catch (error: any) {
      console.error('Template download error:', error);
      res.status(500).json({
        error: 'Gagal membuat template',
        message: error.message || 'Terjadi kesalahan saat membuat file template Excel.',
      });
    }
  }

  @UseGuards(JwtAuthGuard)
  @Get('guests/export')
  async exportXlsx(@Res() res: Response, @Query('eventId') eventId?: string) {
    try {
      const pageSize = 1000;
      let page = 1;

      // Get active event if no eventId provided
      let activeEventId = eventId;
      let eventName = 'guests';
      if (!activeEventId) {
        const activeEvent = await this.guests.getActiveEvent();
        if (!activeEvent) {
          res.status(400).json({
            error: 'Tidak ada event aktif',
            message: 'Silakan aktifkan event terlebih dahulu sebelum export data tamu.'
          });
          return;
        }
        activeEventId = activeEvent.id;
        eventName = activeEvent.name?.replace(/[^a-zA-Z0-9]/g, '_') || 'guests';
      }

      // Collect all guest data
      const allGuests: any[] = [];
      while (true) {
        const { data } = await this.guests.list({ page, pageSize, eventId: activeEventId });
        if (!data.length) break;
        allGuests.push(...data);
        page++;
      }

      // Check if there's any data
      if (allGuests.length === 0) {
        res.status(404).json({
          error: 'Data kosong',
          message: 'Tidak ada data tamu untuk di-export. Silakan tambahkan tamu terlebih dahulu.'
        });
        return;
      }

      const buffer = await buildSimpleGuestsXlsx(allGuests);

      const filename = `data_tamu_${eventName}_${new Date().toISOString().slice(0, 10)}.xlsx`;
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (error: any) {
      console.error('Export error:', error);
      res.status(500).json({
        error: 'Gagal export',
        message: error.message || 'Terjadi kesalahan saat mengexport data tamu.'
      });
    }
  }

  @UseGuards(JwtAuthGuard)
  @Get('guests/export/full')
  async exportFullXlsx(@Res() res: Response, @Query('eventId') eventId?: string) {
    try {
      const pageSize = 1000;
      let page = 1;

      // Get event info for the export
      let activeEventId = eventId;
      let eventRecord: any = null;
      if (!activeEventId) {
        eventRecord = await this.guests.getActiveEvent();
        if (!eventRecord) {
          res.status(400).json({
            error: 'Tidak ada event aktif',
            message: 'Silakan aktifkan event terlebih dahulu sebelum export laporan.'
          });
          return;
        }
        activeEventId = eventRecord.id;
      } else {
        eventRecord = await this.guests.getEventById(eventId!);
        if (!eventRecord) {
          res.status(404).json({
            error: 'Event tidak ditemukan',
            message: 'Event dengan ID tersebut tidak ditemukan.'
          });
          return;
        }
      }
      const eventName = eventRecord.name || '';
      const eventInfo: ReportEventInfo = {
        name: eventName,
        date: eventRecord.date
          ? new Date(eventRecord.date).toLocaleDateString('id-ID', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
              timeZone: 'Asia/Jakarta',
            })
          : '',
        time: eventRecord.time || '',
        location: eventRecord.location || '',
        logoUrl: eventRecord.logoUrl || null,
      };

      // Collect all guest data with related info
      const allGuests: any[] = [];
      while (true) {
        const { data } = await this.guests.listWithFullRelations({ page, pageSize, eventId: activeEventId });
        if (!data.length) break;
        allGuests.push(...data);
        page++;
      }

      // Check if there's any data
      if (allGuests.length === 0) {
        res.status(404).json({
          error: 'Data kosong',
          message: 'Tidak ada data tamu untuk di-export. Silakan tambahkan tamu terlebih dahulu.'
        });
        return;
      }

      const buffer = await buildFullEventReportXlsx(allGuests, eventInfo);

      const filename = `laporan_event_${eventName.replace(/[^a-zA-Z0-9]/g, '_') || 'export'}_${new Date().toISOString().slice(0, 10)}.xlsx`;
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (error: any) {
      console.error('Export full error:', error);
      res.status(500).json({
        error: 'Gagal export laporan',
        message: error.message || 'Terjadi kesalahan saat mengexport laporan event.'
      });
    }
  }

  @UseGuards(JwtAuthGuard)
  @Get('guests/export/pdf')
  async exportPdf(@Res() res: Response, @Query('eventId') eventId?: string) {
    const pageSize = 1000;
    let page = 1;

    // Get event info
    let activeEventId = eventId;
    let eventRecord: any = null;
    if (!activeEventId) {
      eventRecord = await this.guests.getActiveEvent();
      if (eventRecord) activeEventId = eventRecord.id;
    } else {
      eventRecord = await this.guests.getEventById(eventId!);
    }

    const eventName = eventRecord?.name || '';
    const eventInfo: ReportEventInfo = {
      name: eventName,
      date: eventRecord?.date
        ? new Date(eventRecord.date).toLocaleDateString('id-ID', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'Asia/Jakarta',
          })
        : '',
      time: eventRecord?.time || '',
      location: eventRecord?.location || '',
      logoUrl: eventRecord?.logoUrl || null,
    };

    // Collect all guest data
    const allGuests: any[] = [];
    while (true) {
      const { data } = await this.guests.listWithFullRelations({ page, pageSize, eventId: activeEventId });
      if (!data.length) break;
      allGuests.push(...data);
      page++;
    }

    // Sort guests by queue number
    allGuests.sort((a, b) => a.queueNumber - b.queueNumber);

    // Create PDF document - landscape for better table layout
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 30,
      bufferPages: true,
    });

    // Set response headers
    const filename = `laporan_${eventName.replace(/[^a-zA-Z0-9]/g, '_') || 'event'}_${new Date().toISOString().slice(0, 10)}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    doc.pipe(res);

    renderEventReportPdf(doc, allGuests, eventInfo);
    doc.end();
  }

  @SkipThrottle({ default: true, short: true, medium: true, long: true })
  @UseGuards(JwtAuthGuard)
  @Get('guests/duplicates')
  getDuplicates(@Query('eventId') eventId?: string) {
    return this.guests.getDuplicates(eventId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('guests/:id')
  get(@Param('id') id: string) {
    return this.guests.getById(id);
  }

  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor('photo', { storage: photosStorage() }))
  @Post('guests')
  async create(@Body() dto: CreateGuestDto, @UploadedFile() file?: Express.Multer.File) {
    const url = file ? `/api/uploads/photos/${file.filename}` : undefined;
    const res = await this.guests.create(dto, url);
    emitEvent({ type: 'guest-update', data: { action: 'create' } });
    return res;
  }

  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor('photo', { storage: photosStorage() }))
  @Put('guests/:id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateGuestDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const url = file ? `/api/uploads/photos/${file.filename}` : undefined;
    const res = await this.guests.update(id, dto, url);
    emitEvent({ type: 'guest-update', data: { action: 'update' } });
    return res;
  }

  @UseGuards(JwtAuthGuard)
  @Patch('guests/:id')
  async updatePartial(
    @Param('id') id: string,
    @Body() dto: UpdateGuestDto,
  ) {
    const res = await this.guests.update(id, dto);
    emitEvent({ type: 'guest-update', data: { action: 'update' } });
    return res;
  }

  @UseGuards(JwtAuthGuard)
  @Delete('guests/:id')
  async remove(@Param('id') id: string) {
    const res = await this.guests.remove(id);
    emitEvent({ type: 'guest-update', data: { action: 'delete', id } });
    return res;
  }

  @UseGuards(JwtAuthGuard)
  @Post('guests/bulk-delete')
  async bulkDelete(@Body() dto: BulkDeleteGuestsDto) {
    const res = await this.guests.bulkDelete(dto);
    if (res.deleted > 0) {
      emitEvent({ type: 'guest-update', data: { action: 'bulk-delete', count: res.deleted } });
    }
    return res;
  }

  @UseGuards(JwtAuthGuard)
  @Post('guests/bulk-update')
  async bulkUpdate(@Body() dto: BulkUpdateGuestsDto) {
    const res = await this.guests.bulkUpdate(dto);
    if (res.updated > 0) {
      emitEvent({ type: 'guest-update', data: { action: 'bulk-update', count: res.updated } });
    }
    return res;
  }

  @UseGuards(JwtAuthGuard)
  @Post('guests/:id/checkin')
  async checkIn(@Param('id') id: string, @Request() req: any) {
    const adminId = req.user?.sub;
    const adminName = req.user?.displayName || req.user?.username || 'Admin';
    const updated = await this.guests.checkIn(id, adminId, adminName);
    emitEvent({ type: 'checkin', data: updated });
    return updated;
  }

  @UseGuards(JwtAuthGuard)
  @Post('guests/:id/uncheckin')
  async uncheckIn(
    @Param('id') id: string,
    @Body() body: { password: string; reason: string },
    @Request() req: any,
  ) {
    const adminId = req.user?.sub;
    const adminName = req.user?.displayName || req.user?.username || 'Admin';

    // Validate required fields
    if (!body?.password) {
      throw new BadRequestException('Password diperlukan untuk membatalkan check-in');
    }
    if (!body?.reason || body.reason.trim().length < 5) {
      throw new BadRequestException('Alasan pembatalan harus diisi (minimal 5 karakter)');
    }

    // Verify password
    const isValidPassword = await this.auth.verifyPasswordById(adminId, body.password);
    if (!isValidPassword) {
      // Gunakan 403 agar frontend apiFetch tidak menganggap salah password sebagai sesi JWT kadaluwarsa (401).
      throw new ForbiddenException('Password salah');
    }

    // Proceed with uncheckin (includes audit logging)
    const updated = await this.guests.uncheckIn(id, adminId, adminName, body.reason.trim());
    emitEvent({ type: 'uncheckin', data: updated });
    return updated;
  }

  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: multer.memoryStorage(),
      fileFilter: (
        _req: ExpressRequest,
        file: Express.Multer.File,
        cb: (error: Error | null, acceptFile: boolean) => void,
      ) => {
        const isXlsx = file.mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
          file.originalname.endsWith('.xlsx') ||
          file.originalname.endsWith('.xls');
        if (!isXlsx) {
          return cb(new Error('Only Excel files (.xlsx, .xls) are allowed'), false);
        }
        cb(null, true);
      },
    }),
  )
  @Post('guests/import')
  async importXlsx(@UploadedFile() file: Express.Multer.File, @Query('skipDuplicates') skipDuplicates?: string) {
    // Validate file
    if (!file || !file.buffer) {
      throw new Error('File tidak ditemukan. Silakan pilih file Excel (.xlsx) untuk diimport.');
    }

    // Check for active event first
    const activeEvent = await this.guests.getActiveEvent();
    if (!activeEvent) {
      throw new Error('Tidak ada event aktif. Silakan aktifkan event terlebih dahulu sebelum import data tamu.');
    }

    // Parse XLSX file
    let workbook;
    try {
      workbook = XLSX.read(file.buffer, { type: 'buffer' });
    } catch (parseError: any) {
      throw new Error(`Gagal membaca file Excel: ${parseError.message}. Pastikan file adalah format .xlsx atau .xls yang valid.`);
    }

    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      throw new Error('File Excel tidak memiliki sheet. Pastikan file memiliki data.');
    }

    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const rows: Record<string, string>[] = XLSX.utils.sheet_to_json(sheet, { defval: '' });

    if (rows.length === 0) {
      throw new Error('File Excel kosong. Pastikan sheet pertama memiliki data dengan header: guest_id, name, table_location, email, company, department, division, category, notes');
    }

    const allowDuplicateGuestId = activeEvent.allowDuplicateGuestId ?? false;

    // Parse rows first
    const parsedRows: Array<{
      guestId: string;
      name: string;
      tableLocation: string;
      email?: string;
      company?: string;
      department?: string;
      division?: string;
      notes?: string;
      category?: string;
    }> = [];

    const invalidRows: Array<{ row: number; reason: string }> = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const guestId = row['guest_id'] ?? row['guestId'] ?? row['Guest ID'] ?? row['Guest Id'] ?? row['ID'] ?? row['id'];
      const name = row['name'] ?? row['Name'] ?? row['Nama'] ?? row['nama'];
      const tableLocation = row['table_location'] ?? row['table'] ?? row['Table'] ?? row['tableLocation'] ?? row['Meja'] ?? row['meja'] ?? row['Meja/Ruangan'];
      const email = row['email'] ?? row['Email'] ?? row['EMAIL'] ?? row['e-mail'] ?? row['E-mail'] ?? undefined;
      const company = row['company'] ?? row['organization'] ?? row['Company'] ?? row['Perusahaan'] ?? row['perusahaan'] ?? undefined;
      const department = row['department'] ?? row['Department'] ?? row['Departemen'] ?? row['departemen'] ?? undefined;
      const division = row['division'] ?? row['Division'] ?? row['divisi'] ?? row['Divisi'] ?? undefined;
      const notes = row['notes'] ?? row['Notes'] ?? row['Catatan'] ?? row['catatan'] ?? undefined;
      const category = row['category'] ?? row['Category'] ?? row['Kategori'] ?? row['kategori'] ?? undefined;

      if (!guestId || !name) {
        const missing = [];
        if (!guestId) missing.push('guest_id');
        if (!name) missing.push('name');
        invalidRows.push({ row: i + 2, reason: `Kolom wajib kosong: ${missing.join(', ')}` });
        continue;
      }
      parsedRows.push({ guestId: String(guestId), name: String(name), tableLocation: tableLocation ? String(tableLocation) : '-', email, company, department, division, notes, category });
    }

    if (parsedRows.length === 0) {
      const errorMsg = invalidRows.length > 0
        ? `Semua baris tidak valid. Contoh error baris ${invalidRows[0].row}: ${invalidRows[0].reason}`
        : 'Tidak ada data valid untuk diimport. Pastikan kolom guest_id dan name terisi.';
      throw new Error(errorMsg);
    }

    // Check for duplicates (only if duplicate IDs are not allowed)
    const guestIds = parsedRows.map(r => r.guestId);
    const names = parsedRows.map(r => r.name);
    const { duplicateIds, duplicateNames } = allowDuplicateGuestId
      ? { duplicateIds: [], duplicateNames: [] }
      : await this.guests.checkDuplicates(guestIds, names);

    const duplicateIdSet = new Set(duplicateIds.map(d => d.guestId));
    const duplicateNameSet = new Set(duplicateNames.map(d => d.name.toLowerCase()));

    let created = 0;
    let skipped = 0;
    const skippedDetails: Array<{ guestId: string; name: string; reason: string }> = [];
    const guestsToInsert: any[] = [];

    for (const row of parsedRows) {
      // Check if duplicate (skip check if allowDuplicateGuestId is enabled)
      const isDuplicateId = !allowDuplicateGuestId && duplicateIdSet.has(row.guestId);
      const isDuplicateName = !allowDuplicateGuestId && duplicateNameSet.has(row.name.toLowerCase());

      if (isDuplicateId || isDuplicateName) {
        skipped++;
        skippedDetails.push({
          guestId: row.guestId,
          name: row.name,
          reason: isDuplicateId ? 'ID sudah ada' : 'Nama sudah ada',
        });
        continue;
      }

      // Map category string to enum
      let categoryEnum: GuestCategory = GuestCategory.REGULAR;
      if (row.category) {
        const upperCat = row.category.toUpperCase();
        if (Object.values(GuestCategory).includes(upperCat as GuestCategory)) {
          categoryEnum = upperCat as GuestCategory;
        }
      }

      guestsToInsert.push({
        guestId: row.guestId,
        name: row.name,
        tableLocation: row.tableLocation,
        email: row.email,
        company: row.company,
        department: row.department,
        division: row.division,
        notes: row.notes,
        category: categoryEnum,
      });
    }

    if (guestsToInsert.length > 0) {
      try {
        created = await this.guests.bulkCreate(guestsToInsert, activeEvent.id);
      } catch (err: any) {
        throw new Error(`Gagal menyimpan data tamu bulk: ${err.message}`);
      }
    }

    if (created > 0) {
      emitEvent({ type: 'guest-update', data: { action: 'import', count: created } });
    }

    return {
      created,
      skipped,
      total: parsedRows.length,
      duplicates: skippedDetails,
      allowDuplicateGuestId,
    };
  }

  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: multer.memoryStorage(),
      fileFilter: (
        _req: ExpressRequest,
        file: Express.Multer.File,
        cb: (error: Error | null, acceptFile: boolean) => void,
      ) => {
        const isXlsx = file.mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
          file.originalname.endsWith('.xlsx') ||
          file.originalname.endsWith('.xls');
        if (!isXlsx) {
          return cb(new Error('Only Excel files (.xlsx, .xls) are allowed'), false);
        }
        cb(null, true);
      },
    }),
  )
  @Post('guests/import/check-duplicates')
  async checkImportDuplicates(@UploadedFile() file: Express.Multer.File) {
    // Parse XLSX file
    const workbook = XLSX.read(file.buffer, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const rows: Record<string, string>[] = XLSX.utils.sheet_to_json(sheet, { defval: '' });

    const guestIds: string[] = [];
    const names: string[] = [];

    for (const row of rows) {
      const guestId = row['guest_id'] ?? row['guestId'] ?? row['Guest ID'] ?? row['Guest Id'];
      const name = row['name'] ?? row['Name'] ?? row['Nama'] ?? row['nama'];
      if (guestId) guestIds.push(guestId);
      if (name) names.push(name);
    }

    const { duplicateIds, duplicateNames } = await this.guests.checkDuplicates(guestIds, names);

    return {
      totalRows: rows.length,
      duplicateIds,
      duplicateNames,
      hasDuplicates: duplicateIds.length > 0 || duplicateNames.length > 0,
    };
  }

}

function escapeCsv(value: string | null): string {
  const v = value ?? '';
  if (v.includes(',') || v.includes('"') || v.includes('\n')) {
    return '"' + v.replace(/"/g, '""') + '"';
  }
  return v;
}

function formatLocalTime(date: Date | string | null | undefined): string {
  if (!date) return '';
  const d = new Date(date);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString('sv-SE', { timeZone: 'Asia/Jakarta' });
}

function truncateText(text: string | null | undefined, maxLength: number): string {
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength - 3) + '...';
}
