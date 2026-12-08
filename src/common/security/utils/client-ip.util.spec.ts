import { AppRequest } from '@common/http/app-http';
import { getClientIp, getClientPort } from './client-ip.util';

describe('getClientIp', () => {
  const CF_EDGE = '173.245.48.10';
  const original = process.env.TRUST_CLOUDFLARE;

  afterEach(() => {
    process.env.TRUST_CLOUDFLARE = original;
  });

  it('ignores CF-Connecting-IP and True-Client-IP when Cloudflare is not trusted', () => {
    delete process.env.TRUST_CLOUDFLARE;
    expect(
      getClientIp({
        ip: '198.51.100.7',
        headers: { 'cf-connecting-ip': '203.0.113.10', 'true-client-ip': '203.0.113.11' },
        socket: { remoteAddress: CF_EDGE },
      } as unknown as AppRequest),
    ).toBe('198.51.100.7');
  });

  it('ignores Cloudflare headers from a peer outside Cloudflare even when trusted', () => {
    process.env.TRUST_CLOUDFLARE = 'true';
    expect(
      getClientIp({
        ip: '198.51.100.7',
        headers: { 'cf-connecting-ip': '203.0.113.10' },
        socket: { remoteAddress: '198.51.100.7' },
      } as unknown as AppRequest),
    ).toBe('198.51.100.7');
  });

  it('uses CF-Connecting-IP, then True-Client-IP, from a Cloudflare peer when trusted', () => {
    process.env.TRUST_CLOUDFLARE = '1';
    expect(
      getClientIp({
        ip: CF_EDGE,
        headers: { 'cf-connecting-ip': '203.0.113.10' },
        socket: { remoteAddress: CF_EDGE },
      } as unknown as AppRequest),
    ).toBe('203.0.113.10');
    expect(
      getClientIp({
        ip: CF_EDGE,
        headers: { 'true-client-ip': ['198.51.100.20'] },
        socket: { remoteAddress: CF_EDGE },
      } as unknown as AppRequest),
    ).toBe('198.51.100.20');
  });

  it('ignores a malformed Cloudflare header', () => {
    process.env.TRUST_CLOUDFLARE = 'true';
    expect(
      getClientIp({
        ip: CF_EDGE,
        headers: { 'cf-connecting-ip': 'not-an-ip' },
        socket: { remoteAddress: CF_EDGE },
      } as unknown as AppRequest),
    ).toBe(CF_EDGE);
  });

  it('never reads X-Forwarded-For or X-Real-IP directly', () => {
    expect(
      getClientIp({
        headers: { 'x-forwarded-for': '1.1.1.1', 'x-real-ip': '8.8.8.8' },
        socket: { remoteAddress: '10.0.0.5' },
      } as unknown as AppRequest),
    ).toBe('10.0.0.5');
  });

  it('falls back to socket remoteAddress then unknown', () => {
    expect(
      getClientIp({
        headers: {},
        socket: { remoteAddress: '127.0.0.1' },
      } as unknown as AppRequest),
    ).toBe('127.0.0.1');

    expect(getClientIp({ headers: {} } as unknown as AppRequest)).toBe(
      'unknown',
    );
  });
});

describe('getClientPort', () => {
  it('prefers x-forwarded-port when valid', () => {
    expect(
      getClientPort({
        headers: { 'x-forwarded-port': '8443' },
        socket: { remotePort: 1234 },
      } as unknown as AppRequest),
    ).toBe(8443);
  });

  it('accepts x-forwarded-port as array', () => {
    expect(
      getClientPort({
        headers: { 'x-forwarded-port': ['443', '80'] },
      } as unknown as AppRequest),
    ).toBe(443);
  });

  it('uses first hop from comma-separated x-forwarded-port', () => {
    expect(
      getClientPort({
        headers: { 'x-forwarded-port': '8080, 443' },
      } as unknown as AppRequest),
    ).toBe(8080);
  });

  it('ignores invalid x-forwarded-port and uses socket.remotePort', () => {
    expect(
      getClientPort({
        headers: { 'x-forwarded-port': 'not-a-port' },
        socket: { remotePort: 3210 },
      } as unknown as AppRequest),
    ).toBe(3210);
  });

  it('ignores empty x-forwarded-port and uses socket.remotePort', () => {
    expect(
      getClientPort({
        headers: { 'x-forwarded-port': '  , 443' },
        socket: { remotePort: 3210 },
      } as unknown as AppRequest),
    ).toBe(3210);
  });

  it('ignores out-of-range x-forwarded-port and uses socket.remotePort', () => {
    expect(
      getClientPort({
        headers: { 'x-forwarded-port': '99999' },
        socket: { remotePort: 3210 },
      } as unknown as AppRequest),
    ).toBe(3210);
  });

  it('uses cf-client-port when CF-Device-Accept-CH is configured', () => {
    expect(
      getClientPort({
        headers: {
          'cf-device-accept-ch': 'Sec-CH-UA-Model',
          'cf-client-port': '4443',
        },
      } as unknown as AppRequest),
    ).toBe(4443);
  });

  it('uses x-client-port when CF-Device-Accept-CH is set', () => {
    expect(
      getClientPort({
        headers: {
          'cf-device-accept-ch': 'Sec-CH-UA-Model',
          'x-client-port': '9000',
        },
      } as unknown as AppRequest),
    ).toBe(9000);
  });

  it('uses client-port when CF-Device-Accept-CH is set', () => {
    expect(
      getClientPort({
        headers: {
          'cf-device-accept-ch': 'Sec-CH-UA-Model',
          'client-port': '9001',
        },
      } as unknown as AppRequest),
    ).toBe(9001);
  });

  it('ignores blank CF-Connecting-IP and continues', () => {
    expect(
      getClientIp({
        ip: '10.0.0.1',
        headers: { 'cf-connecting-ip': '   ' },
      } as unknown as AppRequest),
    ).toBe('10.0.0.1');
  });

  it('returns null when no port is available', () => {
    expect(
      getClientPort({ headers: {} } as unknown as AppRequest),
    ).toBeNull();
  });
});
