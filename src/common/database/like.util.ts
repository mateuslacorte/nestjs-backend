import { BadRequestException } from '@nestjs/common';

/** Escapes LIKE/ILIKE wildcards so user input matches literally. Use with `ESCAPE '\'`. */
export function escapeLike(value: string): string {
    return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Escapes RegExp metacharacters so user input matches literally. */
export function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const MAX_SEARCH_LENGTH = 100;

/** SQL clause naming backslash as the LIKE escape character (pairs with {@link escapeLike}). */
export const LIKE_ESCAPE_CLAUSE = "ESCAPE '\\'";

/**
 * Validates a free-text search term from a request: trims it, rejects
 * anything longer than {@link MAX_SEARCH_LENGTH} with 400, and turns empty
 * or non-string input (e.g. a repeated query param) into `undefined`.
 */
export function normalizeSearchQuery(q: unknown): string | undefined {
    if (typeof q !== 'string') {
        return undefined;
    }
    const trimmed = q.trim();
    if (trimmed.length > MAX_SEARCH_LENGTH) {
        throw new BadRequestException(`q must be at most ${MAX_SEARCH_LENGTH} characters`);
    }
    return trimmed || undefined;
}

/** `%term%` pattern for ILIKE with wildcards in the term escaped. */
export function containsPattern(term: string): string {
    return `%${escapeLike(term)}%`;
}
