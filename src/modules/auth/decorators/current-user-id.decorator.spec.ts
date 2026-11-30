import { ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { extractCurrentUserId } from './current-user-id.decorator';

function httpContext(user?: { id?: string }): ExecutionContext {
    return {
        getType: () => 'http',
        switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
}

describe('extractCurrentUserId', () => {
    afterEach(() => jest.restoreAllMocks());

    it('reads the user id from an HTTP request', () => {
        expect(extractCurrentUserId(httpContext({ id: 'u-1' }))).toBe('u-1');
    });

    it('returns undefined when the HTTP request has no user', () => {
        expect(extractCurrentUserId(httpContext())).toBeUndefined();
    });

    it('reads the user id from the GraphQL context request', () => {
        jest.spyOn(GqlExecutionContext, 'create').mockReturnValue({
            getContext: () => ({ req: { user: { id: 'u-2' } } }),
        } as unknown as GqlExecutionContext);
        const ctx = { getType: () => 'graphql' } as unknown as ExecutionContext;

        expect(extractCurrentUserId(ctx)).toBe('u-2');
    });

    it('returns undefined when the GraphQL context has no request', () => {
        jest.spyOn(GqlExecutionContext, 'create').mockReturnValue({
            getContext: () => ({}),
        } as unknown as GqlExecutionContext);
        const ctx = { getType: () => 'graphql' } as unknown as ExecutionContext;

        expect(extractCurrentUserId(ctx)).toBeUndefined();
    });
});
