import { ApiProperty } from '@nestjs/swagger';
import { IsHexadecimal, IsNotEmpty, Length } from 'class-validator';

export class VerifyEmailDto {
    @ApiProperty({
        example: '3f2a…',
        description: 'Verification code received by email (64 hex characters)',
    })
    @IsNotEmpty()
    @IsHexadecimal()
    @Length(64, 64)
    token!: string;
}
