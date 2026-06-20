// ─────────────────────────────────────────────────────────────────────────────
// Dockerfile linting rules
// ─────────────────────────────────────────────────────────────────────────────

import path from 'path';
import { Finding, Rule } from '../types';
import { parseDockerfile, parseFromImage } from '../parsers/dockerfile';
import {
  impactMultiStageBuild,
  impactAlpineImage,
  impactCombineRunLayers,
  impactBuildCacheMount,
} from '../metrics/impact';

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Base images that are already slim/minimal */
const SLIM_IMAGES = new Set([
  'alpine', 'scratch', 'distroless',
]);

/** Tags that indicate a slim image variant */
const SLIM_TAGS = ['alpine', 'slim', 'distroless', 'bullseye-slim', 'bookworm-slim'];

function isSlimImage(image: string, tag: string): boolean {
  const imageLower = image.toLowerCase();
  const tagLower = tag.toLowerCase();
  if (SLIM_IMAGES.has(imageLower)) return true;
  if (SLIM_TAGS.some(s => tagLower.includes(s))) return true;
  if (SLIM_TAGS.some(s => imageLower.includes(s))) return true;
  return false;
}

// ─── Rule: docker/no-multi-stage ────────────────────────────────────────────

const noMultiStageRule: Rule = {
  id: 'docker/no-multi-stage',
  description: 'Recommends multi-stage builds to reduce final image size',
  filePattern: /Dockerfile/i,

  analyze(filePath, content): Finding[] {
    const instructions = parseDockerfile(content);
    const fromInstructions = instructions.filter(i => i.name === 'FROM');

    // Multi-stage = more than one FROM or at least one AS alias
    const hasMultiStage =
      fromInstructions.length > 1 ||
      fromInstructions.some(f => parseFromImage(f.args).alias !== null);

    if (hasMultiStage) return [];

    const fromInstr = fromInstructions[0];
    return [
      {
        ruleId: this.id,
        severity: 'warn',
        message: 'Dockerfile uses a single-stage build',
        suggestion:
          'Use multi-stage builds to separate build dependencies from the final runtime image. ' +
          'Example: `FROM node:20-alpine AS builder` then `FROM node:20-alpine` to copy only artifacts.',
        file: path.relative(process.cwd(), filePath),
        line: fromInstr?.line,
        impact: impactMultiStageBuild(),
        autoFixable: false,
      },
    ];
  },
};

// ─── Rule: docker/large-base-image ──────────────────────────────────────────

const largeBaseImageRule: Rule = {
  id: 'docker/large-base-image',
  description: 'Recommends Alpine or slim base images to reduce image size',
  filePattern: /Dockerfile/i,

  analyze(filePath, content): Finding[] {
    const instructions = parseDockerfile(content);
    const findings: Finding[] = [];

    for (const instr of instructions) {
      if (instr.name !== 'FROM') continue;
      const { image, tag, alias } = parseFromImage(instr.args);

      // Skip scratch / already slim
      if (image === 'scratch') continue;
      if (isSlimImage(image, tag)) continue;

      // In multi-stage builds, only warn about the final stage (no alias or last FROM)
      const fromInstructions = instructions.filter(i => i.name === 'FROM');
      const isFinalStage = instr === fromInstructions[fromInstructions.length - 1];
      if (!isFinalStage && alias !== null) continue; // skip builder stages

      findings.push({
        ruleId: this.id,
        severity: 'warn',
        message: `Large base image detected: \`${image}:${tag}\``,
        suggestion:
          `Switch to \`${image}:${tag}-alpine\` or \`${image}:${tag}-slim\` to significantly reduce image size. ` +
          `For example, node:20 (~1 GB) vs node:20-alpine (~7 MB).`,
        file: path.relative(process.cwd(), filePath),
        line: instr.line,
        impact: impactAlpineImage(),
        autoFixable: true,
      });
    }

    return findings;
  },

  fix(_filePath, content): string | null {
    const lines = content.split(/\r?\n/);
    let changed = false;

    const result = lines.map(line => {
      const trimmed = line.trim();
      if (!trimmed.toUpperCase().startsWith('FROM ')) return line;

      const argsMatch = line.match(/^(\s*FROM\s+)(\S+)(.*)/i);
      if (!argsMatch) return line;

      const prefix = argsMatch[1];
      const imageStr = argsMatch[2];
      const rest = argsMatch[3];

      // Parse image:tag
      const colonIdx = imageStr.lastIndexOf(':');
      let image: string, tag: string;
      if (colonIdx > 0 && !imageStr.startsWith('sha')) {
        image = imageStr.slice(0, colonIdx);
        tag = imageStr.slice(colonIdx + 1);
      } else {
        image = imageStr;
        tag = 'latest';
      }

      if (isSlimImage(image, tag)) return line;
      if (image === 'scratch') return line;

      // Append -alpine to the tag if not already slim
      const newTag = tag === 'latest' ? 'alpine' : `${tag}-alpine`;
      changed = true;
      return `${prefix}${image}:${newTag}${rest}`;
    });

    return changed ? result.join('\n') : null;
  },
};

// ─── Rule: docker/many-run-layers ───────────────────────────────────────────

const manyRunLayersRule: Rule = {
  id: 'docker/many-run-layers',
  description: 'Recommends combining RUN instructions to reduce image layers',
  filePattern: /Dockerfile/i,

  analyze(filePath, content): Finding[] {
    const instructions = parseDockerfile(content);
    const runInstructions = instructions.filter(i => i.name === 'RUN');

    if (runInstructions.length <= 3) return [];

    return [
      {
        ruleId: this.id,
        severity: 'warn',
        message: `Found ${runInstructions.length} separate RUN instructions`,
        suggestion:
          `Combine consecutive RUN instructions using \`&&\\\n  \` to reduce the number of image layers. ` +
          `Each RUN creates a new layer that adds to the final image size.`,
        file: path.relative(process.cwd(), filePath),
        line: runInstructions[0]?.line,
        impact: impactCombineRunLayers(runInstructions.length),
        autoFixable: true,
      },
    ];
  },

  fix(_filePath, content): string | null {
    const lines = content.split(/\r?\n/);
    const result: string[] = [];
    let i = 0;
    let changed = false;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (trimmed.toUpperCase().startsWith('RUN ')) {
        // Collect consecutive RUN instructions
        const runLines: string[] = [line];
        let j = i + 1;

        while (j < lines.length) {
          const next = lines[j].trim();
          if (next.toUpperCase().startsWith('RUN ')) {
            runLines.push(lines[j]);
            j++;
          } else if (!next || next.startsWith('#')) {
            // skip blanks/comments between RUN instructions
            j++;
          } else {
            break;
          }
        }

        if (runLines.length > 1) {
          changed = true;
          // Strip "RUN " prefix and join with && \
          const commands = runLines.map(l => l.replace(/^\s*RUN\s+/i, '').trim());
          result.push('RUN ' + commands.join(' \\\n  && '));
          i = j;
          continue;
        }
      }

      result.push(line);
      i++;
    }

    return changed ? result.join('\n') : null;
  },
};

// ─── Rule: docker/no-cache-mount ────────────────────────────────────────────

const noCacheMountRule: Rule = {
  id: 'docker/no-cache-mount',
  description: 'Recommends --mount=type=cache to speed up package installs',
  filePattern: /Dockerfile/i,

  analyze(filePath, content): Finding[] {
    const instructions = parseDockerfile(content);
    const findings: Finding[] = [];

    const packageInstallPatterns = [
      /\bapt(?:-get)?\s+install\b/,
      /\bapk\s+add\b/,
      /\byum\s+install\b/,
      /\bnpm\s+(install|ci)\b/,
      /\byarn\s+(install|add)\b/,
      /\bpip\s+install\b/,
      /\bpnpm\s+install\b/,
    ];

    for (const instr of instructions) {
      if (instr.name !== 'RUN') continue;
      if (instr.args.includes('--mount=type=cache')) continue;

      const matchedPattern = packageInstallPatterns.find(p => p.test(instr.args));
      if (!matchedPattern) continue;

      findings.push({
        ruleId: this.id,
        severity: 'info',
        message: `Package install in RUN instruction without build cache mount (line ${instr.line})`,
        suggestion:
          `Add \`--mount=type=cache\` to avoid re-downloading packages on every build. ` +
          `Example: \`RUN --mount=type=cache,target=/root/.npm npm ci\``,
        file: path.relative(process.cwd(), filePath),
        line: instr.line,
        impact: impactBuildCacheMount(),
        autoFixable: false,
      });
    }

    return findings;
  },
};

// ─────────────────────────────────────────────────────────────────────────────

export const dockerfileRules: Rule[] = [
  noMultiStageRule,
  largeBaseImageRule,
  manyRunLayersRule,
  noCacheMountRule,
];

