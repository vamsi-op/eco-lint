// ─────────────────────────────────────────────────────────────────────────────
// JSON formatter — outputs structured analysis report as JSON
// ─────────────────────────────────────────────────────────────────────────────

import { AnalysisReport } from '../types';

/**
 * Serialize the full analysis report to a formatted JSON string.
 */
export function formatJsonReport(report: AnalysisReport): string {
  return JSON.stringify(report, null, 2);
}
