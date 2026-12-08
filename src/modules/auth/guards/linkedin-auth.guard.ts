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
export class LinkedinAuthGuard extends AuthGuard('linkedin') {
    constructor(private readonly configService: ConfigService) {
        super();
    }

    canActivate(context: ExecutionContext) {
        this.assertEnabled();
        const http = context.switchToHttp();
        const req = http.getRequest<AppRequest>();
        if (requestPath(req).includes('/linkedin/callback')) {
            // Reject callbacks that did not start in this browser (login CSRF).
            verifyOAuthState(req, http.getResponse(), 'linkedin', req.query.state, this.stateCookieOptions());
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
        const isCallback = requestPath(req).includes('/linkedin/callback');
        if (isCallback) {
            return {};
        }

        const redirect = this.resolveRedirect(req);
        return {
            state: issueOAuthState(
                context.switchToHttp().getResponse(),
                'linkedin',
                redirect,
                this.stateCookieOptions(),
            ),
        };
    }

    private assertEnabled(): void {
        const enabled = this.configService.get<boolean>('linkedinOAuth.enabled');
        if (!enabled) {
            throw new ServiceUnavailableException(
                'LinkedIn authentication is disabled',
            );
        }
    }

    private resolveRedirect(req: AppRequest): string {
        const allowlist =
            this.configService.get<string[]>('linkedinOAuth.redirectAllowlist') ||
            [];
        const fromQuery =
            typeof req.query.redirect === 'string' ? req.query.redirect.trim() : '';

        if (fromQuery) {
            if (!this.isAllowedRedirect(fromQuery, allowlist)) {
                throw new BadRequestException(
                    'Redirect URL is not in LINKEDIN_REDIRECT_ALLOWLIST',
                );
            }
            return fromQuery;
        }

        if (allowlist.length > 0) {
            return allowlist[0];
        }

        throw new BadRequestException(
            'Missing redirect query parameter and LINKEDIN_REDIRECT_ALLOWLIST is empty',
        );
    }

    private isAllowedRedirect(redirect: string, allowlist: string[]): boolean {
        return isAllowedOAuthRedirect(redirect, allowlist);
    }
}
