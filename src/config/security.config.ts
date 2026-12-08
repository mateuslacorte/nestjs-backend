import { registerAs } from '@nestjs/config';
import { PRIVATE_RANGES } from '@common/security/utils/ip-ranges';

function positiveInt(value: string | undefined, fallback: number): number {
    const parsed = parseInt(value ?? '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function list(value: string | undefined, fallback: string[]): string[] {
    if (value === undefined) return fallback;
    return value.split(',').map((s) => s.trim()).filter(Boolean);
}

export default registerAs('security', () => ({
    /** Unknown-route requests from one IP within the window before it is blocked. */
    blockThreshold: positiveInt(process.env.SECURITY_BLOCK_THRESHOLD, 20),
    blockWindowMinutes: positiveInt(process.env.SECURITY_BLOCK_WINDOW_MINUTES, 10),
    /** How long a block lasts before it expires on its own. */
    blockTtlMinutes: positiveInt(process.env.SECURITY_BLOCK_TTL_MINUTES, 60),
    /** IPs/CIDRs never blocked. Defaults to loopback and private networks (reverse proxies, NAT). */
    ipAllowlist: list(process.env.SECURITY_IP_ALLOWLIST, PRIVATE_RANGES),
    /** Read CF-Connecting-IP only when the TCP peer is a Cloudflare edge address. */
    trustCloudflare: process.env.TRUST_CLOUDFLARE === 'true' || process.env.TRUST_CLOUDFLARE === '1',
    /** Failed logins per account before a temporary lockout. */
    authLockoutThreshold: positiveInt(process.env.AUTH_LOCKOUT_THRESHOLD, 10),
    authLockoutMinutes: positiveInt(process.env.AUTH_LOCKOUT_MINUTES, 15),
}));

/**
 * Fastify `trustProxy` from TRUSTED_PROXIES: a hop count ("1"), "true", or a
 * comma-separated list of IPs/CIDRs. Unset means do not trust X-Forwarded-For.
 */
export function parseTrustProxy(
    value: string | undefined,
): boolean | string[] | ((address: string, hop: number) => boolean) {
    const raw = value?.trim();
    if (!raw || raw === 'false' || raw === '0') return false;
    if (raw === 'true') return true;
    if (/^\d+$/.test(raw)) {
        const hops = parseInt(raw, 10);
        // Same semantics as a numeric trustProxy: trust the closest N proxies.
        return (_address: string, hop: number) => hop < hops;
    }
    return raw.split(',').map((s) => s.trim()).filter(Boolean);
}
