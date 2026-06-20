// ─────────────────────────────────────────────────────────────────────────────
// CLI formatter — colored terminal output for analysis reports
// ─────────────────────────────────────────────────────────────────────────────

import chalk from 'chalk';
import { AnalysisReport, Finding, Severity, EcoScore } from '../types';

// ─── Severity icons & colors ─────────────────────────────────────────────────

const SEVERITY_CONFIG: Record<Severity, { icon: string; color: chalk.Chalk }> = {
  error: { icon: '●', color: chalk.red },
  warn:  { icon: '◆', color: chalk.yellow },
  info:  { icon: '◉', color: chalk.cyan },
};

function severityLabel(s: Severity): string {
  const cfg = SEVERITY_CONFIG[s];
  return cfg.color(`${cfg.icon} ${s.toUpperCase().padEnd(5)}`);
}

// ─── Dividers ────────────────────────────────────────────────────────────────

const LINE  = chalk.gray('─'.repeat(72));
const THICK = chalk.green('═'.repeat(72));

// ─── Eco score block ─────────────────────────────────────────────────────────

function formatEcoScore(score: EcoScore): string {
  const gradeColor = chalk.hex(score.color).bold;
  const bar = buildScoreBar(score.score);
  return [
    `  ${chalk.bold('Eco Score:')}  ${gradeColor(score.grade)}  ${chalk.dim(`(${score.score}/100 — ${score.label})`)}`,
    `  ${bar}`,
  ].join('\n');
}

function buildScoreBar(score: number): string {
  const total = 30;
  const filled = Math.round((score / 100) * total);
  const color =
    score >= 90 ? chalk.green :
    score >= 75 ? chalk.blue :
    score >= 55 ? chalk.yellow :
    score >= 35 ? chalk.keyword('orange') :
    chalk.red;
  return color('█'.repeat(filled)) + chalk.gray('░'.repeat(total - filled)) + chalk.gray(` ${score}%`);
}

// ─── Individual finding ───────────────────────────────────────────────────────

function formatFinding(f: Finding, index: number): string {
  const loc = f.line ? chalk.gray(`:${f.line}`) : '';
  const file = chalk.underline.white(f.file) + loc;
  const ruleId = chalk.gray(`[${f.ruleId}]`);
  const fixBadge = f.autoFixable ? chalk.green(' ✦ auto-fixable') : '';

  const impact = f.impact;
  const impactParts: string[] = [];
  if (impact.co2GramsSaved)         impactParts.push(`🌍 ${impact.co2GramsSaved} g CO₂/yr`);
  if (impact.energyWhSaved)         impactParts.push(`⚡ ${impact.energyWhSaved} Wh/yr`);
  if (impact.buildTimeSavedSeconds) impactParts.push(`⏱  ${impact.buildTimeSavedSeconds}s/build`);
  if (impact.imageSizeMbSaved)      impactParts.push(`📦 ${impact.imageSizeMbSaved} MB`);

  const impactStr = impactParts.length > 0
    ? chalk.gray(`  Impact: ${impactParts.join('  ')}`)
    : '';

  return [
    `  ${chalk.gray(`${index}.`)} ${severityLabel(f.severity)} ${file} ${ruleId}${fixBadge}`,
    `     ${chalk.white(f.message)}`,
    `     ${chalk.dim('→')} ${chalk.italic(f.suggestion)}`,
    impactStr || null,
  ].filter(Boolean).join('\n');
}

// ─── Public formatter ─────────────────────────────────────────────────────────

export function formatCliReport(report: AnalysisReport): string {
  const lines: string[] = [];

  // ── Header ──
  lines.push('');
  lines.push(THICK);
  lines.push(chalk.bold.green('  🌱  Eco-Footprint Linter Report'));
  lines.push(chalk.gray(`  Analyzed: ${chalk.white(report.targetPath)}`));
  lines.push(chalk.gray(`  Scanned:  ${chalk.white(report.filesScanned.length)} file(s)   ${new Date(report.timestamp).toLocaleString()}`));

  // ── Eco Score ──
  if (report.ecoScore) {
    lines.push(LINE);
    lines.push(formatEcoScore(report.ecoScore));
  }

  lines.push(THICK);

  if (report.findings.length === 0) {
    lines.push('');
    lines.push(chalk.green.bold('  ✅  No issues found! Your project looks eco-friendly.'));
    lines.push('');
    lines.push(THICK);
    return lines.join('\n');
  }

  // ── Group findings by file ──
  const byFile = new Map<string, Finding[]>();
  for (const f of report.findings) {
    if (!byFile.has(f.file)) byFile.set(f.file, []);
    byFile.get(f.file)!.push(f);
  }

  let idx = 1;
  for (const [file, findings] of byFile) {
    lines.push('');
    lines.push(chalk.bold.white(`  📄 ${file}`) + chalk.gray(` (${findings.length} finding${findings.length > 1 ? 's' : ''})`));
    lines.push(LINE);

    for (const f of findings) {
      lines.push(formatFinding(f, idx++));
      lines.push('');
    }
  }

  // ── Summary ──
  const s = report.summary;
  lines.push(THICK);
  lines.push(chalk.bold.white('  📊  Summary'));
  lines.push(LINE);
  lines.push(
    `  ${chalk.red(`● ${s.errors} error${s.errors !== 1 ? 's' : ''}`)}` +
    `  ${chalk.yellow(`◆ ${s.warnings} warning${s.warnings !== 1 ? 's' : ''}`)}` +
    `  ${chalk.cyan(`◉ ${s.infos} info`)}`
  );
  lines.push(`  ${chalk.green('✦')} ${chalk.white(s.autoFixable)} finding${s.autoFixable !== 1 ? 's' : ''} can be auto-fixed with ${chalk.bold('eco-lint --fix')}`);
  lines.push('');
  lines.push(chalk.bold('  🌍  Estimated annual savings if all issues are fixed:'));
  lines.push(`     CO₂ reduction:    ${chalk.green.bold(`${s.totalCo2GramsSaved.toLocaleString()} g`)} (~${(s.totalCo2GramsSaved / 1000).toFixed(2)} kg)`);
  lines.push(`     Energy saved:     ${chalk.cyan.bold(`${s.totalEnergyWhSaved.toLocaleString()} Wh`)} (~${(s.totalEnergyWhSaved / 1000).toFixed(2)} kWh)`);
  if (s.totalBuildTimeSavedSeconds > 0) {
    const mins = Math.floor(s.totalBuildTimeSavedSeconds / 60);
    const secs = s.totalBuildTimeSavedSeconds % 60;
    lines.push(`     Build time saved: ${chalk.yellow.bold(`${mins}m ${secs}s`)} per build`);
  }
  if (s.totalImageSizeMbSaved > 0) {
    lines.push(`     Image size saved: ${chalk.magenta.bold(`${s.totalImageSizeMbSaved} MB`)}`);
  }
  lines.push('');
  lines.push(chalk.dim(`  💡  Run ${chalk.white('eco-lint serve')} to open the live dashboard`));
  lines.push(THICK);
  lines.push('');

  return lines.join('\n');
}

/** Print a short "fixed N files" confirmation after --fix runs */
export function formatFixSummary(fixedFiles: string[]): string {
  if (fixedFiles.length === 0) {
    return chalk.yellow('  ⚠  No auto-fixable issues found. Nothing was changed.\n');
  }
  const lines = [
    '',
    chalk.green.bold(`  ✅  Applied fixes to ${fixedFiles.length} file${fixedFiles.length > 1 ? 's' : ''}:`),
  ];
  for (const f of fixedFiles) {
    lines.push(chalk.gray(`     • ${f}`));
  }
  lines.push('');
  return lines.join('\n');
}
