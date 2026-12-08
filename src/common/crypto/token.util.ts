import { createHash, randomBytes } from 'crypto';

/** 256-bit random token, hex encoded, for emails and one-time links. */
export function generateToken(): string {
    return randomBytes(32).toString('hex');
}

/** What we store and look up: a leaked database row must not contain usable tokens. */
export function hashToken(token: string): string {
    return createHash('sha256').update(token, 'utf8').digest('hex');
}
