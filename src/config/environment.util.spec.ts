import { currentEnvironment, isDevLikeEnvironment } from './environment.util';

describe('environment.util', () => {
    const original = { NODE_ENV: process.env.NODE_ENV, APP_ENV: process.env.APP_ENV };

    afterEach(() => {
        process.env.NODE_ENV = original.NODE_ENV;
        process.env.APP_ENV = original.APP_ENV;
    });

    it('treats only development and test as dev-like', () => {
        expect(isDevLikeEnvironment('development')).toBe(true);
        expect(isDevLikeEnvironment('TEST')).toBe(true);
        expect(isDevLikeEnvironment('production')).toBe(false);
        expect(isDevLikeEnvironment('staging')).toBe(false);
        expect(isDevLikeEnvironment('preview')).toBe(false);
    });

    it('reads NODE_ENV, then APP_ENV, then defaults to development', () => {
        process.env.NODE_ENV = ' Staging ';
        expect(currentEnvironment()).toBe('staging');

        delete process.env.NODE_ENV;
        process.env.APP_ENV = 'production';
        expect(currentEnvironment()).toBe('production');

        delete process.env.APP_ENV;
        expect(currentEnvironment()).toBe('development');
        expect(isDevLikeEnvironment()).toBe(true);
    });
});
