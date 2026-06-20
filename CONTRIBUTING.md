# Contributing to eco-lint

Thank you for helping make software more sustainable! 🌱

## Adding a New Rule

Each rule lives in `src/rules/<category>.ts` and must implement the `Rule` interface from `src/types.ts`.

### 1. Define the rule

```typescript
// src/rules/my-category.ts
import { Rule, Finding } from '../types';

const myRule: Rule = {
  id: 'category/rule-name',         // unique kebab-case ID
  description: 'Short description', // shown in --list
  filePattern: /pattern\.ext$/i,    // files this rule applies to

  analyze(filePath, content): Finding[] {
    // Parse content, find issues, return findings
    return [{
      ruleId: this.id,
      severity: 'warn',             // 'error' | 'warn' | 'info'
      message: 'What is wrong',
      suggestion: 'How to fix it',
      file: path.relative(process.cwd(), filePath),
      line: 5,                      // optional 1-based line number
      impact: {
        co2GramsSaved: 100,
        energyWhSaved: 430,
        description: 'Human-readable impact description',
      },
      autoFixable: false,
    }];
  },

  // Optional: implement fix() to enable --fix support
  fix(filePath, content): string | null {
    // Return modified content, or null if nothing to fix
    return null;
  },
};

export const myRules: Rule[] = [myRule];
```

### 2. Register the rule

Add your rule set to `src/rules/index.ts`:

```typescript
import { myRules } from './my-category';

export const ALL_RULES: Rule[] = [
  ...existingRules,
  ...myRules,  // add here
];
```

### 3. Add to config presets

Update the `RECOMMENDED_RULES` in `src/config.ts`:

```typescript
'category/rule-name': 'warn',
```

### 4. Add test fixtures and tests

- Add a fixture file to `test/fixtures/`
- Add a test suite to `test/rules/`
- At minimum: test that the rule flags a bad file and passes a good file

```typescript
describe('category/rule-name', () => {
  const rule = ALL_RULES.find(r => r.id === 'category/rule-name')!;

  test('flags issue in bad file', () => {
    const findings = rule.analyze(badPath, badContent);
    expect(findings.length).toBeGreaterThan(0);
  });

  test('passes clean file', () => {
    const findings = rule.analyze(goodPath, goodContent);
    expect(findings).toHaveLength(0);
  });
});
```

### 5. Run tests

```bash
npm test
npm run build
node dist/cli.js test/fixtures/
```

## Impact Estimates

Use real data sources. The `src/metrics/impact.ts` module has helpers.
Reference: IEA 2022 grid intensity (233 g CO₂/kWh), Uptime Institute PUE (1.58).

## Pull Request Checklist

- [ ] Rule has a unique ID in `category/rule-name` format
- [ ] Rule has a test suite with at least 2 tests (bad + good fixture)
- [ ] Impact metrics are sourced and realistic
- [ ] `npm test` passes
- [ ] `npm run build` succeeds
