// ─────────────────────────────────────────────────────────────────────────────
// package.json linting rules
// ─────────────────────────────────────────────────────────────────────────────

import path from 'path';
import { Finding, Rule } from '../types';
import { parsePackageJson, getAllDependencies } from '../parsers/package-json';
import {
  impactHeavyDependency,
  impactNpmDedupe,
  impactEnginesField,
} from '../metrics/impact';

// ─── Known heavy packages with lighter alternatives ──────────────────────────

interface HeavyPackage {
  alternative: string;
  savingKb: number;
  reason: string;
}

const HEAVY_PACKAGES: Record<string, HeavyPackage> = {
  moment: {
    alternative: 'dayjs or date-fns',
    savingKb: 280,
    reason: 'moment is 280 KB minified; dayjs is ~2 KB with the same API',
  },
  lodash: {
    alternative: 'lodash-es or individual lodash methods (e.g. lodash/pick)',
    savingKb: 530,
    reason: 'Full lodash is 530 KB; import only what you need or use lodash-es with tree-shaking',
  },
  'lodash-fp': {
    alternative: 'individual lodash/fp functions',
    savingKb: 530,
    reason: 'lodash-fp includes the full lodash bundle',
  },
  underscore: {
    alternative: 'native ES6+ methods or lodash-es',
    savingKb: 50,
    reason: 'Most underscore utilities are now natively available in modern JavaScript',
  },
  request: {
    alternative: 'node-fetch, axios, or the built-in fetch (Node 18+)',
    savingKb: 200,
    reason: '`request` is deprecated and has a large dependency tree',
  },
  bluebird: {
    alternative: 'native Promise',
    savingKb: 80,
    reason: 'Native Promises are fast enough for most use-cases; no library needed',
  },
  rxjs: {
    alternative: 'rxjs (ensure tree-shaking is configured)',
    savingKb: 200,
    reason: 'Import specific operators instead of the full library to reduce bundle size',
  },
  jquery: {
    alternative: 'native DOM APIs or a lightweight library',
    savingKb: 87,
    reason: 'Modern browsers support native querySelector, fetch, classList, etc.',
  },
  'core-js': {
    alternative: 'target modern browsers in Babel/browserslist instead',
    savingKb: 400,
    reason: 'core-js is very large; specify your browserslist to only polyfill what is needed',
  },
  'aws-sdk': {
    alternative: '@aws-sdk/client-* (v3 modular packages)',
    savingKb: 3000,
    reason: 'The monolithic aws-sdk v2 is >3 MB; use modular v3 packages instead',
  },
};

// ─── Rule: npm/heavy-dependencies ───────────────────────────────────────────

const heavyDependenciesRule: Rule = {
  id: 'npm/heavy-dependencies',
  description: 'Flags known heavy npm packages and suggests lighter alternatives',
  filePattern: /package\.json$/,

  analyze(filePath, content): Finding[] {
    const pkg = parsePackageJson(content);
    if (!pkg) return [];

    const allDeps = getAllDependencies(pkg);
    const findings: Finding[] = [];

    for (const [name, info] of Object.entries(HEAVY_PACKAGES)) {
      if (!(name in allDeps)) continue;

      findings.push({
        ruleId: this.id,
        severity: 'warn',
        message: `Heavy dependency detected: \`${name}\``,
        suggestion: `Consider replacing \`${name}\` with ${info.alternative}. ${info.reason}`,
        file: path.relative(process.cwd(), filePath),
        impact: impactHeavyDependency(name, info.savingKb),
        autoFixable: false,
      });
    }

    return findings;
  },
};

// ─── Rule: npm/no-dedupe-hint ────────────────────────────────────────────────

const noDedupeHintRule: Rule = {
  id: 'npm/no-dedupe-hint',
  description: 'Suggests running npm dedupe to remove duplicate dependencies',
  filePattern: /package\.json$/,

  analyze(filePath, content): Finding[] {
    const pkg = parsePackageJson(content);
    if (!pkg) return [];

    const allDeps = getAllDependencies(pkg);
    const depCount = Object.keys(allDeps).length;

    // Only suggest for projects with a meaningful number of dependencies
    if (depCount < 5) return [];

    return [
      {
        ruleId: this.id,
        severity: 'info',
        message: `Project has ${depCount} listed dependencies — deduplication may help`,
        suggestion:
          'Run `npm dedupe` to flatten and deduplicate your dependency tree, reducing node_modules size and install time.',
        file: path.relative(process.cwd(), filePath),
        impact: impactNpmDedupe(),
        autoFixable: false,
      },
    ];
  },
};

// ─── Rule: npm/missing-engines ───────────────────────────────────────────────

const missingEnginesRule: Rule = {
  id: 'npm/missing-engines',
  description: 'Recommends specifying an engines field to enforce LTS Node.js',
  filePattern: /package\.json$/,

  analyze(filePath, content): Finding[] {
    const pkg = parsePackageJson(content);
    if (!pkg) return [];

    // Skip if engines already declared
    if (pkg.engines && Object.keys(pkg.engines).length > 0) return [];

    return [
      {
        ruleId: this.id,
        severity: 'info',
        message: 'No `engines` field in package.json',
        suggestion:
          'Add an `engines` field to enforce a modern LTS Node.js version. ' +
          'Example: `"engines": { "node": ">=20.0.0" }`. ' +
          'This ensures your app runs on an efficient, well-optimized runtime.',
        file: path.relative(process.cwd(), filePath),
        impact: impactEnginesField(),
        autoFixable: true,
      },
    ];
  },

  fix(_filePath, content): string | null {
    const pkg = parsePackageJson(content);
    if (!pkg) return null;
    if (pkg.engines) return null;

    pkg.engines = { node: '>=20.0.0' };

    // Preserve formatting: detect indent
    const indentMatch = content.match(/^(\s+)"/m);
    const indent = indentMatch ? indentMatch[1] : '  ';

    return JSON.stringify(pkg, null, indent.length) + '\n';
  },
};

// ─── Rule: npm/missing-lockfile-check ───────────────────────────────────────

const missingCiScriptRule: Rule = {
  id: 'npm/use-ci-install',
  description: 'Recommends `npm ci` over `npm install` in CI scripts for reproducible installs',
  filePattern: /package\.json$/,

  analyze(filePath, content): Finding[] {
    const pkg = parsePackageJson(content);
    if (!pkg || !pkg.scripts) return [];

    const ciScripts = ['test', 'build', 'ci', 'start'];
    const offendingScripts: string[] = [];

    for (const [name, cmd] of Object.entries(pkg.scripts)) {
      if (!ciScripts.includes(name)) continue;
      if (typeof cmd === 'string' && /\bnpm install\b/.test(cmd)) {
        offendingScripts.push(name);
      }
    }

    if (offendingScripts.length === 0) return [];

    return [
      {
        ruleId: this.id,
        severity: 'info',
        message: `Scripts use \`npm install\` instead of \`npm ci\`: ${offendingScripts.join(', ')}`,
        suggestion:
          '`npm ci` is faster and more reliable in CI environments — it skips dependency resolution ' +
          'and requires a lockfile. Replace `npm install` with `npm ci` in your CI scripts.',
        file: path.relative(process.cwd(), filePath),
        impact: {
          buildTimeSavedSeconds: 15,
          co2GramsSaved: 5,
          energyWhSaved: 20,
          description: '`npm ci` skips dependency resolution, saving ~15s per build',
        },
        autoFixable: true,
      },
    ];
  },

  fix(_filePath, content): string | null {
    const pkg = parsePackageJson(content);
    if (!pkg || !pkg.scripts) return null;

    let changed = false;
    const newScripts = { ...pkg.scripts };
    for (const [name, cmd] of Object.entries(newScripts)) {
      if (typeof cmd === 'string' && /\bnpm install\b/.test(cmd)) {
        newScripts[name] = cmd.replace(/\bnpm install\b/g, 'npm ci');
        changed = true;
      }
    }

    if (!changed) return null;

    pkg.scripts = newScripts;
    const indentMatch = content.match(/^(\s+)"/m);
    const indent = indentMatch ? indentMatch[1] : '  ';
    return JSON.stringify(pkg, null, indent.length) + '\n';
  },
};

// ─────────────────────────────────────────────────────────────────────────────

export const packageJsonRules: Rule[] = [
  heavyDependenciesRule,
  noDedupeHintRule,
  missingEnginesRule,
  missingCiScriptRule,
];
