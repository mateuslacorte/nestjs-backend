import { registerAs } from '@nestjs/config';
import { currentEnvironment, isDevLikeEnvironment } from './environment.util';

function requireSecret(
    value: string | undefined,
    name: string,
    fallback: string,
): string {
    if (value?.trim()) {
        return value.trim();
    }
    if (!isDevLikeEnvironment()) {
        throw new Error(
            `${name} must be set outside development/test (NODE_ENV=${currentEnvironment()}; no insecure fallback)`,
        );
    }
    return fallback;
}

export default registerAs('jwt', () => {
    const secret = requireSecret(
        process.env.JWT_SECRET,
        'JWT_SECRET',
        'fallback-secret-key',
    );
    // Never silently reuse JWT_SECRET for refresh — require distinct secret in prod
    const refreshSecret = requireSecret(
        process.env.JWT_REFRESH_SECRET,
        'JWT_REFRESH_SECRET',
        'fallback-refresh-secret-key',
    );

    return {
        secret,
        expirationTime: process.env.JWT_EXPIRATION_TIME || '1h',
        refreshSecret,
        refreshExpirationTime: process.env.JWT_REFRESH_EXPIRATION_TIME || '7d',
        /** Max random seconds added to JWT TTL (0 … N) to spread expirations. */
        jitterSeconds: parseInt(process.env.JWT_JITTER_SECONDS || '60', 10),
        /** Absolute session lifetime: refresh is refused this long after the original login. */
        sessionMaxAge: process.env.JWT_SESSION_MAX_AGE || '30d',
        issuer: process.env.JWT_ISSUER || 'nestjs-backend',
        accessAudience: process.env.JWT_ACCESS_AUDIENCE || 'nestjs-backend:access',
        refreshAudience: process.env.JWT_REFRESH_AUDIENCE || 'nestjs-backend:refresh',
    };
});
