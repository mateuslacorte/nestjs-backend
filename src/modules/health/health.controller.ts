import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
    HealthCheck,
    HealthCheckService,
} from '@nestjs/terminus';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Public } from '@modules/auth/decorators/public.decorator';
import { NoLog } from '@common/graylog/decorators/no-log.decorator';
import { RedisHealthIndicator } from './indicators/redis.health';
import { PostgresPoolHealthIndicator } from './indicators/postgres.health';
import { MongoPoolHealthIndicator } from './indicators/mongo.health';
import { isDevLikeEnvironment } from '@config/environment.util';

@ApiTags('Health')
@Controller('health')
export class HealthController {
    constructor(
        private readonly health: HealthCheckService,
        private readonly postgres: PostgresPoolHealthIndicator,
        private readonly mongo: MongoPoolHealthIndicator,
        private readonly redis: RedisHealthIndicator,
        private readonly config: ConfigService,
    ) {}

    /** Dependency names, pool settings and error text are only shown in dev or with HEALTH_DETAILED. */
    private detailed(): boolean {
        const flag = process.env.HEALTH_DETAILED;
        return (
            flag === 'true' ||
            flag === '1' ||
            isDevLikeEnvironment(this.config.get<string>('app.environment') || 'development')
        );
    }

    @Public()
    @NoLog()
    @Get('live')
    liveness() {
        return { status: 'ok' };
    }

    @Public()
    @NoLog()
    @Get('ready')
    @HealthCheck()
    async readiness() {
        const run = () =>
            this.health.check([
                () => this.redis.isHealthy('redis'),
                () => this.postgres.isHealthy('postgres'),
                () => this.mongo.isHealthy('mongo'),
            ]);
        if (this.detailed()) {
            return run();
        }
        try {
            const result = await run();
            return { status: result.status };
        } catch {
            throw new ServiceUnavailableException({ status: 'error' });
        }
    }

    @Public()
    @NoLog()
    @Get()
    @HealthCheck()
    @ApiOperation({ summary: 'Application health check', description: 'Checks Redis, PostgreSQL and MongoDB. Outside development/test returns only { status } (503 with { status: "error" } on failure) unless HEALTH_DETAILED=true.' })
    @ApiResponse({ status: 200, description: 'All checks passed — status: ok' })
    @ApiResponse({ status: 503, description: 'One or more checks failed' })
    check() {
        return this.readiness();
    }
}
