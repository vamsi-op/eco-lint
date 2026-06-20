// ─────────────────────────────────────────────────────────────────────────────
// GitHub Actions workflow linting rules
// ─────────────────────────────────────────────────────────────────────────────

import path from 'path';
import yaml from 'js-yaml';
import { Finding, Rule } from '../types';
import { parseWorkflow, isCacheStep, hasBuiltinCache, WorkflowJob, WorkflowStep } from '../parsers/github-actions';
import { impactCiCaching, impactJobTimeout } from '../metrics/impact';

// ─── Helpers ────────────────────────────────────────────────────────────────

const WORKFLOW_PATTERN = /\.ya?ml$/i;

/** Detect which package manager is used in a job's steps */
function detectPackageManager(steps: WorkflowStep[]): 'npm' | 'yarn' | 'pnpm' | null {
  for (const step of steps) {
    if (step.run) {
      if (/\byarn\b/.test(step.run)) return 'yarn';
      if (/\bpnpm\b/.test(step.run)) return 'pnpm';
      if (/\bnpm\b/.test(step.run)) return 'npm';
    }
  }
  return null;
}

/** Generate a cache step YAML block for a given package manager */
function generateCacheStep(pm: 'npm' | 'yarn' | 'pnpm'): string {
  const configs: Record<string, { path: string; key: string }> = {
    npm: {
      path: '~/.npm',
      key: "node-${{ runner.os }}-${{ hashFiles('**/package-lock.json') }}",
    },
    yarn: {
      path: '~/.yarn/cache',
      key: "yarn-${{ runner.os }}-${{ hashFiles('**/yarn.lock') }}",
    },
    pnpm: {
      path: '~/.pnpm-store',
      key: "pnpm-${{ runner.os }}-${{ hashFiles('**/pnpm-lock.yaml') }}",
    },
  };
  const cfg = configs[pm];
  return [
    '      - name: Cache dependencies',
    '        uses: actions/cache@v4',
    '        with:',
    `          path: ${cfg.path}`,
    `          key: ${cfg.key}`,
    `          restore-keys: |`,
    `            node-\${{ runner.os }}-`,
  ].join('\n');
}

// ─── Rule: ci/no-cache ───────────────────────────────────────────────────────

const noCacheRule: Rule = {
  id: 'ci/no-cache',
  description: 'Checks that CI workflows cache dependencies to speed up builds',
  filePattern: WORKFLOW_PATTERN,

  analyze(filePath, content): Finding[] {
    const workflow = parseWorkflow(content);
    if (!workflow?.jobs) return [];

    const findings: Finding[] = [];

    for (const [jobName, job] of Object.entries(workflow.jobs)) {
      const steps = job.steps ?? [];
      const hasCaching = steps.some(s => isCacheStep(s) || hasBuiltinCache(s));
      if (hasCaching) continue;

      const pm = detectPackageManager(steps);
      if (!pm) continue; // No package manager = no deps to cache

      findings.push({
        ruleId: this.id,
        severity: 'error',
        message: `Job \`${jobName}\` installs packages without dependency caching`,
        suggestion:
          `Add an \`actions/cache\` step before installing dependencies, or enable the built-in cache in your setup action. ` +
          `Example for ${pm}: add \`cache: '${pm}'\` to your \`actions/setup-node\` step, or add a dedicated cache step.`,
        file: path.relative(process.cwd(), filePath),
        impact: impactCiCaching(),
        autoFixable: true,
      });
    }

    return findings;
  },

  fix(_filePath, content): string | null {
    const workflow = parseWorkflow(content);
    if (!workflow?.jobs) return null;

    const lines = content.split(/\r?\n/);
    const insertions: Array<{ afterLine: number; text: string }> = [];

    for (const [, job] of Object.entries(workflow.jobs)) {
      const steps = job.steps ?? [];
      if (steps.some(s => isCacheStep(s) || hasBuiltinCache(s))) continue;

      const pm = detectPackageManager(steps);
      if (!pm) continue;

      // Find the first install step line in the raw content
      const installPatterns = [/npm (install|ci)/, /yarn install/, /pnpm install/];
      let insertAfterLine = -1;

      for (let i = 0; i < lines.length; i++) {
        if (installPatterns.some(p => p.test(lines[i]))) {
          // Insert cache step before the install step
          insertAfterLine = i; // We'll insert before this line
          break;
        }
      }

      if (insertAfterLine >= 0) {
        insertions.push({ afterLine: insertAfterLine, text: generateCacheStep(pm) });
      }
    }

    if (insertions.length === 0) return null;

    // Apply insertions in reverse order so line numbers remain valid
    insertions.sort((a, b) => b.afterLine - a.afterLine);
    for (const { afterLine, text } of insertions) {
      lines.splice(afterLine, 0, text);
    }

    return lines.join('\n');
  },
};

// ─── Rule: ci/no-timeout ─────────────────────────────────────────────────────

const noTimeoutRule: Rule = {
  id: 'ci/no-timeout',
  description: 'Checks that jobs have a timeout-minutes to prevent runaway builds',
  filePattern: WORKFLOW_PATTERN,

  analyze(filePath, content): Finding[] {
    const workflow = parseWorkflow(content);
    if (!workflow?.jobs) return [];

    const findings: Finding[] = [];

    for (const [jobName, job] of Object.entries(workflow.jobs)) {
      if (job['timeout-minutes'] !== undefined) continue;

      findings.push({
        ruleId: this.id,
        severity: 'warn',
        message: `Job \`${jobName}\` has no \`timeout-minutes\` set`,
        suggestion:
          `Add \`timeout-minutes: 30\` (or an appropriate value) to job \`${jobName}\` to prevent ` +
          `runaway builds from wasting CI runner resources. GitHub's default timeout is 360 minutes.`,
        file: path.relative(process.cwd(), filePath),
        impact: impactJobTimeout(),
        autoFixable: true,
      });
    }

    return findings;
  },

  fix(_filePath, content): string | null {
    const workflow = parseWorkflow(content);
    if (!workflow?.jobs) return null;

    const lines = content.split(/\r?\n/);
    let changed = false;

    // For each job that lacks timeout, insert after the runs-on or job name line
    for (const [jobName] of Object.entries(workflow.jobs)) {
      const job = workflow.jobs[jobName] as WorkflowJob;
      if (job['timeout-minutes'] !== undefined) continue;

      // Find the job in raw content and add timeout after runs-on
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].match(new RegExp(`^\\s+${jobName}\\s*:`))) {
          // Find the runs-on line within the next 20 lines
          for (let j = i + 1; j < Math.min(i + 20, lines.length); j++) {
            if (lines[j].match(/runs-on\s*:/)) {
              const indent = lines[j].match(/^(\s+)/)?.[1] ?? '    ';
              lines.splice(j + 1, 0, `${indent}timeout-minutes: 30`);
              changed = true;
              break;
            }
          }
          break;
        }
      }
    }

    return changed ? lines.join('\n') : null;
  },
};

// ─── Rule: ci/large-runner ───────────────────────────────────────────────────

const largeRunnerRule: Rule = {
  id: 'ci/large-runner',
  description: 'Warns about using large/expensive CI runners unnecessarily',
  filePattern: WORKFLOW_PATTERN,

  analyze(filePath, content): Finding[] {
    const workflow = parseWorkflow(content);
    if (!workflow?.jobs) return [];

    const findings: Finding[] = [];

    /** Runners known to be resource-heavy */
    const LARGE_RUNNERS = [
      'windows-latest', 'windows-2022', 'windows-2019',
      'macos-latest', 'macos-13', 'macos-14',
    ];

    for (const [jobName, job] of Object.entries(workflow.jobs)) {
      const runsOn = Array.isArray(job['runs-on'])
        ? job['runs-on']
        : [job['runs-on'] ?? ''];

      for (const runner of runsOn) {
        if (!LARGE_RUNNERS.includes(runner)) continue;

        findings.push({
          ruleId: this.id,
          severity: 'info',
          message: `Job \`${jobName}\` uses \`${runner}\` runner`,
          suggestion:
            `\`${runner}\` runners use significantly more energy and cost than \`ubuntu-latest\`. ` +
            `If your workload doesn't require a specific OS, consider using \`ubuntu-latest\` instead. ` +
            `macOS runners use ~10× more compute resources than Linux runners.`,
          file: path.relative(process.cwd(), filePath),
          impact: {
            co2GramsSaved: 500,
            energyWhSaved: 2150,
            buildTimeSavedSeconds: 0,
            description: 'Switching to ubuntu-latest reduces runner energy use by ~10×',
          },
          autoFixable: false,
        });
      }
    }

    return findings;
  },
};

// ─── Rule: ci/no-fail-fast ───────────────────────────────────────────────────

const noFailFastRule: Rule = {
  id: 'ci/no-fail-fast',
  description: 'Checks that matrix strategies use fail-fast to stop wasted runs early',
  filePattern: WORKFLOW_PATTERN,

  analyze(filePath, content): Finding[] {
    const workflow = parseWorkflow(content);
    if (!workflow?.jobs) return [];

    const findings: Finding[] = [];

    for (const [jobName, job] of Object.entries(workflow.jobs)) {
      if (!job.strategy?.matrix) continue;

      // @ts-expect-error: fail-fast is a valid strategy key
      const failFast = job.strategy['fail-fast'];
      // Default is true, but explicitly setting false wastes resources
      if (failFast === false) {
        findings.push({
          ruleId: this.id,
          severity: 'info',
          message: `Job \`${jobName}\` has \`fail-fast: false\` — failed matrix runs won't stop other jobs early`,
          suggestion:
            'Unless you need results from all matrix combinations, remove `fail-fast: false` or set it to `true`. ' +
            'Stopping early avoids wasting CI runner time when one combination fails.',
          file: path.relative(process.cwd(), filePath),
          impact: {
            co2GramsSaved: 50,
            energyWhSaved: 215,
            buildTimeSavedSeconds: 120,
            description: 'fail-fast prevents wasted matrix jobs when one combination fails',
          },
          autoFixable: false,
        });
      }
    }

    return findings;
  },
};

// ─────────────────────────────────────────────────────────────────────────────

export const githubActionsRules: Rule[] = [
  noCacheRule,
  noTimeoutRule,
  largeRunnerRule,
  noFailFastRule,
];
