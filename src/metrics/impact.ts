// ─────────────────────────────────────────────────────────────────────────────
// Impact metrics: environmental & performance cost estimates
//
// Sources / methodology:
//  - Data center average PUE: 1.58 (Uptime Institute 2022)
//  - Global average grid carbon intensity: 233 gCO2/kWh (IEA 2022)
//  - CI build energy: ~0.1–0.3 Wh per build-minute on a shared runner
//  - Docker pull bandwidth: ~5 kJ per GB transferred
// ─────────────────────────────────────────────────────────────────────────────

import { ImpactMetrics } from '../types';

/** Grams of CO2 per kWh of electricity (global average, IEA 2022) */
export const CO2_GRAMS_PER_KWH = 233;

/** Average CI build-minutes per day for a small team */
const AVG_BUILDS_PER_DAY = 20;
const DAYS_PER_YEAR = 365;
const BUILDS_PER_YEAR = AVG_BUILDS_PER_DAY * DAYS_PER_YEAR; // 7300

/** Energy (Wh) used per minute of CI runner time */
const WH_PER_CI_MINUTE = 0.2;

/**
 * Convert Wh saved → grams of CO2 saved.
 */
export function whToGramsCo2(wh: number): number {
  return (wh / 1000) * CO2_GRAMS_PER_KWH;
}

// ─────────────────────────────────────────────────────────────────────────────
// Pre-computed impact estimates per rule
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Switching to a multi-stage Docker build:
 * - Reduces image size by ~60% on average
 * - Faster pulls save time across all builds
 */
export function impactMultiStageBuild(): ImpactMetrics {
  // Assume 500 MB saved per image, pulled 2× per build
  const imageSizeMbSaved = 500;
  const gbSavedPerBuild = (imageSizeMbSaved / 1024) * 2;
  // Network transfer ~0.003 kWh per GB
  const whSavedPerBuild = gbSavedPerBuild * 0.003 * 1000;
  const totalWhSaved = whSavedPerBuild * BUILDS_PER_YEAR;
  return {
    co2GramsSaved: Math.round(whToGramsCo2(totalWhSaved)),
    energyWhSaved: Math.round(totalWhSaved),
    imageSizeMbSaved,
    description: `~${imageSizeMbSaved} MB image size reduction, saving ~${Math.round(whToGramsCo2(totalWhSaved))} g CO₂/year`,
  };
}

/**
 * Switching base image to Alpine / slim variant:
 * - Reduces image from ~1 GB (node:20) to ~7 MB (node:20-alpine)
 */
export function impactAlpineImage(): ImpactMetrics {
  const imageSizeMbSaved = 900;
  const gbSavedPerBuild = (imageSizeMbSaved / 1024) * 2;
  const whSavedPerBuild = gbSavedPerBuild * 0.003 * 1000;
  const totalWhSaved = whSavedPerBuild * BUILDS_PER_YEAR;
  return {
    co2GramsSaved: Math.round(whToGramsCo2(totalWhSaved)),
    energyWhSaved: Math.round(totalWhSaved),
    imageSizeMbSaved,
    description: `~${imageSizeMbSaved} MB smaller image (Alpine), saving ~${Math.round(whToGramsCo2(totalWhSaved))} g CO₂/year`,
  };
}

/**
 * Combining RUN layers reduces the number of intermediate layers,
 * shrinks the final image, and slightly speeds up builds.
 */
export function impactCombineRunLayers(layerCount: number): ImpactMetrics {
  const excessLayers = Math.max(0, layerCount - 2);
  const imageSizeMbSaved = excessLayers * 5; // ~5 MB overhead per layer
  const buildTimeSavedSeconds = excessLayers * 2;
  const whSavedPerBuild = (buildTimeSavedSeconds / 60) * WH_PER_CI_MINUTE;
  const totalWhSaved = whSavedPerBuild * BUILDS_PER_YEAR;
  return {
    co2GramsSaved: Math.round(whToGramsCo2(totalWhSaved)),
    energyWhSaved: Math.round(totalWhSaved),
    buildTimeSavedSeconds,
    imageSizeMbSaved,
    description: `Combining ${excessLayers} excess RUN layers saves ~${buildTimeSavedSeconds}s per build`,
  };
}

/**
 * Adding --mount=type=cache to RUN commands avoids re-downloading
 * packages on every build.
 */
export function impactBuildCacheMount(): ImpactMetrics {
  // Average package download: ~50 MB, skip on 80% of builds
  const buildTimeSavedSeconds = 30;
  const whSavedPerBuild = (buildTimeSavedSeconds / 60) * WH_PER_CI_MINUTE;
  const totalWhSaved = whSavedPerBuild * BUILDS_PER_YEAR;
  return {
    co2GramsSaved: Math.round(whToGramsCo2(totalWhSaved)),
    energyWhSaved: Math.round(totalWhSaved),
    buildTimeSavedSeconds,
    description: `Build cache avoids re-downloading packages, saving ~${buildTimeSavedSeconds}s per build`,
  };
}

/**
 * Adding CI dependency caching (e.g., actions/cache for node_modules):
 * - Typically saves 60–90% of dependency install time
 */
export function impactCiCaching(): ImpactMetrics {
  const buildTimeSavedSeconds = 120; // 2 min saved per build
  const whSavedPerBuild = (buildTimeSavedSeconds / 60) * WH_PER_CI_MINUTE;
  const totalWhSaved = whSavedPerBuild * BUILDS_PER_YEAR;
  return {
    co2GramsSaved: Math.round(whToGramsCo2(totalWhSaved)),
    energyWhSaved: Math.round(totalWhSaved),
    buildTimeSavedSeconds,
    description: `CI caching saves ~${buildTimeSavedSeconds}s per build (${Math.round(whToGramsCo2(totalWhSaved))} g CO₂/year)`,
  };
}

/**
 * Adding timeout-minutes prevents runaway jobs from wasting runner time.
 */
export function impactJobTimeout(): ImpactMetrics {
  // Assume 1 runaway build per week, lasting 60 min extra
  const wasted_wh_per_year = 52 * 60 * WH_PER_CI_MINUTE;
  return {
    co2GramsSaved: Math.round(whToGramsCo2(wasted_wh_per_year)),
    energyWhSaved: Math.round(wasted_wh_per_year),
    buildTimeSavedSeconds: 3600,
    description: `Prevents runaway jobs from wasting CI runner energy (~${Math.round(whToGramsCo2(wasted_wh_per_year))} g CO₂/year)`,
  };
}

/**
 * Removing a heavy npm dependency (e.g., moment → dayjs):
 * - Reduces bundle size, faster installs, less bandwidth
 */
export function impactHeavyDependency(packageName: string, savingKb: number): ImpactMetrics {
  // Smaller bundle = less data transferred per npm install
  const gbSaved = (savingKb / 1024 / 1024) * BUILDS_PER_YEAR;
  const whSaved = gbSaved * 0.003 * 1000;
  return {
    co2GramsSaved: Math.round(whToGramsCo2(whSaved)),
    energyWhSaved: Math.round(whSaved),
    description: `Replacing ${packageName} saves ~${savingKb} KB per install`,
  };
}

/**
 * Running npm dedupe: removes duplicate transitive dependencies.
 */
export function impactNpmDedupe(): ImpactMetrics {
  // Assume 10 MB savings in node_modules across builds
  const buildTimeSavedSeconds = 5;
  const whSaved = (buildTimeSavedSeconds / 60) * WH_PER_CI_MINUTE * BUILDS_PER_YEAR;
  return {
    co2GramsSaved: Math.round(whToGramsCo2(whSaved)),
    energyWhSaved: Math.round(whSaved),
    buildTimeSavedSeconds,
    description: `npm dedupe reduces node_modules size and install time`,
  };
}

/**
 * Specifying engines field enforces LTS Node.js versions which
 * have better performance and security.
 */
export function impactEnginesField(): ImpactMetrics {
  return {
    co2GramsSaved: 10,
    energyWhSaved: 43,
    description: `Enforcing LTS Node.js ensures optimal runtime efficiency`,
  };
}
