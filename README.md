# 🌱 eco-lint

> Analyze your project files for environmental impact — and fix them automatically.

[![eco-score](eco-badge.svg)](https://github.com/vamsi-op/eco-lint)
[![npm version](https://img.shields.io/npm/v/eco-lint.svg)](https://www.npmjs.com/package/eco-lint)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![GitHub Action](https://img.shields.io/badge/GitHub-Action-blue?logo=github)](action.yml)

**eco-lint** is a developer CLI tool that scans your `Dockerfile`, `package.json`, GitHub Actions workflows, Docker Compose files, and Python requirements — then tells you exactly how to reduce your project's CO₂ footprint, with **concrete energy savings estimates** and **one-command auto-fixes**.

---

## Features

- 🔍 **17 eco rules** across 5 file types
- 📊 **A–F eco score** for your project
- ⚡ **Auto-fix** — applies safe fixes in one command
- 🌍 **Impact estimates** — real CO₂, energy, and build time savings per finding
- 📈 **Live dashboard** — real-time web UI with trend charts
- 🔔 **GitHub PR annotations** — inline review comments on every PR
- ⚙️ **Config file** — `.eco-lintrc.json` with rule overrides and ignore patterns
- 🏷️ **SVG badge** — show your eco grade in your README
- 🔕 **Inline disable comments** — like eslint-disable

---

## Installation

```bash
# Global install (recommended)
npm install -g eco-lint

# Or run without installing
npx eco-lint .
```

---

## Quick Start

```bash
# Analyze current directory
eco-lint .

# Auto-fix all safe issues
eco-lint . --fix

# Open the real-time dashboard
eco-lint serve .

# Generate HTML report
eco-lint . --format html --output report.html

# Generate your README badge
eco-lint . --badge eco-badge.svg

# Set up config file
eco-lint init
```

---

## CLI Reference

### `eco-lint [path]` (default: analyze)

```
Options:
  --fix                Auto-apply safe fixes to files
  --format <format>    Output format: cli | json | html | github  [default: cli]
  --output <file>      Write report to file
  --severity <level>   Minimum severity: error | warn | info      [default: info]
  --badge [file]       Generate SVG eco-score badge               [default: eco-badge.svg]
  -V, --version        Show version
  -h, --help           Show help
```

### `eco-lint serve [path]`

Launches a local web dashboard with real-time scanning, trend charts, and a Fix All button.

```
Options:
  --port <port>   Dashboard port   [default: 4321]
  --no-open       Don't auto-open the browser
```

### `eco-lint init`

Scaffolds a `.eco-lintrc.json` config file in the current directory.

---

## Rules

### 🐳 Dockerfile (4 rules)

| Rule ID | Severity | Auto-fix | Description |
|---|---|---|---|
| `docker/no-multi-stage` | warn | — | Recommends multi-stage builds |
| `docker/large-base-image` | warn | ✅ | Switches to Alpine/slim images |
| `docker/many-run-layers` | warn | ✅ | Combines RUN commands with `&&` |
| `docker/no-cache-mount` | info | — | Recommends `--mount=type=cache` |

### 📦 package.json (4 rules)

| Rule ID | Severity | Auto-fix | Description |
|---|---|---|---|
| `npm/heavy-dependencies` | warn | — | Flags 10 known heavy packages |
| `npm/no-dedupe-hint` | info | — | Suggests `npm dedupe` |
| `npm/missing-engines` | info | ✅ | Adds `engines` field |
| `npm/use-ci-install` | info | ✅ | Replaces `npm install` → `npm ci` |

### ⚙️ GitHub Actions (4 rules)

| Rule ID | Severity | Auto-fix | Description |
|---|---|---|---|
| `ci/no-cache` | **error** | ✅ | Missing dependency cache |
| `ci/no-timeout` | warn | ✅ | Missing `timeout-minutes` |
| `ci/large-runner` | info | — | Expensive runners (Windows/macOS) |
| `ci/no-fail-fast` | info | — | `fail-fast: false` wastes resources |

### 🐙 Docker Compose (3 rules)

| Rule ID | Severity | Auto-fix | Description |
|---|---|---|---|
| `compose/no-resource-limits` | warn | — | Missing CPU/memory limits |
| `compose/privileged-mode` | **error** | — | `privileged: true` is wasteful |
| `compose/no-restart-policy` | info | — | Missing restart policy |

### 🐍 Python requirements.txt (2 rules)

| Rule ID | Severity | Auto-fix | Description |
|---|---|---|---|
| `python/heavy-packages` | warn | — | Flags tensorflow, torch, etc. |
| `python/no-pinned-versions` | info | — | Unpinned deps cause wasted re-installs |

---

## Config File (`.eco-lintrc.json`)

```json
{
  "extends": "eco-lint:recommended",
  "rules": {
    "ci/no-cache": "error",
    "docker/large-base-image": "warn",
    "ci/large-runner": "off"
  },
  "ignore": ["vendor/**", "legacy/**"],
  "reportDir": ".eco-lint"
}
```

**Available presets:**
- `eco-lint:recommended` — sensible defaults (used automatically if no config found)
- `eco-lint:strict` — all rules set to `error`

**Rule values:** `"error"` | `"warn"` | `"info"` | `"off"`

---

## Inline Disable Comments

Suppress specific findings per-file or per-line — just like eslint-disable:

```dockerfile
FROM node:20  # eco-lint-disable docker/large-base-image
```

```yaml
runs-on: windows-latest  # eco-lint-disable ci/large-runner
```

```dockerfile
# eco-lint-disable-next-line docker/no-cache-mount
RUN npm install
```

```python
# eco-lint-disable-file python/heavy-packages
tensorflow==2.15.0
```

---

## GitHub Actions Integration

Add eco-lint to your CI pipeline in 3 lines. It will post **inline PR annotations** for every finding.

```yaml
# .github/workflows/eco-lint.yml
name: Eco-Footprint Lint

on: [push, pull_request]

jobs:
  eco-lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: vamsi-op/eco-lint@v1
        with:
          path: '.'
          severity: 'warn'
          fail-on: 'error'
```

**Action inputs:**

| Input | Default | Description |
|---|---|---|
| `path` | `.` | Path to analyze |
| `severity` | `warn` | Minimum severity to report |
| `format` | `github` | Output format |
| `fail-on` | `error` | Exit non-zero when findings at this level exist |

**Action outputs:** `eco_grade`, `eco_score`, `findings_count`, `errors_count`

---

## Dashboard

```bash
eco-lint serve .
```

Opens at `http://localhost:4321` with:
- 🎯 Real-time eco score ring (A–F)
- 📊 All stat cards (CO₂ saved, kWh, build time, image size)
- 📈 Historical trend chart
- 🔍 Grouped findings with severity, impact, and auto-fix badges
- ✦ **Fix All** button — applies all auto-fixes and re-scans instantly
- 👁 Live file watching — auto-rescans when you save a file

---

## README Badge

```bash
eco-lint . --badge eco-badge.svg
```

Then add to your README:
```markdown
![eco-score](eco-badge.svg)
```

---

## Impact Methodology

Savings estimates are computed using:

| Source | Value |
|---|---|
| Global average grid carbon intensity | 233 g CO₂/kWh (IEA 2022) |
| Data center average PUE | 1.58 (Uptime Institute 2022) |
| CI runner energy | ~0.2 Wh/min (shared runner estimate) |
| Baseline team builds | 20 builds/day × 365 days |
| Docker image pull bandwidth | 0.003 kWh/GB |

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to add a new rule.

```bash
git clone https://github.com/vamsi-op/eco-lint
cd eco-lint
npm install
npm test
```

---

## License

[MIT](LICENSE) © vamsi-op

---

*Help make the software industry more sustainable, one linter rule at a time. 🌍*
