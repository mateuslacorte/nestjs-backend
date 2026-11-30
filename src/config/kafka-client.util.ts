import { KafkaConfig, SASLOptions } from 'kafkajs';

export interface KafkaSecurityConfig {
    ssl?: boolean;
    sasl?: { mechanism: string; username: string; password: string };
}

/** TLS and SASL options for `new Kafka()` from the `kafka` config namespace. */
export function kafkaSecurityOptions(
    config?: KafkaSecurityConfig,
): Pick<KafkaConfig, 'ssl' | 'sasl'> {
    const options: Pick<KafkaConfig, 'ssl' | 'sasl'> = { ssl: config?.ssl };
    if (config?.sasl?.username) {
        options.sasl = {
            mechanism: config.sasl.mechanism,
            username: config.sasl.username,
            password: config.sasl.password,
        } as SASLOptions;
    }
    return options;
}
