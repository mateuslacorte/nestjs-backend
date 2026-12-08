import { ThrottlerGuard } from '@nestjs/throttler';
import { AppThrottlerGuard } from './app-throttler.guard';

describe('AppThrottlerGuard', () => {
    it('tracks by the resolved client IP and ignores X-Forwarded-For', async () => {
        const guard = Object.create(AppThrottlerGuard.prototype) as AppThrottlerGuard;
        const tracker = await (guard as unknown as {
            getTracker(req: Record<string, unknown>): Promise<string>;
        }).getTracker({
            ip: '198.51.100.7',
            headers: { 'x-forwarded-for': '1.2.3.4' },
            socket: { remoteAddress: '198.51.100.7' },
        });

        expect(guard).toBeInstanceOf(ThrottlerGuard);
        expect(tracker).toBe('198.51.100.7');
    });
});
