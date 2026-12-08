const DEV_LIKE_ENVIRONMENTS = new Set(['development', 'test']);

/** Current environment name from NODE_ENV (or APP_ENV), lower-cased; defaults to development. */
export function currentEnvironment(): string {
    return (process.env.NODE_ENV || process.env.APP_ENV || 'development').trim().toLowerCase();
}

/**
 * True only for local development and tests. Every other environment (production,
 * staging, preview, …) must fail closed: no insecure fallback secrets or cookies.
 */
export function isDevLikeEnvironment(env: string = currentEnvironment()): boolean {
    return DEV_LIKE_ENVIRONMENTS.has(env.trim().toLowerCase());
}
