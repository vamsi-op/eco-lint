import path from 'path';
import fs from 'fs';
import { packageJsonRules } from '../../src/rules/package-json';

const fixturesDir = path.join(__dirname, '..', 'fixtures');

function readFixture(name: string): string {
  return fs.readFileSync(path.join(fixturesDir, name), 'utf-8');
}

const badPkg = readFixture('package.bad.json');
const badPath = path.join(fixturesDir, 'package.bad.json');

describe('npm/heavy-dependencies', () => {
  const rule = packageJsonRules.find(r => r.id === 'npm/heavy-dependencies')!;

  test('flags known heavy packages', () => {
    const findings = rule.analyze(badPath, badPkg);
    const ruleIds = findings.map(f => f.ruleId);
    expect(ruleIds).toContain('npm/heavy-dependencies');
    // moment, lodash, request should all be flagged
    const messages = findings.map(f => f.message);
    expect(messages.some(m => m.includes('moment'))).toBe(true);
    expect(messages.some(m => m.includes('lodash'))).toBe(true);
    expect(messages.some(m => m.includes('request'))).toBe(true);
  });

  test('no findings for empty deps', () => {
    const emptyPkg = JSON.stringify({ name: 'test', version: '1.0.0' });
    const findings = rule.analyze(badPath, emptyPkg);
    expect(findings).toHaveLength(0);
  });
});

describe('npm/missing-engines', () => {
  const rule = packageJsonRules.find(r => r.id === 'npm/missing-engines')!;

  test('flags missing engines field', () => {
    const findings = rule.analyze(badPath, badPkg);
    expect(findings).toHaveLength(1);
    expect(findings[0].autoFixable).toBe(true);
  });

  test('no finding when engines present', () => {
    const withEngines = JSON.stringify({
      name: 'test',
      engines: { node: '>=20.0.0' },
    });
    const findings = rule.analyze(badPath, withEngines);
    expect(findings).toHaveLength(0);
  });

  test('fix adds engines field', () => {
    const fixed = rule.fix!(badPath, badPkg);
    expect(fixed).not.toBeNull();
    const parsed = JSON.parse(fixed!);
    expect(parsed.engines).toBeDefined();
    expect(parsed.engines.node).toMatch(/>=20/);
  });
});

describe('npm/use-ci-install', () => {
  const rule = packageJsonRules.find(r => r.id === 'npm/use-ci-install')!;

  test('flags npm install in build script', () => {
    const findings = rule.analyze(badPath, badPkg);
    expect(findings.length).toBeGreaterThan(0);
    expect(findings[0].autoFixable).toBe(true);
  });

  test('fix replaces npm install with npm ci', () => {
    const fixed = rule.fix!(badPath, badPkg);
    expect(fixed).not.toBeNull();
    const parsed = JSON.parse(fixed!);
    expect(parsed.scripts.build).toContain('npm ci');
    expect(parsed.scripts.build).not.toContain('npm install');
  });
});
