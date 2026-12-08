import {
    PRIVATE_RANGES,
    buildBlockList,
    ipInList,
    isCloudflareIp,
    normalizeIp,
} from './ip-ranges';

describe('ip-ranges', () => {
    it('recognizes Cloudflare IPv4 and IPv6 addresses', () => {
        expect(isCloudflareIp('173.245.48.10')).toBe(true);
        expect(isCloudflareIp('2606:4700::1')).toBe(true);
        expect(isCloudflareIp('8.8.8.8')).toBe(false);
        expect(isCloudflareIp(undefined)).toBe(false);
        expect(isCloudflareIp('not-an-ip')).toBe(false);
    });

    it('normalizes IPv4-mapped IPv6 addresses', () => {
        expect(normalizeIp('::ffff:10.1.2.3')).toBe('10.1.2.3');
        expect(normalizeIp(' 2001:db8::1 ')).toBe('2001:db8::1');
    });

    it('matches private ranges, single addresses and ignores invalid entries', () => {
        const list = buildBlockList([...PRIVATE_RANGES, '203.0.113.7', 'garbage', '']);
        expect(ipInList(list, '192.168.65.1')).toBe(true);
        expect(ipInList(list, '::ffff:172.17.0.1')).toBe(true);
        expect(ipInList(list, '::1')).toBe(true);
        expect(ipInList(list, '203.0.113.7')).toBe(true);
        expect(ipInList(list, '203.0.113.8')).toBe(false);
        expect(ipInList(list, '')).toBe(false);
    });
});
