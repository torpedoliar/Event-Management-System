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
      getActive: jest.fn(),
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
});
