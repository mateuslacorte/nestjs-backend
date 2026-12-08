import { ConfigService } from '@nestjs/config';
import { jwtSecret, jwtSignOptions, jwtVerifyOptions } from './jwt-options';

const config = (values: Record<string, string>) =>
  ({ get: jest.fn((k: string) => values[k]) }) as unknown as ConfigService;

describe('jwt-options', () => {
  const cfg = config({
    'jwt.issuer': 'iss',
    'jwt.accessAudience': 'aud-a',
    'jwt.refreshAudience': 'aud-r',
    'jwt.secret': 's',
    'jwt.refreshSecret': 'r',
  });

  it('pins HS256 and uses a different audience per token kind', () => {
    expect(jwtSignOptions(cfg, 'access')).toEqual({ algorithm: 'HS256', issuer: 'iss', audience: 'aud-a' });
    expect(jwtVerifyOptions(cfg, 'refresh')).toEqual({ algorithms: ['HS256'], issuer: 'iss', audience: 'aud-r' });
  });

  it('omits issuer and audience when they are not configured', () => {
    expect(jwtSignOptions(config({}), 'access')).toEqual({ algorithm: 'HS256' });
  });

  it('returns the secret per kind and throws when missing', () => {
    expect(jwtSecret(cfg, 'access')).toBe('s');
    expect(jwtSecret(cfg, 'refresh')).toBe('r');
    expect(() => jwtSecret(config({}), 'access')).toThrow('JWT access secret is not configured');
  });
});
