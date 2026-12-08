import { applyDecorators } from '@nestjs/common';
import {
    MaxLength,
    MinLength,
    registerDecorator,
    ValidationOptions,
    ValidatorConstraint,
    ValidatorConstraintInterface,
} from 'class-validator';
import { COMMON_PASSWORDS } from '@common/crypto/common-passwords';
import { StrongPassword } from './strongpassword.decorator';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

const COMMON = new Set(COMMON_PASSWORDS);

@ValidatorConstraint({ async: false })
export class NotCommonPasswordConstraint implements ValidatorConstraintInterface {
    validate(password: unknown): boolean {
        return typeof password !== 'string' || !COMMON.has(password.toLowerCase());
    }

    defaultMessage(): string {
        return 'This password is too common. Choose a less predictable one.';
    }
}

/** Rejects passwords from a list of the most common ones (case-insensitive). */
export function NotCommonPassword(validationOptions?: ValidationOptions) {
    return function (object: object, propertyName: string) {
        registerDecorator({
            target: object.constructor,
            propertyName,
            options: validationOptions,
            constraints: [],
            validator: NotCommonPasswordConstraint,
        });
    };
}

/**
 * The one password rule for every place a password is set: 8 to 128 characters,
 * upper/lower case, a number and a symbol, and not a common password.
 */
export function PasswordPolicy(): PropertyDecorator {
    return applyDecorators(
        MinLength(PASSWORD_MIN_LENGTH, {
            message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters long`,
        }),
        MaxLength(PASSWORD_MAX_LENGTH, {
            message: `Password must be at most ${PASSWORD_MAX_LENGTH} characters long`,
        }),
        StrongPassword({ message: 'Invalid password format' }) as PropertyDecorator,
        NotCommonPassword() as PropertyDecorator,
    );
}
