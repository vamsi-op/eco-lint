// ─────────────────────────────────────────────────────────────────────────────
// HTML formatter — outputs a rich, styled HTML report
// ─────────────────────────────────────────────────────────────────────────────

import { AnalysisReport, Finding, Severity } from '../types';

const SEVERITY_META: Record<Severity, { label: string; color: string; bg: string; icon: string }> = {
  error: { label: 'Error',   color: '#ff6b6b', bg: 'rgba(255,107,107,0.12)', icon: '●' },
  warn:  { label: 'Warning', color: '#ffd93d', bg: 'rgba(255,217,61,0.12)',  icon: '◆' },
  info:  { label: 'Info',    color: '#6bcbff', bg: 'rgba(107,203,255,0.12)', icon: '◉' },
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function impactBadges(f: Finding): string {
  const badges: string[] = [];
  const { impact } = f;
  if (impact.co2GramsSaved)        badges.push(`🌍 ${impact.co2GramsSaved} g CO₂/yr`);
  if (impact.energyWhSaved)        badges.push(`⚡ ${impact.energyWhSaved} Wh/yr`);
  if (impact.buildTimeSavedSeconds)badges.push(`⏱ ${impact.buildTimeSavedSeconds}s/build`);
  if (impact.imageSizeMbSaved)     badges.push(`📦 ${impact.imageSizeMbSaved} MB`);
  return badges.map(b => `<span class="badge">${b}</span>`).join('');
}

function renderFinding(f: Finding, idx: number): string {
  const meta = SEVERITY_META[f.severity];
  const loc = f.line ? `:${f.line}` : '';
  const fixBadge = f.autoFixable
    ? `<span class="fix-badge">✦ auto-fixable</span>`
    : '';

  return `
    <div class="finding" style="border-left: 3px solid ${meta.color}; background: ${meta.bg};">
      <div class="finding-header">
        <span class="severity-icon" style="color:${meta.color}">${meta.icon} ${meta.label}</span>
        <span class="rule-id">${escapeHtml(f.ruleId)}</span>
        ${fixBadge}
        <span class="finding-num">#${idx}</span>
      </div>
      <div class="finding-file">📄 <strong>${escapeHtml(f.file)}</strong>${loc}</div>
      <div class="finding-message">${escapeHtml(f.message)}</div>
      <div class="finding-suggestion">→ ${escapeHtml(f.suggestion)}</div>
      <div class="finding-impact">${impactBadges(f)}</div>
    </div>`;
}

function renderSummaryCards(report: AnalysisReport): string {
  const { summary: s } = report;
  return `
    <div class="summary-grid">
      <div class="card card-red">
        <div class="card-value">${s.errors}</div>
        <div class="card-label">Errors</div>
      </div>
      <div class="card card-yellow">
        <div class="card-value">${s.warnings}</div>
        <div class="card-label">Warnings</div>
      </div>
      <div class="card card-blue">
        <div class="card-value">${s.infos}</div>
        <div class="card-label">Info</div>
      </div>
      <div class="card card-green">
        <div class="card-value">${s.autoFixable}</div>
        <div class="card-label">Auto-fixable</div>
      </div>
      <div class="card card-eco">
        <div class="card-value">${s.totalCo2GramsSaved.toLocaleString()}<span class="card-unit"> g</span></div>
        <div class="card-label">CO₂ Saved / Year</div>
      </div>
      <div class="card card-eco">
        <div class="card-value">${(s.totalEnergyWhSaved / 1000).toFixed(2)}<span class="card-unit"> kWh</span></div>
        <div class="card-label">Energy Saved / Year</div>
      </div>
      ${s.totalBuildTimeSavedSeconds > 0 ? `
      <div class="card card-eco">
        <div class="card-value">${Math.floor(s.totalBuildTimeSavedSeconds / 60)}m ${s.totalBuildTimeSavedSeconds % 60}s</div>
        <div class="card-label">Build Time Saved / Run</div>
      </div>` : ''}
      ${s.totalImageSizeMbSaved > 0 ? `
      <div class="card card-eco">
        <div class="card-value">${s.totalImageSizeMbSaved}<span class="card-unit"> MB</span></div>
        <div class="card-label">Image Size Saved</div>
      </div>` : ''}
    </div>`;
}

/**
 * Generate a full HTML report from an AnalysisReport.
 */
export function formatHtmlReport(report: AnalysisReport): string {
  const date = new Date(report.timestamp).toLocaleString();

  // Group findings by file
  const byFile = new Map<string, Finding[]>();
  for (const f of report.findings) {
    if (!byFile.has(f.file)) byFile.set(f.file, []);
    byFile.get(f.file)!.push(f);
  }

  let findingsHtml = '';
  let idx = 1;
  if (report.findings.length === 0) {
    findingsHtml = `
      <div class="no-issues">
        <div class="no-issues-icon">✅</div>
        <h2>No issues found!</h2>
        <p>Your project looks eco-friendly. Great work!</p>
      </div>`;
  } else {
    for (const [file, findings] of byFile) {
      findingsHtml += `
        <div class="file-group">
          <div class="file-header">📄 ${escapeHtml(file)} <span class="file-count">${findings.length} finding${findings.length > 1 ? 's' : ''}</span></div>
          ${findings.map(f => renderFinding(f, idx++)).join('')}
        </div>`;
    }
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>🌱 Eco-Footprint Linter Report</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap');

    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    :root {
      --bg: #0d1117;
      --surface: #161b22;
      --surface2: #21262d;
      --border: #30363d;
      --text: #e6edf3;
      --muted: #8b949e;
      --green: #3fb950;
      --red: #ff6b6b;
      --yellow: #ffd93d;
      --blue: #6bcbff;
      --purple: #bc8cff;
    }

    body {
      font-family: 'Inter', system-ui, sans-serif;
      background: var(--bg);
      color: var(--text);
      min-height: 100vh;
      padding: 2rem;
      line-height: 1.6;
    }

    .container { max-width: 960px; margin: 0 auto; }

    /* ── Header ── */
    .header {
      text-align: center;
      padding: 3rem 2rem 2rem;
      border-bottom: 1px solid var(--border);
      margin-bottom: 2rem;
    }
    .header-logo { font-size: 3rem; margin-bottom: 0.5rem; }
    .header h1 {
      font-size: 2rem;
      font-weight: 700;
      background: linear-gradient(135deg, #3fb950, #6bcbff);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      background-clip: text;
      margin-bottom: 0.5rem;
    }
    .header-meta { color: var(--muted); font-size: 0.9rem; }
    .header-meta strong { color: var(--text); }

    /* ── Summary Cards ── */
    .summary-section { margin-bottom: 2.5rem; }
    .summary-section h2 { font-size: 1.1rem; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 1rem; }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 1rem;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 1.25rem 1rem;
      text-align: center;
      transition: transform 0.2s, box-shadow 0.2s;
    }
    .card:hover { transform: translateY(-2px); box-shadow: 0 4px 20px rgba(0,0,0,0.4); }
    .card-value { font-size: 1.8rem; font-weight: 700; font-family: 'JetBrains Mono', monospace; }
    .card-unit { font-size: 1rem; font-weight: 400; }
    .card-label { font-size: 0.8rem; color: var(--muted); margin-top: 0.3rem; }
    .card-red    { border-top: 3px solid var(--red);    } .card-red    .card-value { color: var(--red); }
    .card-yellow { border-top: 3px solid var(--yellow); } .card-yellow .card-value { color: var(--yellow); }
    .card-blue   { border-top: 3px solid var(--blue);   } .card-blue   .card-value { color: var(--blue); }
    .card-green  { border-top: 3px solid var(--green);  } .card-green  .card-value { color: var(--green); }
    .card-eco    { border-top: 3px solid #3fb950;       } .card-eco    .card-value { color: #3fb950; }

    /* ── File Groups & Findings ── */
    .findings-section h2 { font-size: 1.1rem; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 1rem; }
    .file-group { margin-bottom: 1.5rem; }
    .file-header {
      background: var(--surface2);
      border: 1px solid var(--border);
      border-radius: 8px 8px 0 0;
      padding: 0.75rem 1rem;
      font-size: 0.9rem;
      font-weight: 600;
      font-family: 'JetBrains Mono', monospace;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .file-count {
      margin-left: auto;
      background: var(--border);
      border-radius: 999px;
      padding: 0.1rem 0.6rem;
      font-size: 0.75rem;
      font-weight: 500;
      font-family: 'Inter', sans-serif;
      color: var(--muted);
    }

    .finding {
      padding: 1rem 1.25rem;
      border-bottom: 1px solid var(--border);
      border-left: 3px solid;
      background: var(--surface);
    }
    .file-group .finding:last-child {
      border-radius: 0 0 8px 8px;
      border-bottom: 1px solid var(--border);
    }

    .finding-header {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      margin-bottom: 0.5rem;
      flex-wrap: wrap;
    }
    .severity-icon { font-weight: 600; font-size: 0.85rem; }
    .rule-id {
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.75rem;
      color: var(--muted);
      background: var(--surface2);
      padding: 0.1rem 0.5rem;
      border-radius: 4px;
    }
    .fix-badge {
      font-size: 0.75rem;
      color: var(--green);
      background: rgba(63,185,80,0.12);
      border: 1px solid rgba(63,185,80,0.3);
      padding: 0.1rem 0.5rem;
      border-radius: 4px;
      font-weight: 500;
    }
    .finding-num { margin-left: auto; color: var(--muted); font-size: 0.8rem; }

    .finding-file {
      font-family: 'JetBrains Mono', monospace;
      font-size: 0.8rem;
      color: var(--muted);
      margin-bottom: 0.4rem;
    }
    .finding-message { font-weight: 500; margin-bottom: 0.4rem; }
    .finding-suggestion {
      font-size: 0.88rem;
      color: var(--muted);
      font-style: italic;
      margin-bottom: 0.6rem;
    }
    .finding-suggestion code {
      font-family: 'JetBrains Mono', monospace;
      background: var(--surface2);
      padding: 0.1rem 0.3rem;
      border-radius: 3px;
      font-style: normal;
      font-size: 0.85em;
    }
    .finding-impact { display: flex; flex-wrap: wrap; gap: 0.5rem; }
    .badge {
      font-size: 0.75rem;
      background: var(--surface2);
      border: 1px solid var(--border);
      padding: 0.15rem 0.5rem;
      border-radius: 4px;
      color: var(--muted);
    }

    /* ── No Issues ── */
    .no-issues {
      text-align: center;
      padding: 4rem 2rem;
    }
    .no-issues-icon { font-size: 4rem; margin-bottom: 1rem; }
    .no-issues h2 { font-size: 1.5rem; color: var(--green); margin-bottom: 0.5rem; }
    .no-issues p { color: var(--muted); }

    /* ── Footer ── */
    .footer {
      text-align: center;
      margin-top: 3rem;
      padding-top: 1.5rem;
      border-top: 1px solid var(--border);
      color: var(--muted);
      font-size: 0.85rem;
    }
    .footer a { color: var(--green); text-decoration: none; }

    code { font-family: 'JetBrains Mono', monospace; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="header-logo">🌱</div>
      <h1>Eco-Footprint Linter Report</h1>
      <div class="header-meta">
        <strong>${escapeHtml(report.targetPath)}</strong> &nbsp;·&nbsp;
        ${report.filesScanned.length} file(s) scanned &nbsp;·&nbsp;
        ${date}
      </div>
    </div>

    <div class="summary-section">
      <h2>📊 Summary</h2>
      ${renderSummaryCards(report)}
    </div>

    <div class="findings-section">
      <h2>🔍 Findings (${report.findings.length})</h2>
      ${findingsHtml}
    </div>

    <div class="footer">
      Generated by <strong>eco-lint</strong> · Help make software more sustainable 🌍
    </div>
  </div>
</body>
</html>`;
}
