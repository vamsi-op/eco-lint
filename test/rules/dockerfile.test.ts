import path from 'path';
import fs from 'fs';
import { dockerfileRules } from '../../src/rules/dockerfile';

const fixturesDir = path.join(__dirname, '..', 'fixtures');

function readFixture(name: string): string {
  return fs.readFileSync(path.join(fixturesDir, name), 'utf-8');
}

const badDockerfile = readFixture('Dockerfile.bad');
const goodDockerfile = readFixture('Dockerfile.good');
const badPath = path.join(fixturesDir, 'Dockerfile.bad');
const goodPath = path.join(fixturesDir, 'Dockerfile.good');

describe('docker/no-multi-stage', () => {
  const rule = dockerfileRules.find(r => r.id === 'docker/no-multi-stage')!;

  test('flags single-stage Dockerfile', () => {
    const findings = rule.analyze(badPath, badDockerfile);
    expect(findings).toHaveLength(1);
    expect(findings[0].severity).toBe('warn');
  });

  test('passes multi-stage Dockerfile', () => {
    const findings = rule.analyze(goodPath, goodDockerfile);
    expect(findings).toHaveLength(0);
  });
});

describe('docker/large-base-image', () => {
  const rule = dockerfileRules.find(r => r.id === 'docker/large-base-image')!;

  test('flags non-alpine base image', () => {
    const findings = rule.analyze(badPath, badDockerfile);
    expect(findings.length).toBeGreaterThan(0);
    expect(findings[0].autoFixable).toBe(true);
  });

  test('passes alpine base image', () => {
    const findings = rule.analyze(goodPath, goodDockerfile);
    expect(findings).toHaveLength(0);
  });

  test('fix rewrites FROM to alpine variant', () => {
    const fixed = rule.fix!(badPath, badDockerfile);
    expect(fixed).not.toBeNull();
    expect(fixed).toContain('alpine');
  });
});

describe('docker/many-run-layers', () => {
  const rule = dockerfileRules.find(r => r.id === 'docker/many-run-layers')!;

  test('flags many separate RUN instructions', () => {
    const findings = rule.analyze(badPath, badDockerfile);
    expect(findings).toHaveLength(1);
    expect(findings[0].autoFixable).toBe(true);
  });

  test('passes optimized Dockerfile with few RUN instructions', () => {
    const findings = rule.analyze(goodPath, goodDockerfile);
    expect(findings).toHaveLength(0);
  });

  test('fix combines consecutive RUN instructions', () => {
    const fixed = rule.fix!(badPath, badDockerfile);
    expect(fixed).not.toBeNull();
    // Should have fewer RUN lines after fixing
    const originalRunCount = (badDockerfile.match(/^RUN /gm) || []).length;
    const fixedRunCount = (fixed!.match(/^RUN /gm) || []).length;
    expect(fixedRunCount).toBeLessThan(originalRunCount);
  });
});

describe('docker/no-cache-mount', () => {
  const rule = dockerfileRules.find(r => r.id === 'docker/no-cache-mount')!;

  test('flags npm install without cache mount', () => {
    const findings = rule.analyze(badPath, badDockerfile);
    expect(findings.length).toBeGreaterThan(0);
  });

  test('passes when --mount=type=cache is used', () => {
    const findings = rule.analyze(goodPath, goodDockerfile);
    expect(findings).toHaveLength(0);
  });
});
