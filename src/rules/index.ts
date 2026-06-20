// ─────────────────────────────────────────────────────────────────────────────
// Rule registry — all rules aggregated into a single list
// ─────────────────────────────────────────────────────────────────────────────

import { Rule } from '../types';
import { dockerfileRules } from './dockerfile';
import { packageJsonRules } from './package-json';
import { githubActionsRules } from './github-actions';
import { dockerComposeRules } from './docker-compose';
import { pythonRules } from './python';

export const ALL_RULES: Rule[] = [
  ...dockerfileRules,
  ...packageJsonRules,
  ...githubActionsRules,
  ...dockerComposeRules,
  ...pythonRules,
];

/** Look up a rule by its ID */
export function getRuleById(id: string): Rule | undefined {
  return ALL_RULES.find(r => r.id === id);
}

/** Get all rules that apply to a given file path */
export function getRulesForFile(filePath: string): Rule[] {
  return ALL_RULES.filter(r => r.filePattern.test(filePath));
}
