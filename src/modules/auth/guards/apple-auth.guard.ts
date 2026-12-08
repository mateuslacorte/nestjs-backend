import {
    ExecutionContext,
    Injectable,
    ServiceUnavailableException,
    BadRequestException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { AppRequest, requestPath } from '@common/http/app-http';
import { isAllowedOAuthRedirect } from '../utils/oauth-redirect-allowlist.util';
import {
    issueOAuthState,
    OAuthStateCookieOptions,
    verifyOAuthState,
} from '../utils/oauth-state.util';

@Injectable()
export class AppleAuthGuard extends AuthGuard('apple') {
    constructor(private readonly configService: ConfigService) {
        super();
    }

    canActivate(context: ExecutionContext) {
        this.assertEnabled();
        const http = context.switchToHttp();
        const req = http.getRequest<AppRequest>();
        if (requestPath(req).includes('/apple/callback')) {
            // Reject callbacks that did not start in this browser (login CSRF).
            verifyOAuthState(req, http.getResponse(), 'apple', (req.body as { state?: unknown } | undefined)?.state, this.stateCookieOptions());
        }
        return super.canActivate(context);
    }

    private stateCookieOptions(): OAuthStateCookieOptions {
        return {
            environment: this.configService.get<string>('app.environment'),
            crossSitePost: true,
        };
    }

    getAuthenticateOptions(context: ExecutionContext) {
        const req = context.switchToHttp().getRequest<AppRequest>();
        const isCallback = requestPath(req).includes('/apple/callback');
        if (isCallback) {
            return {};
        }

        const redirect = this.resolveRedirect(req);
        return {
            state: issueOAuthState(
                context.switchToHttp().getResponse(),
                'apple',
                redirect,
                this.stateCookieOptions(),
            ),
        };
    }

    private assertEnabled(): void {
        const enabled = this.configService.get<boolean>('appleOAuth.enabled');
        if (!enabled) {
            throw new ServiceUnavailableException('Apple authentication is disabled');
        }
    }

    private resolveRedirect(req: AppRequest): string {
        const allowlist =
            this.configService.get<string[]>('appleOAuth.redirectAllowlist') || [];
        const fromQuery =
            typeof req.query.redirect === 'string' ? req.query.redirect.trim() : '';

        if (fromQuery) {
            if (!this.isAllowedRedirect(fromQuery, allowlist)) {
                throw new BadRequestException(
                    'Redirect URL is not in APPLE_REDIRECT_ALLOWLIST',
                );
            }
            return fromQuery;
        }

        if (allowlist.length > 0) {
            return allowlist[0];
        }

        throw new BadRequestException(
            'Missing redirect query parameter and APPLE_REDIRECT_ALLOWLIST is empty',
        );
    }

    private isAllowedRedirect(redirect: string, allowlist: string[]): boolean {
        return isAllowedOAuthRedirect(redirect, allowlist);
    }
}
