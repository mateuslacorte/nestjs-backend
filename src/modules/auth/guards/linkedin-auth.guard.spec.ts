import {
  BadRequestException,
  ExecutionContext,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppRequest } from '@common/http/app-http';
import { LinkedinAuthGuard } from './linkedin-auth.guard';

function createConfigService(
  values: Record<string, unknown> = {},
): ConfigService {
  return {
    get: jest.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

function createHttpContext(
  req: Partial<AppRequest>,
  res: { setCookie: jest.Mock; clearCookie: jest.Mock } = { setCookie: jest.fn(), clearCookie: jest.fn() },
): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => req as AppRequest,
      getResponse: () => res,
    }),
    getHandler: jest.fn(),
    getClass: jest.fn(),
    getType: jest.fn(() => 'http'),
    switchToWs: jest.fn(),
  } as unknown as ExecutionContext;
}

describe('LinkedinAuthGuard', () => {
  let guard: LinkedinAuthGuard;
  let configService: ConfigService;
  let superCanActivate: jest.SpyInstance;

  beforeEach(() => {
    configService = createConfigService({
      'linkedinOAuth.enabled': true,
      'linkedinOAuth.redirectAllowlist': [
        'https://app.example.com',
        'https://app.example.com/dashboard',
        'https://app.example.com/dashboard/settings',
      ],
    });
    guard = new LinkedinAuthGuard(configService);
    superCanActivate = jest
      .spyOn(Object.getPrototypeOf(LinkedinAuthGuard.prototype), 'canActivate')
      .mockReturnValue(true);
  });

  afterEach(() => {
    superCanActivate.mockRestore();
  });

  describe('canActivate', () => {
    it('throws ServiceUnavailableException when LinkedIn OAuth is disabled', () => {
      configService = createConfigService({ 'linkedinOAuth.enabled': false });
      guard = new LinkedinAuthGuard(configService);

      expect(() =>
        guard.canActivate(createHttpContext({ path: '/auth/linkedin' })),
      ).toThrow(ServiceUnavailableException);
      expect(() =>
        guard.canActivate(createHttpContext({ path: '/auth/linkedin' })),
      ).toThrow('LinkedIn authentication is disabled');
      expect(superCanActivate).not.toHaveBeenCalled();
    });

    it('delegates to super.canActivate when LinkedIn OAuth is enabled', () => {
      const context = createHttpContext({ path: '/auth/linkedin' });

      const result = guard.canActivate(context);

      expect(result).toBe(true);
      expect(superCanActivate).toHaveBeenCalledWith(context);
    });

    it('rejects a callback without the state cookie (login CSRF)', () => {
      const context = createHttpContext({
        path: '/api/v1/auth/linkedin/callback',
        
        query: { state: 'forged' },
        cookies: {},
      } as Partial<AppRequest>);

      expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
      expect(superCanActivate).not.toHaveBeenCalled();
    });

    it('accepts a callback whose state matches the cookie set at login start', () => {
      const res = { setCookie: jest.fn(), clearCookie: jest.fn() };
      const start = createHttpContext({ path: '/api/v1/auth/linkedin', query: {} }, res);
      const { state } = guard.getAuthenticateOptions(start) as { state: string };
      const [cookieName, nonce] = res.setCookie.mock.calls[0];

      const callback = createHttpContext({
        path: '/api/v1/auth/linkedin/callback',
        
        query: { state: state },
        cookies: { [cookieName]: nonce },
      } as Partial<AppRequest>);

      expect(guard.canActivate(callback)).toBe(true);
      expect(superCanActivate).toHaveBeenCalledWith(callback);
    });
  });

  describe('getAuthenticateOptions', () => {
    it('returns empty options for callback path', () => {
      const context = createHttpContext({
        path: '/api/v1/auth/linkedin/callback',
        query: { redirect: 'https://evil.com' },
      });

      expect(guard.getAuthenticateOptions(context)).toEqual({});
    });

    it('encodes allowlisted redirect from query in state', () => {
      const redirect = 'https://app.example.com/dashboard/settings';
      const context = createHttpContext({
        path: '/api/v1/auth/linkedin',
        query: { redirect },
      });

      const options = guard.getAuthenticateOptions(context);
      const state = JSON.parse(
        Buffer.from(options.state as string, 'base64url').toString('utf8'),
      );

      expect(state).toEqual({ r: redirect, n: expect.any(String) });
    });

    it('allows redirect that exactly matches an allowlist entry', () => {
      const redirect = 'https://app.example.com';
      const context = createHttpContext({
        path: '/api/v1/auth/linkedin',
        query: { redirect },
      });

      const options = guard.getAuthenticateOptions(context);
      const state = JSON.parse(
        Buffer.from(options.state as string, 'base64url').toString('utf8'),
      );

      expect(state.r).toBe(redirect);
    });

    it('rejects redirect that only matches an allowlist prefix', () => {
      const redirect = 'https://app.example.com/settings/profile';
      const context = createHttpContext({
        path: '/api/v1/auth/linkedin',
        query: { redirect },
      });

      expect(() => guard.getAuthenticateOptions(context)).toThrow(
        BadRequestException,
      );
    });

    it('throws BadRequestException when redirect is not in allowlist', () => {
      const context = createHttpContext({
        path: '/api/v1/auth/linkedin',
        query: { redirect: 'https://evil.com/callback' },
      });

      expect(() => guard.getAuthenticateOptions(context)).toThrow(
        BadRequestException,
      );
      expect(() => guard.getAuthenticateOptions(context)).toThrow(
        'Redirect URL is not in LINKEDIN_REDIRECT_ALLOWLIST',
      );
    });

    it('defaults to first allowlist entry when redirect query is missing', () => {
      const context = createHttpContext({
        path: '/api/v1/auth/linkedin',
        query: {},
      });

      const options = guard.getAuthenticateOptions(context);
      const state = JSON.parse(
        Buffer.from(options.state as string, 'base64url').toString('utf8'),
      );

      expect(state.r).toBe('https://app.example.com');
    });

    it('throws BadRequestException when allowlist is empty and redirect is missing', () => {
      configService = createConfigService({
        'linkedinOAuth.enabled': true,
        'linkedinOAuth.redirectAllowlist': [],
      });
      guard = new LinkedinAuthGuard(configService);

      const context = createHttpContext({
        path: '/api/v1/auth/linkedin',
        query: {},
      });

      expect(() => guard.getAuthenticateOptions(context)).toThrow(
        BadRequestException,
      );
      expect(() => guard.getAuthenticateOptions(context)).toThrow(
        'Missing redirect query parameter and LINKEDIN_REDIRECT_ALLOWLIST is empty',
      );
    });

    it('trims whitespace from redirect query parameter', () => {
      const context = createHttpContext({
        path: '/api/v1/auth/linkedin',
        query: { redirect: '  https://app.example.com  ' },
      });

      const options = guard.getAuthenticateOptions(context);
      const state = JSON.parse(
        Buffer.from(options.state as string, 'base64url').toString('utf8'),
      );

      expect(state.r).toBe('https://app.example.com');
    });

    it('ignores non-string redirect query values', () => {
      const context = createHttpContext({
        path: '/api/v1/auth/linkedin',
        query: { redirect: ['https://app.example.com'] as unknown as string },
      });

      const options = guard.getAuthenticateOptions(context);
      const state = JSON.parse(
        Buffer.from(options.state as string, 'base64url').toString('utf8'),
      );

      expect(state.r).toBe('https://app.example.com');
    });
  });
});
