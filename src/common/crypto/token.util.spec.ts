import { generateToken, hashToken } from './token.util';

describe('token.util', () => {
    it('generates 64-char hex tokens that differ each call', () => {
        const a = generateToken();
        const b = generateToken();
        expect(a).toMatch(/^[0-9a-f]{64}$/);
        expect(a).not.toBe(b);
    });

    it('hashes deterministically with sha256 and never returns the input', () => {
        expect(hashToken('abc')).toBe(
            'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
        );
        expect(hashToken('abc')).not.toBe('abc');
    });
});
