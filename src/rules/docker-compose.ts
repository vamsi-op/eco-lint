// ─────────────────────────────────────────────────────────────────────────────
// Docker Compose linting rules
// ─────────────────────────────────────────────────────────────────────────────

import path from 'path';
import { Finding, Rule } from '../types';
import { parseDockerCompose, hasResourceLimits } from '../parsers/docker-compose';

const COMPOSE_PATTERN = /docker-compose[^/\\]*\.ya?ml$|^compose\.ya?ml$/i;

// ─── Rule: compose/no-resource-limits ───────────────────────────────────────

const noResourceLimitsRule: Rule = {
  id: 'compose/no-resource-limits',
  description: 'Checks that all services define CPU and memory resource limits',
  filePattern: COMPOSE_PATTERN,

  analyze(filePath, content): Finding[] {
    const compose = parseDockerCompose(content);
    if (!compose?.services) return [];

    const findings: Finding[] = [];

    for (const [serviceName, service] of Object.entries(compose.services)) {
      if (hasResourceLimits(service)) continue;

      findings.push({
        ruleId: this.id,
        severity: 'warn',
        message: `Service \`${serviceName}\` has no CPU or memory resource limits`,
        suggestion:
          `Add resource limits to prevent runaway containers from consuming host CPU/RAM. ` +
          `Example:\n  deploy:\n    resources:\n      limits:\n        cpus: '0.5'\n        memory: 512M`,
        file: path.relative(process.cwd(), filePath),
        impact: {
          co2GramsSaved: 120,
          energyWhSaved: 515,
          description: 'Resource limits prevent containers from wasting excess CPU/memory',
        },
        autoFixable: false,
      });
    }

    return findings;
  },
};

// ─── Rule: compose/privileged-mode ───────────────────────────────────────────

const privilegedModeRule: Rule = {
  id: 'compose/privileged-mode',
  description: 'Warns when a service runs in privileged mode',
  filePattern: COMPOSE_PATTERN,

  analyze(filePath, content): Finding[] {
    const compose = parseDockerCompose(content);
    if (!compose?.services) return [];

    const findings: Finding[] = [];

    for (const [serviceName, service] of Object.entries(compose.services)) {
      if (!service.privileged) continue;

      findings.push({
        ruleId: this.id,
        severity: 'error',
        message: `Service \`${serviceName}\` runs with \`privileged: true\``,
        suggestion:
          `Privileged mode grants full host access and bypasses container isolation. ` +
          `Use specific capabilities (\`cap_add\`) or remove \`privileged: true\` unless absolutely required.`,
        file: path.relative(process.cwd(), filePath),
        impact: {
          co2GramsSaved: 50,
          energyWhSaved: 215,
          description: 'Removing privileged mode reduces attack surface and potential runaway processes',
        },
        autoFixable: false,
      });
    }

    return findings;
  },
};

// ─── Rule: compose/no-restart-policy ─────────────────────────────────────────

const noRestartPolicyRule: Rule = {
  id: 'compose/no-restart-policy',
  description: 'Checks that services define a restart policy to prevent crash loops',
  filePattern: COMPOSE_PATTERN,

  analyze(filePath, content): Finding[] {
    const compose = parseDockerCompose(content);
    if (!compose?.services) return [];

    const findings: Finding[] = [];

    for (const [serviceName, service] of Object.entries(compose.services)) {
      if (service.restart) continue;

      findings.push({
        ruleId: this.id,
        severity: 'info',
        message: `Service \`${serviceName}\` has no \`restart\` policy`,
        suggestion:
          `Without a restart policy, a crashing service won't recover automatically. ` +
          `Add \`restart: unless-stopped\` or \`restart: on-failure\` to avoid wasted downtime. ` +
          `Use \`on-failure:3\` to limit retries and prevent crash loops that waste energy.`,
        file: path.relative(process.cwd(), filePath),
        impact: {
          co2GramsSaved: 30,
          energyWhSaved: 129,
          description: 'Proper restart policies prevent crash loops that waste CPU energy',
        },
        autoFixable: false,
      });
    }

    return findings;
  },
};

// ─────────────────────────────────────────────────────────────────────────────

export const dockerComposeRules: Rule[] = [
  noResourceLimitsRule,
  privilegedModeRule,
  noRestartPolicyRule,
];
