// ─────────────────────────────────────────────────────────────────────────────
// Analyzer — orchestrates scanning files, applying rules, and computing metrics
// ─────────────────────────────────────────────────────────────────────────────

import fs from 'fs';
import path from 'path';
import { glob } from 'glob';
import {
  AnalysisReport,
  EcoLintConfig,
  Finding,
  ReportSummary,
  Severity,
} from './types';
import { getRulesForFile } from './rules/index';
import { loadConfig, resolveRuleSeverity } from './config';
import { parseIgnoreDirectives, isSuppressed } from './ignore-comments';
import { computeEcoScore } from './scoring';

export interface AnalyzerOptions {
  /** Root path to scan (file or directory) */
  targetPath: string;
  /** Minimum severity to include in results */
  minSeverity?: Severity;
  /** Override config (skips auto-load if provided) */
  config?: EcoLintConfig;
}

const SEVERITY_ORDER: Record<Severity, number> = { error: 3, warn: 2, info: 1 };

/** File patterns to include in the scan */
const INCLUDE_PATTERNS = [
  '**/Dockerfile',
  '**/Dockerfile.*',
  '**/package.json',
  '**/package*.json',
  '**/.github/workflows/*.yml',
  '**/.github/workflows/*.yaml',
  '**/docker-compose*.yml',
  '**/docker-compose*.yaml',
  '**/compose.yml',
  '**/compose.yaml',
  '**/requirements*.txt',
  '**/*.yml',
  '**/*.yaml',
];

/** Directories to always ignore */
const EXCLUDE_PATTERNS = [
  '**/node_modules/**',
  '**/dist/**',
  '**/build/**',
  '**/.git/**',
  '**/.eco-lint/**',
];

// ─── Summary computation ──────────────────────────────────────────────────────

function computeSummary(findings: Finding[]): ReportSummary {
  const summary: ReportSummary = {
    total: findings.length,
    errors: 0,
    warnings: 0,
    infos: 0,
    autoFixable: 0,
    totalCo2GramsSaved: 0,
    totalEnergyWhSaved: 0,
    totalBuildTimeSavedSeconds: 0,
    totalImageSizeMbSaved: 0,
  };

  for (const f of findings) {
    if (f.severity === 'error') summary.errors++;
    else if (f.severity === 'warn') summary.warnings++;
    else summary.infos++;

    if (f.autoFixable) summary.autoFixable++;
    summary.totalCo2GramsSaved         += f.impact.co2GramsSaved         ?? 0;
    summary.totalEnergyWhSaved         += f.impact.energyWhSaved         ?? 0;
    summary.totalBuildTimeSavedSeconds += f.impact.buildTimeSavedSeconds ?? 0;
    summary.totalImageSizeMbSaved      += f.impact.imageSizeMbSaved      ?? 0;
  }

  return summary;
}

// ─── File collection ──────────────────────────────────────────────────────────

async function collectFiles(targetPath: string, config: EcoLintConfig): Promise<string[]> {
  const stat = fs.statSync(targetPath);

  if (stat.isFile()) {
    return [targetPath];
  }

  // Build ignore list from config + defaults
  const ignoreGlobs = [
    ...EXCLUDE_PATTERNS,
    ...(config.ignore ?? []).map(g => `**/${g}`),
  ];

  const files: string[] = [];
  for (const pattern of INCLUDE_PATTERNS) {
    const matches = await glob(pattern, {
      cwd: targetPath,
      absolute: true,
      ignore: ignoreGlobs,
      nodir: true,
    });
    files.push(...matches);
  }

  return [...new Set(files)];
}

// ─── Single-file analysis ─────────────────────────────────────────────────────

function analyzeFile(filePath: string, config: EcoLintConfig): Finding[] {
  let content: string;
  try {
    content = fs.readFileSync(filePath, 'utf-8');
  } catch {
    return [];
  }

  const rules = getRulesForFile(filePath);
  if (rules.length === 0) return [];

  // Parse inline ignore directives once per file
  const ignoreDirectives = parseIgnoreDirectives(content);

  const findings: Finding[] = [];

  for (const rule of rules) {
    try {
      const rawFindings = rule.analyze(filePath, content);
      for (const f of rawFindings) {
        // Apply config severity overrides
        const resolvedSeverity = resolveRuleSeverity(rule.id, f.severity, config);
        if (resolvedSeverity === null) continue; // rule disabled in config

        // Apply inline ignore comments
        if (isSuppressed(f.ruleId, f.line, ignoreDirectives)) continue;

        findings.push({ ...f, severity: resolvedSeverity });
      }
    } catch (err) {
      console.error(`  Rule ${rule.id} threw an error on ${filePath}:`, err);
    }
  }

  return findings;
}

// ─── Auto-fix ────────────────────────────────────────────────────────────────

/**
 * Apply auto-fixes to all fixable findings.
 * Returns list of files that were modified (relative to cwd).
 */
export function applyFixes(files: string[]): string[] {
  const fixedFiles: string[] = [];

  for (const filePath of files) {
    let content: string;
    try {
      content = fs.readFileSync(filePath, 'utf-8');
    } catch {
      continue;
    }

    const rules = getRulesForFile(filePath);
    let modified = content;
    let changed = false;

    for (const rule of rules) {
      if (!rule.fix) continue;
      try {
        const result = rule.fix(filePath, modified);
        if (result !== null) {
          modified = result;
          changed = true;
        }
      } catch (err) {
        console.error(`  Fix rule ${rule.id} threw on ${filePath}:`, err);
      }
    }

    if (changed) {
      fs.writeFileSync(filePath, modified, 'utf-8');
      fixedFiles.push(path.relative(process.cwd(), filePath));
    }
  }

  return fixedFiles;
}

// ─── History ─────────────────────────────────────────────────────────────────

export function saveHistory(report: AnalysisReport, reportDir: string): void {
  try {
    if (!fs.existsSync(reportDir)) {
      fs.mkdirSync(reportDir, { recursive: true });
    }

    const historyFile = path.join(reportDir, 'history.json');
    let history: object[] = [];

    if (fs.existsSync(historyFile)) {
      try {
        history = JSON.parse(fs.readFileSync(historyFile, 'utf-8'));
      } catch { /* start fresh */ }
    }

    history.push({
      timestamp: report.timestamp,
      score: report.ecoScore?.score ?? 0,
      grade: report.ecoScore?.grade ?? 'F',
      errors: report.summary.errors,
      warnings: report.summary.warnings,
      infos: report.summary.infos,
      totalCo2GramsSaved: report.summary.totalCo2GramsSaved,
    });

    // Keep last 90 entries
    if (history.length > 90) history = history.slice(-90);

    fs.writeFileSync(historyFile, JSON.stringify(history, null, 2));
  } catch { /* don't crash the CLI on history errors */ }
}

export function loadHistory(reportDir: string): object[] {
  try {
    const historyFile = path.join(reportDir, 'history.json');
    if (!fs.existsSync(historyFile)) return [];
    return JSON.parse(fs.readFileSync(historyFile, 'utf-8'));
  } catch {
    return [];
  }
}

// ─── Main analysis entry point ────────────────────────────────────────────────

/**
 * Run the full analysis and return a structured report.
 * Files are analyzed in parallel for speed.
 */
export async function analyze(options: AnalyzerOptions): Promise<AnalysisReport> {
  const { targetPath, minSeverity = 'info' } = options;
  const absTarget = path.resolve(targetPath);

  // Load config
  const config = options.config ?? loadConfig(absTarget);

  // Collect files
  const files = await collectFiles(absTarget, config);

  // Analyze all files in parallel
  const allFindingsNested = await Promise.all(
    files.map(async (filePath) => analyzeFile(filePath, config))
  );
  const allFindings = allFindingsNested.flat();

  // Filter by minimum severity
  const minLevel = SEVERITY_ORDER[minSeverity];
  const filtered = allFindings.filter(f => SEVERITY_ORDER[f.severity] >= minLevel);

  // Sort: errors first, then by file
  filtered.sort((a, b) => {
    const severityDiff = SEVERITY_ORDER[b.severity] - SEVERITY_ORDER[a.severity];
    if (severityDiff !== 0) return severityDiff;
    return a.file.localeCompare(b.file);
  });

  const report: AnalysisReport = {
    timestamp: new Date().toISOString(),
    targetPath: absTarget,
    filesScanned: files.map(f => path.relative(process.cwd(), f)),
    findings: filtered,
    summary: computeSummary(filtered),
  };

  // Attach eco score
  report.ecoScore = computeEcoScore(report);

  // Save history if reportDir configured
  const reportDir = config.reportDir;
  if (reportDir) {
    saveHistory(report, path.resolve(absTarget, reportDir));
  }

  return report;
}
