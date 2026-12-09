import { Injectable, NotFoundException, ConflictException, Inject } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService, AuditAction } from '../common/audit/audit.service';
import { EventsService } from '../events/events.service';
import { CreateGuestDto, BulkDeleteGuestsDto, BulkUpdateGuestsDto } from './dto/create-guest.dto';
import { UpdateGuestDto } from './dto/update-guest.dto';
import { QueryGuestsDto } from './dto/query-guests.dto';
import { Guest, Prisma, GuestCategory } from '@prisma/client';

/** Guest beserta relasi yang dibutuhkan untuk memutuskan boleh/tidaknya check-in. */
type GuestWithCheckins = Prisma.GuestGetPayload<{
  include: { event: true; checkins: true };
}>;

@Injectable()
export class GuestsService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private events: EventsService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache
  ) { }

  private async invalidateGuestCache(eventId: string) {
    if (!eventId) return;
    await this.cacheManager.del(`guest_stats:${eventId}`);
    await this.cacheManager.del(`company_stats:${eventId}`);
    await this.cacheManager.del(`checkin_analytics:${eventId}`);
  }

  /** Uses cached EventsService — no DB hit within 5s TTL */
  async getActiveEventId(): Promise<string | null> {
    const active = await this.events.getActive();
    return active ? active.id : null;
  }

  async getActiveEvent() {
    return this.events.getActive();
  }

  async getEventById(id: string) {
    return this.prisma.event.findUnique({ where: { id } });
  }

  private buildWhere(query: QueryGuestsDto): Prisma.GuestWhereInput {
    const where: Prisma.GuestWhereInput = {};
    if (query.eventId) where.eventId = query.eventId;
    if (query.q) {
      const searchConditions: Prisma.GuestWhereInput[] = [
        { name: { contains: query.q, mode: 'insensitive' } },
        { guestId: { contains: query.q, mode: 'insensitive' } },
        { tableLocation: { contains: query.q, mode: 'insensitive' } },
        { company: { contains: query.q, mode: 'insensitive' } },
        { department: { contains: query.q, mode: 'insensitive' } },
        { division: { contains: query.q, mode: 'insensitive' } },
        { notes: { contains: query.q, mode: 'insensitive' } },
      ];
      // Check if search term matches a category
      const upperQ = query.q.toUpperCase();
      if (Object.values(GuestCategory).includes(upperQ as GuestCategory)) {
        searchConditions.push({ category: upperQ as GuestCategory });
      }
      where.OR = searchConditions;
    }
    if (query.name) where.name = { contains: query.name, mode: 'insensitive' };
    if (query.guestId) where.guestId = { contains: query.guestId, mode: 'insensitive' };
    if (query.table) where.tableLocation = { contains: query.table, mode: 'insensitive' };
    if (typeof query.checkedIn !== 'undefined') {
      if (query.checkedIn === 'true') where.checkedIn = true;
      if (query.checkedIn === 'false') where.checkedIn = false;
    }
    if (query.category) {
      const upperCat = query.category.trim().toUpperCase();
      if (Object.values(GuestCategory).includes(upperCat as GuestCategory)) {
        where.category = upperCat as GuestCategory;
      }
    }
    if (query.registrationSource) {
      const upperSrc = query.registrationSource.trim().toUpperCase();
      if (['MANUAL', 'IMPORT', 'WALKIN', 'PUBLIC'].includes(upperSrc)) {
        where.registrationSource = upperSrc as any;
      }
    }
    if (typeof query.souvenirTaken !== 'undefined') {
      if (query.souvenirTaken === 'true') where.souvenirTaken = true;
      if (query.souvenirTaken === 'false') where.souvenirTaken = false;
    }
    return where;
  }

  private buildOrderBy(query: QueryGuestsDto): Prisma.GuestOrderByWithRelationInput[] {
    const sortOrder = query.sortOrder === 'desc' ? 'desc' : 'asc';
    if (query.sortBy === 'checkedInAt') {
      return [{ checkedInAt: { sort: sortOrder, nulls: 'last' } }, { queueNumber: 'asc' }];
    }
    return [{ queueNumber: 'asc' }, { createdAt: 'asc' }];
  }

  async list(query: QueryGuestsDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;

    // Auto-filter by active event if no eventId provided
    if (!query.eventId) {
      const activeEventId = await this.getActiveEventId();
      if (activeEventId) query.eventId = activeEventId;
    }

    const where = this.buildWhere(query);
    const orderBy = this.buildOrderBy(query);

    const [total, data] = await this.prisma.$transaction([
      this.prisma.guest.count({ where }),
      this.prisma.guest.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          prizeWins: {
            include: {
              prize: true,
              collection: true
            }
          },
          souvenirTakes: {
            include: { souvenir: true }
          },
          checkins: {
            orderBy: { checkinAt: 'asc' }
          }
        },
      }),
    ]);

    return { total, data };
  }

  async listWithFullRelations(query: QueryGuestsDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;

    // Auto-filter by active event if no eventId provided
    if (!query.eventId) {
      const activeEventId = await this.getActiveEventId();
      if (activeEventId) query.eventId = activeEventId;
    }

    const where = this.buildWhere(query);
    const orderBy = this.buildOrderBy(query);

    const [total, data] = await this.prisma.$transaction([
      this.prisma.guest.count({ where }),
      this.prisma.guest.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          prizeWins: {
            include: {
              prize: true,
              collection: true
            }
          },
          souvenirTakes: {
            include: { souvenir: true }
          },
          checkins: {
            orderBy: { checkinAt: 'asc' }
          }
        },
      }),
    ]);

    return { total, data };
  }

  // Cursor-based pagination for better performance with large datasets
  async listCursor(query: QueryGuestsDto) {
    const limit = query.limit ?? 20;
    const cursor = query.cursor;
    const sortBy = query.sortBy ?? 'queueNumber';
    const sortOrder = query.sortOrder ?? 'asc';

    // Auto-filter by active event if no eventId provided
    if (!query.eventId) {
      const activeEventId = await this.getActiveEventId();
      if (activeEventId) query.eventId = activeEventId;
    }

    const where = this.buildWhere(query);

    // Build orderBy dynamically
    const orderBy: any = {};
    orderBy[sortBy] = sortOrder;

    // If cursor provided, add cursor condition
    const cursorCondition = cursor ? { id: cursor } : undefined;

    const data = await this.prisma.guest.findMany({
      where,
      orderBy: [orderBy, { id: 'asc' }],
      take: limit + 1, // Fetch one extra to determine if there's more
      ...(cursorCondition && {
        cursor: cursorCondition,
        skip: 1, // Skip the cursor item itself
      }),
      include: {
        prizeWins: { include: { prize: true } },
      },
    });

    const hasMore = data.length > limit;
    const items = hasMore ? data.slice(0, -1) : data;
    const nextCursor = hasMore ? items[items.length - 1]?.id : null;
    const prevCursor = cursor || null;

    // Get total count (cached or computed)
    const total = await this.prisma.guest.count({ where });

    return {
      data: items,
      pagination: {
        total,
        hasMore,
        nextCursor,
        prevCursor,
        limit,
      },
    };
  }

  async getDuplicates(eventId?: string) {
    let eId = eventId;
    if (!eId) {
      const activeId = await this.getActiveEventId();
      if (!activeId) return [];
      eId = activeId;
    }

    // Find duplicate guestIds
    const dupIdsResult = await this.prisma.guest.groupBy({
      by: ['guestId'],
      where: { eventId: eId },
      having: { guestId: { _count: { gt: 1 } } }
    });
    const dupIds = dupIdsResult.map(d => d.guestId);

    // Find duplicate names
    const dupNamesResult = await this.prisma.guest.groupBy({
      by: ['name'],
      where: { eventId: eId },
      having: { name: { _count: { gt: 1 } } }
    });
    const dupNames = dupNamesResult.map(d => d.name);

    if (dupIds.length === 0 && dupNames.length === 0) {
      return [];
    }

    // Fetch all guests that have these duplicate guestIds or names
    return this.prisma.guest.findMany({
      where: {
        eventId: eId,
        OR: [
          ...(dupIds.length > 0 ? [{ guestId: { in: dupIds } }] : []),
          ...(dupNames.length > 0 ? [{ name: { in: dupNames } }] : [])
        ]
      },
      orderBy: [{ name: 'asc' }, { guestId: 'asc' }],
      include: {
        prizeWins: {
          include: { prize: true }
        },
        souvenirTakes: {
          include: { souvenir: true }
        },
        checkins: true
      }
    });
  }

  async create(input: CreateGuestDto, photoUrl?: string, skipDuplicateCheck?: boolean, registrationSource?: 'MANUAL' | 'IMPORT' | 'WALKIN' | 'PUBLIC') {
    let eventId = input.eventId;
    if (!eventId) {
      const activeId = await this.getActiveEventId();
      if (!activeId) throw new NotFoundException('No active event');
      eventId = activeId;
    }

    // Check if duplicate guest ID is allowed
    if (!skipDuplicateCheck) {
      const event = await this.prisma.event.findUnique({ where: { id: eventId } });
      if (!event?.allowDuplicateGuestId) {
        // Check for existing guest with same guestId
        const existing = await this.prisma.guest.findFirst({
          where: { eventId, guestId: input.guestId },
        });
        if (existing) {
          throw new ConflictException(`Guest ID "${input.guestId}" sudah digunakan`);
        }
      }
    }

    // assign next queue number if not provided
    const queueNumber = input.queueNumber ?? (await this.nextQueueNumber(eventId));

    return this.prisma.guest.create({
      data: {
        eventId,
        queueNumber,
        guestId: input.guestId,
        name: input.name,
        email: input.email,
        phone: input.phone,
        photoUrl: photoUrl ?? input.photoUrl ?? undefined,
        tableLocation: input.tableLocation || '-',
        company: input.company,
        department: input.department,
        division: input.division,
        notes: input.notes,
        category: input.category as GuestCategory || 'REGULAR',
        registrationSource: registrationSource || 'MANUAL',
        checkedIn: input.checkedIn ?? false,
        checkedInAt: input.checkedInAt ? new Date(input.checkedInAt) : undefined,
      },
    });
  }

  async nextQueueNumber(eventId: string): Promise<number> {
    const lastGuest = await this.prisma.guest.findFirst({
      where: { eventId },
      orderBy: { queueNumber: 'desc' },
      select: { queueNumber: true }
    });
    return (lastGuest?.queueNumber ?? 0) + 1;
  }

  async bulkCreate(guests: Omit<Prisma.GuestCreateManyInput, 'queueNumber' | 'eventId'>[], eventId: string) {
    if (!guests.length) return 0;

    // Get the sequence starting point once
    let currentQueue = await this.nextQueueNumber(eventId);

    // Assign queue numbers in-memory
    const dataToInsert = guests.map(g => ({
      ...g,
      eventId,
      queueNumber: currentQueue++,
      registrationSource: g.registrationSource || 'IMPORT',
      checkedIn: false
    }));

    // Chunk size of 1000 is safe for most databases to avoid statement size limits
    const chunkSize = 1000;
    let totalCreated = 0;

    for (let i = 0; i < dataToInsert.length; i += chunkSize) {
      const chunk = dataToInsert.slice(i, i + chunkSize);
      const result = await this.prisma.guest.createMany({
        data: chunk,
        skipDuplicates: true
      });
      totalCreated += result.count;
    }

    return totalCreated;
  }

  async getById(id: string) {
    const guest = await this.prisma.guest.findUnique({ where: { id } });
    if (!guest) throw new NotFoundException('Guest not found');
    return guest;
  }

  async update(id: string, input: UpdateGuestDto, photoUrl?: string) {
    await this.getById(id);
    const data: Prisma.GuestUpdateInput = { ...input };
    if (typeof photoUrl !== 'undefined') data.photoUrl = photoUrl;
    if (typeof input.checkedInAt === 'string') data.checkedInAt = new Date(input.checkedInAt);
    return this.prisma.guest.update({ where: { id }, data });
  }

  async remove(id: string) {
    await this.getById(id);
    await this.prisma.guest.delete({ where: { id } });
    return { success: true };
  }

  /**
   * Menentukan apakah check-in harus ditolak, TANPA melakukan penulisan apa pun.
   *
   * Dipisahkan dari checkIn() karena aturan yang sama dipakai dua kali:
   *   - jalur cepat sebelum transaksi, untuk menolak permintaan yang jelas
   *     konflik tanpa perlu mengambil lock, dan
   *   - jalur otoritatif di dalam transaksi, setelah lock didapat dan data
   *     dibaca ulang.
   */
  private buildCheckinConflict(
    guest: GuestWithCheckins,
    adminId?: string,
    adminName?: string,
  ): ConflictException | null {
    const event = guest.event;
    const allowMultiple = event?.allowMultipleCheckin ?? false;
    const maxCheckins = event?.maxCheckinCount ?? 1;
    const allowMultiplePerCounter = event?.allowMultipleCheckinPerCounter ?? false;

    const sortedCheckins = [...guest.checkins].sort(
      (a, b) => new Date(a.checkinAt).getTime() - new Date(b.checkinAt).getTime(),
    );

    const existingCheckinByAdmin = adminId
      ? guest.checkins.find((c) => c.checkinById === adminId)
      : null;

    if (!guest.checkedIn) return null;

    // MODE 1: Per-Counter — total bebas, tetapi hanya 1x per admin/counter
    if (allowMultiplePerCounter) {
      if (!adminId) {
        return new ConflictException({
          ...guest,
          checkins: sortedCheckins,
          requireLogin: true,
          message: `Login diperlukan untuk mode Multiple Check-in Per Counter`,
        });
      }
      if (existingCheckinByAdmin) {
        return new ConflictException({
          ...guest,
          checkins: sortedCheckins,
          alreadyCheckedByThisAdmin: true,
          message: `${adminName || 'Admin ini'} sudah pernah check-in tamu ini`,
        });
      }
      return null;
    }

    // MODE 2: Check-in tunggal
    if (!allowMultiple) {
      return new ConflictException({ ...guest, checkins: sortedCheckins });
    }

    // MODE 3: Multiple check-in dengan batas maxCheckinCount
    if (adminId && existingCheckinByAdmin) {
      return new ConflictException({
        ...guest,
        checkins: sortedCheckins,
        alreadyCheckedByThisAdmin: true,
        message: `${adminName || 'Admin ini'} sudah pernah check-in tamu ini`,
      });
    }

    if (guest.checkinCount >= maxCheckins) {
      return new ConflictException({
        ...guest,
        checkins: sortedCheckins,
        maxReached: true,
        message: `Sudah mencapai maksimum ${maxCheckins}x check-in`,
      });
    }

    return null;
  }

  /**
   * Check-in tamu.
   *
   * PENTING (perbaikan race condition):
   * Versi sebelumnya melakukan baca → validasi → tulis tanpa penguncian.
   * Dua perangkat yang menekan check-in bersamaan sama-sama membaca
   * `checkedIn = false`, sama-sama lolos validasi, lalu sama-sama menulis.
   * Pada pengujian 20 permintaan paralel, SELURUH 20 berhasil padahal hanya
   * satu yang seharusnya boleh (lihat guests.checkin.spec.ts).
   *
   * Perbaikannya: seluruh baca-validasi-tulis dijalankan di dalam satu
   * transaksi yang lebih dulu mengambil advisory lock per-tamu. Lock hanya
   * memblokir tamu yang sama, sehingga check-in tamu berbeda tetap paralel,
   * dan dilepas otomatis oleh PostgreSQL saat transaksi selesai.
   */
  async checkIn(id: string, adminId?: string, adminName?: string) {
    // Jalur cepat: tolak konflik yang sudah terlihat tanpa mengambil lock.
    // Ini menjaga kasus paling sering (scan ulang tamu yang sudah check-in)
    // tetap murah dan tidak menghabiskan koneksi pool.
    const snapshot = await this.prisma.guest.findUnique({
      where: { id },
      include: { event: true, checkins: true },
    });
    if (!snapshot) throw new NotFoundException('Guest not found');

    const fastConflict = this.buildCheckinConflict(snapshot, adminId, adminName);
    if (fastConflict) throw fastConflict;

    const result = await this.prisma.$transaction(
      async (tx) => {
        // Advisory lock berbasis hash id tamu; otomatis dilepas saat COMMIT/ROLLBACK.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id})::bigint)`;

        // Baca ulang DI DALAM lock: permintaan lain mungkin sudah menulis
        // tepat sebelum lock berhasil didapat.
        const guest = await tx.guest.findUnique({
          where: { id },
          include: { event: true, checkins: true },
        });
        if (!guest) throw new NotFoundException('Guest not found');

        const conflict = this.buildCheckinConflict(guest, adminId, adminName);
        if (conflict) throw conflict;

        const now = new Date();

        const checkin = await tx.guestCheckin.create({
          data: {
            guestId: id,
            checkinById: adminId || null,
            checkinByName: adminName || null,
            checkinAt: now,
          },
        });

        const updated = await tx.guest.update({
          where: { id },
          data: {
            checkedIn: true,
            checkedInAt: guest.checkedInAt || now, // pertahankan waktu check-in pertama
            checkedInById: guest.checkedInById || adminId || null,
            checkedInByName: guest.checkedInByName || adminName || null,
            checkinCount: { increment: 1 },
          },
        });

        const allCheckins = [...guest.checkins, checkin].sort(
          (a, b) => new Date(a.checkinAt).getTime() - new Date(b.checkinAt).getTime(),
        );

        return { ...updated, checkins: allCheckins };
      },
      { timeout: 15000, maxWait: 10000 },
    );

    await this.invalidateGuestCache(result.eventId);
    return result;
  }

  async uncheckIn(id: string, adminId?: string, adminName?: string, reason?: string) {
    const guest = await this.prisma.guest.findUnique({
      where: { id },
      include: { checkins: true }
    });
    if (!guest) throw new NotFoundException('Guest not found');

    // Store original check-in info for audit
    const originalCheckinAt = guest.checkedInAt;
    const originalCheckinBy = guest.checkedInByName;
    const checkinHistory = guest.checkins.map(c => ({
      admin: c.checkinByName,
      at: c.checkinAt.toISOString()
    }));

    // Delete all check-in records and reset guest
    await this.prisma.$transaction(async (tx) => {
      await tx.guestCheckin.deleteMany({ where: { guestId: id } });
      await tx.guest.update({
        where: { id },
        data: {
          checkedIn: false,
          checkedInAt: null,
          checkedInById: null,
          checkedInByName: null,
          checkinCount: 0,
        },
      });
    });

    // Log audit with detailed info
    await this.audit.log({
      action: AuditAction.GUEST_UNCHECKIN,
      adminUserId: adminId,
      adminUsername: adminName,
      targetType: 'Guest',
      targetId: guest.id,
      targetName: guest.name,
      metadata: {
        guestId: guest.guestId,
        guestName: guest.name,
        reason: reason || 'No reason provided',
        originalCheckinAt: originalCheckinAt?.toISOString(),
        originalCheckinBy,
        checkinHistory,
        uncheckinAt: new Date().toISOString(),
        uncheckinBy: adminName,
        warning: 'Tamu ini tidak akan eligible untuk lucky draw sampai check-in ulang',
      },
    });

    await this.invalidateGuestCache(guest.eventId);
    return this.prisma.guest.findUnique({ where: { id } });
  }

  async stats(eventId?: string) {
    let eId = eventId;
    if (!eId) {
      const activeId = await this.getActiveEventId();
      if (!activeId) return { total: 0, checkedIn: 0, notCheckedIn: 0 };
      eId = activeId;
    }
    
    const cacheKey = `guest_stats:${eId}`;
    const cached = await this.cacheManager.get<any>(cacheKey);
    if (cached) return cached;

    const [total, checkedIn] = await this.prisma.$transaction([
      this.prisma.guest.count({ where: { eventId: eId } }),
      this.prisma.guest.count({ where: { eventId: eId, checkedIn: true } }),
    ]);
    
    const result = { total, checkedIn, notCheckedIn: total - checkedIn };
    await this.cacheManager.set(cacheKey, result, 10000);
    return result;
  }

  async publicSearch(params: { guestId?: string; name?: string; exact?: boolean }) {
    // Use cached event — avoids 2 separate DB queries (getActiveEventId + event.findUnique)
    const event = await this.getActiveEvent();
    if (!event) return [];
    const eventId = event.id;
    const qId = params.guestId?.trim();
    const qName = params.name?.trim();
    const exactMatchOnly = params.exact === true;

    const allowDuplicates = event.allowDuplicateGuestId ?? false;

    // If exact match is enforced (e.g. from a QR Scanner), skip fuzzy search
    if (exactMatchOnly && qId) {
      // Allow exact match on internal UUID or guestId (case-insensitive)
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(qId);
      const exacts = await this.prisma.guest.findMany({
        where: {
          eventId,
          OR: [
            { guestId: { equals: qId, mode: 'insensitive' } },
            ...(isUuid ? [{ id: qId }] : [])
          ]
        },
        orderBy: [{ queueNumber: 'asc' }]
      });
      return exacts;
    }

    // If duplicates allowed, always return all matches for selection
    if (allowDuplicates) {
      const or: Prisma.GuestWhereInput[] = [];
      if (qId) or.push({ guestId: { equals: qId, mode: 'insensitive' } });
      if (qId) or.push({ guestId: { contains: qId, mode: 'insensitive' } });
      if (qName) or.push({ name: { contains: qName, mode: 'insensitive' } });
      const where: Prisma.GuestWhereInput = { eventId, ...(or.length ? { OR: or } : {}) };
      return this.prisma.guest.findMany({ where, orderBy: [{ queueNumber: 'asc' }] });
    }

    // Original behavior: prioritize exact ID match
    if (qId) {
      const exact = await this.prisma.guest.findFirst({ where: { eventId, guestId: qId } });
      if (exact) return [exact];
    }

    // Fallback: gunakan OR agar bisa cocok oleh ID ATAU nama (contains, case-insensitive)
    const or: Prisma.GuestWhereInput[] = [];
    if (qId) or.push({ guestId: { contains: qId, mode: 'insensitive' } });
    if (qName) or.push({ name: { contains: qName, mode: 'insensitive' } });
    const where: Prisma.GuestWhereInput = { eventId, ...(or.length ? { OR: or } : {}) };
    return this.prisma.guest.findMany({ where, orderBy: [{ queueNumber: 'asc' }] });
  }

  async checkInByGuestId(guestId: string, adminId?: string, adminName?: string) {
    const eventId = await this.getActiveEventId();
    if (!eventId) throw new NotFoundException('No active event');
    // Find guest with minimal query — checkIn() will handle the rest
    const guest = await this.prisma.guest.findFirst({ where: { eventId, guestId }, select: { id: true } });
    if (!guest) throw new NotFoundException('Guest not found');
    return this.checkIn(guest.id, adminId, adminName);
  }

  async checkInByQr(qrCode: string, adminId?: string, adminName?: string) {
    try {
      const eventId = await this.getActiveEventId();
      if (!eventId) throw new NotFoundException('No active event');
      let guestId: string | null = null;

      // Check if qrCode is a valid UUID
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(qrCode);

      if (isUuid) {
        // Try to find by internal ID first (UUID) — select only id to minimize data
        const byId = await this.prisma.guest.findUnique({ where: { id: qrCode }, select: { id: true, eventId: true } });
        if (byId && byId.eventId === eventId) guestId = byId.id;
      }

      // If not found or event mismatch, try by guestId (string)
      if (!guestId) {
        const byGuestId = await this.prisma.guest.findFirst({ where: { eventId, guestId: qrCode }, select: { id: true } });
        if (byGuestId) guestId = byGuestId.id;
      }

      if (!guestId) throw new NotFoundException('Guest not found');

      // checkIn() loads guest with includes internally — no double lookup
      return this.checkIn(guestId, adminId, adminName);
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof ConflictException) throw error;
      throw new NotFoundException("Gagal memproses QR Code. Pastikan QR valid.");
    }
  }

  /**
   * Mencari id internal tamu dari identifier yang dikirim station
   * (bisa UUID internal atau guestId milik event).
   */
  private async resolveGuestId(identifier: string, eventId: string): Promise<string | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identifier);

    if (isUuid) {
      const byId = await this.prisma.guest.findUnique({
        where: { id: identifier },
        select: { id: true },
      });
      if (byId) return byId.id;
    }

    const byGuestId = await this.prisma.guest.findFirst({
      where: { eventId, guestId: identifier },
      select: { id: true },
    });
    return byGuestId?.id ?? null;
  }

  /**
   * Memproses check-in offline yang dikirim satu station.
   *
   * PENTING: pemeriksaan duplikat dan penulisan dilakukan di dalam transaksi
   * yang mengambil advisory lock per-tamu. Tanpa lock, dua station yang
   * menyinkronkan tamu yang sama pada saat bersamaan akan sama-sama membaca
   * `checkins` lama dan sama-sama menyimpulkan "belum check-in".
   */
  async checkInOffline(
    stationId: string,
    guestIdentifier: string,
    clientTimestamp: string,
    stationName?: string,
  ) {
    const eventId = await this.getActiveEventId();
    if (!eventId) throw new NotFoundException('No active event');

    const clientTime = new Date(clientTimestamp);
    const now = new Date();

    const guestId = await this.resolveGuestId(guestIdentifier, eventId);
    if (!guestId) throw new NotFoundException('Guest not found');

    // SAFEGUARD: pastikan CheckinStation ada sebelum membuat GuestCheckin (FK).
    const station = await this.prisma.checkinStation.upsert({
      where: { stationId },
      create: {
        stationId,
        name: stationName || stationId,
        eventId,
        lastSyncAt: now,
        isActive: true,
      },
      update: {
        name: stationName || stationId,
        lastSyncAt: now,
        isActive: true,
      },
    });

    const result = await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${guestId})::bigint)`;

        const guest = await tx.guest.findUnique({
          where: { id: guestId },
          select: {
            id: true,
            guestId: true,
            name: true,
            checkedIn: true,
            checkedInAt: true,
            checkinCount: true,
            event: { select: { allowMultipleCheckin: true, maxCheckinCount: true } },
            checkins: { select: { id: true, checkinById: true, checkinAt: true } },
          },
        });
        if (!guest) throw new NotFoundException('Guest not found');

        const allowMultiple = guest.event?.allowMultipleCheckin ?? false;
        const maxCheckins = guest.event?.maxCheckinCount ?? 1;

        const existingCheckins = guest.checkins || [];
        const isDuplicate = !allowMultiple && existingCheckins.length > 0;
        const maxReached = existingCheckins.length >= maxCheckins;

        const checkin = await tx.guestCheckin.create({
          data: {
            guestId: guest.id,
            stationId: station.id,
            counterName: stationName || null,
            checkinAt: clientTime,
            isOffline: true,
            clientTimestamp: clientTime,
            syncedAt: now,
            isDuplicate: isDuplicate || maxReached,
          },
        });

        let updated: any;
        if (!isDuplicate && !maxReached) {
          updated = await tx.guest.update({
            where: { id: guest.id },
            data: {
              checkedIn: true,
              checkedInAt: guest.checkedInAt || clientTime,
              checkinCount: { increment: 1 },
            },
            select: {
              id: true,
              guestId: true,
              name: true,
              checkedIn: true,
              checkedInAt: true,
              checkinCount: true,
            },
          });
        } else {
          updated = guest;
        }

        return { checkin, guest: updated, maxReached };
      },
      { timeout: 15000, maxWait: 10000 },
    );

    return {
      success: !result.checkin.isDuplicate,
      guest: result.guest,
      checkin: result.checkin,
      conflict: result.checkin.isDuplicate,
      reason: result.checkin.isDuplicate
        ? (result.maxReached ? 'max_checkins_reached' : 'already_checked_in')
        : null,
    };
  }

  /**
   * Bulk sync offline check-ins from station
   * Processes all pending check-ins and returns remote updates
   * OPTIMIZED: Batch load guests, single transaction for all check-ins
   */
  async syncBatchFromStation(
    stationId: string,
    lastSyncAt: Date | null,
    pendingCheckins: Array<{
      guestIdentifier: string;
      clientTimestamp: string;
      photo?: string;
    }>,
    stationName?: string
  ) {
    const now = new Date();

    // OPTIMIZATION: Batch load all guests upfront (1 query instead of N)
    const guestIdentifiers = pendingCheckins.map(p => p.guestIdentifier);
    const uuids = guestIdentifiers.filter(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));
    const guestIds = guestIdentifiers.filter(id => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));

    const [guestsById, guestsByGuestId] = await Promise.all([
      uuids.length > 0
        ? this.prisma.guest.findMany({
            where: { id: { in: uuids } },
            include: { event: true, checkins: true }
          })
        : Promise.resolve([]),
      guestIds.length > 0
        ? this.prisma.guest.findMany({
            where: { guestId: { in: guestIds } },
            include: { event: true, checkins: true }
          })
        : Promise.resolve([])
    ]);

    // Build lookup maps
    const guestMap = new Map<string, any>();
    for (const g of guestsById) guestMap.set(g.id, g);
    for (const g of guestsByGuestId) guestMap.set(g.guestId, g);

    const eventId = await this.getActiveEventId();
    
    // SAFEGUARD: Ensure CheckinStation exists before creating GuestCheckins (fixes Foreign Key violation)
    let dbStationId: string | null = null;
    if (eventId) {
      const station = await this.prisma.checkinStation.upsert({
        where: { stationId },
        create: {
          stationId,
          name: stationName || stationId,
          eventId,
          lastSyncAt: now,
          isActive: true
        },
        update: {
          name: stationName || stationId,
          lastSyncAt: now,
          isActive: true
        }
      });
      dbStationId = station.id;
    }

    // Process check-ins in chunks to prevent Prisma connection pool exhaustion
    // Untuk 20 Station yang memborbardir secara bersamaan: CHUNK_SIZE = 25 adalah titik aman absolut.
    // 20 station x 25 = 500 concurrent queries (masih dapat terakomodasi pool tanpa timeout).
    const CHUNK_SIZE = 25;
    const results: any[] = [];
    
    for (let i = 0; i < pendingCheckins.length; i += CHUNK_SIZE) {
      const chunk = pendingCheckins.slice(i, i + CHUNK_SIZE);
      const chunkResults = await Promise.all(
        chunk.map(async (item) => {
          const guest = guestMap.get(item.guestIdentifier);
          
          if (!guest) {
            return {
              clientTimestamp: item.clientTimestamp,
              success: false,
              conflict: false,
              reason: 'Guest not found'
            };
          }

          const clientTime = new Date(item.clientTimestamp);

          try {
            return await this.prisma.$transaction(
              async (tx) => {
                // Serialisasi per tamu. Tanpa ini, dua station yang mengirim
                // tamu yang sama pada saat bersamaan sama-sama membaca
                // checkins lama dan sama-sama menyimpulkan "belum check-in".
                await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${guest.id})::bigint)`;

                // Baca ulang di dalam lock: guestMap adalah hasil batch load
                // sebelum antrean diproses, sehingga datanya bisa sudah basi.
                const fresh = await tx.guest.findUnique({
                  where: { id: guest.id },
                  select: {
                    id: true,
                    checkedInAt: true,
                    event: { select: { allowMultipleCheckin: true, maxCheckinCount: true } },
                    checkins: { select: { id: true, clientTimestamp: true, stationId: true } },
                  },
                });

                if (!fresh) {
                  return {
                    clientTimestamp: item.clientTimestamp,
                    success: false,
                    conflict: false,
                    reason: 'Guest not found',
                  };
                }

                const allowMultiple = fresh.event?.allowMultipleCheckin ?? false;
                const maxCheckins = fresh.event?.maxCheckinCount ?? 1;
                const existingCheckins = fresh.checkins || [];

                // Idempotency: cegah duplikasi saat jaringan terputus-putus.
                const alreadySynced = existingCheckins.find(
                  (c) =>
                    c.clientTimestamp &&
                    new Date(c.clientTimestamp).getTime() === clientTime.getTime() &&
                    c.stationId === dbStationId,
                );

                if (alreadySynced) {
                  return {
                    clientTimestamp: item.clientTimestamp,
                    success: true, // sukses agar frontend membersihkan antreannya
                    checkinId: alreadySynced.id,
                    conflict: false,
                    reason: 'already_synced',
                  };
                }

                const isDuplicate = !allowMultiple && existingCheckins.length > 0;
                const maxReached = existingCheckins.length >= maxCheckins;

                const checkin = await tx.guestCheckin.create({
                  data: {
                    guestId: fresh.id,
                    stationId: dbStationId,
                    counterName: stationName || null,
                    checkinAt: clientTime,
                    isOffline: true,
                    clientTimestamp: clientTime,
                    syncedAt: now,
                    isDuplicate: isDuplicate || maxReached,
                  },
                });

                // Update tamu hanya jika bukan duplikat
                if (!isDuplicate && !maxReached) {
                  const guestUpdateData: Prisma.GuestUpdateInput = {
                    checkedIn: true,
                    checkedInAt: fresh.checkedInAt || clientTime,
                    checkinCount: { increment: 1 },
                  };
                  if (item.photo) {
                    guestUpdateData.photoUrl = item.photo;
                  }

                  await tx.guest.update({
                    where: { id: fresh.id },
                    data: guestUpdateData,
                  });
                }

                return {
                  clientTimestamp: item.clientTimestamp,
                  success: !checkin.isDuplicate,
                  checkinId: checkin.id,
                  conflict: checkin.isDuplicate,
                  reason: checkin.isDuplicate
                    ? (maxReached ? 'max_checkins_reached' : 'already_checked_in')
                    : undefined,
                };
              },
              { timeout: 15000, maxWait: 10000 },
            );
          } catch (error: any) {
            return {
              clientTimestamp: item.clientTimestamp,
              success: false,
              conflict: false,
              reason: error.message || 'Unknown error',
            };
          }
        })
      );
      results.push(...chunkResults);
      
      // Memberi nafas (jeda 5 milidetik) pada CPU dan Prisma Pool agar station lain dapat giliran
      // Ini sangat krusial untuk mencegah crash saat 20 station saling rebutan resource database.
      if (i + CHUNK_SIZE < pendingCheckins.length) {
        await new Promise(resolve => setTimeout(resolve, 5));
      }
    }

    // OPTIMIZATION: Fetch remote updates
    const remoteCheckins = lastSyncAt
      ? await this.prisma.guestCheckin.findMany({
          where: {
            checkinAt: { gt: lastSyncAt },
            OR: [
              { stationId: { not: stationId } },
              { stationId: null }
            ]
          },
          include: {
            guest: {
              select: {
                id: true,
                name: true,
                guestId: true
              }
            }
          },
          orderBy: { checkinAt: 'asc' }
        })
      : [];

    const remoteUpdates = remoteCheckins.map(checkin => ({
      guestId: checkin.guest.id,
      guestName: checkin.guest.name,
      checkinAt: checkin.checkinAt,
      stationName: checkin.counterName || null
    }));

    return {
      success: true,
      serverTimestamp: now.toISOString(),
      processed: results.length,
      successCount: results.filter(r => r.success).length,
      conflictCount: results.filter(r => r.conflict).length,
      results,
      remoteUpdates
    };
  }

  async publicHistory(limit = 20) {
    const eventId = await this.getActiveEventId();
    if (!eventId) return [];

    // Tidak di-cache agar tamu yang baru check-in langsung muncul di Riwayat Check-in.
    return this.prisma.guest.findMany({
      where: { eventId, checkedIn: true },
      orderBy: [{ checkedInAt: 'desc' }],
      take: limit,
    });
  }

  async checkinAnalytics(eventId?: string) {
    let eId = eventId;
    if (!eId) {
      const activeId = await this.getActiveEventId();
      if (!activeId) {
        return {
          timeline: [],
          byCategory: [],
          byTable: [],
          byOperator: [],
          firstCheckinAt: null,
          latestCheckinAt: null,
          bucketMinutes: 15,
        };
      }
      eId = activeId;
    }

    const cacheKey = `checkin_analytics:${eId}`;
    const cached = await this.cacheManager.get<any>(cacheKey);
    if (cached) return cached;

    const checkedGuests = await this.prisma.guest.findMany({
      where: { eventId: eId, checkedIn: true },
      select: {
        checkedInAt: true,
        category: true,
        tableLocation: true,
        checkedInByName: true,
      },
      orderBy: { checkedInAt: 'asc' },
    });

    const timestamps = checkedGuests
      .map((g) => (g.checkedInAt ? new Date(g.checkedInAt).getTime() : null))
      .filter((t): t is number => t !== null && !Number.isNaN(t));

    const firstMs = timestamps.length > 0 ? timestamps[0] : null;
    const latestMs = timestamps.length > 0 ? timestamps[timestamps.length - 1] : null;
    const spanMs = firstMs !== null && latestMs !== null ? latestMs - firstMs : 0;
    const bucketMinutes = spanMs > 6 * 60 * 60 * 1000 ? 60 : 15;
    const bucketMs = bucketMinutes * 60 * 1000;

    const timelineMap = new Map<number, number>();
    for (const ms of timestamps) {
      const key = Math.floor(ms / bucketMs) * bucketMs;
      timelineMap.set(key, (timelineMap.get(key) || 0) + 1);
    }

    const categoryMap = new Map<string, number>();
    const tableMap = new Map<string, number>();
    const operatorMap = new Map<string, number>();

    for (const g of checkedGuests) {
      const cat = g.category || 'REGULAR';
      categoryMap.set(cat, (categoryMap.get(cat) || 0) + 1);

      const tbl = (g.tableLocation || '').trim() || 'Tanpa Meja';
      tableMap.set(tbl, (tableMap.get(tbl) || 0) + 1);

      const op = (g.checkedInByName || '').trim() || 'Admin / Kiosk';
      operatorMap.set(op, (operatorMap.get(op) || 0) + 1);
    }

    const result = {
      timeline: Array.from(timelineMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([ms, count]) => ({ time: new Date(ms).toISOString(), count })),
      byCategory: Array.from(categoryMap.entries())
        .map(([category, count]) => ({ category, count }))
        .sort((a, b) => b.count - a.count),
      byTable: Array.from(tableMap.entries())
        .map(([table, count]) => ({ table, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8),
      byOperator: Array.from(operatorMap.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 6),
      firstCheckinAt: firstMs !== null ? new Date(firstMs).toISOString() : null,
      latestCheckinAt: latestMs !== null ? new Date(latestMs).toISOString() : null,
      bucketMinutes,
    };

    await this.cacheManager.set(cacheKey, result, 10000);
    return result;
  }
  async companyStats(eventId?: string) {
    let eId = eventId;
    if (!eId) {
      const activeId = await this.getActiveEventId();
      if (!activeId) return [];
      eId = activeId;
    }

    const cacheKey = `company_stats:${eId}`;
    const cached = await this.cacheManager.get<any>(cacheKey);
    if (cached) return cached;

    // Get all guests grouped by company
    const allGuests = await this.prisma.guest.groupBy({
      by: ['company'],
      where: { eventId: eId },
      _count: { _all: true },
    });

    // Get checked-in guests grouped by company
    const checkedInGuests = await this.prisma.guest.groupBy({
      by: ['company'],
      where: { eventId: eId, checkedIn: true },
      _count: { _all: true },
    });

    // Merge results
    const stats = allGuests.map((group) => {
      const company = group.company || 'Umum/Lainnya';
      const total = group._count._all;
      const checkedInGroup = checkedInGuests.find((g) => g.company === group.company);
      const checkedIn = checkedInGroup ? checkedInGroup._count._all : 0;

      return {
        company,
        total,
        checkedIn,
        notCheckedIn: total - checkedIn,
      };
    });

    // Sort by total guests descending
    const result = stats.sort((a, b) => b.total - a.total);
    await this.cacheManager.set(cacheKey, result, 10000);
    return result;
  }

  async createAndCheckIn(guestIdOrName: string, adminId?: string, adminName?: string) {
    const eventId = await this.getActiveEventId();
    if (!eventId) throw new NotFoundException('No active event');

    // Determine if input is guest ID or name
    const isLikelyId = /^[A-Z0-9\-_]+$/i.test(guestIdOrName.trim()) && guestIdOrName.length <= 50;

    // Create the guest with the input as both ID and name, or just name
    const guestId = isLikelyId ? guestIdOrName.trim() : `GUEST-${Date.now()}`;
    const guestName = guestIdOrName.trim();

    // Get max queue number
    const queueNumber = await this.nextQueueNumber(eventId);

    const now = new Date();

    // Create guest and check-in in one operation (WALKIN = registered from check-in page)
    const created = await this.prisma.guest.create({
      data: {
        guestId,
        name: guestName,
        tableLocation: '-',
        queueNumber,
        eventId,
        registrationSource: 'WALKIN',
        checkedIn: true,
        checkedInAt: now,
        checkedInById: adminId || null,
        checkedInByName: adminName || null,
        checkinCount: 1,
      }
    });

    // Create check-in record for data consistency with normal check-in flow
    await this.prisma.guestCheckin.create({
      data: {
        guestId: created.id,
        checkinById: adminId || null,
        checkinByName: adminName || null,
        checkinAt: now,
      }
    });

    await this.invalidateGuestCache(eventId);
    // Return fresh data from database to ensure all fields are properly populated
    return this.prisma.guest.findUnique({ where: { id: created.id } });
  }

  async bulkDelete(dto: BulkDeleteGuestsDto) {
    const { ids } = dto;
    if (!ids.length) return { deleted: 0 };

    const result = await this.prisma.guest.deleteMany({
      where: { id: { in: ids } },
    });

    return { deleted: result.count };
  }

  async bulkUpdate(dto: BulkUpdateGuestsDto) {
    const { ids, ...updateData } = dto;
    if (!ids.length) return { updated: 0 };

    // Remove undefined values
    const data: Prisma.GuestUpdateManyMutationInput = {};
    if (updateData.category !== undefined) data.category = updateData.category as GuestCategory;
    if (updateData.tableLocation !== undefined) data.tableLocation = updateData.tableLocation;
    if (updateData.company !== undefined) data.company = updateData.company;
    if (updateData.department !== undefined) data.department = updateData.department;
    if (updateData.division !== undefined) data.division = updateData.division;
    if (updateData.checkedIn !== undefined) {
      data.checkedIn = updateData.checkedIn;
      if (updateData.checkedIn) {
        data.checkedInAt = new Date();
        data.checkinCount = 1;
      } else {
        data.checkedInAt = null;
        data.checkinCount = 0;
      }
    }
    if (updateData.souvenirTaken !== undefined) data.souvenirTaken = updateData.souvenirTaken;

    const result = await this.prisma.guest.updateMany({
      where: { id: { in: ids } },
      data,
    });

    return { updated: result.count };
  }

  async checkDuplicates(guestIds: string[], names: string[], eventId?: string) {
    let eId = eventId;
    if (!eId) {
      const activeId = await this.getActiveEventId();
      if (!activeId) return { duplicateIds: [], duplicateNames: [] };
      eId = activeId;
    }

    // Check duplicate guest IDs
    const existingByIds = await this.prisma.guest.findMany({
      where: {
        eventId: eId,
        guestId: { in: guestIds },
      },
      select: { guestId: true, name: true },
    });

    // Check duplicate names (exact match, case-insensitive)
    const lowerNames = names.map(n => n.toLowerCase());
    const existingByNames = await this.prisma.guest.findMany({
      where: {
        eventId: eId,
      },
      select: { guestId: true, name: true },
    });

    const duplicateNames = existingByNames.filter(g =>
      lowerNames.includes(g.name.toLowerCase())
    );

    return {
      duplicateIds: existingByIds,
      duplicateNames: duplicateNames.filter(n =>
        !existingByIds.some(e => e.guestId === n.guestId)
      ),
    };
  }
}
