// ─────────────────────────────────────────────────────────────────────────────
// Python requirements.txt linting rules
// ─────────────────────────────────────────────────────────────────────────────

import path from 'path';
import { Finding, Rule } from '../types';
import { parseRequirements } from '../parsers/python';

const REQUIREMENTS_PATTERN = /requirements[^/\\]*\.txt$/i;

// ─── Known heavy Python packages with lighter alternatives ───────────────────

interface HeavyPythonPackage {
  alternative: string;
  reason: string;
  savingMb: number;
}

const HEAVY_PYTHON_PACKAGES: Record<string, HeavyPythonPackage> = {
  tensorflow: {
    alternative: 'tensorflow-cpu (if GPU not needed)',
    reason: 'tensorflow pulls in GPU drivers/CUDA libs (~600MB). Use tensorflow-cpu for CPU-only workloads.',
    savingMb: 400,
  },
  torch: {
    alternative: 'torch (CPU-only build) or onnxruntime for inference',
    reason: 'The default PyTorch wheel includes CUDA support (~2GB). Use `--index-url https://download.pytorch.org/whl/cpu` for CPU-only.',
    savingMb: 1500,
  },
  scipy: {
    alternative: 'numpy directly if only linear algebra is needed',
    reason: 'scipy is ~35MB; if you only use np.linalg or basic stats, numpy alone suffices.',
    savingMb: 35,
  },
  pillow: {
    alternative: 'pillow-simd for performance, or sharp (JS) if cross-language',
    reason: 'pillow-simd is a drop-in replacement with 2–4× faster image ops.',
    savingMb: 0,
  },
  pandas: {
    alternative: 'polars or duckdb for large datasets',
    reason: 'pandas uses ~35MB and can be memory-heavy. polars is faster and more memory-efficient for large data.',
    savingMb: 0,
  },
  celery: {
    alternative: 'rq (Redis Queue) for simpler task queues',
    reason: 'celery + broker setup is heavy. For simple background tasks, rq is far lighter.',
    savingMb: 10,
  },
  'python-dateutil': {
    alternative: 'arrow or pendulum for date manipulation',
    reason: 'python-dateutil is slow for many operations. arrow/pendulum are more modern and efficient.',
    savingMb: 5,
  },
  boto3: {
    alternative: 'boto3 (ensure you only import needed clients)',
    reason: 'boto3 loads the entire AWS SDK. Import only what you need: `from boto3 import client; s3 = client(\'s3\')`',
    savingMb: 0,
  },
  requests: {
    alternative: 'httpx (async support) or the built-in urllib.request',
    reason: 'httpx supports both sync and async, has HTTP/2, and is more modern than requests.',
    savingMb: 5,
  },
  'beautifulsoup4': {
    alternative: 'lxml directly or parsel for scraping',
    reason: 'If you only need HTML parsing, lxml\'s built-in HTML parser is faster without bs4 overhead.',
    savingMb: 5,
  },
};

// ─── Rule: python/heavy-packages ─────────────────────────────────────────────

const heavyPackagesRule: Rule = {
  id: 'python/heavy-packages',
  description: 'Flags known heavy Python packages and suggests lighter alternatives',
  filePattern: REQUIREMENTS_PATTERN,

  analyze(filePath, content): Finding[] {
    const reqs = parseRequirements(content);
    const findings: Finding[] = [];

    for (const req of reqs) {
      const info = HEAVY_PYTHON_PACKAGES[req.name];
      if (!info) continue;

      findings.push({
        ruleId: this.id,
        severity: 'warn',
        message: `Heavy Python package detected: \`${req.name}\``,
        suggestion: `Consider: ${info.alternative}. ${info.reason}`,
        file: path.relative(process.cwd(), filePath),
        line: req.line,
        impact: {
          co2GramsSaved: info.savingMb > 0 ? Math.round(info.savingMb * 0.05) : 10,
          energyWhSaved: info.savingMb > 0 ? Math.round(info.savingMb * 0.2) : 40,
          imageSizeMbSaved: info.savingMb,
          description: info.savingMb > 0
            ? `Switching could save ~${info.savingMb}MB per install`
            : `Switching improves runtime performance`,
        },
        autoFixable: false,
      });
    }

    return findings;
  },
};

// ─── Rule: python/no-pinned-versions ─────────────────────────────────────────

const noPinnedVersionsRule: Rule = {
  id: 'python/no-pinned-versions',
  description: 'Recommends pinning all requirements to exact versions for reproducible installs',
  filePattern: REQUIREMENTS_PATTERN,

  analyze(filePath, content): Finding[] {
    const reqs = parseRequirements(content);
    const unpinned = reqs.filter(r => !r.isPinned);

    if (unpinned.length === 0) return [];

    // Only flag if there are many unpinned (avoid noise for dev requirements)
    const ratio = unpinned.length / Math.max(reqs.length, 1);
    if (ratio < 0.3 && unpinned.length < 3) return [];

    const examples = unpinned.slice(0, 3).map(r => `\`${r.name}\``).join(', ');

    return [
      {
        ruleId: this.id,
        severity: 'info',
        message: `${unpinned.length} unpinned dependencies in requirements.txt (e.g. ${examples})`,
        suggestion:
          `Pin all packages to exact versions (e.g. \`package==1.2.3\`) for reproducible builds. ` +
          `Run \`pip freeze > requirements.txt\` to pin current versions, or use \`pip-compile\` from pip-tools.`,
        file: path.relative(process.cwd(), filePath),
        impact: {
          buildTimeSavedSeconds: 10,
          co2GramsSaved: 15,
          energyWhSaved: 64,
          description: 'Pinned versions skip dependency resolution on every install',
        },
        autoFixable: false,
      },
    ];
  },
};

// ─────────────────────────────────────────────────────────────────────────────

export const pythonRules: Rule[] = [
  heavyPackagesRule,
  noPinnedVersionsRule,
];
