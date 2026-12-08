import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BlockList } from 'net';
import { v4 as uuidv4 } from 'uuid';
import { IBlockedIp } from './interfaces/blocked-ip.interface';
import { BlockedIpPostgresRepository } from './repositories/postgres.repository';
import { buildBlockList, ipInList } from './utils/ip-ranges';

const MAX_PATHS_STORED = 20;
const MINUTE_MS = 60_000;

@Injectable()
export class SecurityService {
    private readonly threshold: number;
    private readonly windowMs: number;
    private readonly blockTtlMs: number;
    private readonly allowlist: BlockList;

    constructor(
        private readonly postgresRepo: BlockedIpPostgresRepository,
        configService: ConfigService,
    ) {
        this.threshold = Math.max(1, configService.get<number>('security.blockThreshold') ?? 20);
        this.windowMs = (configService.get<number>('security.blockWindowMinutes') ?? 10) * MINUTE_MS;
        this.blockTtlMs = (configService.get<number>('security.blockTtlMinutes') ?? 60) * MINUTE_MS;
        this.allowlist = buildBlockList(configService.get<string[]>('security.ipAllowlist') ?? []);
    }

    private isAllowlisted(ip: string): boolean {
        return ipInList(this.allowlist, ip);
    }

    private blockExpired(record: IBlockedIp, now: number): boolean {
        const since = record.blockedAt ?? record.lastAttemptAt;
        return !since || now - new Date(since).getTime() >= this.blockTtlMs;
    }

    /**
     * Registers an invalid-route attempt for an IP. The IP is blocked when it reaches
     * the threshold within the window; allowlisted IPs are never recorded or blocked.
     */
    async registerInvalidRouteAttempt(
        ip: string,
        path: string,
        userAgent?: string,
    ): Promise<{ blocked: boolean; attempts: number }> {
        if (this.isAllowlisted(ip)) {
            return { blocked: false, attempts: 0 };
        }

        const now = Date.now();
        const existing = await this.postgresRepo.findByIp(ip);

        if (existing) {
            const lastAttempt = existing.lastAttemptAt ? new Date(existing.lastAttemptAt).getTime() : 0;
            const stale = existing.blocked
                ? this.blockExpired(existing, now)
                : now - lastAttempt >= this.windowMs;
            if (stale) {
                existing.attempts = 0;
                existing.blocked = false;
                existing.blockedAt = null;
            }

            existing.attempts += 1;
            existing.lastAttemptAt = new Date(now);
            existing.userAgent = userAgent;
            existing.paths = [...existing.paths, path].slice(-MAX_PATHS_STORED);

            if (existing.attempts >= this.threshold && !existing.blocked) {
                existing.blocked = true;
                existing.blockedAt = new Date(now);
                console.warn(
                    `[SECURITY] IP ${ip} blocked after ${existing.attempts} attempts`,
                );
            }

            await this.postgresRepo.save(existing);
            return { blocked: existing.blocked, attempts: existing.attempts };
        }

        const blocked = this.threshold <= 1;
        const newRecord: Partial<IBlockedIp> = {
            id: uuidv4(),
            ip,
            attempts: 1,
            blocked,
            blockedAt: blocked ? new Date(now) : null,
            lastAttemptAt: new Date(now),
            paths: [path],
            userAgent,
        };

        await this.postgresRepo.create(newRecord);
        return { blocked, attempts: 1 };
    }

    /**
     * Checks whether an IP is currently blocked. Expired blocks are lifted on read.
     */
    async isIpBlocked(ip: string): Promise<boolean> {
        if (this.isAllowlisted(ip)) {
            return false;
        }
        const record = await this.postgresRepo.findBlockedByIp(ip);
        if (!record) {
            return false;
        }
        if (this.blockExpired(record, Date.now())) {
            record.blocked = false;
            record.blockedAt = null;
            record.attempts = 0;
            await this.postgresRepo.save(record);
            return false;
        }
        return true;
    }

    /**
     * Lists all blocked IPs
     */
    async getBlockedIps(): Promise<IBlockedIp[]> {
        return this.postgresRepo.findBlocked();
    }

    /**
     * Lists all suspicious IPs (with attempts but not blocked)
     */
    async getSuspiciousIps(): Promise<IBlockedIp[]> {
        return this.postgresRepo.findSuspicious();
    }

    /**
     * Unblocks an IP
     */
    async unblockIp(ip: string): Promise<IBlockedIp> {
        const record = await this.postgresRepo.findByIp(ip);
        if (!record) {
            throw new NotFoundException(`IP ${ip} not found`);
        }

        record.blocked = false;
        record.blockedAt = null;
        record.attempts = 0;
        record.paths = [];

        return this.postgresRepo.save(record);
    }

    /**
     * Removes an IP from the list
     */
    async removeIp(ip: string): Promise<void> {
        const record = await this.postgresRepo.findByIp(ip);
        if (!record) {
            throw new NotFoundException(`IP ${ip} not found`);
        }

        await this.postgresRepo.deleteById(record.id);
    }

    /**
     * Resets attempts for an IP (without removing it)
     */
    async resetAttempts(ip: string): Promise<IBlockedIp> {
        const record = await this.postgresRepo.findByIp(ip);
        if (!record) {
            throw new NotFoundException(`IP ${ip} not found`);
        }

        record.attempts = 0;
        record.blocked = false;
        record.blockedAt = null;
        record.paths = [];

        return this.postgresRepo.save(record);
    }
}
