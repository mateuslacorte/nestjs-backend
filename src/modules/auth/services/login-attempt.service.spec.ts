import { HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { LoginAttemptService } from './login-attempt.service';

describe('LoginAttemptService', () => {
    let store: Map<string, number>;
    let redis: { get: jest.Mock; incr: jest.Mock; expire: jest.Mock; del: jest.Mock };
    let service: LoginAttemptService;

    const config = (values: Record<string, unknown>) =>
        ({ get: jest.fn((k: string) => values[k]) }) as unknown as ConfigService;

    beforeEach(() => {
        store = new Map();
        redis = {
            get: jest.fn(async (k: string) => (store.has(k) ? String(store.get(k)) : null)),
            incr: jest.fn(async (k: string) => {
                store.set(k, (store.get(k) ?? 0) + 1);
                return store.get(k);
            }),
            expire: jest.fn(async () => 1),
            del: jest.fn(async (k: string) => (store.delete(k) ? 1 : 0)),
        };
        service = new LoginAttemptService(
            redis as unknown as Redis,
            config({ 'security.authLockoutThreshold': 3, 'security.authLockoutMinutes': 15 }),
        );
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => jest.restoreAllMocks());

    it('locks an identifier after the threshold, case-insensitively', async () => {
        await service.recordFailure('Jane@Example.com');
        await service.recordFailure('jane@example.com ');
        await expect(service.assertNotLocked('jane@example.com')).resolves.toBeUndefined();
        await service.recordFailure('jane@example.com');

        await expect(service.assertNotLocked('JANE@example.com')).rejects.toMatchObject({
            status: HttpStatus.TOO_MANY_REQUESTS,
        });
    });

    it('sets the expiry only on the first failure and never stores the raw identifier', async () => {
        await service.recordFailure('a@b.c');
        await service.recordFailure('a@b.c');
        expect(redis.expire).toHaveBeenCalledTimes(1);
        expect(redis.expire).toHaveBeenCalledWith(expect.stringMatching(/^auth:fail:[0-9a-f]{64}$/), 900);
        expect([...store.keys()][0]).not.toContain('a@b.c');
    });

    it('clears the counter on reset', async () => {
        await service.recordFailure('x');
        await service.recordFailure('x');
        await service.recordFailure('x');
        await service.reset('x');
        await expect(service.assertNotLocked('x')).resolves.toBeUndefined();
    });

    it('uses defaults when config is missing', async () => {
        service = new LoginAttemptService(redis as unknown as Redis, config({}));
        for (let i = 0; i < 9; i++) await service.recordFailure('d');
        await expect(service.assertNotLocked('d')).resolves.toBeUndefined();
        await service.recordFailure('d');
        await expect(service.assertNotLocked('d')).rejects.toMatchObject({ status: 429 });
    });

    it('fails closed when Redis is unavailable', async () => {
        redis.get.mockRejectedValue(new Error('down'));
        await expect(service.assertNotLocked('x')).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
});
