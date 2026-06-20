// ─────────────────────────────────────────────────────────────────────────────
// Dashboard server — real-time web UI for eco-lint analysis
// ─────────────────────────────────────────────────────────────────────────────

import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import http from 'http';
import path from 'path';
import chokidar from 'chokidar';
import { analyze, loadHistory } from '../analyzer';
import { AnalysisReport } from '../types';
import { computeEcoScore } from '../scoring';
import { loadConfig } from '../config';

// ─── Dashboard HTML (embedded) ────────────────────────────────────────────────

function getDashboardHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1.0"/>
  <title>🌱 Eco-Lint Dashboard</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js"></script>
  <style>
    *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
    :root{
      --bg:#060d19;--surface:#0d1b2e;--surface2:#132338;--surface3:#1a2e48;
      --border:#1e3352;--text:#e2eaf4;--muted:#6b82a0;--muted2:#4a627e;
      --green:#22c55e;--green-dim:#166534;--red:#ef4444;--yellow:#f59e0b;
      --blue:#38bdf8;--purple:#a78bfa;--orange:#f97316;
      --radius:12px;--radius-sm:8px;
    }
    html{scroll-behavior:smooth}
    body{font-family:'Inter',system-ui,sans-serif;background:var(--bg);color:var(--text);min-height:100vh;overflow-x:hidden}

    /* ── Noise texture overlay ── */
    body::before{content:'';position:fixed;inset:0;background-image:url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.03'/%3E%3C/svg%3E");pointer-events:none;z-index:0}

    /* ── Layout ── */
    .app{position:relative;z-index:1;max-width:1200px;margin:0 auto;padding:0 1.5rem 4rem}

    /* ── Top nav ── */
    .nav{display:flex;align-items:center;gap:1rem;padding:1.25rem 0;border-bottom:1px solid var(--border);margin-bottom:2rem}
    .nav-logo{font-size:1.5rem}
    .nav-title{font-size:1rem;font-weight:700;background:linear-gradient(135deg,#22c55e,#38bdf8);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text}
    .nav-path{font-family:'JetBrains Mono',monospace;font-size:0.75rem;color:var(--muted);margin-left:auto;max-width:300px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .nav-status{display:flex;align-items:center;gap:0.5rem;font-size:0.75rem;color:var(--muted)}
    .status-dot{width:8px;height:8px;border-radius:50%;background:var(--green);animation:pulse 2s infinite}
    @keyframes pulse{0%,100%{opacity:1}50%{opacity:0.4}}
    .status-dot.scanning{background:var(--yellow);animation:spin 1s linear infinite}
    @keyframes spin{to{transform:rotate(360deg)}}

    /* ── Hero: Score ── */
    .hero{display:grid;grid-template-columns:auto 1fr;gap:2rem;align-items:center;padding:2rem;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);margin-bottom:1.5rem;position:relative;overflow:hidden}
    .hero::before{content:'';position:absolute;top:-60px;right:-60px;width:240px;height:240px;border-radius:50%;background:radial-gradient(circle,rgba(34,197,94,0.08),transparent 70%);pointer-events:none}
    .score-ring{position:relative;width:140px;height:140px;flex-shrink:0}
    .score-ring svg{width:100%;height:100%;transform:rotate(-90deg)}
    .score-ring-track{fill:none;stroke:var(--surface3);stroke-width:10}
    .score-ring-fill{fill:none;stroke-width:10;stroke-linecap:round;transition:stroke-dashoffset 1s cubic-bezier(0.4,0,0.2,1),stroke 0.5s}
    .score-text{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}
    .score-grade{font-size:3rem;font-weight:800;line-height:1;transition:color 0.5s}
    .score-num{font-size:0.75rem;color:var(--muted);font-family:'JetBrains Mono',monospace}
    .hero-info h2{font-size:1.5rem;font-weight:700;margin-bottom:0.25rem}
    .hero-info .label{font-size:0.875rem;color:var(--muted);margin-bottom:1.25rem}
    .hero-actions{display:flex;gap:0.75rem;flex-wrap:wrap}
    .btn{display:inline-flex;align-items:center;gap:0.4rem;padding:0.5rem 1rem;border-radius:var(--radius-sm);font-size:0.85rem;font-weight:500;cursor:pointer;border:none;transition:all 0.2s}
    .btn-primary{background:var(--green);color:#000}
    .btn-primary:hover{background:#16a34a;transform:translateY(-1px)}
    .btn-secondary{background:var(--surface3);color:var(--text);border:1px solid var(--border)}
    .btn-secondary:hover{background:var(--surface2);transform:translateY(-1px)}
    .btn:disabled{opacity:0.5;cursor:not-allowed;transform:none!important}
    .hero-meta{display:flex;gap:1rem;flex-wrap:wrap;margin-top:1rem;font-size:0.75rem;color:var(--muted)}
    .hero-meta span strong{color:var(--text)}

    /* ── Stats grid ── */
    .stats{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:1rem;margin-bottom:1.5rem}
    .stat-card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:1.25rem 1rem;transition:transform 0.2s,box-shadow 0.2s;cursor:default}
    .stat-card:hover{transform:translateY(-2px);box-shadow:0 8px 32px rgba(0,0,0,0.4)}
    .stat-card .stat-val{font-size:1.75rem;font-weight:700;font-family:'JetBrains Mono',monospace;line-height:1}
    .stat-card .stat-unit{font-size:0.9rem;font-weight:400}
    .stat-card .stat-lbl{font-size:0.75rem;color:var(--muted);margin-top:0.4rem}
    .stat-card.red{border-top:3px solid var(--red)}.stat-card.red .stat-val{color:var(--red)}
    .stat-card.yellow{border-top:3px solid var(--yellow)}.stat-card.yellow .stat-val{color:var(--yellow)}
    .stat-card.blue{border-top:3px solid var(--blue)}.stat-card.blue .stat-val{color:var(--blue)}
    .stat-card.green{border-top:3px solid var(--green)}.stat-card.green .stat-val{color:var(--green)}
    .stat-card.purple{border-top:3px solid var(--purple)}.stat-card.purple .stat-val{color:var(--purple)}
    .stat-card.orange{border-top:3px solid var(--orange)}.stat-card.orange .stat-val{color:var(--orange)}

    /* ── Section headings ── */
    .section-head{display:flex;align-items:center;gap:0.75rem;margin-bottom:1rem}
    .section-head h2{font-size:0.875rem;font-weight:600;color:var(--muted);text-transform:uppercase;letter-spacing:0.06em}
    .section-head .badge{background:var(--surface3);border:1px solid var(--border);padding:0.1rem 0.5rem;border-radius:999px;font-size:0.7rem;color:var(--muted)}

    /* ── Chart ── */
    .chart-card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:1.5rem;margin-bottom:1.5rem}
    .chart-wrap{height:200px;position:relative}

    /* ── Findings ── */
    .findings-wrap{margin-bottom:1.5rem}
    .file-group{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);overflow:hidden;margin-bottom:0.75rem}
    .file-header{display:flex;align-items:center;gap:0.75rem;padding:0.875rem 1.25rem;background:var(--surface2);cursor:pointer;user-select:none;transition:background 0.15s}
    .file-header:hover{background:var(--surface3)}
    .file-header .file-name{font-family:'JetBrains Mono',monospace;font-size:0.85rem;font-weight:500;flex:1}
    .file-header .file-count{font-size:0.75rem;color:var(--muted);background:var(--surface3);border-radius:999px;padding:0.1rem 0.6rem;border:1px solid var(--border)}
    .file-header .chevron{color:var(--muted);transition:transform 0.2s;font-size:0.75rem}
    .file-header.open .chevron{transform:rotate(90deg)}
    .file-body{display:none}
    .file-body.open{display:block}

    .finding{padding:1rem 1.25rem;border-top:1px solid var(--border);animation:fadeIn 0.2s ease}
    @keyframes fadeIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
    .finding-row{display:flex;align-items:flex-start;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.35rem}
    .sev{font-size:0.75rem;font-weight:600;padding:0.15rem 0.5rem;border-radius:4px;white-space:nowrap}
    .sev.error{background:rgba(239,68,68,0.15);color:var(--red)}
    .sev.warn{background:rgba(245,158,11,0.15);color:var(--yellow)}
    .sev.info{background:rgba(56,189,248,0.15);color:var(--blue)}
    .rule-badge{font-family:'JetBrains Mono',monospace;font-size:0.7rem;color:var(--muted);background:var(--surface2);padding:0.15rem 0.5rem;border-radius:4px}
    .fix-badge{font-size:0.7rem;color:var(--green);background:rgba(34,197,94,0.1);border:1px solid rgba(34,197,94,0.25);padding:0.15rem 0.5rem;border-radius:4px}
    .finding-msg{font-weight:500;font-size:0.9rem;color:var(--text)}
    .finding-sug{font-size:0.82rem;color:var(--muted);margin-top:0.25rem;font-style:italic}
    .finding-sug code{font-style:normal;font-family:'JetBrains Mono',monospace;background:var(--surface3);padding:0.1rem 0.3rem;border-radius:3px;font-size:0.8em}
    .impact-row{display:flex;gap:0.4rem;flex-wrap:wrap;margin-top:0.4rem}
    .impact-chip{font-size:0.7rem;background:var(--surface3);border:1px solid var(--border);padding:0.15rem 0.45rem;border-radius:4px;color:var(--muted)}

    /* ── No issues ── */
    .no-issues{text-align:center;padding:4rem 2rem;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius)}
    .no-issues .icon{font-size:3rem;margin-bottom:1rem}
    .no-issues h2{font-size:1.5rem;color:var(--green);margin-bottom:0.5rem}
    .no-issues p{color:var(--muted)}

    /* ── Toast ── */
    .toast{position:fixed;bottom:2rem;right:2rem;background:var(--surface2);border:1px solid var(--border);padding:0.875rem 1.25rem;border-radius:var(--radius-sm);font-size:0.85rem;box-shadow:0 8px 32px rgba(0,0,0,0.5);transform:translateY(100px);opacity:0;transition:all 0.3s;z-index:999}
    .toast.show{transform:none;opacity:1}
    .toast.green{border-left:3px solid var(--green)}
    .toast.yellow{border-left:3px solid var(--yellow)}

    /* ── Responsive ── */
    @media(max-width:640px){
      .hero{grid-template-columns:1fr}.score-ring{margin:0 auto}
      .hero::before{display:none}
    }

    code{font-family:'JetBrains Mono',monospace}
  </style>
</head>
<body>
<div class="app">

  <!-- Nav -->
  <nav class="nav">
    <span class="nav-logo">🌱</span>
    <span class="nav-title">eco-lint dashboard</span>
    <span class="nav-path" id="nav-path">—</span>
    <div class="nav-status">
      <div class="status-dot" id="status-dot"></div>
      <span id="status-text">Connected</span>
    </div>
  </nav>

  <!-- Hero: Score -->
  <div class="hero">
    <div class="score-ring">
      <svg viewBox="0 0 100 100">
        <circle class="score-ring-track" cx="50" cy="50" r="42"/>
        <circle class="score-ring-fill" id="score-arc" cx="50" cy="50" r="42"
          stroke-dasharray="263.9" stroke-dashoffset="263.9" stroke="#22c55e"/>
      </svg>
      <div class="score-text">
        <span class="score-grade" id="score-grade" style="color:#22c55e">—</span>
        <span class="score-num" id="score-num">—/100</span>
      </div>
    </div>
    <div class="hero-info">
      <h2 id="score-label">Analyzing…</h2>
      <p class="label" id="score-sublabel">Run eco-lint to see your project's eco footprint</p>
      <div class="hero-actions">
        <button class="btn btn-primary" id="btn-fix" onclick="triggerFix()">✦ Fix All Auto-fixable</button>
        <button class="btn btn-secondary" id="btn-rescan" onclick="triggerRescan()">↻ Re-scan</button>
        <a class="btn btn-secondary" id="btn-html" href="/report.html" target="_blank">📄 Full Report</a>
      </div>
      <div class="hero-meta">
        <span>🗂 <strong id="files-count">—</strong> files scanned</span>
        <span>🔍 <strong id="findings-count">—</strong> findings</span>
        <span>🕐 <strong id="last-scan">—</strong></span>
      </div>
    </div>
  </div>

  <!-- Stats -->
  <div class="stats" id="stats-grid">
    <div class="stat-card red"><div class="stat-val" id="s-errors">—</div><div class="stat-lbl">Errors</div></div>
    <div class="stat-card yellow"><div class="stat-val" id="s-warnings">—</div><div class="stat-lbl">Warnings</div></div>
    <div class="stat-card blue"><div class="stat-val" id="s-infos">—</div><div class="stat-lbl">Info</div></div>
    <div class="stat-card green"><div class="stat-val" id="s-fixable">—</div><div class="stat-lbl">Auto-fixable</div></div>
    <div class="stat-card green"><div class="stat-val" id="s-co2"><span class="stat-unit">—</span></div><div class="stat-lbl">g CO₂ saved/yr</div></div>
    <div class="stat-card blue"><div class="stat-val" id="s-kwh"><span class="stat-unit">—</span></div><div class="stat-lbl">kWh saved/yr</div></div>
    <div class="stat-card purple"><div class="stat-val" id="s-build"><span class="stat-unit">—</span></div><div class="stat-lbl">Build time saved</div></div>
    <div class="stat-card orange"><div class="stat-val" id="s-size"><span class="stat-unit">—</span></div><div class="stat-lbl">Image MB saved</div></div>
  </div>

  <!-- Trend chart -->
  <div class="chart-card">
    <div class="section-head"><h2>📈 Eco Score Trend</h2><span class="badge" id="history-count">—</span></div>
    <div class="chart-wrap"><canvas id="trend-chart"></canvas></div>
  </div>

  <!-- Findings -->
  <div class="findings-wrap">
    <div class="section-head">
      <h2>🔍 Findings</h2>
      <span class="badge" id="finding-badge">—</span>
    </div>
    <div id="findings-container">
      <div class="no-issues"><div class="icon">⏳</div><h2>Waiting for scan…</h2><p>Results will appear here automatically.</p></div>
    </div>
  </div>

</div>

<!-- Toast -->
<div class="toast" id="toast"></div>

<script>
// ── State ────────────────────────────────────────────────────────────────────
let ws = null;
let chart = null;
let currentReport = null;
let history = [];

// ── WebSocket ─────────────────────────────────────────────────────────────────
function connect() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(proto + '//' + location.host + '/ws');

  ws.onopen = () => {
    setStatus('connected');
    ws.send(JSON.stringify({ type: 'subscribe' }));
  };

  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'report') {
      currentReport = msg.report;
      history = msg.history || [];
      renderAll(msg.report, msg.history);
    } else if (msg.type === 'scanning') {
      setStatus('scanning');
    } else if (msg.type === 'fixed') {
      showToast('✅ ' + msg.count + ' file(s) fixed — re-scanning…', 'green');
    } else if (msg.type === 'error') {
      showToast('❌ ' + msg.message, 'yellow');
    }
  };

  ws.onclose = () => {
    setStatus('disconnected');
    setTimeout(connect, 3000); // auto-reconnect
  };

  ws.onerror = () => ws.close();
}

// ── Status ────────────────────────────────────────────────────────────────────
function setStatus(state) {
  const dot = document.getElementById('status-dot');
  const txt = document.getElementById('status-text');
  dot.className = 'status-dot' + (state === 'scanning' ? ' scanning' : '');
  if (state === 'connected')    { dot.style.background = 'var(--green)';  txt.textContent = 'Live'; }
  if (state === 'scanning')     { dot.style.background = 'var(--yellow)'; txt.textContent = 'Scanning…'; }
  if (state === 'disconnected') { dot.style.background = 'var(--red)';    txt.textContent = 'Reconnecting…'; }
}

// ── Render ────────────────────────────────────────────────────────────────────
function renderAll(report, hist) {
  setStatus('connected');
  renderHero(report);
  renderStats(report.summary);
  renderFindings(report.findings);
  renderChart(hist);
  document.getElementById('nav-path').textContent = report.targetPath;
  document.getElementById('files-count').textContent = report.filesScanned.length;
  document.getElementById('findings-count').textContent = report.findings.length;
  document.getElementById('last-scan').textContent = new Date(report.timestamp).toLocaleTimeString();
  document.getElementById('finding-badge').textContent = report.findings.length + ' total';
}

function renderHero(report) {
  const score = report.ecoScore;
  if (!score) return;
  const arc = document.getElementById('score-arc');
  const circ = 2 * Math.PI * 42;
  const offset = circ - (score.score / 100) * circ;
  arc.style.strokeDashoffset = offset;
  arc.style.stroke = score.color;
  document.getElementById('score-grade').textContent = score.grade;
  document.getElementById('score-grade').style.color = score.color;
  document.getElementById('score-num').textContent = score.score + '/100';
  document.getElementById('score-label').textContent = score.label + ' eco footprint';
  document.getElementById('score-sublabel').textContent =
    report.summary.total === 0
      ? 'No issues found — keep it up! 🎉'
      : report.summary.errors + ' error(s), ' + report.summary.warnings + ' warning(s) — fix them to improve your score';
}

function renderStats(s) {
  document.getElementById('s-errors').textContent = s.errors;
  document.getElementById('s-warnings').textContent = s.warnings;
  document.getElementById('s-infos').textContent = s.infos;
  document.getElementById('s-fixable').textContent = s.autoFixable;
  document.getElementById('s-co2').innerHTML = fmtNum(s.totalCo2GramsSaved) + '<span class="stat-unit"> g</span>';
  document.getElementById('s-kwh').innerHTML = (s.totalEnergyWhSaved/1000).toFixed(2) + '<span class="stat-unit"> kWh</span>';
  const mins = Math.floor(s.totalBuildTimeSavedSeconds/60);
  const secs = s.totalBuildTimeSavedSeconds % 60;
  document.getElementById('s-build').innerHTML = mins + '<span class="stat-unit">m</span>' + secs + '<span class="stat-unit">s</span>';
  document.getElementById('s-size').innerHTML = s.totalImageSizeMbSaved + '<span class="stat-unit"> MB</span>';
}

function fmtNum(n) {
  return n >= 1000 ? (n/1000).toFixed(1) + 'k' : n;
}

// ── Findings ──────────────────────────────────────────────────────────────────
function renderFindings(findings) {
  const container = document.getElementById('findings-container');
  if (findings.length === 0) {
    container.innerHTML = '<div class="no-issues"><div class="icon">✅</div><h2>No issues found!</h2><p>Your project looks eco-friendly. Great work!</p></div>';
    return;
  }

  // Group by file
  const byFile = {};
  findings.forEach(f => {
    if (!byFile[f.file]) byFile[f.file] = [];
    byFile[f.file].push(f);
  });

  container.innerHTML = Object.entries(byFile).map(([file, fds]) => \`
    <div class="file-group">
      <div class="file-header open" onclick="toggleFile(this)">
        <span>📄</span>
        <span class="file-name">\${esc(file)}</span>
        <span class="file-count">\${fds.length} finding\${fds.length>1?'s':''}</span>
        <span class="chevron">▶</span>
      </div>
      <div class="file-body open">
        \${fds.map(f => renderFinding(f)).join('')}
      </div>
    </div>
  \`).join('');
}

function renderFinding(f) {
  const impact = [];
  if (f.impact.co2GramsSaved)         impact.push('🌍 ' + f.impact.co2GramsSaved + ' g CO₂/yr');
  if (f.impact.energyWhSaved)         impact.push('⚡ ' + f.impact.energyWhSaved + ' Wh/yr');
  if (f.impact.buildTimeSavedSeconds) impact.push('⏱ ' + f.impact.buildTimeSavedSeconds + 's/build');
  if (f.impact.imageSizeMbSaved)      impact.push('📦 ' + f.impact.imageSizeMbSaved + ' MB');

  return \`
    <div class="finding">
      <div class="finding-row">
        <span class="sev \${f.severity}">\${f.severity.toUpperCase()}</span>
        <span class="rule-badge">\${esc(f.ruleId)}</span>
        \${f.autoFixable ? '<span class="fix-badge">✦ auto-fixable</span>' : ''}
        \${f.line ? '<span style="font-size:0.75rem;color:var(--muted)">line '+f.line+'</span>' : ''}
      </div>
      <div class="finding-msg">\${esc(f.message)}</div>
      <div class="finding-sug">→ \${esc(f.suggestion)}</div>
      \${impact.length ? '<div class="impact-row">'+impact.map(i=>'<span class="impact-chip">'+i+'</span>').join('')+'</div>' : ''}
    </div>
  \`;
}

function toggleFile(header) {
  header.classList.toggle('open');
  header.nextElementSibling.classList.toggle('open');
}

// ── Chart ─────────────────────────────────────────────────────────────────────
function renderChart(hist) {
  document.getElementById('history-count').textContent = hist.length + ' data points';
  const labels = hist.map(h => new Date(h.timestamp).toLocaleDateString('en', {month:'short',day:'numeric'}));
  const scores = hist.map(h => h.score);

  if (chart) chart.destroy();
  const ctx = document.getElementById('trend-chart').getContext('2d');
  chart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Eco Score',
        data: scores,
        borderColor: '#22c55e',
        backgroundColor: 'rgba(34,197,94,0.08)',
        borderWidth: 2,
        fill: true,
        tension: 0.4,
        pointBackgroundColor: '#22c55e',
        pointRadius: hist.length > 20 ? 2 : 4,
        pointHoverRadius: 6,
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: {
        backgroundColor: '#0d1b2e', borderColor: '#1e3352', borderWidth: 1,
        callbacks: { label: c => ' Score: ' + c.raw + '/100' }
      }},
      scales: {
        x: { grid: { color: '#1e3352' }, ticks: { color: '#6b82a0', maxTicksLimit: 8 } },
        y: { min: 0, max: 100, grid: { color: '#1e3352' }, ticks: { color: '#6b82a0', callback: v => v + '%' } }
      }
    }
  });
}

// ── Actions ───────────────────────────────────────────────────────────────────
function triggerFix() {
  if (!ws || ws.readyState !== 1) return;
  document.getElementById('btn-fix').disabled = true;
  ws.send(JSON.stringify({ type: 'fix' }));
  showToast('⚡ Applying fixes…', 'yellow');
  setTimeout(() => document.getElementById('btn-fix').disabled = false, 5000);
}

function triggerRescan() {
  if (!ws || ws.readyState !== 1) return;
  setStatus('scanning');
  ws.send(JSON.stringify({ type: 'rescan' }));
}

// ── Toast ─────────────────────────────────────────────────────────────────────
let toastTimer = null;
function showToast(msg, type = 'green') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show ' + type;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.className = 'toast', 3500);
}

// ── Utils ─────────────────────────────────────────────────────────────────────
function esc(s) {
  return String(s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/\`([^\`]+)\`/g,'<code>$1</code>');
}

// ── Init ──────────────────────────────────────────────────────────────────────
connect();
</script>
</body>
</html>`;
}

// ─── Server setup ─────────────────────────────────────────────────────────────

export async function startDashboardServer(
  targetPath: string,
  port: number,
  autoOpen: boolean
): Promise<void> {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  let latestReport: AnalysisReport | null = null;
  const clients = new Set<WebSocket>();

  const config = loadConfig(targetPath);
  const reportDir = config.reportDir
    ? path.resolve(targetPath, config.reportDir)
    : path.join(targetPath, '.eco-lint');

  // ── Run a scan ──────────────────────────────────────────────────────────────
  async function runScan() {
    broadcast({ type: 'scanning' });
    try {
      latestReport = await analyze({ targetPath, config });
      const hist = loadHistory(reportDir);
      broadcast({ type: 'report', report: latestReport, history: hist });
    } catch (err) {
      broadcast({ type: 'error', message: String(err) });
    }
  }

  function broadcast(msg: object) {
    const payload = JSON.stringify(msg);
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) client.send(payload);
    }
  }

  // ── WebSocket handlers ──────────────────────────────────────────────────────
  wss.on('connection', (ws) => {
    clients.add(ws);

    // Send current report immediately on connect
    if (latestReport) {
      const hist = loadHistory(reportDir);
      ws.send(JSON.stringify({ type: 'report', report: latestReport, history: hist }));
    }

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'rescan') {
          await runScan();
        } else if (msg.type === 'fix') {
          if (!latestReport) return;
          const { applyFixes } = await import('../analyzer');
          const fixed = applyFixes(
            latestReport.filesScanned.map(f => path.resolve(process.cwd(), f))
          );
          broadcast({ type: 'fixed', count: fixed.length, files: fixed });
          await runScan();
        }
      } catch { /* malformed message */ }
    });

    ws.on('close', () => clients.delete(ws));
  });

  // ── HTTP routes ─────────────────────────────────────────────────────────────
  app.get('/', (_req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.send(getDashboardHtml());
  });

  app.get('/report.html', async (_req, res) => {
    if (!latestReport) {
      res.status(503).send('No report yet — please wait for the initial scan.');
      return;
    }
    const { formatHtmlReport } = await import('../formatter/html-output');
    res.setHeader('Content-Type', 'text/html');
    res.send(formatHtmlReport(latestReport));
  });

  app.get('/api/report', (_req, res) => {
    if (!latestReport) { res.status(503).json({ error: 'No report yet' }); return; }
    res.json(latestReport);
  });

  app.get('/api/history', (_req, res) => {
    res.json(loadHistory(reportDir));
  });

  // ── File watcher ─────────────────────────────────────────────────────────────
  const watcher = chokidar.watch(targetPath, {
    ignored: [/node_modules/, /\.git/, /dist/, /\.eco-lint/],
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: 800, pollInterval: 100 },
  });

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  const debouncedScan = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => runScan(), 1200);
  };

  watcher.on('change', debouncedScan).on('add', debouncedScan).on('unlink', debouncedScan);

  // ── Start ────────────────────────────────────────────────────────────────────
  server.listen(port, async () => {
    const chalk = (await import('chalk')).default;
    console.log('');
    console.log(chalk.green.bold('  🌱  Eco-Lint Dashboard'));
    console.log(chalk.gray(`  ─────────────────────────────────────────`));
    console.log(`  ${chalk.dim('URL:')}     ${chalk.cyan.underline(`http://localhost:${port}`)}`);
    console.log(`  ${chalk.dim('Target:')}  ${chalk.white(targetPath)}`);
    console.log(`  ${chalk.dim('Watching')} for file changes…`);
    console.log(chalk.gray(`  ─────────────────────────────────────────`));
    console.log(`  ${chalk.dim('Press')} Ctrl+C ${chalk.dim('to stop')}`);
    console.log('');

    // Initial scan
    await runScan();

    // Auto-open browser
    if (autoOpen) {
      try {
        const { default: open } = await import('open');
        await open(`http://localhost:${port}`);
      } catch { /* optional */ }
    }
  });

  // ── Graceful shutdown ─────────────────────────────────────────────────────────
  function shutdown() {
    // Terminate all active WebSocket connections immediately
    for (const client of clients) {
      try { client.terminate(); } catch { /* ignore */ }
    }
    clients.clear();

    // Close the WebSocket server
    wss.close();

    // Stop watching files
    watcher.close();

    // Stop the HTTP server
    server.close();

    // Force-exit after 1 s in case anything is still hanging
    setTimeout(() => process.exit(0), 1000).unref();
    process.exit(0);
  }

  // Handle SIGINT (Ctrl+C) and SIGTERM
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  // Windows fallback: readline intercepts Ctrl+C in PowerShell/cmd when
  // the raw SIGINT signal is swallowed by child processes (e.g. `open`).
  if (process.platform === 'win32') {
    const readline = await import('readline');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.on('SIGINT', shutdown);
    // Also watch for 'close' (piped input ends) which happens when the
    // terminal window is closed on Windows.
    rl.on('close', shutdown);
  }
}

