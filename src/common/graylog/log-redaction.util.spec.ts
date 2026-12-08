import { maskEmails, redactValue, stripQuery } from './log-redaction.util';

describe('log-redaction.util', () => {
  describe('maskEmails', () => {
    it('keeps only the first character of the local part', () => {
      expect(maskEmails('jane.doe+x@mail.example.com')).toBe('j***@mail.example.com');
    });

    it('masks every address inside a longer string', () => {
      expect(maskEmails('from a@x.io to bob@y.org')).toBe('from a***@x.io to b***@y.org');
    });

    it('leaves strings without emails alone', () => {
      expect(maskEmails('no address @ here')).toBe('no address @ here');
    });
  });

  describe('stripQuery', () => {
    it('drops query string and fragment', () => {
      expect(stripQuery('/a/b?token=1#frag')).toBe('/a/b');
      expect(stripQuery('/a#x')).toBe('/a');
      expect(stripQuery('/plain')).toBe('/plain');
    });

    it('returns an empty string for a missing url', () => {
      expect(stripQuery(undefined)).toBe('');
    });
  });

  describe('redactValue', () => {
    it('redacts sensitive keys at any depth and masks emails', () => {
      expect(
        redactValue({
          email: 'jane@example.com',
          password: 'x',
          nested: [{ refreshToken: 'r', note: 'ok' }],
          signature: '0xabc',
          count: 3,
          when: new Date(0),
        }),
      ).toEqual({
        email: 'j***@example.com',
        password: '[REDACTED]',
        nested: [{ refreshToken: '[REDACTED]', note: 'ok' }],
        signature: '[REDACTED]',
        count: 3,
        when: new Date(0),
      });
    });

    it('passes null and undefined through', () => {
      expect(redactValue(null)).toBeNull();
      expect(redactValue(undefined)).toBeUndefined();
    });

    it('stops at the maximum depth', () => {
      let deep: Record<string, unknown> = { leaf: 'x' };
      for (let i = 0; i < 10; i++) deep = { child: deep };
      const out = JSON.stringify(redactValue(deep));
      expect(out).toContain('[Max Depth]');
    });
  });
});
