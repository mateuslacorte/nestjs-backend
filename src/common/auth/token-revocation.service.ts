import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import Redis from 'ioredis';
import { RedisPubSubService } from '@common/pubsub/redis-pubsub.service';
import { parseDurationToSeconds } from '@modules/auth/utils/jwt-expiration.util';

/** Every API instance listens here and disconnects the user's WebSockets. */
export const SESSION_REVOKED_CHANNEL = 'pubsub:events:session-revoked';

export type TokenKind = 'access' | 'refresh';

/** True when a token issued at `iat` (seconds) predates `changedAt`; JWT iat has 1-second resolution. */
export function issuedBefore(iat: number | undefined, changedAt?: Date | string | null): boolean {
  if (!changedAt) return false;
  const changedSeconds = Math.floor(new Date(changedAt).getTime() / 1000);
  if (!Number.isFinite(changedSeconds)) return false;
  return iat === undefined || iat < changedSeconds;
}

/**
 * Session revocation state in Redis. Reads fail closed: if Redis cannot answer,
 * the request is refused (503) instead of treating a revoked token as valid.
 */
@Injectable()
export class TokenRevocationService {
  /** Absolute session lifetime; revocation markers never need to outlive it. */
  readonly sessionMaxAgeSeconds: number;

  /* istanbul ignore next -- Nest DI constructor parameter emit */
  constructor(
    @Inject('REDIS_CLIENT') private readonly redis: Redis,
    private readonly pubSub: RedisPubSubService,
    configService: ConfigService,
  ) {
    this.sessionMaxAgeSeconds = parseDurationToSeconds(
      configService.get<string>('jwt.sessionMaxAge') ?? '30d',
    );
  }

  /** Ends every session of the user, on every instance (tokens and open sockets). */
  async revokeAllSessions(userId: string): Promise<void> {
    // +1 s: JWT iat has 1-second resolution, so tokens from this very second are included.
    await this.revokeUserSessionsBefore(userId, this.sessionMaxAgeSeconds, Date.now() + 1000);
    await this.publishSessionsRevoked(userId);
  }

  /** Tells every instance to drop the user's WebSocket connections. */
  async publishSessionsRevoked(userId: string): Promise<void> {
    try {
      await this.pubSub.publish(SESSION_REVOKED_CHANNEL, {
        event: 'session.revoked',
        operationId: randomUUID(),
        payload: { userId },
      });
    } catch (err) {
      console.error(`Failed to broadcast session revocation for ${userId}`, err);
    }
  }

  async revokeToken(kind: TokenKind, jti: string, ttlSeconds: number): Promise<void> {
    await this.write(() => this.redis.set(`auth:revoked:${kind}:${jti}`, '1', 'EX', this.ttl(ttlSeconds)));
  }

  async isTokenRevoked(kind: TokenKind, jti: string): Promise<boolean> {
    return (await this.read(`auth:revoked:${kind}:${jti}`)) !== null;
  }

  async revokeFamily(familyId: string, ttlSeconds: number): Promise<void> {
    await this.write(() => this.redis.set(`auth:revoked:family:${familyId}`, '1', 'EX', this.ttl(ttlSeconds)));
  }

  async isFamilyRevoked(familyId: string): Promise<boolean> {
    return (await this.read(`auth:revoked:family:${familyId}`)) !== null;
  }

  /** Every token of this user issued before `at` (ms) stops working. */
  async revokeUserSessionsBefore(userId: string, ttlSeconds: number, at: number = Date.now()): Promise<void> {
    await this.write(() => this.redis.set(`auth:user:revoked-before:${userId}`, String(at), 'EX', this.ttl(ttlSeconds)));
  }

  /** True when a token issued at `issuedAtSeconds` predates the user's last revocation. */
  async isRevokedForUser(userId: string, issuedAtSeconds: number | undefined): Promise<boolean> {
    const raw = await this.read(`auth:user:revoked-before:${userId}`);
    if (raw === null) return false;
    if (issuedAtSeconds === undefined) return true;
    return issuedAtSeconds < Math.floor(Number(raw) / 1000);
  }

  /**
   * One check for every place that accepts an access token (HTTP and WebSocket):
   * revoked jti, sessions revoked for the user, or issued before the last password change.
   */
  async isAccessTokenRevoked(
    payload: { id: string; jti?: string; iat?: number },
    passwordChangedAt?: Date | string | null,
  ): Promise<boolean> {
    if (issuedBefore(payload.iat, passwordChangedAt)) return true;
    if (payload.jti && (await this.isTokenRevoked('access', payload.jti))) return true;
    return this.isRevokedForUser(payload.id, payload.iat);
  }

  private ttl(seconds: number): number {
    return Math.max(1, Math.ceil(seconds));
  }

  private async read(key: string): Promise<string | null> {
    try {
      return await this.redis.get(key);
    } catch (err) {
      console.error(`Session store read failed for ${key}`, err);
      throw new ServiceUnavailableException('Session store unavailable');
    }
  }

  private async write(op: () => Promise<unknown>): Promise<void> {
    try {
      await op();
    } catch (err) {
      console.error('Session store write failed', err);
      throw new ServiceUnavailableException('Session store unavailable');
    }
  }
}
