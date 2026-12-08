import securityConfig, { parseTrustProxy } from './security.config';
import { PRIVATE_RANGES } from '@common/security/utils/ip-ranges';

describe('security.config', () => {
    const originalEnv = process.env;

    beforeEach(() => {
        process.env = { ...originalEnv };
        for (const k of [
            'SECURITY_BLOCK_THRESHOLD',
            'SECURITY_BLOCK_WINDOW_MINUTES',
            'SECURITY_BLOCK_TTL_MINUTES',
            'SECURITY_IP_ALLOWLIST',
            'TRUST_CLOUDFLARE',
            'AUTH_LOCKOUT_THRESHOLD',
            'AUTH_LOCKOUT_MINUTES',
        ]) {
            delete process.env[k];
        }
    });

    afterAll(() => {
        process.env = originalEnv;
    });

    it('returns safe defaults', () => {
        expect(securityConfig()).toEqual({
            blockThreshold: 20,
            blockWindowMinutes: 10,
            blockTtlMinutes: 60,
            ipAllowlist: PRIVATE_RANGES,
            trustCloudflare: false,
            authLockoutThreshold: 10,
            authLockoutMinutes: 15,
        });
    });

    it('applies overrides and ignores invalid numbers', () => {
        process.env.SECURITY_BLOCK_THRESHOLD = '5';
        process.env.SECURITY_BLOCK_WINDOW_MINUTES = 'abc';
        process.env.SECURITY_BLOCK_TTL_MINUTES = '-3';
        process.env.SECURITY_IP_ALLOWLIST = ' 10.0.0.0/8 , ';
        process.env.TRUST_CLOUDFLARE = '1';
        process.env.AUTH_LOCKOUT_THRESHOLD = '3';
        expect(securityConfig()).toEqual({
            blockThreshold: 5,
            blockWindowMinutes: 10,
            blockTtlMinutes: 60,
            ipAllowlist: ['10.0.0.0/8'],
            trustCloudflare: true,
            authLockoutThreshold: 3,
            authLockoutMinutes: 15,
        });
    });

    it('parses TRUSTED_PROXIES', () => {
        expect(parseTrustProxy(undefined)).toBe(false);
        expect(parseTrustProxy(' false ')).toBe(false);
        expect(parseTrustProxy('0')).toBe(false);
        expect(parseTrustProxy('true')).toBe(true);
        const twoHops = parseTrustProxy('2') as (a: string, h: number) => boolean;
        expect(twoHops('10.0.0.1', 0)).toBe(true);
        expect(twoHops('10.0.0.1', 1)).toBe(true);
        expect(twoHops('10.0.0.1', 2)).toBe(false);
        expect(parseTrustProxy('10.0.0.1, 172.16.0.0/12')).toEqual(['10.0.0.1', '172.16.0.0/12']);
    });
});
