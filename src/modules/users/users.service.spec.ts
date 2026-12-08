import { Role } from '@modules/auth/enums/role.enum';
import { UsersService } from './users.service';
import { UserPostgresRepository } from './repositories/postgres.repository';
import { CreateUserDto } from './dtos/create-user.dto';
import { UpdateUserDto } from './dtos/update-user.dto';
import { IUser } from './interfaces/user.interface';
import { BulkheadService } from '@common/bulkhead/bulkhead.service';
import { BulkheadRejectedException } from '@common/bulkhead/bulkhead-rejected.exception';
import { CacheService } from '@common/cache/cache.service';
import { OutboxService } from '@common/outbox/outbox.service';
import { TokenRevocationService } from '@common/auth/token-revocation.service';

const HASHED = '$argon2id$hashed-new';
jest.mock('@common/crypto/password.util', () => ({
  hashPassword: jest.fn(async () => '$argon2id$hashed-new'),
  isPasswordHashed: jest.fn((v: string) => v.startsWith('$argon2')),
}));

type MockPostgresRepo = {
  create: jest.Mock;
  search: jest.Mock;
  findById: jest.Mock;
  findByEmail: jest.Mock;
  findByUsername: jest.Mock;
  findByGoogleId: jest.Mock;
  findByFacebookId: jest.Mock;
  findByTwitterId: jest.Mock;
  findByGithubId: jest.Mock;
  findByFigmaId: jest.Mock;
  findByLinkedinId: jest.Mock;
  findBySlackId: jest.Mock;
  findByAtlassianId: jest.Mock;
  findByGitlabId: jest.Mock;
  findByBitbucketId: jest.Mock;
  findByDiscordId: jest.Mock;
  findByTwitchId: jest.Mock;
  findBySteamId: jest.Mock;
  findByAmazonId: jest.Mock;
  findByPatreonId: jest.Mock;
  findByDropboxId: jest.Mock;
  findByMetamaskId: jest.Mock;
  findByActiveDirectoryId: jest.Mock;
  findByAppleId: jest.Mock;
  consumeEmailVerificationToken: jest.Mock;
  consumePasswordResetToken: jest.Mock;
  update: jest.Mock;
  remove: jest.Mock;
};

function createUser(overrides: Partial<IUser> = {}): IUser {
  return {
    id: 'user-1',
    username: 'janesmith',
    firstName: 'Jane',
    lastName: 'Smith',
    email: 'jane@example.com',
    password: null,
    isActive: true,
    roles: [Role.USER],
    ...overrides,
  };
}

describe('UsersService', () => {
  let postgresRepo: MockPostgresRepo;
  let commandBus: { execute: jest.Mock };
  let queryBus: { execute: jest.Mock };
  let bulkhead: { execute: jest.Mock; getStats: jest.Mock };
  let cache: { delPattern: jest.Mock };
  let outbox: { publish: jest.Mock };
  let tokenRevocation: { publishSessionsRevoked: jest.Mock };
  let service: UsersService;
  let warnSpy: jest.SpyInstance;
  let logSpy: jest.SpyInstance;

  beforeEach(() => {
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);

    commandBus = { execute: jest.fn() };
    queryBus = { execute: jest.fn() };
    bulkhead = {
      execute: jest.fn().mockImplementation((fn: () => Promise<unknown>) => fn()),
      getStats: jest.fn().mockReturnValue({ active: 0, limit: 50 }),
    };
    cache = { delPattern: jest.fn().mockResolvedValue(undefined) };
    outbox = { publish: jest.fn().mockResolvedValue(undefined) };
    tokenRevocation = { publishSessionsRevoked: jest.fn().mockResolvedValue(undefined) };

    postgresRepo = {
      create: jest.fn(),
      search: jest.fn(),
      findById: jest.fn(),
      findByEmail: jest.fn(),
      findByUsername: jest.fn(),
      findByGoogleId: jest.fn(),
      findByFacebookId: jest.fn(),
      findByTwitterId: jest.fn(),
      findByGithubId: jest.fn(),
      findByFigmaId: jest.fn(),
      findByLinkedinId: jest.fn(),
      findBySlackId: jest.fn(),
      findByAtlassianId: jest.fn(),
      findByGitlabId: jest.fn(),
      findByBitbucketId: jest.fn(),
      findByDiscordId: jest.fn(),
      findByTwitchId: jest.fn(),
      findBySteamId: jest.fn(),
      findByAmazonId: jest.fn(),
      findByPatreonId: jest.fn(),
      findByDropboxId: jest.fn(),
      findByMetamaskId: jest.fn(),
      findByActiveDirectoryId: jest.fn(),
      findByAppleId: jest.fn(),
      consumeEmailVerificationToken: jest.fn(),
      consumePasswordResetToken: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    };

    service = new UsersService(
      postgresRepo as unknown as UserPostgresRepository,
      commandBus as any,
      queryBus as any,
      bulkhead as unknown as BulkheadService,
      cache as unknown as CacheService,
      outbox as unknown as OutboxService,
      tokenRevocation as unknown as TokenRevocationService,
    );
  });

  afterEach(() => {
    warnSpy.mockRestore();
    logSpy.mockRestore();
  });

  describe('create', () => {
    it('dispatches CreateUserCommand and returns AsyncOperationResult', async () => {
      commandBus.execute.mockResolvedValue(createUser());
      const dto: CreateUserDto = {
        firstName: 'Jane',
        lastName: 'Smith',
        username: 'janesmith',
        email: 'jane@example.com',
        password: 'Str0ng!P@ssw0rd',
      };

      const result = await service.create(dto);

      expect(bulkhead.execute).toHaveBeenCalledTimes(1);
      expect(commandBus.execute).toHaveBeenCalledTimes(1);
      expect(result.status).toBe('pending');
      expect(typeof result.operationId).toBe('string');
    });

    it('propagates BulkheadRejectedException when bulkhead is full', async () => {
      bulkhead.execute.mockRejectedValue(new BulkheadRejectedException());
      const dto: CreateUserDto = {
        firstName: 'Jane',
        lastName: 'Smith',
        username: 'janesmith',
        email: 'jane@example.com',
        password: 'Str0ng!P@ssw0rd',
      };

      await expect(service.create(dto)).rejects.toBeInstanceOf(BulkheadRejectedException);
    });
  });

  describe('createAndAwaitUser', () => {
    it('dispatches CreateUserCommand through bulkhead and returns IUser', async () => {
      const created = createUser();
      commandBus.execute.mockResolvedValue(created);
      const dto: CreateUserDto = {
        firstName: 'Jane',
        lastName: 'Smith',
        username: 'janesmith',
        email: 'jane@example.com',
        password: 'Str0ng!P@ssw0rd',
      };

      const result = await service.createAndAwaitUser(dto);

      expect(bulkhead.execute).toHaveBeenCalledTimes(1);
      expect(commandBus.execute).toHaveBeenCalledTimes(1);
      expect(result).toBe(created);
    });
  });

  describe('updateAndAwaitUser', () => {
    it('dispatches UpdateUserCommand through bulkhead and returns IUser', async () => {
      const updated = createUser({ firstName: 'Janet' });
      commandBus.execute.mockResolvedValue(updated);

      const result = await service.updateAndAwaitUser('user-1', { firstName: 'Janet' });

      expect(bulkhead.execute).toHaveBeenCalledTimes(1);
      expect(commandBus.execute).toHaveBeenCalledTimes(1);
      expect(result).toBe(updated);
    });

    it('propagates BulkheadRejectedException', async () => {
      bulkhead.execute.mockRejectedValue(new BulkheadRejectedException());

      await expect(service.updateAndAwaitUser('user-1', { firstName: 'X' })).rejects.toBeInstanceOf(BulkheadRejectedException);
    });
  });

  describe('search', () => {
    it('dispatches SearchUsersQuery via queryBus', async () => {
      const page = { items: [createUser()], nextCursor: null };
      queryBus.execute.mockResolvedValue(page);

      const result = await service.search({ limit: 50 });

      expect(queryBus.execute).toHaveBeenCalledTimes(1);
      expect(result).toBe(page);
    });
  });

  describe('findById', () => {
    it('dispatches FindUserByIdQuery via queryBus', async () => {
      const user = createUser();
      queryBus.execute.mockResolvedValue(user);

      const result = await service.findById('user-1');

      expect(queryBus.execute).toHaveBeenCalledTimes(1);
      expect(result).toBe(user);
    });

    it('passes includePassword=true through the query', async () => {
      queryBus.execute.mockResolvedValue(createUser({ password: 'hash' }));
      await service.findById('user-1', true);
      expect(queryBus.execute).toHaveBeenCalledTimes(1);
    });
  });

  describe('findByEmail', () => {
    it('defaults includePassword to false', async () => {
      postgresRepo.findByEmail.mockResolvedValue(createUser());

      await service.findByEmail('jane@example.com');

      expect(postgresRepo.findByEmail).toHaveBeenCalledWith(
        'jane@example.com',
        false,
      );
    });

    it('forwards includePassword=false explicitly', async () => {
      await service.findByEmail('jane@example.com', false);
      expect(postgresRepo.findByEmail).toHaveBeenCalledWith(
        'jane@example.com',
        false,
      );
    });

    it('forwards includePassword=true', async () => {
      await service.findByEmail('jane@example.com', true);
      expect(postgresRepo.findByEmail).toHaveBeenCalledWith(
        'jane@example.com',
        true,
      );
    });
  });

  describe('findByUsername', () => {
    it('delegates to repository', async () => {
      const user = createUser();
      postgresRepo.findByUsername.mockResolvedValue(user);

      await expect(service.findByUsername('janesmith')).resolves.toBe(user);
      expect(postgresRepo.findByUsername).toHaveBeenCalledWith('janesmith');
    });
  });

  describe('provider findBy* includePassword branches', () => {
    const cases: Array<{
      method: keyof UsersService & string;
      repo: keyof MockPostgresRepo;
      id: string;
    }> = [
      { method: 'findByGoogleId', repo: 'findByGoogleId', id: 'g-1' },
      { method: 'findByFacebookId', repo: 'findByFacebookId', id: 'fb-1' },
      { method: 'findByTwitterId', repo: 'findByTwitterId', id: 'tw-1' },
      { method: 'findByGithubId', repo: 'findByGithubId', id: 'gh-1' },
      { method: 'findByFigmaId', repo: 'findByFigmaId', id: 'fig-1' },
      { method: 'findByLinkedinId', repo: 'findByLinkedinId', id: 'li-1' },
      { method: 'findBySlackId', repo: 'findBySlackId', id: 'U0R7JM' },
      {
        method: 'findByAtlassianId',
        repo: 'findByAtlassianId',
        id: '712020:abc123',
      },
      { method: 'findByGitlabId', repo: 'findByGitlabId', id: '12345678' },
      {
        method: 'findByBitbucketId',
        repo: 'findByBitbucketId',
        id: '{aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee}',
      },
      {
        method: 'findByDiscordId',
        repo: 'findByDiscordId',
        id: '123456789012345678',
      },
      { method: 'findByTwitchId', repo: 'findByTwitchId', id: '141981764' },
      {
        method: 'findBySteamId',
        repo: 'findBySteamId',
        id: '76561198000000000',
      },
      {
        method: 'findByAmazonId',
        repo: 'findByAmazonId',
        id: 'amzn1.account.abc123',
      },
      {
        method: 'findByPatreonId',
        repo: 'findByPatreonId',
        id: 'patreon-user-001',
      },
      { method: 'findByDropboxId', repo: 'findByDropboxId', id: 'dbid:abc123' },
      {
        method: 'findByMetamaskId',
        repo: 'findByMetamaskId',
        id: '0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266',
      },
      {
        method: 'findByActiveDirectoryId',
        repo: 'findByActiveDirectoryId',
        id: 'ad-guid-001',
      },
      { method: 'findByAppleId', repo: 'findByAppleId', id: 'apple-sub-001' },
    ];

    it.each(cases)(
      '$method defaults false, accepts explicit false, and forwards true',
      async ({ method, repo, id }) => {
        const fn = service[method] as (
          providerId: string,
          includePassword?: boolean,
        ) => Promise<IUser | null>;

        await fn.call(service, id);
        expect(postgresRepo[repo]).toHaveBeenCalledWith(id, false);

        await fn.call(service, id, false);
        expect(postgresRepo[repo]).toHaveBeenCalledWith(id, false);

        await fn.call(service, id, true);
        expect(postgresRepo[repo]).toHaveBeenCalledWith(id, true);
      },
    );
  });

  describe('consumePasswordResetToken', () => {
    it('delegates to the atomic repository method', async () => {
      postgresRepo.consumePasswordResetToken.mockResolvedValue('user-1');

      await expect(service.consumePasswordResetToken('hash')).resolves.toBe('user-1');
      expect(postgresRepo.consumePasswordResetToken).toHaveBeenCalledWith('hash');
    });
  });

  describe('activateWithVerificationToken', () => {
    it('activates in Postgres, then syncs MongoDB and clears the cache', async () => {
      postgresRepo.consumeEmailVerificationToken.mockResolvedValue('user-1');
      commandBus.execute.mockResolvedValue(createUser());

      await expect(service.activateWithVerificationToken('hash')).resolves.toBe('user-1');

      const command = commandBus.execute.mock.calls[0][0] as { id: string; dto: Record<string, unknown> };
      expect(command.id).toBe('user-1');
      expect(command.dto).toEqual({
        isActive: true,
        emailVerified: true,
        emailVerificationToken: null,
        emailVerificationExpires: null,
      });
      expect(cache.delPattern).toHaveBeenCalledWith('swr:*:users:findById:user-1');
    });

    it('returns null without side effects for an unknown or used token', async () => {
      postgresRepo.consumeEmailVerificationToken.mockResolvedValue(null);

      await expect(service.activateWithVerificationToken('hash')).resolves.toBeNull();
      expect(commandBus.execute).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('dispatches UpdateUserCommand and returns AsyncOperationResult', async () => {
      commandBus.execute.mockResolvedValue(createUser({ firstName: 'Janet' }));
      const dto: UpdateUserDto = { firstName: 'Janet' };

      const result = await service.update('user-1', dto);

      expect(bulkhead.execute).toHaveBeenCalledTimes(1);
      expect(commandBus.execute).toHaveBeenCalledTimes(1);
      expect(result.status).toBe('pending');
      expect(typeof result.operationId).toBe('string');
    });

    it('propagates BulkheadRejectedException when bulkhead is full', async () => {
      bulkhead.execute.mockRejectedValue(new BulkheadRejectedException());

      await expect(service.update('user-1', { firstName: 'X' })).rejects.toBeInstanceOf(BulkheadRejectedException);
    });
  });

  describe('remove', () => {
    it('dispatches DeleteUserCommand and returns AsyncOperationResult', async () => {
      commandBus.execute.mockResolvedValue(createUser());

      const result = await service.remove('user-1');

      expect(bulkhead.execute).toHaveBeenCalledTimes(1);
      expect(commandBus.execute).toHaveBeenCalledTimes(1);
      expect(result.status).toBe('pending');
      expect(typeof result.operationId).toBe('string');
    });

    it('propagates BulkheadRejectedException when bulkhead is full', async () => {
      bulkhead.execute.mockRejectedValue(new BulkheadRejectedException());

      await expect(service.remove('user-1')).rejects.toBeInstanceOf(BulkheadRejectedException);
    });
  });

  describe('updateResetToken', () => {
    it('updates reset token, clears SWR cache, and publishes outbox entry', async () => {
      const resetData = {
        passwordResetToken: 'tok',
        passwordResetExpires: new Date('2026-01-01'),
      };
      postgresRepo.update.mockResolvedValue(createUser());

      await service.updateResetToken('user-1', resetData);

      expect(postgresRepo.update).toHaveBeenCalledWith('user-1', resetData);
      expect(cache.delPattern).toHaveBeenCalledWith('swr:*:users:findById:user-1');
      expect(outbox.publish).toHaveBeenCalledWith(expect.objectContaining({
        aggregateType: 'User',
        aggregateId: 'user-1',
        eventType: 'user.password_reset_requested',
        payload: {
          channel: 'pubsub:events:domain',
          message: expect.objectContaining({
            event: 'user.password_reset_requested',
            targetUserId: 'user-1',
            operationId: expect.any(String),
            payload: { userId: 'user-1' },
          }),
        },
      }));
    });

    it('throws when userId is undefined', async () => {
      const resetData = {
        passwordResetToken: 'tok',
        passwordResetExpires: new Date('2026-01-01'),
      };

      await expect(service.updateResetToken(undefined, resetData)).rejects.toThrow(
        'Cannot update reset token: userId is required',
      );
      expect(postgresRepo.update).not.toHaveBeenCalled();
      expect(cache.delPattern).not.toHaveBeenCalled();
      expect(outbox.publish).not.toHaveBeenCalled();
    });
  });

  describe('updatePassword', () => {
    it('hashes once, updates both models, records the change and ends other sessions', async () => {
      postgresRepo.update.mockResolvedValue(createUser());
      commandBus.execute.mockResolvedValue(createUser());

      await service.updatePassword('user-1', 'N3w!Passw0rd');

      expect(postgresRepo.update).toHaveBeenCalledWith(
        'user-1',
        {
          password: HASHED,
          passwordChangedAt: expect.any(Date),
          passwordResetToken: null,
          passwordResetExpires: null,
        },
        false,
      );
      const pgChangedAt = postgresRepo.update.mock.calls[0][1].passwordChangedAt;
      const command = commandBus.execute.mock.calls[0][0] as { dto: Record<string, unknown> };
      expect(command.dto).toEqual({ password: HASHED, passwordChangedAt: pgChangedAt });
      expect(cache.delPattern).toHaveBeenCalledWith('swr:*:users:findById:user-1');
      expect(tokenRevocation.publishSessionsRevoked).toHaveBeenCalledWith('user-1');
      expect(outbox.publish).toHaveBeenCalledWith(expect.objectContaining({
        aggregateType: 'User',
        aggregateId: 'user-1',
        eventType: 'user.password_changed',
        payload: {
          channel: 'pubsub:events:domain',
          message: expect.objectContaining({ event: 'user.password_changed', targetUserId: 'user-1' }),
        },
      }));
    });

    it('does not re-hash a value that is already an Argon2 hash', async () => {
      postgresRepo.update.mockResolvedValue(createUser());
      commandBus.execute.mockResolvedValue(createUser());

      await service.updatePassword('user-1', '$argon2id$already');

      expect(postgresRepo.update.mock.calls[0][1].password).toBe('$argon2id$already');
    });
  });

});
