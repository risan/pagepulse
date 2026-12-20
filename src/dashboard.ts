// The dashboard is a static shell: the page reads site, period, page and view from
// location.search and builds every element with DOM APIs (text goes in as text nodes), so no
// request input or stored value is ever parsed as HTML.
// This is a String.raw template literal: the HTML, CSS and JS below must not contain backticks
// or "${". Inside the script, write "</script>" as "<\/script>" and never write "<!--".
const DASHBOARD_HTML = String.raw`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex">
  <title>Analytics</title>
  <style>
    :root {
      --paper: #fbf9f5;
      --sunk: #f3efe7;
      --ink: #1b1c1d;
      --ink-muted: #6b6862;
      --rule: #e4ded3;
      --accent: #c8502e;
      --bar: rgba(200, 80, 46, 0.12);
      --good: #2e7d4f;
      --bad: #b3261e;
      --series-visitors: #c8502e;
      --series-views: #2f6f9f;
      --font-serif: ui-serif, Georgia, serif;
      --font-sans: system-ui, sans-serif;
      --font-mono: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --paper: #141517;
        --sunk: #1c1d20;
        --ink: #e6e4df;
        --ink-muted: #9a978f;
        --rule: #2a2b2f;
        --accent: #e06b47;
        --bar: rgba(224, 107, 71, 0.16);
        --good: #6cc58f;
        --bad: #f08a80;
        --series-visitors: #e06b47;
        --series-views: #5b9bd5;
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
    a { color: inherit; }
    .container { max-width: 1040px; margin: 0 auto; }
    header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid var(--rule);
      padding-bottom: 18px;
      margin-bottom: 28px;
      flex-wrap: wrap;
      gap: 16px;
    }
    .header-left, .header-right { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; min-width: 0; max-width: 100%; }
    .site-select {
      appearance: none;
      -webkit-appearance: none;
      background: var(--sunk);
      border: 1px solid var(--rule);
      border-radius: 6px;
      padding: 4px 12px;
      font-family: var(--font-serif);
      font-size: 1.5rem;
      font-weight: 500;
      color: var(--ink);
      cursor: pointer;
      max-width: 100%;
      min-width: 0;
      text-overflow: ellipsis;
    }
    .site-select:hover, .site-select:focus { border-color: var(--accent); }
    .period-nav {
      display: inline-flex;
      gap: 4px;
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
    }
    .period-nav a.active { background: var(--paper); color: var(--ink); box-shadow: 0 1px 2px rgba(0,0,0,0.08); }
    .live { font-size: 13px; color: var(--ink-muted); font-variant-numeric: tabular-nums; }
    .live-dot { color: var(--good); }
    .user { font-size: 13px; color: var(--ink-muted); display: flex; gap: 10px; flex-wrap: wrap; }
    .message { text-align: center; padding: 48px 20px; color: var(--ink-muted); }
    .error-box {
      border: 1px solid var(--bad);
      color: var(--ink);
      border-radius: 6px;
      padding: 16px 20px;
      margin-bottom: 24px;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      background: var(--sunk);
      border: 1px solid var(--rule);
      border-radius: 999px;
      padding: 3px 6px 3px 12px;
      font-size: 13px;
      margin-bottom: 20px;
    }
    .chip a { text-decoration: none; padding: 0 6px; border-radius: 999px; }
    .chip a:hover { background: var(--rule); }
    .kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: 14px;
      margin-bottom: 28px;
    }
    .kpi { background: var(--sunk); border: 1px solid var(--rule); border-radius: 6px; padding: 14px 16px; }
    .kpi-label {
      font-family: var(--font-mono);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--ink-muted);
    }
    .kpi-help { font-size: 12px; color: var(--ink-muted); line-height: 1.4; margin-top: 2px; min-height: 2.8em; }
    .kpi-value {
      font-family: var(--font-mono);
      font-size: 1.8rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      margin-top: 6px;
    }
    .delta { font-size: 12px; font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
    .delta.good { color: var(--good); }
    .delta.bad { color: var(--bad); }
    .delta.flat { color: var(--ink-muted); }
    .panel { background: var(--sunk); border: 1px solid var(--rule); border-radius: 6px; padding: 18px 20px; }
    .panel h2 {
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--ink-muted);
      border-bottom: 1px solid var(--rule);
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .chart-panel { margin-bottom: 24px; }
    .legend { display: flex; gap: 18px; font-size: 13px; margin-bottom: 8px; }
    .legend-item { display: inline-flex; align-items: center; gap: 6px; }
    .swatch { display: inline-block; width: 16px; height: 3px; border-radius: 2px; }
    .swatch.visitors { background: var(--series-visitors); }
    .swatch.views { background: var(--series-views); }
    .chart-scroll { overflow-x: auto; }
    .chart-wrap { position: relative; min-width: 600px; }
    .chart { width: 100%; height: auto; display: block; overflow: visible; }
    .chart text { fill: var(--ink-muted); font-family: var(--font-sans); font-size: 12px; font-variant-numeric: tabular-nums; }
    .chart .end-label { fill: var(--ink); }
    .chart .grid { stroke: var(--rule); stroke-width: 1; }
    .chart .line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
    .chart .line-visitors { stroke: var(--series-visitors); }
    .chart .line-views { stroke: var(--series-views); }
    .chart .area-visitors { fill: var(--series-visitors); opacity: 0.12; }
    .chart .crosshair { stroke: var(--ink-muted); stroke-width: 1; }
    .chart .dot-visitors { fill: var(--series-visitors); stroke: var(--paper); stroke-width: 2; }
    .chart .dot-views { fill: var(--series-views); stroke: var(--paper); stroke-width: 2; }
    .chart .hit { fill: transparent; }
    .tooltip {
      position: absolute;
      top: 0;
      pointer-events: none;
      background: var(--paper);
      border: 1px solid var(--rule);
      border-radius: 6px;
      padding: 6px 10px;
      font-size: 12px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.12);
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .tooltip strong { display: block; }
    .caption { font-size: 12px; color: var(--ink-muted); margin-top: 6px; }
    details { margin-top: 10px; font-size: 13px; }
    summary { cursor: pointer; color: var(--ink-muted); }
    table { border-collapse: collapse; width: 100%; font-size: 13px; margin-top: 8px; font-variant-numeric: tabular-nums; }
    th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--rule); }
    td.num, th.num { text-align: right; }
    .panels { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; }
    @media (max-width: 600px) { .bar-note { display: none; } }
    @media (min-width: 768px) { .panels { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
    .bars { list-style: none; }
    .bar {
      position: relative;
      display: flex;
      align-items: baseline;
      gap: 10px;
      padding: 5px 8px;
      margin-bottom: 3px;
      font-size: 13px;
      border-radius: 4px;
      overflow: hidden;
    }
    .bar-fill { position: absolute; left: 0; top: 0; bottom: 0; background: var(--bar); border-radius: 4px; }
    .bar-label {
      position: relative;
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      text-decoration: none;
    }
    a.bar-label:hover { text-decoration: underline; }
    .bar-note { position: relative; color: var(--ink-muted); font-size: 12px; white-space: nowrap; }
    .bar-value { position: relative; font-family: var(--font-mono); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .bar-pct { color: var(--ink-muted); font-weight: 400; display: inline-block; min-width: 3.2em; text-align: right; }
    .tag { font-size: 11px; color: var(--ink-muted); border: 1px solid var(--rule); border-radius: 4px; padding: 0 5px; margin-left: 6px; }
    .muted { color: var(--ink-muted); font-size: 13px; }
    .empty { background: var(--sunk); border: 1px solid var(--rule); border-radius: 6px; padding: 24px; }
    .empty h2, .sites h2 { font-family: var(--font-serif); font-weight: 500; font-size: 1.4rem; margin-bottom: 8px; }
    .empty p, .sites p { margin-bottom: 12px; }
    .snippet-wrap { position: relative; margin: 8px 0 16px; }
    .snippet {
      background: var(--paper);
      border: 1px solid var(--rule);
      border-radius: 6px;
      padding: 12px 14px;
      padding-right: 80px;
      font-family: var(--font-mono);
      font-size: 12px;
      white-space: pre-wrap;
      word-break: break-all;
    }
    button {
      font: inherit;
      font-size: 13px;
      background: var(--accent);
      color: #fff;
      border: none;
      border-radius: 4px;
      padding: 6px 14px;
      cursor: pointer;
    }
    button:disabled { opacity: 0.6; cursor: default; }
    .copy { position: absolute; top: 8px; right: 8px; padding: 3px 10px; font-size: 12px; }
    .sites section { background: var(--sunk); border: 1px solid var(--rule); border-radius: 6px; padding: 20px; margin-bottom: 20px; }
    .add-site { display: flex; gap: 10px; flex-wrap: wrap; align-items: flex-end; }
    .add-site label { display: flex; flex-direction: column; font-size: 12px; color: var(--ink-muted); gap: 4px; }
    .add-site input {
      font: inherit;
      font-size: 14px;
      color: var(--ink);
      background: var(--paper);
      border: 1px solid var(--rule);
      border-radius: 4px;
      padding: 6px 10px;
      min-width: 220px;
    }
    .form-error { color: var(--bad); font-size: 13px; margin-top: 8px; min-height: 1.2em; }
  </style>
</head>
<body>
  <div class="container">
    <header id="header"></header>
    <main id="main"><p class="message">Loading…</p></main>
  </div>
  <script>
  (function () {
    'use strict';

    var PERIODS = ['24h', '7d', '30d', '90d', '12mo'];
    var PERIOD_NAMES = {
      '24h': 'last 24 hours',
      '7d': 'last 7 days',
      '30d': 'last 30 days',
      '90d': 'last 90 days',
      '12mo': 'last 12 months',
    };
    var CHANNEL_NAMES = {
      direct: 'Direct',
      search: 'Search',
      social: 'Social',
      ai: 'AI assistants',
      campaign: 'Campaigns',
      other: 'Other websites',
      internal: 'Internal',
    };
    var SVG_NS = 'http://www.w3.org/2000/svg';

    var params = new URLSearchParams(location.search);
    var requestedPeriod = params.get('period') === '1d' ? '24h' : params.get('period');
    var state = {
      site: params.get('site'),
      period: PERIODS.indexOf(requestedPeriod) >= 0 ? requestedPeriod : '7d',
      page: params.get('page'),
      view: params.get('view'),
      sites: [],
      email: null,
    };

    var headerEl = document.getElementById('header');
    var mainEl = document.getElementById('main');

    // Every child is appended as a Node or as a text node, never parsed as HTML.
    function build(el, attrs, children) {
      Object.keys(attrs || {}).forEach(function (key) {
        var value = attrs[key];
        if (value === null || value === undefined || value === false) {
          return;
        }

        if (key.indexOf('on') === 0) {
          el.addEventListener(key.slice(2), value);
        } else {
          el.setAttribute(key, value === true ? '' : String(value));
        }
      });

      children.flat(Infinity).forEach(function (child) {
        if (child === null || child === undefined || child === false) {
          return;
        }

        el.append(child instanceof Node ? child : String(child));
      });

      return el;
    }

    function h(tag, attrs) {
      return build(document.createElement(tag), attrs, Array.prototype.slice.call(arguments, 2));
    }

    function svg(tag, attrs) {
      return build(document.createElementNS(SVG_NS, tag), attrs, Array.prototype.slice.call(arguments, 2));
    }

    // Links only ever carry a query string, so a stored value cannot become a javascript: URL.
    function href(changes) {
      var merged = Object.assign({ site: state.site, period: state.period, page: state.page, view: null }, changes);
      var query = new URLSearchParams();
      Object.keys(merged).forEach(function (key) {
        if (merged[key]) {
          query.set(key, merged[key]);
        }
      });

      return '?' + query.toString();
    }

    function number(value) {
      if (value === null || value === undefined) {
        return '—';
      }

      return Number(value).toLocaleString();
    }

    function percent(rate) {
      if (rate === null || rate === undefined) {
        return '—';
      }

      return Math.round(rate * 100) + '%';
    }

    function decimal(value) {
      if (value === null || value === undefined) {
        return '—';
      }

      return value.toFixed(1);
    }

    function duration(seconds) {
      if (seconds === null || seconds === undefined) {
        return '—';
      }

      var total = Math.round(seconds);
      var minutes = Math.floor(total / 60);
      var rest = total % 60;
      if (minutes === 0) {
        return rest + 's';
      }

      return minutes + 'm ' + String(rest).padStart(2, '0') + 's';
    }

    function message(text) {
      return h('p', { class: 'message' }, text);
    }

    function errorBox(error) {
      return h('div', { class: 'error-box', role: 'alert' }, error.message);
    }

    function ApiError(status, text) {
      this.status = status;
      this.message = text;
    }

    function api(path, options) {
      var init = Object.assign({ credentials: 'same-origin', headers: { Accept: 'application/json' } }, options);
      return fetch(path, init).then(
        function (response) {
          return response
            .json()
            .catch(function () {
              return null;
            })
            .then(function (body) {
              if (response.status === 403) {
                throw new ApiError(403, 'Your Access session expired. Reload the page to sign in again.');
              }

              if (!response.ok) {
                var text = body && body.error ? body.error : 'Something went wrong (error ' + response.status + '). Reload the page to try again.';
                throw new ApiError(response.status, text);
              }

              return body;
            });
        },
        function () {
          throw new ApiError(0, 'Could not load the data. Your Access session may have expired, or the network is down. Reload the page.');
        }
      );
    }

    function copyBlock(text) {
      var code = h('pre', { class: 'snippet' }, h('code', null, text));
      var button = h('button', {
        type: 'button',
        class: 'copy',
        onclick: function () {
          var done = function (label) {
            button.textContent = label;
            setTimeout(function () {
              button.textContent = 'Copy';
            }, 2000);
          };

          if (!navigator.clipboard) {
            done('Select and copy');
            return;
          }

          navigator.clipboard.writeText(text).then(
            function () {
              done('Copied');
            },
            function () {
              done('Select and copy');
            }
          );
        },
      }, 'Copy');

      return h('div', { class: 'snippet-wrap' }, code, button);
    }

    function installSnippet(siteId) {
      return '<script defer src="' + location.origin + '/script.js" data-site="' + siteId + '"><\/script>';
    }

    function apiExample() {
      return [
        '<' + '!-- Optional: a stable id for the page (else the URL path is used) --' + '>',
        '<meta name="cf-analytics:slug" content="my-first-post">',
        '',
        '<script>',
        '  // Show the counters once the page view is recorded',
        '  document.addEventListener("cf-analytics:pageview", function (event) {',
        '    if (event.detail) { console.log(event.detail.views, event.detail.likes); }',
        '  });',
        '',
        '  // A like button: cfAnalytics.like(count) resolves { views, likes } or null',
        '  function onLike() { cfAnalytics.like(1).then(function (r) { if (r) { console.log(r.likes); } }); }',
        '',
        '  // Counters for any page: cfAnalytics.stats("my-first-post")',
        '<\/script>',
      ].join('\n');
    }

    function renderHeader(live) {
      var siteSelect = null;
      if (state.sites.length > 0) {
        siteSelect = h('select', {
          class: 'site-select',
          'aria-label': 'Site',
          onchange: function (event) {
            location.href = href({ site: event.target.value, page: null, view: state.view });
          },
        }, state.sites.map(function (site) {
          var label = site.name && site.name !== site.domain ? site.name + ' · ' + site.domain : site.domain;
          return h('option', { value: site.id, selected: site.id === state.site }, label);
        }));
      }

      var onStats = state.view !== 'sites';
      var periodNav = h('nav', { class: 'period-nav', 'aria-label': 'Period' }, PERIODS.map(function (period) {
        var active = period === state.period;
        return h('a', { href: href({ period: period }), class: active ? 'active' : null, 'aria-current': active ? 'page' : null }, period);
      }));

      var liveBadge = null;
      if (live !== null && live !== undefined) {
        liveBadge = h('span', { class: 'live', title: 'Visitors in the last 5 minutes' },
          h('span', { class: 'live-dot', 'aria-hidden': 'true' }, '● '),
          number(live) + ' online now');
      }

      var user = h('span', { class: 'user' },
        state.email ? h('span', null, state.email) : null,
        onStats ? h('a', { href: href({ view: 'sites', page: null }) }, 'Sites') : h('a', { href: href({}) }, 'Back to stats'),
        h('a', { href: '/cdn-cgi/access/logout' }, 'Sign out'));

      headerEl.replaceChildren(
        h('div', { class: 'header-left' }, siteSelect, onStats && state.site ? periodNav : null),
        h('div', { class: 'header-right' }, liveBadge, user)
      );
    }

    function delta(current, previous, lowerIsBetter) {
      var label = 'Compared with the ' + PERIOD_NAMES[state.period] + ' before';
      if (current === null || previous === null || previous === 0) {
        return h('span', { class: 'delta flat', title: 'No data in the period before' }, '—');
      }

      var change = Math.round(((current - previous) / previous) * 100);
      if (change === 0) {
        return h('span', { class: 'delta flat', title: label }, '0%');
      }

      var up = change > 0;
      var good = lowerIsBetter ? !up : up;
      return h('span', { class: 'delta ' + (good ? 'good' : 'bad'), title: label }, (up ? '▲ ' : '▼ ') + Math.abs(change) + '%');
    }

    function kpis(data) {
      var previous = Object.assign({}, data.previous, {
        views_per_visitor: data.previous.visitors > 0 ? data.previous.views / data.previous.visitors : null,
      });
      var tiles = [
        { key: 'visitors', label: 'Visitors', help: 'Different people. Counted once per day, without cookies.', format: number },
        { key: 'views', label: 'Page views', help: 'Every time a page was opened.', format: number },
        { key: 'views_per_visitor', label: 'Views per visitor', help: 'Pages one visitor opened, on average.', format: decimal },
        { key: 'bounce_rate', label: 'Bounce rate', help: 'Visitors who left after one page.', format: percent, lowerIsBetter: true },
        { key: 'avg_engaged_seconds', label: 'Avg. time on page', help: 'Time the page was open and visible.', format: duration },
        { key: 'likes', label: 'Likes', help: 'Hearts readers gave your pages.', format: number },
      ];

      return h('div', { class: 'kpis' }, tiles.map(function (tile) {
        var current = data.summary[tile.key];
        return h('div', { class: 'kpi' },
          h('div', { class: 'kpi-label' }, tile.label),
          h('div', { class: 'kpi-help' }, tile.help),
          h('div', { class: 'kpi-value' }, tile.format(current)),
          delta(current, previous[tile.key], tile.lowerIsBetter));
      }));
    }

    function bucketLabel(bucket, granularity, long) {
      if (granularity === 'hour') {
        var hour = bucket.slice(11, 16);
        return long ? bucket.slice(0, 10) + ' ' + hour : hour;
      }

      if (granularity === 'month') {
        var month = new Date(bucket + '-01T00:00:00Z');
        return month.toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' });
      }

      var day = new Date(bucket + 'T00:00:00Z');
      var options = { month: 'short', day: 'numeric', timeZone: 'UTC' };
      if (long) {
        options.weekday = 'short';
      }

      return day.toLocaleDateString(undefined, options);
    }

    // Smallest round step (1, 2, 5 or 10 times a power of ten) so that three steps cover the value.
    function niceStep(value) {
      if (value <= 1) {
        return 1;
      }

      var power = Math.pow(10, Math.floor(Math.log10(value)));
      var multipliers = [1, 2, 5, 10];
      for (var i = 0; i < multipliers.length; i++) {
        if (multipliers[i] * power >= value) {
          return multipliers[i] * power;
        }
      }

      return 10 * power;
    }

    function chart(data) {
      var points = data.series.points;
      var granularity = data.series.granularity;
      var width = 960;
      var height = 260;
      var left = 48;
      var right = 84;
      var top = 12;
      var bottom = 30;
      var plotWidth = width - left - right;
      var plotHeight = height - top - bottom;
      var max = points.reduce(function (m, p) {
        return Math.max(m, p.views, p.visitors);
      }, 0);
      var step = niceStep(max / 3);
      var yMax = step * 3;
      var count = points.length;
      var column = count > 1 ? plotWidth / (count - 1) : plotWidth;

      var x = function (i) {
        return count > 1 ? left + i * column : left + plotWidth / 2;
      };
      var y = function (value) {
        return top + plotHeight - (value / yMax) * plotHeight;
      };
      var linePath = function (key) {
        return points.map(function (p, i) {
          return (i === 0 ? 'M' : 'L') + x(i).toFixed(1) + ' ' + y(p[key]).toFixed(1);
        }).join(' ');
      };

      var grid = [0, 1, 2, 3].map(function (tick) {
        var value = tick * step;
        return [
          svg('line', { class: 'grid', x1: left, x2: left + plotWidth, y1: y(value), y2: y(value) }),
          svg('text', { x: left - 8, y: y(value) + 4, 'text-anchor': 'end' }, value.toLocaleString()),
        ];
      });

      var every = Math.max(1, Math.ceil(count / 8));
      var xLabels = points.map(function (p, i) {
        if (i % every !== 0) {
          return null;
        }

        return svg('text', { x: x(i), y: height - 8, 'text-anchor': 'middle' }, bucketLabel(p.bucket, granularity, false));
      });

      var area = '';
      if (count > 0) {
        area = linePath('visitors') + ' L' + x(count - 1).toFixed(1) + ' ' + y(0) + ' L' + x(0).toFixed(1) + ' ' + y(0) + ' Z';
      }

      var last = points[count - 1] || { views: 0, visitors: 0 };
      var visitorsY = y(last.visitors);
      var viewsY = y(last.views);
      // Keep the two end labels apart by moving the upper one up, away from the x labels.
      if (Math.abs(visitorsY - viewsY) < 14) {
        if (visitorsY >= viewsY) {
          viewsY = visitorsY - 14;
        } else {
          visitorsY = viewsY - 14;
        }
      }

      var crosshair = svg('line', { class: 'crosshair', y1: top, y2: top + plotHeight, visibility: 'hidden' });
      var dotVisitors = svg('circle', { class: 'dot-visitors', r: 5, visibility: 'hidden' });
      var dotViews = svg('circle', { class: 'dot-views', r: 5, visibility: 'hidden' });
      var tooltip = h('div', { class: 'tooltip', hidden: true });

      var show = function (i) {
        var p = points[i];
        crosshair.setAttribute('x1', x(i));
        crosshair.setAttribute('x2', x(i));
        crosshair.setAttribute('visibility', 'visible');
        dotVisitors.setAttribute('cx', x(i));
        dotVisitors.setAttribute('cy', y(p.visitors));
        dotVisitors.setAttribute('visibility', 'visible');
        dotViews.setAttribute('cx', x(i));
        dotViews.setAttribute('cy', y(p.views));
        dotViews.setAttribute('visibility', 'visible');
        tooltip.replaceChildren(
          h('strong', null, bucketLabel(p.bucket, granularity, true)),
          h('span', null, 'Visitors: ' + number(p.visitors)),
          h('br'),
          h('span', null, 'Page views: ' + number(p.views))
        );
        tooltip.hidden = false;
        var share = x(i) / width;
        tooltip.style.left = (share * 100).toFixed(2) + '%';
        tooltip.style.transform = share > 0.6 ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)';
      };

      var hide = function () {
        crosshair.setAttribute('visibility', 'hidden');
        dotVisitors.setAttribute('visibility', 'hidden');
        dotViews.setAttribute('visibility', 'hidden');
        tooltip.hidden = true;
      };

      var hitWidth = count > 1 ? column : plotWidth;
      var hits = points.map(function (p, i) {
        return svg('rect', {
          class: 'hit',
          x: x(i) - hitWidth / 2,
          y: top,
          width: hitWidth,
          height: plotHeight,
          onmouseenter: function () {
            show(i);
          },
        });
      });

      var chartSvg = svg('svg', {
        class: 'chart',
        viewBox: '0 0 ' + width + ' ' + height,
        role: 'img',
        'aria-label': 'Visitors and page views, ' + PERIOD_NAMES[state.period],
        onmouseleave: hide,
      },
        grid,
        xLabels,
        svg('path', { class: 'area-visitors', d: area }),
        svg('path', { class: 'line line-views', d: linePath('views') }),
        svg('path', { class: 'line line-visitors', d: linePath('visitors') }),
        svg('text', { class: 'end-label', x: x(count - 1) + 10, y: visitorsY + 4 }, 'Visitors'),
        svg('text', { class: 'end-label', x: x(count - 1) + 10, y: viewsY + 4 }, 'Page views'),
        crosshair,
        dotViews,
        dotVisitors,
        hits);

      var table = h('details', null,
        h('summary', null, 'Show as table'),
        h('table', null,
          h('thead', null, h('tr', null,
            h('th', null, 'Time (UTC)'),
            h('th', { class: 'num' }, 'Visitors'),
            h('th', { class: 'num' }, 'Page views'))),
          h('tbody', null, points.map(function (p) {
            return h('tr', null,
              h('td', null, bucketLabel(p.bucket, granularity, true)),
              h('td', { class: 'num' }, number(p.visitors)),
              h('td', { class: 'num' }, number(p.views)));
          }))));

      return h('section', { class: 'panel chart-panel' },
        h('h2', null, 'Visitors and page views'),
        h('div', { class: 'legend' },
          h('span', { class: 'legend-item' }, h('span', { class: 'swatch visitors' }), 'Visitors'),
          h('span', { class: 'legend-item' }, h('span', { class: 'swatch views' }), 'Page views')),
        h('div', { class: 'chart-scroll' }, h('div', { class: 'chart-wrap' }, chartSvg, tooltip)),
        h('p', { class: 'caption' }, 'Times in UTC'),
        table);
    }

    function sharePanel(title, rows, emptyText) {
      var total = rows.reduce(function (sum, row) {
        return sum + row.value;
      }, 0);
      var body;
      if (rows.length === 0) {
        body = h('p', { class: 'muted' }, emptyText || 'Nothing yet in the ' + PERIOD_NAMES[state.period] + '.');
      } else {
        body = h('ol', { class: 'bars' }, rows.map(function (row) {
          var share = total > 0 ? row.value / total : 0;
          var label = row.href
            ? h('a', { class: 'bar-label', href: row.href, title: row.title || null }, row.label)
            : h('span', { class: 'bar-label', title: row.title || null }, row.label);
          return h('li', { class: 'bar' },
            h('span', { class: 'bar-fill', style: 'width: ' + (share * 100).toFixed(1) + '%' }),
            label,
            row.note ? h('span', { class: 'bar-note' }, row.note) : null,
            h('span', { class: 'bar-value' }, number(row.value), h('span', { class: 'bar-pct' }, Math.round(share * 100) + '%')));
        }));
      }

      return h('section', { class: 'panel' }, h('h2', null, title), body);
    }

    var regionNames = null;
    try {
      regionNames = new Intl.DisplayNames(undefined, { type: 'region' });
    } catch (error) {
      regionNames = null;
    }

    function countryLabel(code) {
      if (!/^[A-Z]{2}$/.test(code)) {
        return code;
      }

      var flag = String.fromCodePoint(0x1f1e6 + code.charCodeAt(0) - 65, 0x1f1e6 + code.charCodeAt(1) - 65);
      var name = code;
      try {
        name = (regionNames && regionNames.of(code)) || code;
      } catch (error) {
        name = code;
      }

      return flag + ' ' + name;
    }

    function capitalize(text) {
      return text.charAt(0).toUpperCase() + text.slice(1);
    }

    function panels(data) {
      var pages = sharePanel('Top pages', data.pages.map(function (p) {
        var note = number(p.visitors) + ' visitors · ' + duration(p.avg_engaged_seconds) + ' · ♥ ' + number(p.likes);
        return { label: p.path, title: 'Show only ' + p.path, href: href({ page: p.slug }), value: p.views, note: note };
      }));

      var channels = sharePanel('Channels', data.channels.map(function (c) {
        return { label: CHANNEL_NAMES[c.channel] || c.channel, value: c.views };
      }), 'No visits yet in the ' + PERIOD_NAMES[state.period] + '.');

      var referrers = sharePanel('Referrers', data.referrers.map(function (r) {
        return { label: [r.name, h('span', { class: 'tag' }, CHANNEL_NAMES[r.channel] || r.channel)], title: r.name, value: r.views };
      }), 'No other websites sent visitors yet.');

      var campaigns = sharePanel('Campaigns', data.campaigns.map(function (c) {
        var label = [c.source, c.medium, c.campaign].filter(Boolean).join(' / ');
        return { label: label, title: label, value: c.views };
      }), 'Tag links with ?utm_source=newsletter to see them here.');

      var countries = sharePanel('Countries', data.countries.map(function (c) {
        return { label: countryLabel(c.code), value: c.views };
      }));

      var cities = sharePanel('Cities', data.cities.map(function (c) {
        return { label: c.city + ', ' + c.country, value: c.views };
      }));

      var devices = sharePanel('Devices', data.devices.map(function (d) {
        return { label: capitalize(d.name), value: d.views };
      }));

      var browsers = sharePanel('Browsers', data.browsers.map(function (b) {
        return { label: b.name, value: b.views };
      }));

      var systems = sharePanel('Operating systems', data.operating_systems.map(function (o) {
        return { label: o.name, value: o.views };
      }));

      return h('div', { class: 'panels' }, pages, channels, referrers, campaigns, countries, cities, devices, browsers, systems);
    }

    function emptyState() {
      return h('div', { class: 'empty' },
        h('h2', null, 'No page views yet'),
        h('p', null, 'Nothing was recorded for ' + state.site + ' in the ' + PERIOD_NAMES[state.period] + ' or the period before. If the tracker is not installed yet, add this tag to the <head> of every page:'),
        copyBlock(installSnippet(state.site)),
        h('p', { class: 'muted' }, 'Visits from localhost are skipped on purpose. More options are on the Sites page.'));
    }

    function renderStats() {
      mainEl.replaceChildren(message('Loading the numbers…'));
      var query = new URLSearchParams({ site: state.site, period: state.period });
      if (state.page) {
        query.set('page', state.page);
      }

      api('/dashboard/api/breakdown?' + query.toString()).then(
        function (data) {
          renderHeader(data.summary.live_visitors);
          if (!data.page && data.summary.views === 0 && data.previous.views === 0) {
            mainEl.replaceChildren(emptyState());
            return;
          }

          var parts = [];
          if (data.page) {
            var path = data.pages.length > 0 ? data.pages[0].path : '/' + data.page;
            parts.push(h('div', { class: 'chip' },
              'Page: ' + path,
              h('a', { href: href({ page: null }), 'aria-label': 'Show all pages', title: 'Show all pages' }, '✕')));
          }

          parts.push(kpis(data), chart(data), panels(data));
          mainEl.replaceChildren.apply(mainEl, parts);
        },
        function (error) {
          mainEl.replaceChildren(errorBox(error));
        }
      );
    }

    function renderSites() {
      var errorText = h('p', { class: 'form-error', role: 'alert' });
      var domainInput = h('input', { name: 'domain', required: true, placeholder: 'example.com', autocomplete: 'off', spellcheck: 'false' });
      var nameInput = h('input', { name: 'name', placeholder: 'My blog', maxlength: 64, autocomplete: 'off' });
      var submit = h('button', { type: 'submit' }, 'Add site');

      var form = h('form', {
        class: 'add-site',
        onsubmit: function (event) {
          event.preventDefault();
          errorText.textContent = '';
          submit.disabled = true;
          api('/dashboard/api/sites', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ domain: domainInput.value, name: nameInput.value }),
          }).then(
            function (result) {
              state.sites = state.sites.concat([result.site]).sort(function (a, b) {
                return a.domain.localeCompare(b.domain);
              });
              state.site = result.site.id;
              renderHeader(null);
              renderSites();
            },
            function (error) {
              errorText.textContent = error.message;
              submit.disabled = false;
            }
          );
        },
      },
        h('label', null, 'Domain', domainInput),
        h('label', null, 'Name (optional)', nameInput),
        submit);

      var list;
      if (state.sites.length === 0) {
        list = h('p', { class: 'muted' }, 'No sites yet. Add your first one above.');
      } else {
        list = h('table', null,
          h('thead', null, h('tr', null, h('th', null, 'Name'), h('th', null, 'Domain'), h('th', null, 'Added'), h('th', null, ''))),
          h('tbody', null, state.sites.map(function (site) {
            return h('tr', null,
              h('td', null, site.name),
              h('td', null, site.domain),
              h('td', null, String(site.created_at).slice(0, 10)),
              h('td', null, h('a', { href: href({ site: site.id, page: null }) }, 'View stats')));
          })));
      }

      var installs = state.sites.map(function (site) {
        return [h('p', null, h('strong', null, site.domain)), copyBlock(installSnippet(site.id))];
      });

      mainEl.replaceChildren(h('div', { class: 'sites' },
        h('section', null,
          h('h2', null, 'Add a site'),
          h('p', { class: 'muted' }, 'Page views are accepted only from this domain (with or without www.).'),
          form,
          errorText),
        h('section', null, h('h2', null, 'Sites'), list),
        state.sites.length > 0
          ? h('section', null,
            h('h2', null, 'Install'),
            h('p', null, 'Add the tag to the <head> of every page. It records page views, time on page and campaign tags, and follows single-page-app navigation.'),
            installs)
          : null,
        h('section', null,
          h('h2', null, 'Likes and counters'),
          h('p', null, 'The script also gives your pages a small API:'),
          copyBlock(apiExample()))));
    }

    function start() {
      Promise.all([api('/dashboard/api/me'), api('/dashboard/api/sites')]).then(
        function (results) {
          state.email = results[0].email;
          state.sites = results[1].sites;
          var known = state.sites.find(function (site) {
            return site.id === state.site || site.domain === state.site;
          });
          state.site = known ? known.id : state.sites.length > 0 ? state.sites[0].id : null;
          renderHeader(null);

          if (state.view === 'sites' || !state.site) {
            renderSites();
            return;
          }

          renderStats();
        },
        function (error) {
          renderHeader(null);
          mainEl.replaceChildren(errorBox(error));
        }
      );
    }

    start();
  })();
  </script>
</body>
</html>
`;

export function renderDashboardHtml(): string {
  return DASHBOARD_HTML;
}
