import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';

export function extractCurrentUserId(context: ExecutionContext): string | undefined {
    const req =
        context.getType<string>() === 'graphql'
            ? GqlExecutionContext.create(context).getContext<{ req?: { user?: { id?: string } } }>().req
            : context.switchToHttp().getRequest<{ user?: { id?: string } }>();
    return req?.user?.id;
}

/** Id of the authenticated user (from JwtAuthGuard) for REST and GraphQL handlers. */
export const CurrentUserId = createParamDecorator((_data: unknown, context: ExecutionContext) =>
    extractCurrentUserId(context),
);
