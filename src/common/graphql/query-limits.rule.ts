import {
    ASTVisitor,
    GraphQLError,
    Kind,
    SelectionSetNode,
    ValidationContext,
} from 'graphql';

/**
 * GraphQL validation rule that rejects queries that are too deep or ask for
 * too many fields (ASVS 4.3.1 — denial of service through nested queries).
 *
 * - depth: nesting level of fields (`users { items { id } }` is 3).
 * - complexity: number of fields selected, counting fragment spreads every
 *   time they are used. Each field costs 1.
 *
 * Introspection fields (`__schema`, `__type`, `__typename`) are not counted,
 * so the Apollo Sandbox still works where introspection is enabled.
 *
 * Built in-house instead of `graphql-depth-limit` (unmaintained since 2018)
 * so no extra dependency is needed.
 */
export interface QueryLimits {
    maxDepth: number;
    maxComplexity: number;
}

interface Measure {
    depth: number;
    fields: number;
}

function measure(
    selectionSet: SelectionSetNode,
    context: ValidationContext,
    parentDepth: number,
    fragmentsOnPath: Set<string>,
    limits: QueryLimits,
    acc: Measure,
): void {
    for (const selection of selectionSet.selections) {
        // Stop as soon as the query is over budget: fragment fan-out could
        // otherwise make this walk itself expensive.
        if (acc.fields > limits.maxComplexity || acc.depth > limits.maxDepth) {
            return;
        }

        if (selection.kind === Kind.FIELD) {
            if (selection.name.value.startsWith('__')) {
                continue;
            }
            const depth = parentDepth + 1;
            acc.fields += 1;
            acc.depth = Math.max(acc.depth, depth);
            if (selection.selectionSet) {
                measure(selection.selectionSet, context, depth, fragmentsOnPath, limits, acc);
            }
        } else if (selection.kind === Kind.INLINE_FRAGMENT) {
            measure(selection.selectionSet, context, parentDepth, fragmentsOnPath, limits, acc);
        } else {
            const name = selection.name.value;
            const fragment = context.getFragment(name);
            // Cycles are reported by the standard NoFragmentCycles rule.
            if (!fragment || fragmentsOnPath.has(name)) {
                continue;
            }
            const nextPath = new Set(fragmentsOnPath).add(name);
            measure(fragment.selectionSet, context, parentDepth, nextPath, limits, acc);
        }
    }
}

export function queryLimitsRule(limits: QueryLimits) {
    return (context: ValidationContext): ASTVisitor => ({
        OperationDefinition(node) {
            const acc: Measure = { depth: 0, fields: 0 };
            measure(node.selectionSet, context, 0, new Set(), limits, acc);

            if (acc.depth > limits.maxDepth) {
                context.reportError(
                    new GraphQLError(
                        `Query is too deep: the maximum depth is ${limits.maxDepth}.`,
                        { nodes: [node], extensions: { code: 'QUERY_TOO_DEEP' } },
                    ),
                );
            } else if (acc.fields > limits.maxComplexity) {
                context.reportError(
                    new GraphQLError(
                        `Query is too complex: the maximum is ${limits.maxComplexity} fields.`,
                        { nodes: [node], extensions: { code: 'QUERY_TOO_COMPLEX' } },
                    ),
                );
            }
        },
    });
}
