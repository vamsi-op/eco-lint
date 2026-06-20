// ─────────────────────────────────────────────────────────────────────────────
// Eco Score — grade A–F computed from analysis findings
// ─────────────────────────────────────────────────────────────────────────────

import { AnalysisReport, EcoGrade, EcoScore } from './types';

interface GradeTier {
  minScore: number;
  grade: EcoGrade;
  label: string;
  color: string;
  emoji: string;
}

const TIERS: GradeTier[] = [
  { minScore: 90, grade: 'A', label: 'Excellent',  color: '#3fb950', emoji: '🌟' },
  { minScore: 75, grade: 'B', label: 'Good',        color: '#79c0ff', emoji: '✅' },
  { minScore: 55, grade: 'C', label: 'Fair',        color: '#ffd93d', emoji: '⚡' },
  { minScore: 35, grade: 'D', label: 'Poor',        color: '#ff9800', emoji: '⚠️' },
  { minScore: 0,  grade: 'F', label: 'Critical',    color: '#ff6b6b', emoji: '🔴' },
];

/**
 * Compute an A–F eco score from an analysis report.
 *
 * Scoring formula:
 *   Start at 100
 *   - 20 points per error
 *   - 8 points per warning
 *   - 2 points per info
 *   Clamped to [0, 100]
 */
export function computeEcoScore(report: AnalysisReport): EcoScore {
  const { summary } = report;
  const raw =
    100 -
    summary.errors * 20 -
    summary.warnings * 8 -
    summary.infos * 2;
  const score = Math.max(0, Math.min(100, raw));

  const tier = TIERS.find(t => score >= t.minScore) ?? TIERS[TIERS.length - 1];

  return {
    grade: tier.grade,
    score,
    label: tier.label,
    color: tier.color,
  };
}

// ─── SVG Badge ────────────────────────────────────────────────────────────────

/**
 * Generate a shields.io-style SVG badge embedding the eco grade.
 * Drop the output into your README: `![eco-score](eco-badge.svg)`
 */
export function generateSvgBadge(ecoScore: EcoScore): string {
  const left = 'eco-score';
  const right = ecoScore.grade;
  const leftW = 72;
  const rightW = 38;
  const totalW = leftW + rightW;
  const color = ecoScore.color;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="20" role="img" aria-label="${left}: ${right}">
  <title>${left}: ${right}</title>
  <linearGradient id="s" x2="0" y2="100%">
    <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>
    <stop offset="1" stop-opacity=".1"/>
  </linearGradient>
  <clipPath id="r">
    <rect width="${totalW}" height="20" rx="3" fill="#fff"/>
  </clipPath>
  <g clip-path="url(#r)">
    <rect width="${leftW}" height="20" fill="#555"/>
    <rect x="${leftW}" width="${rightW}" height="20" fill="${color}"/>
    <rect width="${totalW}" height="20" fill="url(#s)"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="DejaVu Sans,Verdana,Geneva,sans-serif" font-size="11">
    <text x="${leftW / 2}" y="14" fill="#010101" fill-opacity=".3">${left}</text>
    <text x="${leftW / 2}" y="13">${left}</text>
    <text x="${leftW + rightW / 2}" y="14" fill="#010101" fill-opacity=".3" font-weight="bold">${right}</text>
    <text x="${leftW + rightW / 2}" y="13" font-weight="bold">${right}</text>
  </g>
</svg>`;
}

/** Get tier info by grade for rendering */
export function getTierByGrade(grade: EcoGrade): GradeTier {
  return TIERS.find(t => t.grade === grade) ?? TIERS[TIERS.length - 1];
}
