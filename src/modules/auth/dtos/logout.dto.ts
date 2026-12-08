import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class LogoutDto {
    @ApiPropertyOptional({
        description: 'Refresh token of this session; its whole rotation family is revoked',
    })
    @IsOptional()
    @IsString()
    refreshToken?: string;

    @ApiPropertyOptional({
        description: 'End every session of this user, on all devices',
        default: false,
    })
    @IsOptional()
    @IsBoolean()
    allDevices?: boolean;
}
