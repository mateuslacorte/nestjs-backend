import { IsString, IsNotEmpty, IsHexadecimal, Length } from 'class-validator';
import { PasswordPolicy } from '../decorators/password-policy.decorator';
import { ApiProperty } from '@nestjs/swagger';

export class ResetPasswordDto {
    @ApiProperty({
        example: '123abc456def...',
        description: 'Reset token received via email'
    })
    @IsNotEmpty()
    @IsHexadecimal()
    @Length(64, 64)
    token!: string;

    @ApiProperty({
        example: 'NewStr0ng!P@ssword',
        description: 'New password'
    })
    @IsString()
    @PasswordPolicy()
    password!: string;

    @ApiProperty({
        example: 'NewStr0ng!P@ssword',
        description: 'Confirm new password'
    })
    @IsString()
    @IsNotEmpty()
    confirmPassword!: string;
}