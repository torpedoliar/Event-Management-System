import { GuestsService } from './guests.service';

describe('GuestsService.list — sorting', () => {
  const createService = () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(0);
    const prismaMock = {
      guest: { findMany, count },
      $transaction: jest.fn((ops: Promise<any>[]) => Promise.all(ops)),
    } as any;
    const eventsMock = {
      getActiveId: jest.fn().mockResolvedValue('evt-1'),
      getActive: jest.fn().mockResolvedValue({ id: 'evt-1' }),
    } as any;
    const auditMock = { log: jest.fn() } as any;
    const cacheMock = { get: jest.fn(), set: jest.fn(), del: jest.fn() } as any;

    const service = new GuestsService(prismaMock, auditMock, eventsMock, cacheMock);
    return { service, findMany };
  };

  it('orders by checkedInAt when sortBy=checkedInAt', async () => {
    const { service, findMany } = createService();

    await service.list({
      checkedIn: 'true',
      sortBy: 'checkedInAt',
      sortOrder: 'desc',
      page: 1,
      pageSize: 25,
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ checkedInAt: { sort: 'desc', nulls: 'last' } }, { queueNumber: 'asc' }],
      }),
    );
  });

  it('keeps default queueNumber ordering when sortBy is omitted', async () => {
    const { service, findMany } = createService();

    await service.list({ page: 1, pageSize: 10 });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ queueNumber: 'asc' }, { createdAt: 'asc' }],
      }),
    );
  });

  it('aggregates checkinAnalytics timeline, categories, tables, and operators', async () => {
    const { service, findMany } = createService();
    findMany.mockResolvedValue([
      {
        checkedInAt: new Date('2026-12-07T02:05:00.000Z'),
        category: 'VIP',
        tableLocation: 'Meja 1',
        checkedInByName: 'Admin A',
      },
      {
        checkedInAt: new Date('2026-12-07T02:10:00.000Z'),
        category: 'VIP',
        tableLocation: 'Meja 1',
        checkedInByName: 'Admin A',
      },
      {
        checkedInAt: new Date('2026-12-07T02:20:00.000Z'),
        category: 'REGULAR',
        tableLocation: 'Meja 2',
        checkedInByName: 'Admin B',
      },
    ]);

    const res = await service.checkinAnalytics('evt-1');

    expect(res.bucketMinutes).toBe(15);
    expect(res.timeline).toEqual([
      { time: '2026-12-07T02:00:00.000Z', count: 2 },
      { time: '2026-12-07T02:15:00.000Z', count: 1 },
    ]);
    expect(res.byCategory).toEqual([
      { category: 'VIP', count: 2 },
      { category: 'REGULAR', count: 1 },
    ]);
    expect(res.byTable[0]).toEqual({ table: 'Meja 1', count: 2 });
    expect(res.byOperator[0]).toEqual({ name: 'Admin A', count: 2 });
  });

  it('reads publicHistory directly from DB without stale cache', async () => {
    const { service, findMany } = createService();
    findMany.mockResolvedValue([{ id: 'g1', name: 'Maria', checkedIn: true }]);

    const first = await service.publicHistory(10);
    const second = await service.publicHistory(10);

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(findMany).toHaveBeenCalledTimes(2);
  });

  it('filters guests by checkedIn, category, registrationSource, and souvenirTaken', async () => {
    const { service, findMany } = createService();

    await service.list({
      checkedIn: 'false',
      category: 'vip',
      registrationSource: 'import',
      souvenirTaken: 'false',
      page: 1,
      pageSize: 10,
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          checkedIn: false,
          category: 'VIP',
          registrationSource: 'IMPORT',
          souvenirTaken: false,
        }),
      }),
    );
  });
});
