import { buildSchema, parse, specifiedRules, validate } from 'graphql';
import { queryLimitsRule } from './query-limits.rule';

const schema = buildSchema(`
  type User { id: ID! friend: User name: String }
  type Query { user: User users: [User] }
`);

function errors(query: string, maxDepth = 3, maxComplexity = 10): string[] {
  return validate(schema, parse(query), [...specifiedRules, queryLimitsRule({ maxDepth, maxComplexity })]).map(
    (e) => e.message,
  );
}

describe('queryLimitsRule', () => {
  it('accepts queries within both limits', () => {
    expect(errors('{ user { id friend { id } } }')).toEqual([]);
  });

  it('rejects queries deeper than the limit', () => {
    expect(errors('{ user { friend { friend { id } } } }')).toEqual([
      'Query is too deep: the maximum depth is 3.',
    ]);
  });

  it('counts depth through named and inline fragments', () => {
    const query = `
      query { user { ...F } }
      fragment F on User { friend { ... on User { friend { id } } } }
    `;
    expect(errors(query)).toEqual(['Query is too deep: the maximum depth is 3.']);
  });

  it('rejects queries selecting more fields than the limit, counting each fragment use', () => {
    const query = `
      query { a: user { ...F } b: user { ...F } c: user { ...F } }
      fragment F on User { id name friend { id } }
    `;
    // 3 roots + 3 × 4 fragment fields = 15 > 10
    expect(errors(query)).toEqual(['Query is too complex: the maximum is 10 fields.']);
  });

  it('ignores introspection fields so the sandbox keeps working', () => {
    expect(errors('{ __schema { types { name fields { name type { name ofType { name } } } } } }')).toEqual([]);
    expect(errors('{ user { __typename id } }', 3, 2)).toEqual([]);
  });

  it('skips unknown fragments and fragment cycles (reported by the standard rules)', () => {
    const unknown = validate(schema, parse('{ user { ...Missing } }'), [queryLimitsRule({ maxDepth: 3, maxComplexity: 10 })]);
    expect(unknown).toEqual([]);

    const cycle = `
      query { user { ...A } }
      fragment A on User { friend { ...B } }
      fragment B on User { id ...A }
    `;
    const onlyLimits = validate(schema, parse(cycle), [queryLimitsRule({ maxDepth: 50, maxComplexity: 50 })]);
    expect(onlyLimits).toEqual([]);
  });

  it('stops walking once the budget is exceeded', () => {
    // 2^12 fragment expansions would be slow to walk in full.
    const frags = Array.from({ length: 12 }, (_, i) => `fragment F${i} on User { a${i}: friend { ...F${i + 1} } b${i}: friend { ...F${i + 1} } }`);
    frags.push('fragment F12 on User { id }');
    const query = `query { user { ...F0 } } ${frags.join('\n')}`;
    const started = Date.now();
    const result = validate(schema, parse(query), [queryLimitsRule({ maxDepth: 100, maxComplexity: 50 })]);
    expect(result.map((e) => e.message)).toEqual(['Query is too complex: the maximum is 50 fields.']);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
