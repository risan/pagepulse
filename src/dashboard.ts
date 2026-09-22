export function renderDashboardHtml(site: string, period: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Analytics · ${site}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;1,6..72,400&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    :root {
      --paper: #fbf9f5;
      --sunk: #f3efe7;
      --ink: #1b1c1d;
      --ink-muted: #6b6862;
      --rule: #e4ded3;
      --accent: #c8502e;
      --font-serif: 'Newsreader', Georgia, serif;
      --font-sans: 'Plus Jakarta Sans', system-ui, sans-serif;
      --font-mono: 'JetBrains Mono', monospace;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --paper: #141517;
        --sunk: #1c1d20;
        --ink: #e6e4df;
        --ink-muted: #9a978f;
        --rule: #2a2b2f;
        --accent: #e06b47;
      }
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--paper);
      color: var(--ink);
      font-family: var(--font-sans);
      font-size: 15px;
      line-height: 1.6;
      padding: 32px 20px;
    }
    .container {
      max-width: 1040px;
      margin: 0 auto;
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      border-bottom: 1px solid var(--rule);
      padding-bottom: 18px;
      margin-bottom: 28px;
      flex-wrap: wrap;
      gap: 16px;
    }
    .site-select-wrapper {
      display: inline-flex;
      align-items: center;
    }
    .site-select {
      appearance: none;
      -webkit-appearance: none;
      background: var(--sunk) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%236b6862' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 14px center;
      border: 1px solid var(--rule);
      border-radius: 6px;
      padding: 6px 38px 6px 12px;
      font-family: var(--font-serif);
      font-size: 1.6rem;
      font-weight: 500;
      letter-spacing: -0.01em;
      color: var(--ink);
      cursor: pointer;
      outline: none;
      transition: border-color 0.15s ease, background-color 0.15s ease;
    }
    .site-select:hover, .site-select:focus {
      border-color: var(--accent);
      background-color: var(--paper);
    }
    .period-nav {
      display: inline-flex;
      gap: 6px;
      background: var(--sunk);
      padding: 3px;
      border-radius: 6px;
      border: 1px solid var(--rule);
    }
    .period-nav a {
      padding: 4px 10px;
      border-radius: 4px;
      text-decoration: none;
      font-family: var(--font-mono);
      font-size: 12px;
      color: var(--ink-muted);
      font-weight: 500;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .period-nav a.active {
      background: var(--paper);
      color: var(--ink);
      box-shadow: 0 1px 2px rgba(0,0,0,0.05);
    }
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 16px;
      margin-bottom: 32px;
    }
    .stat-card {
      background: var(--sunk);
      border: 1px solid var(--rule);
      border-radius: 6px;
      padding: 16px;
    }
    .stat-card .label {
      font-family: var(--font-mono);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--ink-muted);
    }
    .stat-card .value {
      font-family: var(--font-mono);
      font-size: 1.85rem;
      font-weight: 600;
      color: var(--accent);
      margin-top: 4px;
    }
    .panels {
      display: grid;
      grid-template-columns: 1fr;
      gap: 24px;
    }
    @media (min-width: 768px) {
      .panels {
        grid-template-columns: 1fr 1fr;
      }
    }
    .panel {
      background: var(--sunk);
      border: 1px solid var(--rule);
      border-radius: 6px;
      padding: 20px;
    }
    .panel h2 {
      font-family: var(--font-mono);
      font-size: 13px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--ink-muted);
      border-bottom: 1px solid var(--rule);
      padding-bottom: 10px;
      margin-bottom: 14px;
    }
    .list-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 6px 0;
      border-bottom: 1px solid rgba(0,0,0,0.04);
      font-size: 13px;
    }
    .list-row .name {
      font-family: var(--font-mono);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 70%;
    }
    .list-row .count {
      font-family: var(--font-mono);
      font-weight: 600;
      color: var(--ink);
    }
    .badge {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 10px;
      background: var(--paper);
      border: 1px solid var(--rule);
      margin-left: 6px;
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <div class="site-select-wrapper">
          <select id="site-select" class="site-select" onchange="switchSite(this.value)">
            <option value="${site}">${site}</option>
          </select>
        </div>
        <p style="color: var(--ink-muted); font-size: 13px; margin-top: 6px;">Privacy-friendly edge analytics</p>
      </div>
      <nav class="period-nav">
        <a href="?site=${encodeURIComponent(site)}&period=1d" class="${period === '1d' ? 'active' : ''}">24h</a>
        <a href="?site=${encodeURIComponent(site)}&period=7d" class="${period === '7d' ? 'active' : ''}">7d</a>
        <a href="?site=${encodeURIComponent(site)}&period=30d" class="${period === '30d' ? 'active' : ''}">30d</a>
        <a href="?site=${encodeURIComponent(site)}&period=90d" class="${period === '90d' ? 'active' : ''}">90d</a>
      </nav>
    </header>

    <div id="dashboard-content">
      <div style="text-align: center; padding: 40px; color: var(--ink-muted);">Loading analytics...</div>
    </div>
  </div>

  <script>
    const params = new URLSearchParams(window.location.search);
    const site = params.get('site') || '${site}';
    const period = params.get('period') || '${period}';
    const token = params.get('token') || localStorage.getItem('cf_analytics_token') || '';

    if (token) {
      localStorage.setItem('cf_analytics_token', token);
    }

    async function loadSites() {
      try {
        const res = await fetch('/api/v1/sites');
        if (res.ok) {
          const data = await res.json();
          const select = document.getElementById('site-select');
          if (select && data.sites && data.sites.length > 0) {
            select.innerHTML = data.sites.map(s => \`
              <option value="\${s.id}" \${s.id === site ? 'selected' : ''}>\${s.id} (\${s.name})</option>
            \`).join('');
          }
        }
      } catch {}
    }

    function switchSite(newSite) {
      const url = new URL(window.location.href);
      url.searchParams.set('site', newSite);
      window.location.href = url.toString();
    }

    async function loadData() {
      loadSites();
      const container = document.getElementById('dashboard-content');
      try {
        const currentToken = params.get('token') || localStorage.getItem('cf_analytics_token') || '';
        const headers = {};
        if (currentToken) headers['Authorization'] = 'Bearer ' + currentToken;
        const res = await fetch(\`/api/v1/analytics/breakdown?site=\${encodeURIComponent(site)}&period=\${period}\`, { headers });
        if (!res.ok) {
          if (res.status === 401) {
            container.innerHTML = \`
              <div style="text-align:center; padding: 40px;">
                <p style="margin-bottom: 12px; font-weight: 500;">Authentication Required</p>
                <input type="password" id="auth-token-input" placeholder="Enter ADMIN_TOKEN" onkeydown="if(event.key==='Enter') saveToken()" style="padding: 6px 12px; font-family: monospace; border: 1px solid var(--rule); border-radius: 4px;" />
                <button onclick="saveToken()" style="padding: 6px 14px; background: var(--accent); color: white; border: none; border-radius: 4px; cursor: pointer; margin-left: 6px;">Unlock</button>
              </div>
            \`;
            return;
          }
          if (res.status === 503) {
            container.innerHTML = \`
              <div style="text-align:center; padding: 40px; color: var(--ink-muted);">
                <p style="font-size: 1.1rem; color: var(--accent); margin-bottom: 8px; font-weight: 600;">ADMIN_TOKEN Not Configured</p>
                <p style="font-size: 13px;">To enable this dashboard, add an encrypted secret named <code>ADMIN_TOKEN</code> under your Worker's <strong>Settings &rarr; Variables and Secrets</strong> in the Cloudflare Dashboard.</p>
              </div>
            \`;
            return;
          }
          throw new Error('Failed to load data (' + res.status + ')');
        }
        const data = await res.json();
        renderDashboard(data);
      } catch (err) {
        container.innerHTML = \`<div style="color: red; padding: 20px;">Error: \${err.message}</div>\`;
      }
    }

    function saveToken() {
      const input = document.getElementById('auth-token-input');
      if (input && input.value) {
        const val = input.value.trim();
        try {
          localStorage.setItem('cf_analytics_token', val);
        } catch {}
        const url = new URL(window.location.href);
        url.searchParams.set('token', val);
        window.location.href = url.toString();
      }
    }

    function renderDashboard(data) {
      const container = document.getElementById('dashboard-content');
      container.innerHTML = \`
        <div class="stats-grid">
          <div class="stat-card">
            <div class="label">Total Page Views</div>
            <div class="value">\${data.total_views.toLocaleString()}</div>
          </div>
          <div class="stat-card">
            <div class="label">Love Reactions</div>
            <div class="value">\${data.total_likes.toLocaleString()}</div>
          </div>
          <div class="stat-card">
            <div class="label">Active Pages</div>
            <div class="value">\${data.unique_pages.toLocaleString()}</div>
          </div>
        </div>

        <div class="panels">
          <div class="panel">
            <h2>Top Pages</h2>
            \${data.top_pages.length ? data.top_pages.map(p => \`
              <div class="list-row">
                <span class="name" title="\${p.path}">\${p.path}</span>
                <span class="count">\${p.views.toLocaleString()} <span style="color: var(--accent); font-size: 11px;">(\${p.likes} ♥)</span></span>
              </div>
            \`).join('') : '<p style="color: var(--ink-muted); font-size: 13px;">No page views yet.</p>'}
          </div>

          <div class="panel">
            <h2>Top Referrers</h2>
            \${data.top_referrers.length ? data.top_referrers.map(r => \`
              <div class="list-row">
                <span class="name">\${r.referrer} <span class="badge">\${r.source_group}</span></span>
                <span class="count">\${r.count.toLocaleString()}</span>
              </div>
            \`).join('') : '<p style="color: var(--ink-muted); font-size: 13px;">No external referrers.</p>'}
          </div>

          <div class="panel">
            <h2>Top Countries</h2>
            \${data.top_countries.length ? data.top_countries.map(c => \`
              <div class="list-row">
                <span class="name">\${c.country}</span>
                <span class="count">\${c.count.toLocaleString()}</span>
              </div>
            \`).join('') : '<p style="color: var(--ink-muted); font-size: 13px;">No geo data yet.</p>'}
          </div>

          <div class="panel">
            <h2>Top Cities</h2>
            \${data.top_cities.length ? data.top_cities.map(c => \`
              <div class="list-row">
                <span class="name">\${c.city}, \${c.country}</span>
                <span class="count">\${c.count.toLocaleString()}</span>
              </div>
            \`).join('') : '<p style="color: var(--ink-muted); font-size: 13px;">No city data yet.</p>'}
          </div>

          <div class="panel">
            <h2>Browsers & Devices</h2>
            \${data.browsers.map(b => \`
              <div class="list-row">
                <span class="name">\${b.browser}</span>
                <span class="count">\${b.count.toLocaleString()}</span>
              </div>
            \`).join('')}
            <div style="margin-top: 14px; border-top: 1px dashed var(--rule); padding-top: 10px;">
              \${data.devices.map(d => \`
                <div class="list-row">
                  <span class="name" style="text-transform: capitalize;">\${d.device}</span>
                  <span class="count">\${d.count.toLocaleString()}</span>
                </div>
              \`).join('')}
            </div>
          </div>

          <div class="panel">
            <h2>Operating Systems</h2>
            \${data.operating_systems.map(o => \`
              <div class="list-row">
                <span class="name">\${o.os}</span>
                <span class="count">\${o.count.toLocaleString()}</span>
              </div>
            \`).join('')}
          </div>
        </div>
      \`;
    }

    loadData();
  </script>
</body>
</html>`;
}
