import path from 'path';
import fs from 'fs';
import { githubActionsRules } from '../../src/rules/github-actions';

const fixturesDir = path.join(__dirname, '..', 'fixtures');

function readFixture(name: string): string {
  return fs.readFileSync(path.join(fixturesDir, name), 'utf-8');
}

const badWorkflow = readFixture('workflow.bad.yml');
const goodWorkflow = readFixture('workflow.good.yml');
const badPath = path.join(fixturesDir, 'workflow.bad.yml');
const goodPath = path.join(fixturesDir, 'workflow.good.yml');

describe('ci/no-cache', () => {
  const rule = githubActionsRules.find(r => r.id === 'ci/no-cache')!;

  test('flags missing cache in bad workflow', () => {
    const findings = rule.analyze(badPath, badWorkflow);
    expect(findings.length).toBeGreaterThan(0);
    expect(findings[0].severity).toBe('error');
    expect(findings[0].autoFixable).toBe(true);
  });

  test('no findings for good workflow with cache', () => {
    const findings = rule.analyze(goodPath, goodWorkflow);
    expect(findings).toHaveLength(0);
  });
});

describe('ci/no-timeout', () => {
  const rule = githubActionsRules.find(r => r.id === 'ci/no-timeout')!;

  test('flags missing timeout in bad workflow', () => {
    const findings = rule.analyze(badPath, badWorkflow);
    expect(findings.length).toBeGreaterThan(0);
    expect(findings[0].autoFixable).toBe(true);
  });

  test('no findings for good workflow with timeout', () => {
    const findings = rule.analyze(goodPath, goodWorkflow);
    expect(findings).toHaveLength(0);
  });
});

describe('ci/large-runner', () => {
  const rule = githubActionsRules.find(r => r.id === 'ci/large-runner')!;

  test('flags windows runner', () => {
    const findings = rule.analyze(badPath, badWorkflow);
    expect(findings.length).toBeGreaterThan(0);
    expect(findings[0].message).toContain('windows-latest');
  });

  test('no findings for ubuntu-latest', () => {
    const findings = rule.analyze(goodPath, goodWorkflow);
    expect(findings).toHaveLength(0);
  });
});

describe('ci/no-fail-fast', () => {
  const rule = githubActionsRules.find(r => r.id === 'ci/no-fail-fast')!;

  test('flags fail-fast: false in matrix strategy', () => {
    const findings = rule.analyze(badPath, badWorkflow);
    expect(findings.length).toBeGreaterThan(0);
  });
});
