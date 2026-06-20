// ─────────────────────────────────────────────────────────────────────────────
// Shared types for the Eco-Footprint Linter
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Environmental & performance impact estimates for a single fix.
 */
export interface ImpactMetrics {
  /** Grams of CO2 saved per year (estimated) */
  co2GramsSaved?: number;
  /** Watt-hours of energy saved per year (estimated) */
  energyWhSaved?: number;
  /** Seconds saved per CI build run */
  buildTimeSavedSeconds?: number;
  /** MB reduced from Docker image */
  imageSizeMbSaved?: number;
  /** Human-readable description of the estimated impact */
  description: string;
}

/** Severity level of a linting finding */
export type Severity = 'error' | 'warn' | 'info';

/**
 * A single linting finding produced by a rule.
 */
export interface Finding {
  /** Unique rule identifier, e.g. "docker/large-base-image" */
  ruleId: string;
  severity: Severity;
  /** Short description of the problem */
  message: string;
  /** Actionable suggestion to fix the problem */
  suggestion: string;
  /** Relative path of the file that triggered this finding */
  file: string;
  /** Line number (1-based) where the issue was found, if applicable */
  line?: number;
  /** Estimated environmental/performance impact of applying the fix */
  impact: ImpactMetrics;
  /** Whether this finding can be auto-fixed with --fix */
  autoFixable: boolean;
}

/**
 * A linting rule that can analyze a file and optionally produce a fix.
 */
export interface Rule {
  /** Unique identifier for this rule */
  id: string;
  /** Human-readable description */
  description: string;
  /** RegExp matched against the file name/path to decide if this rule applies */
  filePattern: RegExp;
  /**
   * Analyze file content and return findings.
   * @param filePath - Path to the file being analyzed
   * @param content  - Raw file content
   */
  analyze(filePath: string, content: string): Finding[];
  /**
   * Apply auto-fix to the file content.
   * @returns New file content with fixes applied, or null if no fix is possible.
   */
  fix?(filePath: string, content: string): string | null;
}

/** Aggregated summary of a full analysis run */
export interface ReportSummary {
  total: number;
  errors: number;
  warnings: number;
  infos: number;
  autoFixable: number;
  totalCo2GramsSaved: number;
  totalEnergyWhSaved: number;
  totalBuildTimeSavedSeconds: number;
  totalImageSizeMbSaved: number;
}

/**
 * The full analysis report produced by the Analyzer.
 */
export interface AnalysisReport {
  /** ISO timestamp of when the analysis was run */
  timestamp: string;
  /** The path that was analyzed */
  targetPath: string;
  /** All files that were scanned */
  filesScanned: string[];
  /** All findings from all rules */
  findings: Finding[];
  summary: ReportSummary;
  /** Eco score (A–F) computed from the findings */
  ecoScore?: EcoScore;
}

// ─── Config ──────────────────────────────────────────────────────────────────

export type RuleSeverityConfig = Severity | 'off';

export interface EcoLintConfig {
  /** Extend a built-in preset: "eco-lint:recommended" | "eco-lint:strict" */
  extends?: string | string[];
  /** Override rule severities or disable rules */
  rules?: Record<string, RuleSeverityConfig>;
  /** Glob patterns for paths to ignore */
  ignore?: string[];
  /** Directory to store scan history for the dashboard */
  reportDir?: string;
}

// ─── Eco Score ───────────────────────────────────────────────────────────────

export type EcoGrade = 'A' | 'B' | 'C' | 'D' | 'F';

export interface EcoScore {
  grade: EcoGrade;
  /** 0–100 numeric score */
  score: number;
  label: string;
  color: string;
}

// ─── Dashboard History ───────────────────────────────────────────────────────

export interface HistoryEntry {
  timestamp: string;
  score: number;
  grade: EcoGrade;
  errors: number;
  warnings: number;
  infos: number;
  totalCo2GramsSaved: number;
}
