import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { GuestsController } from './guests.controller';

describe('GuestsController.uncheckIn', () => {
  const guestsMock = {
    uncheckIn: jest.fn(),
  } as any;
  const authMock = {
    verifyPasswordById: jest.fn(),
  } as any;

  let controller: GuestsController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new GuestsController(guestsMock, authMock);
  });

  it('throws ForbiddenException (403) instead of 401 when password verification fails', async () => {
    authMock.verifyPasswordById.mockResolvedValue(false);

    await expect(
      controller.uncheckIn(
        'guest-1',
        { password: 'wrong', reason: 'Salah scan tamu' },
        { user: { sub: 'admin-1', displayName: 'Admin' } },
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(authMock.verifyPasswordById).toHaveBeenCalledWith('admin-1', 'wrong');
    expect(guestsMock.uncheckIn).not.toHaveBeenCalled();
  });

  it('rejects short reasons before checking password', async () => {
    await expect(
      controller.uncheckIn(
        'guest-1',
        { password: 'secret', reason: 'abc' },
        { user: { sub: 'admin-1', displayName: 'Admin' } },
      ),
    ).rejects.toThrow(BadRequestException);

    expect(authMock.verifyPasswordById).not.toHaveBeenCalled();
  });

  it('unchecks guest and trims reason when password matches', async () => {
    authMock.verifyPasswordById.mockResolvedValue(true);
    guestsMock.uncheckIn.mockResolvedValue({ id: 'guest-1', checkedIn: false });

    const result = await controller.uncheckIn(
      'guest-1',
      { password: 'secret', reason: '  Salah scan  ' },
      { user: { sub: 'admin-1', displayName: 'Super Admin' } },
    );

    expect(guestsMock.uncheckIn).toHaveBeenCalledWith(
      'guest-1',
      'admin-1',
      'Super Admin',
      'Salah scan',
    );
    expect(result).toEqual({ id: 'guest-1', checkedIn: false });
  });
});
