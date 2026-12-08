import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { NotCommonPasswordConstraint, PasswordPolicy } from './password-policy.decorator';

class Dto {
    @PasswordPolicy()
    password!: string;
}

async function errorsFor(password: unknown): Promise<string[]> {
    const errors = await validate(plainToInstance(Dto, { password }));
    return errors.flatMap((e) => Object.values(e.constraints ?? {}));
}

describe('PasswordPolicy', () => {
    it('accepts a long, mixed, uncommon password', async () => {
        await expect(errorsFor('Kx9!vTr2#pLm')).resolves.toEqual([]);
    });

    it('rejects passwords shorter than 8 characters', async () => {
        await expect(errorsFor('Aa1!xyz')).resolves.toContain('Password must be at least 8 characters long');
    });

    it('rejects passwords longer than 128 characters', async () => {
        await expect(errorsFor(`Aa1!${'x'.repeat(130)}`)).resolves.toContain(
            'Password must be at most 128 characters long',
        );
    });

    it('keeps the composition rule', async () => {
        await expect(errorsFor('alllowercaseletters')).resolves.toContain('Invalid password format');
    });

    it('rejects common passwords regardless of case', async () => {
        const constraint = new NotCommonPasswordConstraint();
        expect(constraint.validate('PassWord1')).toBe(false);
        expect(constraint.validate('Kx9!vTr2#pLm')).toBe(true);
        expect(constraint.validate(undefined)).toBe(true);
        expect(constraint.defaultMessage()).toContain('too common');
    });
});
