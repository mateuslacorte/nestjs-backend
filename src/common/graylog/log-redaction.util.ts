/**
 * Helpers that keep secrets and personal data out of request logs
 * (ASVS 16.2.5 / 14.2.1): tokens in query strings, passwords in bodies and
 * email addresses anywhere in logged values.
 */

export const SENSITIVE_KEY =
    /pass(word)?|secret|token|authorization|refresh|cookie|client_secret|private.?key|code$|signature|nonce/i;

const EMAIL = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
const MAX_DEPTH = 6;

/** `jane.doe@example.com` → `j***@example.com`. Works inside longer strings. */
export function maskEmails(value: string): string {
    return value.replace(EMAIL, '$1***@$2');
}

/** Path without query string or fragment, so tokens in URLs never reach the logs. */
export function stripQuery(url: string | undefined): string {
    if (!url) {
        return '';
    }
    return url.split(/[?#]/)[0];
}

/** Deep copy with sensitive keys replaced by `[REDACTED]` and emails masked. */
export function redactValue(value: unknown, depth = 0): unknown {
    if (value == null) {
        return value;
    }
    if (typeof value === 'string') {
        return maskEmails(value);
    }
    if (depth > MAX_DEPTH) {
        return '[Max Depth]';
    }
    if (Array.isArray(value)) {
        return value.map((item) => redactValue(item, depth + 1));
    }
    if (typeof value === 'object' && !(value instanceof Date)) {
        const out: Record<string, unknown> = {};
        for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
            out[key] = SENSITIVE_KEY.test(key) ? '[REDACTED]' : redactValue(nested, depth + 1);
        }
        return out;
    }
    return value;
}
