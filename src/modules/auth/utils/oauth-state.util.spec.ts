import { UnauthorizedException } from '@nestjs/common';
import {
    issueOAuthState,
    oauthStateCookieName,
    OAUTH_STATE_MAX_AGE_SECONDS,
    verifyOAuthState,
} from './oauth-state.util';

function reply() {
    return { setCookie: jest.fn(), clearCookie: jest.fn() };
}

function decode(state: string): { r: string; n: string } {
    return JSON.parse(Buffer.from(state, 'base64url').toString('utf8'));
}

describe('oauth-state.util', () => {
    const originalCookieSecure = process.env.COOKIE_SECURE;

    afterEach(() => {
        if (originalCookieSecure === undefined) delete process.env.COOKIE_SECURE;
        else process.env.COOKIE_SECURE = originalCookieSecure;
    });

    describe('issueOAuthState', () => {
        it('puts redirect and nonce in state and the nonce in a Lax HttpOnly cookie', () => {
            const r = reply();
            const state = issueOAuthState(r, 'google', 'https://app.example/cb', { environment: 'development' });

            const parsed = decode(state);
            expect(parsed.r).toBe('https://app.example/cb');
            expect(parsed.n).toMatch(/^[A-Za-z0-9_-]{22}$/);
            expect(r.setCookie).toHaveBeenCalledWith(oauthStateCookieName('google'), parsed.n, {
                path: '/',
                httpOnly: true,
                secure: false,
                sameSite: 'lax',
                maxAge: OAUTH_STATE_MAX_AGE_SECONDS,
            });
        });

        it('uses a fresh nonce every time', () => {
            const r = reply();
            const a = decode(issueOAuthState(r, 'github', 'x')).n;
            const b = decode(issueOAuthState(r, 'github', 'x')).n;
            expect(a).not.toBe(b);
        });

        it('marks the cookie Secure outside development/test unless COOKIE_SECURE=false', () => {
            const r = reply();
            delete process.env.COOKIE_SECURE;
            issueOAuthState(r, 'google', 'x', { environment: 'staging' });
            expect(r.setCookie.mock.calls[0][2]).toEqual(expect.objectContaining({ secure: true }));

            process.env.COOKIE_SECURE = 'false';
            issueOAuthState(r, 'google', 'x', { environment: 'production' });
            expect(r.setCookie.mock.calls[1][2]).toEqual(expect.objectContaining({ secure: false }));
        });

        it('falls back to NODE_ENV when no environment is given', () => {
            const r = reply();
            issueOAuthState(r, 'google', 'x');
            expect(r.setCookie.mock.calls[0][2]).toEqual(expect.objectContaining({ secure: false }));
        });

        it('treats a missing NODE_ENV as development', () => {
            const original = process.env.NODE_ENV;
            delete process.env.NODE_ENV;
            try {
                const r = reply();
                issueOAuthState(r, 'google', 'x');
                expect(r.setCookie.mock.calls[0][2]).toEqual(expect.objectContaining({ secure: false }));
            } finally {
                process.env.NODE_ENV = original;
            }
        });

        it('uses SameSite=None; Secure for cross-site POST callbacks (Apple)', () => {
            const r = reply();
            issueOAuthState(r, 'apple', 'x', { environment: 'development', crossSitePost: true });
            expect(r.setCookie.mock.calls[0][2]).toEqual(
                expect.objectContaining({ sameSite: 'none', secure: true }),
            );
        });
    });

    describe('verifyOAuthState', () => {
        function issued(provider = 'google') {
            const r = reply();
            const state = issueOAuthState(r, provider, 'https://app.example/cb');
            const nonce = r.setCookie.mock.calls[0][1] as string;
            return { state, nonce };
        }

        it('accepts a matching nonce and clears the cookie (single use)', () => {
            const { state, nonce } = issued();
            const r = reply();

            expect(() =>
                verifyOAuthState({ cookies: { oauth_state_google: nonce } }, r, 'google', state),
            ).not.toThrow();
            expect(r.clearCookie).toHaveBeenCalledWith('oauth_state_google', expect.objectContaining({ path: '/' }));
        });

        it('rejects when the cookie is missing (callback started elsewhere)', () => {
            const { state } = issued();
            const r = reply();

            expect(() => verifyOAuthState({}, r, 'google', state)).toThrow(UnauthorizedException);
            expect(r.clearCookie).not.toHaveBeenCalled();
        });

        it('rejects a mismatched nonce and still clears the cookie', () => {
            const { state } = issued();
            const other = issued().nonce;
            const r = reply();

            expect(() =>
                verifyOAuthState({ cookies: { oauth_state_google: other } }, r, 'google', state),
            ).toThrow(new UnauthorizedException('Invalid OAuth state'));
            expect(r.clearCookie).toHaveBeenCalled();
        });

        it('rejects a nonce of a different length', () => {
            const { state } = issued();
            expect(() =>
                verifyOAuthState({ cookies: { oauth_state_google: 'short' } }, reply(), 'google', state),
            ).toThrow(UnauthorizedException);
        });

        it('rejects missing, malformed or nonce-less state', () => {
            const cookies = { oauth_state_google: 'abc' };
            const legacy = Buffer.from(JSON.stringify({ r: 'https://app.example/cb' })).toString('base64url');

            for (const state of [undefined, '', 123, 'not json!!', legacy]) {
                expect(() => verifyOAuthState({ cookies }, reply(), 'google', state)).toThrow(UnauthorizedException);
            }
        });

        it('does not accept a cookie issued for another provider', () => {
            const { state, nonce } = issued('github');
            expect(() =>
                verifyOAuthState({ cookies: { oauth_state_github: nonce } }, reply(), 'google', state),
            ).toThrow(UnauthorizedException);
        });
    });
});
