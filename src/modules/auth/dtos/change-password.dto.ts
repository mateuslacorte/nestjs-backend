import { IsString, IsNotEmpty, MaxLength } from 'class-validator';
import { PasswordPolicy } from '../decorators/password-policy.decorator';
import { ApiProperty } from '@nestjs/swagger';

export class ChangePasswordDto {
    @ApiProperty({
        example: 'CurrentP@ssw0rd',
        description: "User's current password"
    })
    @IsString()
    @IsNotEmpty({ message: 'Current password is required' })
    @MaxLength(128)
    currentPassword!: string;

    @ApiProperty({
        example: 'NewStr0ng!P@ssword',
        description: 'New password (minimum 8 characters, with uppercase, lowercase, number, and special character)'
    })
    @IsString()
    @PasswordPolicy()
    newPassword!: string;

    @ApiProperty({
        example: 'NewStr0ng!P@ssword',
        description: 'New password confirmation'
    })
    @IsString()
    @IsNotEmpty({ message: 'Password confirmation is required' })
    confirmNewPassword!: string;
}

