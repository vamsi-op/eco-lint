#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// eco-lint CLI entry point
// ─────────────────────────────────────────────────────────────────────────────

import { Command } from 'commander';
import path from 'path';
import fs from 'fs';
import { analyze, applyFixes } from './analyzer';
import { formatCliReport, formatFixSummary } from './formatter/cli-output';
import { formatJsonReport } from './formatter/json-output';
import { formatHtmlReport } from './formatter/html-output';
import { formatGithubReport } from './formatter/github-output';
import { generateSvgBadge } from './scoring';
import { generateDefaultConfig } from './config';
import { Severity } from './types';

const pkg = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf-8')
);

const program = new Command();

program
  .name('eco-lint')
  .description('🌱 Analyze project files for eco-friendly improvements')
  .version(pkg.version)
  .argument('[path]', 'Directory or file to analyze', '.')
  .option('--fix',                 'Automatically apply safe fixes to files')
  .option('--format <format>',     'Output format: cli | json | html | github', 'cli')
  .option('--output <file>',       'Write report to a file')
  .option('--severity <level>',    'Minimum severity: error | warn | info', 'info')
  .option('--badge [file]',        'Generate SVG eco-score badge')
  .option('--summary',             'Show only the summary section')
  .action(async (targetPath: string, options: {
    fix: boolean;
    format: string;
    output?: string;
    severity: string;
    badge?: boolean | string;
    summary: boolean;
  }) => {
    const absPath = path.resolve(targetPath);

    // ── Validate ──────────────────────────────────────────────────────────────
    const validFormats = ['cli', 'json', 'html', 'github'];
    if (!validFormats.includes(options.format)) {
      console.error(`❌  Unknown format: "${options.format}". Must be one of: ${validFormats.join(', ')}`);
      process.exit(1);
    }

    const validSeverities: Severity[] = ['error', 'warn', 'info'];
    if (!validSeverities.includes(options.severity as Severity)) {
      console.error(`❌  Unknown severity: "${options.severity}". Must be: error | warn | info`);
      process.exit(1);
    }

    if (!fs.existsSync(absPath)) {
      console.error(`❌  Path not found: ${absPath}`);
      process.exit(1);
    }

    // ── Scan ──────────────────────────────────────────────────────────────────
    if (options.format === 'cli') {
      const chalk = (await import('chalk')).default;
      console.log(chalk.gray(`\n  eco-lint v${pkg.version} — scanning ${absPath} …`));
    }

    let report;
    try {
      report = await analyze({ targetPath: absPath, minSeverity: options.severity as Severity });
    } catch (err) {
      console.error('❌  Analysis failed:', err);
      process.exit(1);
    }

    // ── Apply fixes ───────────────────────────────────────────────────────────
    if (options.fix) {
      const fixedFiles = applyFixes(
        report.filesScanned.map(f => path.resolve(process.cwd(), f))
      );
      if (options.format === 'cli') {
        console.log(formatFixSummary(fixedFiles));
      }
      report = await analyze({ targetPath: absPath, minSeverity: options.severity as Severity });
    }

    // ── Generate badge ────────────────────────────────────────────────────────
    if (options.badge !== undefined && report.ecoScore) {
      const badgeFile = typeof options.badge === 'string' ? options.badge : 'eco-badge.svg';
      const svg = generateSvgBadge(report.ecoScore);
      fs.writeFileSync(badgeFile, svg, 'utf-8');
      if (options.format === 'cli') {
        const chalk = (await import('chalk')).default;
        console.log(chalk.green(`  🏷  Badge written to: ${badgeFile}`));
      }
    }

    // ── Format output ─────────────────────────────────────────────────────────
    let output: string;
    switch (options.format) {
      case 'json':   output = formatJsonReport(report); break;
      case 'html':   output = formatHtmlReport(report); break;
      case 'github': output = formatGithubReport(report, report.ecoScore); break;
      default:       output = formatCliReport(report); break;
    }

    if (options.output) {
      fs.writeFileSync(options.output, output, 'utf-8');
      if (options.format === 'cli') {
        console.log(`\n  📝  Report written to: ${options.output}\n`);
      } else {
        console.log(`Report written to: ${options.output}`);
      }
    } else {
      process.stdout.write(output);
    }

    if (report.summary.errors > 0) process.exit(1);
  });

// ─── Init subcommand ──────────────────────────────────────────────────────────

program
  .command('init')
  .description('Scaffold a .eco-lintrc.json config file in the current directory')
  .action(() => {
    const dest = path.resolve(process.cwd(), '.eco-lintrc.json');
    if (fs.existsSync(dest)) {
      console.log(`⚠  .eco-lintrc.json already exists at ${dest}`);
      process.exit(0);
    }
    fs.writeFileSync(dest, generateDefaultConfig(), 'utf-8');
    console.log(`✅  Created .eco-lintrc.json`);
    console.log('   Edit it to customize rules and ignore patterns.');
  });

// ─── Serve subcommand (dashboard) ────────────────────────────────────────────

program
  .command('serve')
  .description('Launch the real-time eco-lint web dashboard')
  .argument('[path]', 'Directory to analyze and watch', '.')
  .option('--port <port>', 'Dashboard port', '4321')
  .option('--no-open', 'Do not auto-open the browser')
  .action(async (targetPath: string, options: { port: string; open: boolean }) => {
    const absPath = path.resolve(targetPath);
    const port = parseInt(options.port, 10);
    const { startDashboardServer } = await import('./server/index');
    await startDashboardServer(absPath, port, options.open !== false);
  });

program.parse(process.argv);
