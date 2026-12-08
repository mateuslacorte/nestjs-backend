import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AppRequest } from '@common/http/app-http';
import { getClientIp } from '../utils/client-ip.util';

/** Rate limits by the same trusted client IP the security module uses, not a spoofable header. */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
    protected async getTracker(req: Record<string, unknown>): Promise<string> {
        return getClientIp(req as unknown as AppRequest);
    }
}
