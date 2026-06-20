// ─────────────────────────────────────────────────────────────────────────────
// GitHub formatter — outputs GitHub Actions workflow annotation commands
//
// These appear as inline PR annotations in GitHub's UI when eco-lint
// runs as a GitHub Action step.
//
// Format: ::<level> file=<path>,line=<n>::<message>
// Docs: https://docs.github.com/en/actions/writing-workflows/choosing-what-your-workflow-does/workflow-commands-for-github-actions
// ─────────────────────────────────────────────────────────────────────────────

import { AnalysisReport, Finding, Severity, EcoScore } from '../types';

function severityToGhLevel(s: Severity): string {
  switch (s) {
    case 'error': return 'error';
    case 'warn':  return 'warning';
    default:      return 'notice';
  }
}

function formatAnnotation(f: Finding): string {
  const level = severityToGhLevel(f.severity);
  const params: string[] = [`file=${f.file}`];
  if (f.line) params.push(`line=${f.line}`);
  params.push(`title=eco-lint: ${f.ruleId}`);

  const impact = f.impact;
  const impactParts: string[] = [];
  if (impact.co2GramsSaved) impactParts.push(`${impact.co2GramsSaved}g CO2/yr`);
  if (impact.buildTimeSavedSeconds) impactParts.push(`${impact.buildTimeSavedSeconds}s build`);
  const impactSuffix = impactParts.length ? ` [saves: ${impactParts.join(', ')}]` : '';

  const fixNote = f.autoFixable ? ' (run eco-lint --fix to auto-fix)' : '';
  const message = `${f.message}. ${f.suggestion}${impactSuffix}${fixNote}`;

  return `::${level} ${params.join(',')}::${message}`;
}

/**
 * Format report as GitHub Actions workflow annotations.
 * Each line is a workflow command that GitHub renders as a PR annotation.
 */
export function formatGithubReport(report: AnalysisReport, ecoScore?: EcoScore): string {
  const lines: string[] = [];

  // Group-start for collapsible log group
  lines.push('::group::🌱 Eco-Footprint Linter Results');

  for (const f of report.findings) {
    lines.push(formatAnnotation(f));
  }

  // Summary notice
  const s = report.summary;
  const grade = ecoScore ? ` | Grade: ${ecoScore.grade} (${ecoScore.label})` : '';
  lines.push(
    `::notice title=Eco-Lint Summary::` +
    `${s.total} findings (${s.errors} errors, ${s.warnings} warnings, ${s.infos} info)` +
    `${grade} | ` +
    `Potential savings: ${s.totalCo2GramsSaved}g CO2/yr, ${s.totalEnergyWhSaved}Wh/yr` +
    (s.autoFixable ? ` | ${s.autoFixable} auto-fixable (run eco-lint --fix)` : '')
  );

  lines.push('::endgroup::');

  // Set output variables for use in subsequent workflow steps
  lines.push(`::set-output name=eco_grade::${ecoScore?.grade ?? 'N/A'}`);
  lines.push(`::set-output name=eco_score::${ecoScore?.score ?? 0}`);
  lines.push(`::set-output name=findings_count::${s.total}`);
  lines.push(`::set-output name=errors_count::${s.errors}`);

  return lines.join('\n') + '\n';
}
