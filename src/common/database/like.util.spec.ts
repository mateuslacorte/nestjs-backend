import { escapeLike, escapeRegExp } from './like.util';

describe('like.util', () => {
    it('escapes LIKE wildcards and the escape character', () => {
        expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
        expect(escapeLike('plain')).toBe('plain');
    });

    it('escapes RegExp metacharacters so input matches literally', () => {
        const escaped = escapeRegExp('(a+)+$');
        expect(new RegExp(escaped).test('(a+)+$')).toBe(true);
        expect(new RegExp(escaped).test('aaaa')).toBe(false);
    });
});

describe('normalizeSearchQuery / containsPattern', () => {
    // Imported lazily to keep the original block above untouched.
    const { normalizeSearchQuery, containsPattern, MAX_SEARCH_LENGTH, LIKE_ESCAPE_CLAUSE } =
        jest.requireActual('./like.util') as typeof import('./like.util');

    it('trims and returns undefined for empty or non-string input', () => {
        expect(normalizeSearchQuery('  jane  ')).toBe('jane');
        expect(normalizeSearchQuery('   ')).toBeUndefined();
        expect(normalizeSearchQuery(undefined)).toBeUndefined();
        expect(normalizeSearchQuery(['a', 'b'])).toBeUndefined();
    });

    it('rejects terms longer than the limit with 400', () => {
        expect(normalizeSearchQuery('x'.repeat(MAX_SEARCH_LENGTH))).toHaveLength(MAX_SEARCH_LENGTH);
        expect(() => normalizeSearchQuery('x'.repeat(MAX_SEARCH_LENGTH + 1))).toThrow(
            `q must be at most ${MAX_SEARCH_LENGTH} characters`,
        );
    });

    it('builds a contains pattern with wildcards in the term escaped', () => {
        expect(containsPattern('a%b_c')).toBe('%a\\%b\\_c%');
        expect(LIKE_ESCAPE_CLAUSE).toBe("ESCAPE '\\'");
    });
});
