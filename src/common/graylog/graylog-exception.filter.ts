import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import {
    AppRequest,
    AppReply,
    requestOriginalUrl,
} from '@common/http/app-http';
import { GraylogService } from './graylog.service';
import { WikiRenderService } from '../../wiki/wiki-render.service';
import { CorrelationContext } from '@common/correlation/correlation-context';
import { redactValue, stripQuery } from './log-redaction.util';

@Catch()
export class GraylogExceptionFilter implements ExceptionFilter {
    /* istanbul ignore next -- Nest DI constructor parameter emit */
    constructor(
        private readonly graylogService: GraylogService,
        private readonly wikiRender: WikiRenderService,
    ) {}

    async catch(exception: unknown, host: ArgumentsHost): Promise<void> {
        const context = host.switchToHttp();
        const response = context.getResponse<AppReply>();
        const request = context.getRequest<AppRequest>();
        const status = exception instanceof HttpException
            ? exception.getStatus()
            : HttpStatus.INTERNAL_SERVER_ERROR;
        const correlationId = CorrelationContext.get();
        // Only HttpExceptions carry messages meant for clients. Anything else
        // (driver errors, stack details, SQL) stays in the log.
        const message = exception instanceof HttpException
            ? exception.message
            : 'Internal server error';
        const logMessage = exception instanceof Error ? exception : String(exception);
        const safePath = stripQuery(request.url);

        this.graylogService.error(logMessage, {
            path: safePath,
            method: request.method,
            body: redactValue(request.body),
            query: redactValue(request.query),
            params: redactValue(request.params),
            headers: this.extractSafeHeaders(request.headers),
            status,
            correlationId,
        });

        const path = requestOriginalUrl(request);

        // Wiki HTML errors only; API / health / GraphQL keep JSON responses.
        if (
            status === HttpStatus.NOT_FOUND &&
            this.wikiRender.shouldRenderWikiNotFound(request, path)
        ) {
            await this.wikiRender.renderNotFound(request, response);
            return;
        }

        if (
            status >= HttpStatus.INTERNAL_SERVER_ERROR &&
            this.wikiRender.shouldRenderWikiServerError(request, path)
        ) {
            await this.wikiRender.renderServerError(request, response);
            return;
        }

        response.status(status).send({
            statusCode: status,
            timestamp: new Date().toISOString(),
            path: safePath,
            message,
            ...(correlationId ? { correlationId } : {}),
        });
    }

    private extractSafeHeaders(headers: AppRequest['headers']): Record<string, string> {
        const safeHeaderNames = [
            'user-agent',
            'host',
            'content-type',
            'content-length',
            'accept',
            'accept-language',
            'accept-encoding',
            'origin',
            'referer',
            'x-forwarded-for',
            'x-real-ip',
            'x-request-id',
        ];
        const result: Record<string, string> = {};

        for (const name of safeHeaderNames) {
            if (headers[name]) {
                result[name] = name === 'referer'
                    ? stripQuery(String(headers[name]))
                    : String(headers[name]);
            }
        }

        if (headers.authorization) {
            result.authorization = '[PRESENT]';
        }

        return result;
    }
}
