import { BlockList, isIP } from 'net';

/** Published at https://www.cloudflare.com/ips/ */
export const CLOUDFLARE_RANGES = [
    '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22',
    '141.101.64.0/18', '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20',
    '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
    '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
    '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32',
    '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
];

/** Loopback, link-local and private networks (RFC 1918 / RFC 4193). */
export const PRIVATE_RANGES = [
    '127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16',
    '::1/128', 'fc00::/7', 'fe80::/10',
];

/** Strips the IPv4-mapped IPv6 prefix so ::ffff:10.0.0.1 matches 10.0.0.0/8. */
export function normalizeIp(ip: string): string {
    const trimmed = ip.trim();
    return trimmed.toLowerCase().startsWith('::ffff:') && isIP(trimmed.slice(7)) === 4
        ? trimmed.slice(7)
        : trimmed;
}

export function buildBlockList(entries: string[]): BlockList {
    const list = new BlockList();
    for (const entry of entries.map((e) => e.trim()).filter(Boolean)) {
        const [address, prefix] = entry.split('/');
        const family = isIP(address);
        if (!family) continue;
        const type = family === 4 ? 'ipv4' : 'ipv6';
        if (prefix === undefined) {
            list.addAddress(address, type);
        } else {
            list.addSubnet(address, Number(prefix), type);
        }
    }
    return list;
}

export function ipInList(list: BlockList, ip: string | undefined): boolean {
    if (!ip) return false;
    const normalized = normalizeIp(ip);
    const family = isIP(normalized);
    if (!family) return false;
    return list.check(normalized, family === 4 ? 'ipv4' : 'ipv6');
}

const cloudflareList = buildBlockList(CLOUDFLARE_RANGES);

export function isCloudflareIp(ip: string | undefined): boolean {
    return ipInList(cloudflareList, ip);
}
