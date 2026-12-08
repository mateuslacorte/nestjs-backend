import { CorrelationContext } from '@common/correlation/correlation-context';
import {
  BadRequestException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { ArgumentsHost } from '@nestjs/common';
import { AppRequest, AppReply } from '@common/http/app-http';
import { WikiRenderService } from '../../wiki/wiki-render.service';
import { GraylogExceptionFilter } from './graylog-exception.filter';
import { GraylogService } from './graylog.service';

type MockResponse = {
  status: jest.Mock;
  send: jest.Mock;
};

function createHost(
  requestOverrides: Partial<AppRequest> = {},
  responseOverrides: Partial<MockResponse> = {},
): {
  host: ArgumentsHost;
  request: AppRequest;
  response: MockResponse;
} {
  const send = jest.fn();
  const status = jest.fn().mockReturnValue({ send });
  const response = {
    status,
    send,
    ...responseOverrides,
  };

  const request = {
    url: '/api/users',
    originalUrl: '/api/users',
    method: 'GET',
    body: { q: 1 },
    query: { page: '1' },
    params: { id: '42' },
    headers: {
      'user-agent': 'jest',
      host: 'localhost',
      authorization: 'Bearer secret',
      cookie: 'session=abc',
      'x-custom': 'drop-me',
    },
    ...requestOverrides,
  } as unknown as AppRequest;

  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response as unknown as AppReply,
    }),
  } as unknown as ArgumentsHost;

  return { host, request, response };
}

describe('GraylogExceptionFilter', () => {
  let filter: GraylogExceptionFilter;
  let graylogService: { error: jest.Mock };
  let wikiRender: {
    shouldRenderWikiNotFound: jest.Mock;
    shouldRenderWikiServerError: jest.Mock;
    renderNotFound: jest.Mock;
    renderServerError: jest.Mock;
  };

  beforeEach(() => {
    graylogService = { error: jest.fn() };
    wikiRender = {
      shouldRenderWikiNotFound: jest.fn().mockReturnValue(false),
      shouldRenderWikiServerError: jest.fn().mockReturnValue(false),
      renderNotFound: jest.fn().mockResolvedValue(undefined),
      renderServerError: jest.fn().mockResolvedValue(undefined),
    };
    filter = new GraylogExceptionFilter(
      graylogService as unknown as GraylogService,
      wikiRender as unknown as WikiRenderService,
    );
  });

  describe('status and message resolution', () => {
    it('uses HttpException status and message', async () => {
      const { host, response } = createHost();
      await filter.catch(new BadRequestException('bad input'), host);

      expect(response.status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
      expect(response.send).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: HttpStatus.BAD_REQUEST,
          path: '/api/users',
          message: 'bad input',
        }),
      );
      expect(typeof (response.send.mock.calls[0][0] as { timestamp: string }).timestamp).toBe(
        'string',
      );
    });

    it('answers a generic 500 for plain Errors and keeps the detail in the log', async () => {
      const { host, response } = createHost();
      const error = new Error('duplicate key value violates unique constraint "users_email"');
      await filter.catch(error, host);

      expect(response.status).toHaveBeenCalledWith(
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
      expect(response.send).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 500,
          message: 'Internal server error',
        }),
      );
      expect(graylogService.error).toHaveBeenCalledWith(error, expect.anything());
    });

    it('returns the correlation id so support can find the log entry', async () => {
      const { host, response } = createHost();
      await CorrelationContext.run('corr-123', () => filter.catch(new Error('boom'), host));

      expect(response.send).toHaveBeenCalledWith(
        expect.objectContaining({ correlationId: 'corr-123' }),
      );
    });

    it('drops the query string from the response path and the log', async () => {
      const { host, response } = createHost({ url: '/api/v1/auth/verify?token=abc&email=jane@example.com' });
      await filter.catch(new NotFoundException(), host);

      expect(response.send).toHaveBeenCalledWith(
        expect.objectContaining({ path: '/api/v1/auth/verify' }),
      );
      expect(graylogService.error).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ path: '/api/v1/auth/verify' }),
      );
    });

    it('redacts secrets and masks emails in the logged body and query', async () => {
      const { host } = createHost({
        body: { email: 'jane.doe@example.com', password: 'hunter2hunter2' },
        query: { token: 'abc', note: 'from jane@example.com' },
        headers: { referer: 'https://app.example/reset?token=abc' },
      });
      await filter.catch(new Error('x'), host);

      expect(graylogService.error).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          body: { email: 'j***@example.com', password: '[REDACTED]' },
          query: { token: '[REDACTED]', note: 'from j***@example.com' },
          headers: expect.objectContaining({ referer: 'https://app.example/reset' }),
        }),
      );
    });

    it('defaults non-Error exceptions to Internal server error', async () => {
      const { host, response } = createHost();
      await filter.catch('string-failure', host);

      expect(response.send).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Internal server error',
        }),
      );
    });
  });

  describe('graylog logging', () => {
    it('always logs via graylogService.error with request context and safe headers', async () => {
      const { host } = createHost();
      const err = new NotFoundException('missing');
      await filter.catch(err, host);

      expect(graylogService.error).toHaveBeenCalledWith(err, {
        path: '/api/users',
        method: 'GET',
        body: { q: 1 },
        query: { page: '1' },
        params: { id: '42' },
        status: HttpStatus.NOT_FOUND,
        headers: {
          'user-agent': 'jest',
          host: 'localhost',
          authorization: '[PRESENT]',
        },
      });
    });

    it('passes string message to error when exception is not an Error', async () => {
      const { host } = createHost();
      await filter.catch(42, host);

      expect(graylogService.error).toHaveBeenCalledWith(
        '42',
        expect.objectContaining({ status: 500 }),
      );
    });

    it('omits non-whitelisted headers and marks authorization as present', async () => {
      const { host } = createHost({
        headers: {
          authorization: 'Bearer x',
          cookie: 'secret',
          'content-type': 'application/json',
          'x-request-id': 'req-1',
          'x-custom': 'nope',
        },
      } as Partial<AppRequest>);

      await filter.catch(new Error('x'), host);

      const [, ctx] = graylogService.error.mock.calls[0] as [
        unknown,
        { headers: Record<string, string> },
      ];
      expect(ctx.headers).toEqual({
        'content-type': 'application/json',
        'x-request-id': 'req-1',
        authorization: '[PRESENT]',
      });
      expect(ctx.headers.cookie).toBeUndefined();
      expect(ctx.headers['x-custom']).toBeUndefined();
    });

    it('omits authorization key when header is absent', async () => {
      const { host } = createHost({
        headers: {
          host: 'localhost',
          'user-agent': 'jest',
        },
      } as Partial<AppRequest>);

      await filter.catch(new Error('x'), host);

      const [, ctx] = graylogService.error.mock.calls[0] as [
        unknown,
        { headers: Record<string, string> },
      ];
      expect(ctx.headers).toEqual({
        host: 'localhost',
        'user-agent': 'jest',
      });
      expect(ctx.headers.authorization).toBeUndefined();
    });
  });

  describe('wiki vs JSON responses', () => {
    it('renders wiki not-found and skips JSON when wiki says so', async () => {
      wikiRender.shouldRenderWikiNotFound.mockReturnValue(true);
      const { host, request, response } = createHost({
        originalUrl: '/docs/missing',
      } as Partial<AppRequest>);

      await filter.catch(new NotFoundException(), host);

      expect(wikiRender.renderNotFound).toHaveBeenCalledWith(
        request,
        response,
      );
      expect(response.status).not.toHaveBeenCalled();
      expect(response.send).not.toHaveBeenCalled();
      expect(wikiRender.renderServerError).not.toHaveBeenCalled();
    });

    it('renders wiki server-error and skips JSON when wiki says so', async () => {
      wikiRender.shouldRenderWikiServerError.mockReturnValue(true);
      const { host, request, response } = createHost({
        originalUrl: '/docs',
      } as Partial<AppRequest>);

      await filter.catch(new Error('crash'), host);

      expect(wikiRender.renderServerError).toHaveBeenCalledWith(
        request,
        response,
      );
      expect(response.status).not.toHaveBeenCalled();
      expect(response.send).not.toHaveBeenCalled();
    });

    it('falls back to JSON when wiki flags are false', async () => {
      const { host, response } = createHost();
      await filter.catch(new NotFoundException('gone'), host);

      expect(wikiRender.renderNotFound).not.toHaveBeenCalled();
      expect(wikiRender.renderServerError).not.toHaveBeenCalled();
      expect(response.status).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
      expect(response.send).toHaveBeenCalled();
    });

    it('uses request.url when originalUrl is missing for wiki path checks', async () => {
      wikiRender.shouldRenderWikiNotFound.mockReturnValue(true);
      const { host, request } = createHost({
        url: '/wiki-page',
        originalUrl: undefined,
      } as Partial<AppRequest>);

      await filter.catch(new NotFoundException(), host);

      expect(wikiRender.shouldRenderWikiNotFound).toHaveBeenCalledWith(
        request,
        '/wiki-page',
      );
    });
  });
});
