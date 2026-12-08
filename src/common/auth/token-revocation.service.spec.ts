import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { RedisPubSubService } from '@common/pubsub/redis-pubsub.service';
import { SESSION_REVOKED_CHANNEL, TokenRevocationService, issuedBefore } from './token-revocation.service';
import { TokenRevocationModule } from './token-revocation.module';

describe('TokenRevocationService', () => {
  let store: Map<string, string>;
  let redis: { get: jest.Mock; set: jest.Mock };
  let service: TokenRevocationService;
  let pubSub: { publish: jest.Mock };

  beforeEach(() => {
    store = new Map();
    redis = {
      get: jest.fn(async (k: string) => store.get(k) ?? null),
      set: jest.fn(async (k: string, v: string) => {
        store.set(k, v);
        return 'OK';
      }),
    };
    pubSub = { publish: jest.fn().mockResolvedValue(undefined) };
    service = new TokenRevocationService(
      redis as unknown as Redis,
      pubSub as unknown as RedisPubSubService,
      { get: jest.fn(() => '1h') } as unknown as ConfigService,
    );
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('is provided by a module', () => {
    expect(TokenRevocationModule).toBeDefined();
  });

  it('revokes and checks token jtis per kind with a positive TTL', async () => {
    await service.revokeToken('access', 'j1', 0.2);
    expect(redis.set).toHaveBeenCalledWith('auth:revoked:access:j1', '1', 'EX', 1);
    expect(await service.isTokenRevoked('access', 'j1')).toBe(true);
    expect(await service.isTokenRevoked('refresh', 'j1')).toBe(false);
  });

  it('revokes and checks refresh families', async () => {
    await service.revokeFamily('f1', 60);
    expect(await service.isFamilyRevoked('f1')).toBe(true);
    expect(await service.isFamilyRevoked('f2')).toBe(false);
  });

  it('rejects only tokens issued before the user revocation time', async () => {
    expect(await service.isRevokedForUser('u1', 100)).toBe(false);
    await service.revokeUserSessionsBefore('u1', 60, 200_500);
    expect(await service.isRevokedForUser('u1', 199)).toBe(true);
    expect(await service.isRevokedForUser('u1', 200)).toBe(false);
    expect(await service.isRevokedForUser('u1', undefined)).toBe(true);
  });

  it('uses the current time when no revocation time is given', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(500_000);
    await service.revokeUserSessionsBefore('u3', 60);
    expect(await service.isRevokedForUser('u3', 499)).toBe(true);
    expect(await service.isRevokedForUser('u3', 500)).toBe(false);
    jest.restoreAllMocks();
  });

  it('compares issue time with a change time at second resolution', () => {
    expect(issuedBefore(100, null)).toBe(false);
    expect(issuedBefore(100, 'not a date')).toBe(false);
    expect(issuedBefore(99, new Date(100_000))).toBe(true);
    expect(issuedBefore(100, new Date(100_900))).toBe(false);
    expect(issuedBefore(undefined, new Date(1))).toBe(true);
  });

  it('treats an access token as revoked by password change, jti or user revocation', async () => {
    expect(await service.isAccessTokenRevoked({ id: 'u', jti: 'a', iat: 50 }, new Date(60_000))).toBe(true);
    expect(await service.isAccessTokenRevoked({ id: 'u', jti: 'a', iat: 50 }, null)).toBe(false);
    await service.revokeToken('access', 'a', 60);
    expect(await service.isAccessTokenRevoked({ id: 'u', jti: 'a', iat: 50 })).toBe(true);
    await service.revokeUserSessionsBefore('u2', 60, 70_000);
    expect(await service.isAccessTokenRevoked({ id: 'u2', iat: 60 })).toBe(true);
    expect(await service.isAccessTokenRevoked({ id: 'u2', iat: 80 })).toBe(false);
  });

  it('revokes all sessions including this second and broadcasts to every instance', async () => {
    expect(service.sessionMaxAgeSeconds).toBe(3600);
    const nowSeconds = Math.floor(Date.now() / 1000);
    await service.revokeAllSessions('u9');

    expect(await service.isRevokedForUser('u9', nowSeconds)).toBe(true);
    expect(redis.set).toHaveBeenCalledWith('auth:user:revoked-before:u9', expect.any(String), 'EX', 3600);
    expect(pubSub.publish).toHaveBeenCalledWith(
      SESSION_REVOKED_CHANNEL,
      expect.objectContaining({ event: 'session.revoked', payload: { userId: 'u9' } }),
    );
  });

  it('logs instead of failing when the broadcast fails', async () => {
    pubSub.publish.mockRejectedValue(new Error('down'));
    await expect(service.publishSessionsRevoked('u1')).resolves.toBeUndefined();
  });

  it('defaults the session lifetime to 30 days', () => {
    const s2 = new TokenRevocationService(
      redis as unknown as Redis,
      pubSub as unknown as RedisPubSubService,
      { get: jest.fn(() => undefined) } as unknown as ConfigService,
    );
    expect(s2.sessionMaxAgeSeconds).toBe(30 * 24 * 3600);
  });

  it('fails closed with 503 when Redis cannot be read', async () => {
    redis.get.mockRejectedValue(new Error('down'));
    await expect(service.isTokenRevoked('refresh', 'j')).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(service.isRevokedForUser('u', 1)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('fails with 503 when Redis cannot be written', async () => {
    redis.set.mockRejectedValue(new Error('down'));
    await expect(service.revokeFamily('f', 10)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
