import { RevokeUserSessionsHandler } from './revoke-user-sessions.handler';
import { RevokeUserSessionsCommand } from '../revoke-user-sessions.command';
import { TokenRevocationService } from '@common/auth/token-revocation.service';

describe('RevokeUserSessionsHandler', () => {
  let handler: RevokeUserSessionsHandler;
  let tokenRevocation: { revokeAllSessions: jest.Mock };

  beforeEach(() => {
    tokenRevocation = { revokeAllSessions: jest.fn().mockResolvedValue(undefined) };
    handler = new RevokeUserSessionsHandler(tokenRevocation as unknown as TokenRevocationService);
    jest.spyOn(console, 'debug').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('revokes every session of the user, tokens and sockets', async () => {
    await handler.execute(new RevokeUserSessionsCommand('user-1', 'op-1'));

    expect(tokenRevocation.revokeAllSessions).toHaveBeenCalledWith('user-1');
  });

  it('propagates errors from the revocation store', async () => {
    tokenRevocation.revokeAllSessions.mockRejectedValue(new Error('Redis down'));

    await expect(
      handler.execute(new RevokeUserSessionsCommand('user-1', 'op-1')),
    ).rejects.toThrow('Redis down');
  });
});
