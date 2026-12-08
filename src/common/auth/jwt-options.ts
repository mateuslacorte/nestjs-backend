import { ConfigService } from '@nestjs/config';
import type { Algorithm } from 'jsonwebtoken';
import type { TokenKind } from './token-revocation.service';

export const JWT_ALGORITHM: Algorithm = 'HS256';

function audience(config: ConfigService, kind: TokenKind): string | undefined {
  return config.get<string>(kind === 'access' ? 'jwt.accessAudience' : 'jwt.refreshAudience');
}

/** Signing options: pinned algorithm, issuer and a per-kind audience. */
export function jwtSignOptions(config: ConfigService, kind: TokenKind) {
  const issuer = config.get<string>('jwt.issuer');
  const aud = audience(config, kind);
  // jsonwebtoken rejects explicitly undefined issuer/audience when signing
  return {
    algorithm: JWT_ALGORITHM,
    ...(issuer ? { issuer } : {}),
    ...(aud ? { audience: aud } : {}),
  };
}

/** Verification options matching jwtSignOptions; an access token is never accepted as refresh. */
export function jwtVerifyOptions(config: ConfigService, kind: TokenKind) {
  return {
    algorithms: [JWT_ALGORITHM],
    issuer: config.get<string>('jwt.issuer'),
    audience: audience(config, kind),
  };
}

/** Secret for the token kind; throws instead of falling back to a known value. */
export function jwtSecret(config: ConfigService, kind: TokenKind): string {
  const secret = config.get<string>(kind === 'access' ? 'jwt.secret' : 'jwt.refreshSecret');
  if (!secret) {
    throw new Error(`JWT ${kind} secret is not configured`);
  }
  return secret;
}
