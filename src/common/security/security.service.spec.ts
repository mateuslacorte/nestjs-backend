import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SecurityService } from './security.service';
import { BlockedIpPostgresRepository } from './repositories/postgres.repository';
import { IBlockedIp } from './interfaces/blocked-ip.interface';

jest.mock('uuid', () => ({
  v4: () => 'fixed-uuid',
}));

function createRecord(overrides: Partial<IBlockedIp> = {}): IBlockedIp {
  return {
    id: 'id-1',
    ip: '1.2.3.4',
    attempts: 1,
    blocked: false,
    lastAttemptAt: new Date(),
    paths: ['/old'],
    userAgent: 'ua',
    ...overrides,
  };
}

function createConfig(values: Record<string, unknown> = {}): ConfigService {
  const defaults: Record<string, unknown> = {
    'security.blockThreshold': 2,
    'security.blockWindowMinutes': 10,
    'security.blockTtlMinutes': 60,
    'security.ipAllowlist': ['127.0.0.0/8', '10.0.0.0/8'],
    ...values,
  };
  return { get: jest.fn((k: string) => defaults[k]) } as unknown as ConfigService;
}

describe('SecurityService', () => {
  let postgresRepo: jest.Mocked<
    Pick<
      BlockedIpPostgresRepository,
      | 'findByIp'
      | 'findBlockedByIp'
      | 'findBlocked'
      | 'findSuspicious'
      | 'create'
      | 'save'
      | 'deleteById'
    >
  >;
  let service: SecurityService;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    postgresRepo = {
      findByIp: jest.fn(),
      findBlockedByIp: jest.fn(),
      findBlocked: jest.fn(),
      findSuspicious: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      deleteById: jest.fn(),
    };
    service = new SecurityService(
      postgresRepo as unknown as BlockedIpPostgresRepository,
      createConfig(),
    );
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  describe('registerInvalidRouteAttempt', () => {
    it('creates a new record for an unknown IP as unblocked with attempts=1', async () => {
      postgresRepo.findByIp.mockResolvedValue(null);
      postgresRepo.create.mockImplementation(async (data) => data as IBlockedIp);

      const result = await service.registerInvalidRouteAttempt(
        '203.0.113.1',
        '/secret',
        'Mozilla/5.0',
      );

      expect(result).toEqual({ blocked: false, attempts: 1 });
      expect(postgresRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'fixed-uuid',
          ip: '203.0.113.1',
          attempts: 1,
          blocked: false,
          paths: ['/secret'],
          userAgent: 'Mozilla/5.0',
          lastAttemptAt: expect.any(Date),
        }),
      );
    });

    it('creates a new record without userAgent when omitted', async () => {
      postgresRepo.findByIp.mockResolvedValue(null);
      postgresRepo.create.mockResolvedValue(createRecord());

      await service.registerInvalidRouteAttempt('203.0.113.1', '/x');

      expect(postgresRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userAgent: undefined,
          paths: ['/x'],
        }),
      );
    });

    it('increments attempts and blocks when the threshold is reached within the window', async () => {
      const existing = createRecord({ attempts: 1, blocked: false, paths: ['/a'] });
      postgresRepo.findByIp.mockResolvedValue(existing);
      postgresRepo.save.mockImplementation(async (entity) => entity);

      const result = await service.registerInvalidRouteAttempt(
        '1.2.3.4',
        '/b',
        'bot',
      );

      expect(result.blocked).toBe(true);
      expect(result.attempts).toBe(2);
      expect(existing.blocked).toBe(true);
      expect(existing.blockedAt).toEqual(expect.any(Date));
      expect(existing.userAgent).toBe('bot');
      expect(existing.paths).toEqual(['/a', '/b']);
      expect(postgresRepo.save).toHaveBeenCalledWith(existing);
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('[SECURITY] IP 1.2.3.4 blocked'),
      );
    });

    it('does not block below the threshold', async () => {
      const existing = createRecord({ attempts: 0, blocked: false, paths: [] });
      postgresRepo.findByIp.mockResolvedValue(existing);
      postgresRepo.save.mockImplementation(async (entity) => entity);

      const result = await service.registerInvalidRouteAttempt('1.2.3.4', '/p');

      expect(result).toEqual({ blocked: false, attempts: 1 });
      expect(existing.blockedAt).toBeUndefined();
    });

    it('restarts the count when the last attempt is outside the window', async () => {
      const existing = createRecord({
        attempts: 1,
        lastAttemptAt: new Date(Date.now() - 11 * 60_000),
      });
      postgresRepo.findByIp.mockResolvedValue(existing);
      postgresRepo.save.mockImplementation(async (entity) => entity);

      const result = await service.registerInvalidRouteAttempt('1.2.3.4', '/p');

      expect(result).toEqual({ blocked: false, attempts: 1 });
    });

    it('treats an unblocked record without lastAttemptAt as outside the window', async () => {
      const existing = createRecord({ attempts: 5, lastAttemptAt: undefined as unknown as Date });
      postgresRepo.findByIp.mockResolvedValue(existing);
      postgresRepo.save.mockImplementation(async (entity) => entity);

      const result = await service.registerInvalidRouteAttempt('1.2.3.4', '/p');

      expect(result).toEqual({ blocked: false, attempts: 1 });
    });

    it('starts over after a block expires', async () => {
      const existing = createRecord({
        attempts: 9,
        blocked: true,
        blockedAt: new Date(Date.now() - 61 * 60_000),
      });
      postgresRepo.findByIp.mockResolvedValue(existing);
      postgresRepo.save.mockImplementation(async (entity) => entity);

      const result = await service.registerInvalidRouteAttempt('1.2.3.4', '/p');

      expect(result).toEqual({ blocked: false, attempts: 1 });
      expect(existing.blockedAt).toBeNull();
    });

    it('never records or blocks allowlisted IPs', async () => {
      const result = await service.registerInvalidRouteAttempt('::ffff:10.1.1.1', '/p');

      expect(result).toEqual({ blocked: false, attempts: 0 });
      expect(postgresRepo.findByIp).not.toHaveBeenCalled();
    });

    it('blocks a new IP immediately when the threshold is 1', async () => {
      service = new SecurityService(
        postgresRepo as unknown as BlockedIpPostgresRepository,
        createConfig({ 'security.blockThreshold': 1 }),
      );
      postgresRepo.findByIp.mockResolvedValue(null);
      postgresRepo.create.mockImplementation(async (data) => data as IBlockedIp);

      const result = await service.registerInvalidRouteAttempt('203.0.113.9', '/p');

      expect(result).toEqual({ blocked: true, attempts: 1 });
      expect(postgresRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ blocked: true, blockedAt: expect.any(Date) }),
      );
    });

    it('uses defaults when security config is missing', async () => {
      service = new SecurityService(
        postgresRepo as unknown as BlockedIpPostgresRepository,
        { get: jest.fn(() => undefined) } as unknown as ConfigService,
      );
      const existing = createRecord({ attempts: 18 });
      postgresRepo.findByIp.mockResolvedValue(existing);
      postgresRepo.save.mockImplementation(async (entity) => entity);

      await expect(service.registerInvalidRouteAttempt('10.0.0.2', '/p')).resolves.toEqual({
        blocked: false,
        attempts: 19,
      });
    });

    it('does not re-set blockedAt when IP is already blocked', async () => {
      const blockedAt = new Date(Date.now() - 60_000);
      const existing = createRecord({
        attempts: 5,
        blocked: true,
        blockedAt,
        paths: ['/a'],
      });
      postgresRepo.findByIp.mockResolvedValue(existing);
      postgresRepo.save.mockImplementation(async (entity) => entity);

      const result = await service.registerInvalidRouteAttempt('1.2.3.4', '/z');

      expect(result.blocked).toBe(true);
      expect(result.attempts).toBe(6);
      expect(existing.blockedAt).toBe(blockedAt);
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('keeps only the last 20 paths', async () => {
      const paths = Array.from({ length: 20 }, (_, i) => `/p${i}`);
      const existing = createRecord({
        attempts: 10,
        blocked: true,
        paths,
      });
      postgresRepo.findByIp.mockResolvedValue(existing);
      postgresRepo.save.mockImplementation(async (entity) => entity);

      await service.registerInvalidRouteAttempt('1.2.3.4', '/newest');

      expect(existing.paths).toHaveLength(20);
      expect(existing.paths[0]).toBe('/p1');
      expect(existing.paths[19]).toBe('/newest');
    });
  });

  describe('isIpBlocked', () => {
    it('returns true when an active block exists', async () => {
      postgresRepo.findBlockedByIp.mockResolvedValue(
        createRecord({ blocked: true, blockedAt: new Date() }),
      );
      await expect(service.isIpBlocked('1.2.3.4')).resolves.toBe(true);
    });

    it('lifts and reports an expired block as not blocked', async () => {
      const record = createRecord({
        blocked: true,
        blockedAt: new Date(Date.now() - 2 * 60 * 60_000),
      });
      postgresRepo.findBlockedByIp.mockResolvedValue(record);
      postgresRepo.save.mockImplementation(async (entity) => entity);

      await expect(service.isIpBlocked('1.2.3.4')).resolves.toBe(false);
      expect(record.blocked).toBe(false);
      expect(record.blockedAt).toBeNull();
    });

    it('treats a block without blockedAt or lastAttemptAt as expired', async () => {
      const record = createRecord({ blocked: true, lastAttemptAt: undefined as unknown as Date });
      postgresRepo.findBlockedByIp.mockResolvedValue(record);
      postgresRepo.save.mockImplementation(async (entity) => entity);

      await expect(service.isIpBlocked('1.2.3.4')).resolves.toBe(false);
    });

    it('never reports allowlisted IPs as blocked', async () => {
      await expect(service.isIpBlocked('127.0.0.1')).resolves.toBe(false);
      expect(postgresRepo.findBlockedByIp).not.toHaveBeenCalled();
    });

    it('returns false when no blocked record exists', async () => {
      postgresRepo.findBlockedByIp.mockResolvedValue(null);
      await expect(service.isIpBlocked('1.2.3.4')).resolves.toBe(false);
    });
  });

  describe('getBlockedIps / getSuspiciousIps', () => {
    it('delegates getBlockedIps to the repository', async () => {
      const rows = [createRecord({ blocked: true })];
      postgresRepo.findBlocked.mockResolvedValue(rows);
      await expect(service.getBlockedIps()).resolves.toBe(rows);
    });

    it('delegates getSuspiciousIps to the repository', async () => {
      const rows = [createRecord({ blocked: false })];
      postgresRepo.findSuspicious.mockResolvedValue(rows);
      await expect(service.getSuspiciousIps()).resolves.toBe(rows);
    });
  });

  describe('unblockIp', () => {
    it('clears block state and saves', async () => {
      const existing = createRecord({
        blocked: true,
        attempts: 4,
        paths: ['/a', '/b'],
      });
      postgresRepo.findByIp.mockResolvedValue(existing);
      postgresRepo.save.mockImplementation(async (entity) => entity);

      const result = await service.unblockIp('1.2.3.4');

      expect(result.blocked).toBe(false);
      expect(result.attempts).toBe(0);
      expect(result.paths).toEqual([]);
      expect(postgresRepo.save).toHaveBeenCalledWith(existing);
    });

    it('throws NotFoundException when IP is missing', async () => {
      postgresRepo.findByIp.mockResolvedValue(null);
      await expect(service.unblockIp('9.9.9.9')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(service.unblockIp('9.9.9.9')).rejects.toThrow(
        'IP 9.9.9.9 not found',
      );
    });
  });

  describe('removeIp', () => {
    it('deletes by record id', async () => {
      postgresRepo.findByIp.mockResolvedValue(createRecord({ id: 'del-me' }));
      postgresRepo.deleteById.mockResolvedValue(undefined);

      await service.removeIp('1.2.3.4');

      expect(postgresRepo.deleteById).toHaveBeenCalledWith('del-me');
    });

    it('throws NotFoundException when IP is missing', async () => {
      postgresRepo.findByIp.mockResolvedValue(null);
      await expect(service.removeIp('9.9.9.9')).rejects.toThrow(
        'IP 9.9.9.9 not found',
      );
    });
  });

  describe('resetAttempts', () => {
    it('resets attempts, block flag, blockedAt and paths', async () => {
      const existing = createRecord({
        blocked: true,
        attempts: 3,
        blockedAt: new Date('2024-02-01T00:00:00.000Z'),
        paths: ['/x'],
      });
      postgresRepo.findByIp.mockResolvedValue(existing);
      postgresRepo.save.mockImplementation(async (entity) => entity);

      const result = await service.resetAttempts('1.2.3.4');

      expect(result.attempts).toBe(0);
      expect(result.blocked).toBe(false);
      expect(result.blockedAt).toBeNull();
      expect(result.paths).toEqual([]);
    });

    it('throws NotFoundException when IP is missing', async () => {
      postgresRepo.findByIp.mockResolvedValue(null);
      await expect(service.resetAttempts('9.9.9.9')).rejects.toThrow(
        'IP 9.9.9.9 not found',
      );
    });
  });
});
