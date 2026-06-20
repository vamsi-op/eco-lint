// ─────────────────────────────────────────────────────────────────────────────
// Config loader — reads .eco-lintrc.json / .eco-lintrc.yml from project root
// ─────────────────────────────────────────────────────────────────────────────

import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import { EcoLintConfig, Severity, RuleSeverityConfig } from './types';

// ─── Built-in presets ────────────────────────────────────────────────────────

const RECOMMENDED_RULES: Record<string, RuleSeverityConfig> = {
  'docker/no-multi-stage':       'warn',
  'docker/large-base-image':     'warn',
  'docker/many-run-layers':      'warn',
  'docker/no-cache-mount':       'info',
  'npm/heavy-dependencies':      'warn',
  'npm/no-dedupe-hint':          'info',
  'npm/missing-engines':         'info',
  'npm/use-ci-install':          'info',
  'ci/no-cache':                 'error',
  'ci/no-timeout':               'warn',
  'ci/large-runner':             'info',
  'ci/no-fail-fast':             'info',
  'compose/no-resource-limits':  'warn',
  'compose/privileged-mode':     'error',
  'compose/no-restart-policy':   'info',
  'python/heavy-packages':       'warn',
  'python/no-pinned-versions':   'info',
};

const STRICT_RULES: Record<string, RuleSeverityConfig> = Object.fromEntries(
  Object.keys(RECOMMENDED_RULES).map(k => [k, 'error'])
);

const PRESETS: Record<string, EcoLintConfig> = {
  'eco-lint:recommended': { rules: RECOMMENDED_RULES },
  'eco-lint:strict':      { rules: STRICT_RULES },
};

// ─── Config file resolution ───────────────────────────────────────────────────

const CONFIG_FILENAMES = [
  '.eco-lintrc.json',
  '.eco-lintrc.yml',
  '.eco-lintrc.yaml',
  '.eco-lintrc',
];

function parseConfigFile(filePath: string): EcoLintConfig | null {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    if (filePath.endsWith('.yml') || filePath.endsWith('.yaml')) {
      return yaml.load(content) as EcoLintConfig;
    }
    return JSON.parse(content) as EcoLintConfig;
  } catch {
    console.warn(`⚠  Could not parse config file: ${filePath}`);
    return null;
  }
}

function findConfigFile(startDir: string): string | null {
  let current = startDir;
  while (true) {
    for (const name of CONFIG_FILENAMES) {
      const candidate = path.join(current, name);
      if (fs.existsSync(candidate)) return candidate;
    }
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

// ─── Merge helpers ────────────────────────────────────────────────────────────

function mergeConfigs(...configs: EcoLintConfig[]): EcoLintConfig {
  const result: EcoLintConfig = {};
  for (const cfg of configs) {
    if (cfg.rules) result.rules = { ...result.rules, ...cfg.rules };
    if (cfg.ignore) result.ignore = [...(result.ignore ?? []), ...cfg.ignore];
    if (cfg.reportDir) result.reportDir = cfg.reportDir;
  }
  return result;
}

function resolveExtends(raw: EcoLintConfig): EcoLintConfig {
  if (!raw.extends) return raw;
  const extendsArr = Array.isArray(raw.extends) ? raw.extends : [raw.extends];
  const presetConfigs = extendsArr
    .map(e => PRESETS[e])
    .filter((p): p is EcoLintConfig => !!p);
  return mergeConfigs(...presetConfigs, raw);
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Load the eco-lint config for a given target path.
 * Walks up the directory tree looking for a config file.
 * Falls back to 'eco-lint:recommended' if none found.
 */
export function loadConfig(targetPath: string): EcoLintConfig {
  const dir = fs.existsSync(targetPath) && fs.statSync(targetPath).isDirectory()
    ? targetPath
    : path.dirname(targetPath);

  const configFile = findConfigFile(dir);
  const raw: EcoLintConfig = configFile
    ? (parseConfigFile(configFile) ?? {})
    : { extends: 'eco-lint:recommended' };

  return resolveExtends(raw);
}

/**
 * Apply config overrides to a rule's severity.
 * Returns null if the rule is disabled ('off').
 */
export function resolveRuleSeverity(
  ruleId: string,
  defaultSeverity: Severity,
  config: EcoLintConfig
): Severity | null {
  const override = config.rules?.[ruleId];
  if (!override) return defaultSeverity;
  if (override === 'off') return null;
  return override as Severity;
}

/**
 * Generate the contents of a default .eco-lintrc.json file.
 */
export function generateDefaultConfig(): string {
  return JSON.stringify(
    {
      extends: 'eco-lint:recommended',
      rules: {
        'ci/no-cache': 'error',
        'docker/large-base-image': 'warn',
      },
      ignore: ['node_modules/**', 'dist/**', 'vendor/**'],
      reportDir: '.eco-lint',
    },
    null,
    2
  ) + '\n';
}
