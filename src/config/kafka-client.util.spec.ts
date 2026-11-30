import { kafkaSecurityOptions } from './kafka-client.util';

describe('kafkaSecurityOptions', () => {
    it('returns ssl only when no SASL username is configured', () => {
        expect(
            kafkaSecurityOptions({ ssl: true, sasl: { mechanism: 'plain', username: '', password: '' } }),
        ).toEqual({ ssl: true });
    });

    it('includes SASL credentials when a username is set', () => {
        expect(
            kafkaSecurityOptions({
                ssl: true,
                sasl: { mechanism: 'scram-sha-512', username: 'svc', password: 'secret' },
            }),
        ).toEqual({
            ssl: true,
            sasl: { mechanism: 'scram-sha-512', username: 'svc', password: 'secret' },
        });
    });

    it('handles a missing config', () => {
        expect(kafkaSecurityOptions(undefined)).toEqual({ ssl: undefined });
    });
});
