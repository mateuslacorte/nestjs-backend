import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import Redis from 'ioredis';
import { Role } from '@modules/auth/enums/role.enum';

export type OperationState = 'pending' | 'completed' | 'failed';

export interface OperationStatus {
  operationId: string;
  status: OperationState;
  startedAt: number;
  updatedAt: number;
  result?: unknown;
  error?: string;
}

/** Stored entry: the public status plus who started the operation. */
interface StoredOperationStatus extends OperationStatus {
  ownerId?: string | null;
}

export interface OperationCaller {
  id?: string;
  roles?: Role[];
}

/** Redis TTL for completed/failed entries — 24 h */
const TTL_SECONDS = 86_400;
/** Pending entries live for 1 h; a successful event handler will update before then */
const PENDING_TTL = 3_600;

function key(operationId: string): string {
  return `op:status:${operationId}`;
}

@Injectable()
export class OperationStatusService {

  constructor(@Inject('REDIS_CLIENT') private readonly redis: Redis) {}

  /**
   * @param ownerId user that started the operation. Only that user (or a
   * SUPER user) can read the status later. Without an owner only SUPER can.
   */
  async pending(operationId: string, ownerId?: string): Promise<void> {
    const entry: StoredOperationStatus = {
      operationId,
      ownerId: ownerId ?? null,
      status: 'pending',
      startedAt: Date.now(),
      updatedAt: Date.now(),
    };
    await this.redis.setex(key(operationId), PENDING_TTL, JSON.stringify(entry));
  }

  async complete(operationId: string, result?: unknown): Promise<void> {
    const existing = await this.getOrNull(operationId);
    const entry: StoredOperationStatus = {
      operationId,
      ownerId: existing?.ownerId ?? null,
      status: 'completed',
      startedAt: existing?.startedAt ?? Date.now(),
      updatedAt: Date.now(),
      result,
    };
    await this.redis.setex(key(operationId), TTL_SECONDS, JSON.stringify(entry));
    console.debug(`Operation ${operationId} completed`);
  }

  async fail(operationId: string, error: string): Promise<void> {
    const existing = await this.getOrNull(operationId);
    const entry: StoredOperationStatus = {
      operationId,
      ownerId: existing?.ownerId ?? null,
      status: 'failed',
      startedAt: existing?.startedAt ?? Date.now(),
      updatedAt: Date.now(),
      error,
    };
    await this.redis.setex(key(operationId), TTL_SECONDS, JSON.stringify(entry));
    console.warn(`Operation ${operationId} failed: ${error}`);
  }

  /**
   * Status for the caller. Answers 404 (not 403) when the caller is neither the
   * owner nor SUPER, so other users cannot even learn that the id exists.
   */
  async get(operationId: string, caller: OperationCaller): Promise<OperationStatus> {
    const stored = await this.getOrNull(operationId);
    const isSuper = caller.roles?.includes(Role.SUPER) === true;
    const isOwner = Boolean(caller.id) && stored?.ownerId === caller.id;
    if (!stored || (!isSuper && !isOwner)) {
      throw new NotFoundException(`Operation ${operationId} not found`);
    }
    const { ownerId: _ownerId, ...status } = stored;
    return status;
  }

  private async getOrNull(operationId: string): Promise<StoredOperationStatus | null> {
    try {
      const raw = await this.redis.get(key(operationId));
      return raw ? (JSON.parse(raw) as StoredOperationStatus) : null;
    } catch {
      return null;
    }
  }
}
