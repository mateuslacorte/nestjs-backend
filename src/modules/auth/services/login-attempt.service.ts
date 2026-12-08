import {
    HttpException,
    HttpStatus,
    Inject,
    Injectable,
    ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { hashToken } from '@common/crypto/token.util';

/**
 * Per-account failure counter. Keyed by the identifier the client typed (email,
 * AD username, user id), so a locked identifier says nothing about whether the
 * account exists. Complements the per-IP rate limit, which attackers can spread out.
 */
@Injectable()
export class LoginAttemptService {
    private readonly threshold: number;
    private readonly ttlSeconds: number;

    /* istanbul ignore next -- Nest DI constructor parameter emit */
    constructor(
        @Inject('REDIS_CLIENT') private readonly redis: Redis,
        configService: ConfigService,
    ) {
        this.threshold = configService.get<number>('security.authLockoutThreshold') ?? 10;
        this.ttlSeconds = (configService.get<number>('security.authLockoutMinutes') ?? 15) * 60;
    }

    private key(identifier: string): string {
        return `auth:fail:${hashToken(identifier.trim().toLowerCase())}`;
    }

    /** Throws 429 while the identifier is locked out. */
    async assertNotLocked(identifier: string): Promise<void> {
        const raw = await this.run(() => this.redis.get(this.key(identifier)));
        if (Number(raw ?? 0) >= this.threshold) {
            throw new HttpException(
                'Too many failed attempts. Try again later.',
                HttpStatus.TOO_MANY_REQUESTS,
            );
        }
    }

    async recordFailure(identifier: string): Promise<void> {
        const key = this.key(identifier);
        const count = await this.run(() => this.redis.incr(key));
        if (count === 1) {
            await this.run(() => this.redis.expire(key, this.ttlSeconds));
        }
    }

    async reset(identifier: string): Promise<void> {
        await this.run(() => this.redis.del(this.key(identifier)));
    }

    private async run<T>(op: () => Promise<T>): Promise<T> {
        try {
            return await op();
        } catch (err) {
            console.error('Login attempt store unavailable', err);
            throw new ServiceUnavailableException('Authentication temporarily unavailable');
        }
    }
}
