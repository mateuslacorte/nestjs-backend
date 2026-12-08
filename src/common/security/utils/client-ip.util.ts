import { isIP } from 'net';
import { AppRequest } from '@common/http/app-http';
import { isCloudflareIp, normalizeIp } from './ip-ranges';

function headerValue(
    value: string | string[] | undefined,
): string | undefined {
    if (value == null) {
        return undefined;
    }
    const raw = Array.isArray(value) ? value[0] : value;
    const trimmed = raw?.trim();
    return trimmed || undefined;
}

function parsePort(raw: string | undefined): number | null {
    if (!raw) {
        return null;
    }
    const parsed = parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 65535) {
        return parsed;
    }
    return null;
}

function trustCloudflare(): boolean {
    return process.env.TRUST_CLOUDFLARE === 'true' || process.env.TRUST_CLOUDFLARE === '1';
}

/**
 * Resolves the visitor IP without trusting client-supplied headers.
 * `CF-Connecting-IP` / `True-Client-IP` are honoured only with TRUST_CLOUDFLARE
 * and when the TCP peer is a Cloudflare edge address. Otherwise `req.ip`, which
 * Fastify derives from X-Forwarded-For only for proxies listed in TRUSTED_PROXIES.
 */
export function getClientIp(req: AppRequest): string {
    const peer = req.socket?.remoteAddress;

    if (trustCloudflare() && isCloudflareIp(peer)) {
        const fromCloudflare =
            headerValue(req.headers['cf-connecting-ip']) ??
            headerValue(req.headers['true-client-ip']);
        if (fromCloudflare && isIP(normalizeIp(fromCloudflare))) {
            return fromCloudflare;
        }
    }

    return req.ip || peer || 'unknown';
}

/**
 * Resolves the client origin port when available.
 * Prefers `X-Forwarded-Port` (Cloudflare / reverse-proxy).
 * When `CF-Device-Accept-CH` is present (Client Hints enabled at CF),
 * also checks common Client Hint / forwarded port headers.
 * Falls back to `socket.remotePort`.
 */
export function getClientPort(req: AppRequest): number | null {
    const forwardedPort = req.headers['x-forwarded-port'];
    if (forwardedPort) {
        const raw = Array.isArray(forwardedPort)
            ? forwardedPort[0]
            : forwardedPort.split(',')[0]?.trim();
        const fromForwarded = parsePort(raw);
        if (fromForwarded != null) {
            return fromForwarded;
        }
    }

    // Cloudflare Client Hints signal — origins may also receive a port hint
    // via Transform Rules / custom headers when Accept-CH is configured.
    const cfDeviceAcceptCh = headerValue(req.headers['cf-device-accept-ch']);
    if (cfDeviceAcceptCh) {
        const hintPort = headerValue(
            req.headers['cf-client-port'] ??
                req.headers['x-client-port'] ??
                req.headers['client-port'],
        );
        const fromHint = parsePort(hintPort);
        if (fromHint != null) {
            return fromHint;
        }
    }

    const remotePort = req.socket?.remotePort;
    if (
        typeof remotePort === 'number' &&
        Number.isFinite(remotePort) &&
        remotePort > 0
    ) {
        return remotePort;
    }

    return null;
}
