import { UnauthorizedException } from '@nestjs/common';
import { randomBytes, timingSafeEqual } from 'crypto';
import { isDevLikeEnvironment } from '@config/environment.util';

/**
 * OAuth login CSRF protection (ASVS 10.1 / RFC 6749 §10.12).
 *
 * The `state` sent to the provider carries the client redirect (`r`) and a
 * random nonce (`n`). The same nonce goes into a short-lived HttpOnly cookie
 * scoped to the provider. On the callback the two must match, so a callback
 * URL crafted by an attacker (with the attacker's own authorization code)
 * cannot sign the victim in to the attacker's account.
 */

export const OAUTH_STATE_COOKIE_PREFIX = 'oauth_state_';
export const OAUTH_STATE_MAX_AGE_SECONDS = 10 * 60;

export interface OAuthStateCookieOptions {
    /**
     * The provider returns with a cross-site POST (Apple `form_post`), so the
     * cookie needs SameSite=None, which browsers only accept with Secure.
     */
    crossSitePost?: boolean;
    /** Environment name used to decide the Secure flag (defaults to NODE_ENV). */
    environment?: string;
}

interface CookieReply {
    setCookie(name: string, value: string, options: Record<string, unknown>): unknown;
    clearCookie(name: string, options?: Record<string, unknown>): unknown;
}

interface CookieRequest {
    cookies?: Record<string, string | undefined>;
}

export function oauthStateCookieName(provider: string): string {
    return `${OAUTH_STATE_COOKIE_PREFIX}${provider}`;
}

function cookieOptions(options: OAuthStateCookieOptions): Record<string, unknown> {
    const environment = options.environment ?? process.env.NODE_ENV ?? 'development';
    const secure =
        options.crossSitePost === true ||
        (!isDevLikeEnvironment(environment) && process.env.COOKIE_SECURE !== 'false');
    return {
        path: '/',
        httpOnly: true,
        secure,
        sameSite: options.crossSitePost ? 'none' : 'lax',
    };
}

/** Create the nonce cookie and return the base64url `state` for the provider. */
export function issueOAuthState(
    reply: CookieReply,
    provider: string,
    redirect: string,
    options: OAuthStateCookieOptions = {},
): string {
    const nonce = randomBytes(16).toString('base64url');
    reply.setCookie(oauthStateCookieName(provider), nonce, {
        ...cookieOptions(options),
        maxAge: OAUTH_STATE_MAX_AGE_SECONDS,
    });
    return Buffer.from(JSON.stringify({ r: redirect, n: nonce }), 'utf8').toString('base64url');
}

function nonceFromState(state: unknown): string | undefined {
    if (typeof state !== 'string' || !state) {
        return undefined;
    }
    try {
        const parsed = JSON.parse(Buffer.from(state, 'base64url').toString('utf8')) as { n?: unknown };
        return typeof parsed?.n === 'string' ? parsed.n : undefined;
    } catch {
        return undefined;
    }
}

/**
 * Check the callback's `state` against the nonce cookie and clear the cookie
 * (single use). Throws 401 when the cookie is missing or does not match.
 */
export function verifyOAuthState(
    req: CookieRequest,
    reply: CookieReply,
    provider: string,
    state: unknown,
    options: OAuthStateCookieOptions = {},
): void {
    const name = oauthStateCookieName(provider);
    const expected = req.cookies?.[name];
    const received = nonceFromState(state);

    if (expected) {
        reply.clearCookie(name, cookieOptions(options));
    }

    if (!expected || !received) {
        throw new UnauthorizedException('Invalid OAuth state');
    }
    const a = Buffer.from(expected);
    const b = Buffer.from(received);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
        throw new UnauthorizedException('Invalid OAuth state');
    }
}
