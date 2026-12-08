import { registerAs } from '@nestjs/config';

export default registerAs('graphql', () => {
    const getAutoSchemaFile = () => {
        const value = process.env.GRAPHQL_AUTO_SCHEMA_FILE;
        if (!value || value === 'true') return true;
        if (value === 'false') return false;
        return value; // Return as string path
    };

    const positiveInt = (raw: string | undefined, fallback: number): number => {
        const parsed = Number.parseInt(raw ?? '', 10);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    };

    return {
        autoSchemaFile: getAutoSchemaFile(),
        // Maps to Apollo Sandbox landing page (not the deprecated GraphQL Playground)
        playground: process.env.GRAPHQL_PLAYGROUND === 'true',
        introspection: process.env.GRAPHQL_INTROSPECTION === 'true',
        sortSchema: process.env.GRAPHQL_SORT_SCHEMA === 'true',
        path: process.env.GRAPHQL_PATH || '/graphql',
        // Query limits enforced by queryLimitsRule (ASVS 4.3.1).
        maxDepth: positiveInt(process.env.GRAPHQL_MAX_DEPTH, 8),
        maxComplexity: positiveInt(process.env.GRAPHQL_MAX_COMPLEXITY, 1000),
    };
});

