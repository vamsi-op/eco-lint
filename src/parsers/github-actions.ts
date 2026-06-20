// ─────────────────────────────────────────────────────────────────────────────
// GitHub Actions workflow YAML parser
// ─────────────────────────────────────────────────────────────────────────────

import yaml from 'js-yaml';

export interface WorkflowJob {
  name?: string;
  'runs-on'?: string | string[];
  steps?: WorkflowStep[];
  'timeout-minutes'?: number;
  strategy?: {
    matrix?: Record<string, unknown>;
  };
}

export interface WorkflowStep {
  name?: string;
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
}

export interface Workflow {
  name?: string;
  on?: unknown;
  jobs?: Record<string, WorkflowJob>;
}

/**
 * Parse a GitHub Actions workflow YAML file.
 * Returns null if parsing fails.
 */
export function parseWorkflow(content: string): Workflow | null {
  try {
    return yaml.load(content) as Workflow;
  } catch {
    return null;
  }
}

/** Check if a step is a cache step (uses actions/cache or has cache: true in setup actions) */
export function isCacheStep(step: WorkflowStep): boolean {
  if (!step.uses) return false;
  return (
    step.uses.startsWith('actions/cache') ||
    (step.with !== undefined && 'cache' in step.with)
  );
}

/** Check if a setup action has built-in caching enabled */
export function hasBuiltinCache(step: WorkflowStep): boolean {
  if (!step.uses) return false;
  const setupActions = [
    'actions/setup-node',
    'actions/setup-python',
    'actions/setup-java',
    'actions/setup-go',
    'actions/setup-dotnet',
  ];
  return (
    setupActions.some(a => step.uses!.startsWith(a)) &&
    step.with !== undefined &&
    step.with['cache'] !== undefined
  );
}
