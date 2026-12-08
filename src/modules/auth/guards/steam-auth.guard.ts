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
export class SteamAuthGuard extends AuthGuard('steam') {
    constructor(private readonly configService: ConfigService) {
        super();
    }

    canActivate(context: ExecutionContext) {
        this.assertEnabled();
        const http = context.switchToHttp();
        const req = http.getRequest<AppRequest>();
        if (requestPath(req).includes('/steam/callback') ||
            typeof req.query?.['openid.mode'] === 'string') {
            // Reject callbacks that did not start in this browser (login CSRF).
            verifyOAuthState(req, http.getResponse(), 'steam', req.query.state, this.stateCookieOptions());
        }
        return super.canActivate(context);
    }

    private stateCookieOptions(): OAuthStateCookieOptions {
        return {
            environment: this.configService.get<string>('app.environment'),
        };
    }

    getAuthenticateOptions(context: ExecutionContext) {
        const req = context.switchToHttp().getRequest<AppRequest>();
        const isCallback =
            requestPath(req).includes('/steam/callback') ||
            typeof req.query?.['openid.mode'] === 'string';
        if (isCallback) {
            return {};
        }

        const redirect = this.resolveRedirect(req);
        return {
            state: issueOAuthState(
                context.switchToHttp().getResponse(),
                'steam',
                redirect,
                this.stateCookieOptions(),
            ),
        };
    }

    private assertEnabled(): void {
        const enabled = this.configService.get<boolean>('steamOpenId.enabled');
        if (!enabled) {
            throw new ServiceUnavailableException('Steam authentication is disabled');
        }
    }

    private resolveRedirect(req: AppRequest): string {
        const allowlist =
            this.configService.get<string[]>('steamOpenId.redirectAllowlist') || [];
        const fromQuery =
            typeof req.query.redirect === 'string' ? req.query.redirect.trim() : '';

        if (fromQuery) {
            if (!this.isAllowedRedirect(fromQuery, allowlist)) {
                throw new BadRequestException(
                    'Redirect URL is not in STEAM_REDIRECT_ALLOWLIST',
                );
            }
            return fromQuery;
        }

        if (allowlist.length > 0) {
            return allowlist[0];
        }

        throw new BadRequestException(
            'Missing redirect query parameter and STEAM_REDIRECT_ALLOWLIST is empty',
        );
    }

    private isAllowedRedirect(redirect: string, allowlist: string[]): boolean {
        return isAllowedOAuthRedirect(redirect, allowlist);
    }
}
