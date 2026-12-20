import { FONT_FILES, INTER_FONT_URL } from './fonts.generated';

// The dashboard is a static shell: the page reads site, period, page, metric and view from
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
  <meta name="color-scheme" content="light dark">
  <title>Analytics</title>
  <link rel="preload" href="__INTER_FONT_URL__" as="font" type="font/woff2" crossorigin>
  <style>
    @font-face {
      font-family: 'Inter';
      src: url('__INTER_FONT_URL__') format('woff2');
      font-weight: 100 900;
      font-style: normal;
      font-display: swap;
    }
    :root {
      --paper: #fbf9f5;
      --paper-2: #f3efe7;
      --panel: #fffdf9;
      --raised: #ffffff;
      --ink: #1d1b18;
      --ink-2: #5d574e;
      --ink-3: #8b8478;
      --rule: #e7e1d6;
      --rule-2: #d6cebf;
      --rule-head: #1d1b18;
      --accent: #c8502e;
      --accent-ink: #a63f20;
      --accent-wash: rgba(200, 80, 46, 0.1);
      --prev: #9b9385;
      --bar: #d6cab8;
      --bar-muted: #cfc6b8;
      --good: #2d7a4f;
      --bad: #b4352a;
      --live: #2d7a4f;
      --h1: #fee1d7;
      --h2: #f8c3b1;
      --h3: #eb9e84;
      --h4: #d77755;
      --h5: #98370c;
      --shadow: 0 1px 2px rgba(29, 27, 24, 0.06), 0 8px 24px rgba(29, 27, 24, 0.1);
      --font: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
      --mono: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --paper: #161513;
        --paper-2: #1e1c1a;
        --panel: #1e1c1a;
        --raised: #24221f;
        --ink: #ece7df;
        --ink-2: #a9a195;
        --ink-3: #7b746a;
        --rule: #2c2925;
        --rule-2: #3d3933;
        --rule-head: #5a554d;
        --accent: #e06b47;
        --accent-ink: #ef8a68;
        --accent-wash: rgba(224, 107, 71, 0.14);
        --prev: #7a7368;
        --bar: #4d463d;
        --bar-muted: #4a443c;
        --good: #6cc58f;
        --bad: #f08a80;
        --live: #6cc58f;
        --h1: #3f271e;
        --h2: #613425;
        --h3: #89452d;
        --h4: #b65937;
        --h5: #f99c7c;
        --shadow: 0 1px 2px rgba(0, 0, 0, 0.3), 0 8px 24px rgba(0, 0, 0, 0.35);
      }
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html { -webkit-text-size-adjust: 100%; }
    body {
      background: var(--paper);
      color: var(--ink);
      font-family: var(--font);
      font-size: 14px;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    a { color: inherit; text-decoration-color: var(--rule-2); text-underline-offset: 3px; }
    a:hover { text-decoration-color: currentColor; }
    button { font: inherit; color: inherit; background: none; border: none; cursor: pointer; }
    :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }
    .wrap { max-width: 1440px; margin: 0 auto; padding: 0 28px; }
    @media (max-width: 640px) { .wrap { padding: 0 16px; } }

    /* Header */
    .top { border-bottom: 1px solid var(--rule); background: var(--paper); position: sticky; top: 0; z-index: 10; }
    .top-inner { display: flex; align-items: center; gap: 20px; min-height: 56px; flex-wrap: wrap; padding-top: 8px; padding-bottom: 8px; }
    .brand { display: inline-flex; align-items: center; gap: 8px; font-family: var(--font); font-size: 17px; font-weight: 600; text-decoration: none; letter-spacing: -0.01em; }
    .brand-mark { width: 14px; height: 14px; display: inline-block; }
    .site-select {
      appearance: none;
      -webkit-appearance: none;
      font: inherit;
      font-weight: 600;
      font-size: 14px;
      color: var(--ink);
      background-color: transparent;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%23898273' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 10px center;
      border: 1px solid var(--rule);
      border-radius: 6px;
      padding: 5px 30px 5px 10px;
      max-width: 260px;
      text-overflow: ellipsis;
      cursor: pointer;
    }
    .site-select:hover { border-color: var(--rule-2); }
    .site-select option { background: var(--paper); color: var(--ink); }
    .periods { display: flex; gap: 2px; overflow-x: auto; }
    .periods a {
      text-decoration: none;
      padding: 6px 9px 5px;
      color: var(--ink-2);
      font-weight: 500;
      font-size: 13px;
      border-bottom: 2px solid transparent;
      white-space: nowrap;
    }
    .periods a:hover { color: var(--ink); }
    .periods a[aria-current='page'] { color: var(--ink); border-bottom-color: var(--accent); }
    .top-meta { display: flex; align-items: center; gap: 16px; margin-left: auto; font-size: 13px; color: var(--ink-2); }
    .top-meta a { text-decoration: none; }
    .top-meta a:hover { color: var(--ink); }
    .email { max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .live { display: inline-flex; align-items: center; gap: 7px; font-variant-numeric: tabular-nums; color: var(--ink); }
    .live-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--live); position: relative; }
    .live-dot::after {
      content: '';
      position: absolute;
      inset: -4px;
      border-radius: 50%;
      border: 1.5px solid var(--live);
      opacity: 0;
      animation: ping 2.4s ease-out infinite;
    }
    .live.is-zero { color: var(--ink-2); }
    .live.is-zero .live-dot { background: var(--ink-3); }
    .live.is-zero .live-dot::after { display: none; }
    @keyframes ping { 0% { transform: scale(0.6); opacity: 0.7; } 80%, 100% { transform: scale(1.6); opacity: 0; } }
    @media (max-width: 860px) {
      .periods { order: 3; margin-left: 0; width: 100%; }
      .top-meta { margin-left: auto; }
      .email { display: none; }
    }
    @media (max-width: 560px) {
      .top-inner { column-gap: 10px; row-gap: 6px; }
      .site-select { max-width: calc(100vw - 150px); }
      .top-meta { gap: 12px; }
      .periods a { padding-right: 8px; padding-left: 8px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .live-dot::after { animation: none; }
      .main { transition: none; }
    }

    /* Page */
    .main { padding-bottom: 32px; transition: opacity 0.15s; }
    .main.is-loading { opacity: 0.45; pointer-events: none; }
    .message { padding: 80px 0; color: var(--ink-2); text-align: center; }
    .error-box { margin-top: 32px; border-left: 3px solid var(--bad); padding: 12px 16px; background: var(--paper-2); }

    .intro { padding-top: 24px; padding-bottom: 0; }
    .report-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 8px 16px; flex-wrap: wrap; margin-bottom: 10px; }
    .eyebrow { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; color: var(--ink-2); font-size: 13px; }
    .eyebrow .sep { color: var(--rule-2); }
    .update-line { display: flex; align-items: center; justify-content: flex-end; gap: 10px; min-height: 28px; color: var(--ink-2); font-size: 13px; }
    .updated-at { font-variant-numeric: tabular-nums; }
    .refresh { border: 1px solid var(--rule-2); border-radius: 5px; padding: 3px 9px; color: var(--ink-2); font-size: 13px; }
    .refresh:hover { color: var(--ink); border-color: var(--ink-3); background: var(--paper-2); }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--ink);
      background: var(--paper-2);
      border: 1px solid var(--rule);
      border-radius: 999px;
      padding: 1px 4px 1px 10px;
      max-width: 100%;
    }
    .chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .chip a { text-decoration: none; color: var(--ink-2); padding: 0 6px; border-radius: 999px; }
    .chip a:hover { color: var(--ink); background: var(--rule); }
    .lede {
      font-family: var(--font);
      font-size: 18px;
      line-height: 1.45;
      font-weight: 500;
      letter-spacing: -0.01em;
      text-wrap: pretty;
    }
    .lede strong { font-weight: 650; }
    .coverage-strip { display: flex; align-items: center; gap: 6px 12px; flex-wrap: wrap; margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--rule); color: var(--ink-2); font-size: 13px; }
    @media (max-width: 640px) {
      .report-toolbar { align-items: flex-start; }
      .update-line { justify-content: space-between; width: 100%; }
      .lede { font-size: 16px; }
    }

    /* KPI strip */
    .kpis {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: 1px;
      background: var(--rule);
      border-top: 1px solid var(--rule-2);
      border-bottom: 1px solid var(--rule);
    }
    .kpis.no-likes { grid-template-columns: repeat(5, minmax(0, 1fr)); }
    @media (max-width: 1000px) { .kpis, .kpis.no-likes { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    @media (max-width: 560px) { .kpis, .kpis.no-likes { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .kpi {
      position: relative;
      display: grid;
      grid-template-columns: 1fr auto;
      grid-template-areas: 'label label' 'value spark' 'foot foot';
      align-items: end;
      gap: 2px 8px;
      text-align: left;
      background: var(--paper);
      padding: 14px 16px 13px;
      min-width: 0;
    }
    .kpi:hover { background: var(--raised); }
    .kpi[aria-pressed='true']::before {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      top: -1px;
      height: 3px;
      background: var(--accent);
    }
    .kpi-label { grid-area: label; color: var(--ink-2); font-size: 13px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .kpi[aria-pressed='true'] .kpi-label { color: var(--ink); }
    .kpi-value { grid-area: value; font-size: 25px; font-weight: 650; letter-spacing: -0.025em; line-height: 1.15; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .kpi-spark { grid-area: spark; display: block; margin-bottom: 5px; }
    .kpi-foot { grid-area: foot; display: flex; gap: 6px; align-items: baseline; font-size: 13px; color: var(--ink-2); white-space: nowrap; overflow: hidden; font-variant-numeric: tabular-nums; }
    .spark-line { fill: none; stroke: var(--ink-3); stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round; }
    .kpi[aria-pressed='true'] .spark-line { stroke: var(--accent); }
    .spark-end { fill: var(--accent); }
    .delta { font-weight: 600; }
    .delta.good { color: var(--good); }
    .delta.bad { color: var(--bad); }
    .delta.flat { color: var(--ink-2); font-weight: 500; }

    /* Layout */
    .report-group {
      margin-top: 18px;
      padding: 13px 16px 16px;
      background: var(--panel);
      border: 1px solid var(--rule);
      border-radius: 8px;
    }
    .group-title {
      color: var(--ink-2);
      font-size: 13px;
      font-weight: 650;
      letter-spacing: 0.055em;
      line-height: 1.4;
      text-transform: uppercase;
      margin-bottom: 9px;
    }
    .overview-group .kpis {
      margin-top: 2px;
    }
    .row { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px 24px; margin-top: 14px; align-items: start; }
    @media (min-width: 980px) {
      .row-main { grid-template-columns: minmax(0, 2.1fr) minmax(0, 1fr); }
      .row-split { grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); }
      .row-even { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
    }
    .row-main.sparse-notes {
      grid-template-columns: minmax(0, 1fr);
    }
    .row-main.sparse-notes > .section {
      display: grid;
      grid-template-columns: minmax(110px, 150px) minmax(0, 1fr);
      column-gap: 16px;
      align-items: start;
    }
    .row-main.sparse-notes > .section > .section-head {
      margin-bottom: 0;
    }
    .row-main.sparse-notes > .section > .notes,
    .row-main.sparse-notes > .section > .notes-empty {
      grid-column: 2;
    }
    .row-main.sparse-notes > .section .note {
      padding: 0;
      border-bottom: 0;
    }
    @media (max-width: 979px) {
      .row-main.sparse-notes > .section {
        display: block;
      }
      .row-main.sparse-notes > .section > .section-head {
        margin-bottom: 4px;
      }
    }
    .section { border-top: 1px solid var(--rule); padding-top: 9px; min-width: 0; }
    .section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px 16px; flex-wrap: wrap; margin-bottom: 4px; }
    .section h2 { font-family: var(--font); font-size: 16px; font-weight: 600; letter-spacing: -0.01em; line-height: 1.35; }
    .section h3 { font-size: 13px; font-weight: 600; color: var(--ink-2); margin: 16px 0 4px; }
    .sub { color: var(--ink-2); font-size: 13px; margin-bottom: 10px; }
    .muted { color: var(--ink-2); }
    .small { font-size: 13px; }
    .legend { display: flex; gap: 16px; font-size: 13px; color: var(--ink-2); }
    .legend span { display: inline-flex; align-items: center; gap: 6px; }
    .legend-toggle { display: inline-flex; align-items: center; gap: 6px; color: var(--ink-2); padding: 0; font-size: inherit; }
    .legend-toggle:hover { color: var(--ink); }
    .legend-toggle[aria-pressed='false'] .key.prev { opacity: 0.45; }
    .channel-label { color: var(--ink-2); }
    .key { display: inline-block; width: 14px; height: 0; border-top: 2px solid var(--accent); }
    .key.prev { border-top: 1.5px solid var(--prev); }
    .tabs { display: inline-flex; gap: 12px; font-size: 13px; }
    .tabs button { color: var(--ink-2); padding: 2px 0; border-bottom: 1.5px solid transparent; }
    .tabs button[aria-pressed='true'] { color: var(--ink); border-bottom-color: var(--ink); }

    /* Main chart */
    .chart-slot { min-width: 0; }
    .chart-host { position: relative; margin-top: 6px; }
    .chart { display: block; overflow: visible; }
    .chart text { fill: var(--ink-2); font-size: 11.5px; font-variant-numeric: tabular-nums; }
    .chart .grid { stroke: var(--rule); stroke-width: 1; shape-rendering: crispEdges; }
    .chart .base { stroke: var(--rule-2); stroke-width: 1; shape-rendering: crispEdges; }
    .chart .line { fill: none; stroke: var(--accent); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
    .chart .line.partial { stroke-dasharray: 3 4; }
    .chart .line-prev { fill: none; stroke: var(--prev); stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round; }
    .chart .lone { fill: var(--accent); }
    .chart .lone-prev { fill: var(--prev); }
    .chart .area { fill: var(--accent-wash); }
    .chart .cross { stroke: var(--ink-3); stroke-width: 1; shape-rendering: crispEdges; }
    .chart .dot { fill: var(--accent); stroke: var(--paper); stroke-width: 2; }
    .chart .dot-prev { fill: var(--prev); stroke: var(--paper); stroke-width: 2; }
    .chart .peak-value { fill: var(--ink); font-weight: 600; font-size: 12px; }
    .chart .peak-note { fill: var(--ink-2); font-size: 11.5px; }
    .chart .peak-value, .chart .peak-note { paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; }
    .chart .hit { fill: transparent; cursor: crosshair; }
    .chart:focus { outline: none; }
    .chart:focus-visible { outline: 2px solid var(--accent); outline-offset: 4px; }
    .tip {
      position: absolute;
      top: 0;
      z-index: 5;
      pointer-events: none;
      background: var(--raised);
      border: 1px solid var(--rule);
      border-radius: 8px;
      box-shadow: var(--shadow);
      padding: 9px 12px 10px;
      font-size: 13px;
      min-width: 168px;
      white-space: nowrap;
    }
    .tip-date { color: var(--ink-2); margin-bottom: 5px; }
    .tip-row { display: flex; align-items: center; gap: 8px; font-variant-numeric: tabular-nums; }
    .tip-row strong { font-size: 15px; font-weight: 600; }
    .tip-row + .tip-row { margin-top: 2px; color: var(--ink-2); }
    .tip-extra { border-top: 1px solid var(--rule); margin-top: 7px; padding-top: 6px; color: var(--ink-2); }
    .float-tip { position: fixed; top: 0; left: 0; }
    details.table-view { margin-top: 10px; font-size: 13px; }
    details.table-view summary { cursor: pointer; color: var(--ink-2); width: max-content; }
    details.table-view summary:hover { color: var(--ink); }
    details.table-view .scroll { max-height: 320px; overflow: auto; margin-top: 8px; }

    /* Notes */
    .notes { list-style: none; }
    .note { display: grid; grid-template-columns: 16px 1fr; gap: 2px 8px; padding: 12px 0 13px; border-bottom: 1px solid var(--rule); }
    .note:last-child { border-bottom: none; }
    .note-mark { font-size: 10px; line-height: 23px; color: var(--ink-3); text-align: center; }
    .note.good .note-mark { color: var(--good); }
    .note.bad .note-mark { color: var(--bad); }
    .note p { font-family: var(--font); font-size: 14px; line-height: 1.5; text-wrap: pretty; }
    .note strong { font-weight: 600; }
    .note a { font-family: var(--font); font-size: 13px; color: var(--accent-ink); text-decoration: none; white-space: nowrap; margin-left: 4px; }
    .note a:hover { text-decoration: underline; }
    .notes-empty { font-family: var(--font); font-size: 14px; color: var(--ink-2); padding: 8px 0; }

    /* Tables and lists */
    table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
    th { font-size: 13px; font-weight: 500; color: var(--ink-2); text-align: right; padding: 0 0 7px 14px; border-bottom: 1px solid var(--rule-2); white-space: nowrap; }
    th:first-child, td:first-child { text-align: left; padding-left: 0; }
    td { text-align: right; padding: 8px 0 8px 14px; border-bottom: 1px solid var(--rule); white-space: nowrap; vertical-align: top; }
    tbody tr:hover td { background: var(--raised); }
    td.page-cell { white-space: normal; width: 100%; max-width: 0; }
    .page-link { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-decoration: none; }
    .page-link:hover { text-decoration: underline; text-decoration-color: var(--rule-2); }
    .pages-tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--rule); margin: 5px 0 12px; }
    .pages-tab { color: var(--ink-2); padding: 5px 8px 7px; border-bottom: 2px solid transparent; font: inherit; font-size: 13px; }
    .pages-tab[aria-selected='true'] { color: var(--ink); border-bottom-color: var(--accent); }
    .pages-tab:focus-visible, .pages-sort:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 2px; }
    .pages-description { color: var(--ink-2); font-size: 13px; margin: 0 0 10px; }
    .pages-search { display: grid; gap: 4px; width: min(100%, 280px); margin: 0 0 10px; }
    .pages-search span { color: var(--ink-2); font-size: 13px; }
    .pages-search input { width: 100%; color: var(--ink); background: var(--paper); border: 1px solid var(--rule-2); border-radius: 5px; padding: 6px 8px; font: inherit; font-size: 13px; }
    .pages-search input:focus { border-color: var(--accent); outline: 2px solid var(--accent-wash); }
    .pages-table-wrap { overflow-x: auto; max-width: 100%; min-width: 0; }
    .pages-table { min-width: 360px; }
    .pages-columns-toggle { display: none; }
    .pages-table td.page-cell { min-width: 120px; padding-right: 16px; }
    .pages-table .page-link { padding: 2px 0; line-height: 1.45; }
    .pages-sort { display: inline-flex; align-items: center; gap: 3px; padding: 2px 0; color: inherit; background: none; border: 0; font: inherit; cursor: pointer; }
    .pages-sort-indicator { color: var(--accent-ink); font-size: 10px; }
    .pages-zero, .pages-missing { color: var(--ink-2); font-weight: 400; }
    .pages-empty { color: var(--ink-2); text-align: left !important; white-space: normal !important; padding: 16px 0 !important; }
    .pages-more { margin-top: 10px; }
    .inline-bar { display: block; height: 3px; margin-top: 6px; border-radius: 2px; background: var(--bar); min-width: 2px; }
    .change.good { color: var(--good); }
    .change.bad { color: var(--bad); }
    .change.flat { color: var(--ink-2); }
    .tag {
      display: inline-block;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.02em;
      color: var(--accent-ink);
      border: 1px solid currentColor;
      border-radius: 4px;
      padding: 0 4px;
      line-height: 15px;
      vertical-align: 1px;
    }
    .tag.plain { color: var(--ink-2); font-weight: 500; }
    @media (max-width: 640px) { .hide-sm { display: none; } }
    @media (max-width: 640px) {
      .pages-table { min-width: 280px; }
      .pages-table td.page-cell { min-width: 100px; padding-right: 12px; }
      .pages-table.show-all-columns { min-width: 640px; }
      .pages-table.show-all-columns .hide-sm { display: table-cell; }
      .pages-columns-toggle { display: inline-flex; margin: 0 0 8px; }
    }
    .list { list-style: none; font-variant-numeric: tabular-nums; }
    .item {
      position: relative;
      display: flex;
      align-items: baseline;
      gap: 10px;
      padding: 6px 0 9px;
    }
    .item-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .item-label .tag { margin-left: 6px; }
    .item-note { color: var(--ink-2); font-size: 13px; white-space: nowrap; }
    .source-channel-note { color: var(--ink-2); }
    @media (max-width: 640px) { .source-channel-note { max-width: 62px; white-space: normal; text-align: right; font-size: 13px; line-height: 1.2; } }
    .item-value { font-weight: 600; white-space: nowrap; }
    .item-share { color: var(--ink-2); width: 3.2em; text-align: right; white-space: nowrap; }
    .item-bar { position: absolute; left: 0; bottom: 2px; height: 3px; border-radius: 2px; background: var(--bar); }
    .code { display: inline-block; min-width: 26px; font-size: 10.5px; font-weight: 600; color: var(--ink-2); border: 1px solid var(--rule-2); border-radius: 3px; text-align: center; margin-right: 8px; line-height: 15px; vertical-align: 1px; }
    .more { margin-top: 6px; font-size: 13px; color: var(--ink-2); }
    .more:hover { color: var(--ink); text-decoration: underline; }
    .pair { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0 28px; }
    @media (max-width: 560px) { .pair { grid-template-columns: minmax(0, 1fr); } }

    /* Heat grid */
    .heat { display: grid; grid-template-columns: 30px repeat(24, minmax(0, 1fr)); gap: 2px; font-variant-numeric: tabular-nums; }
    .heat-day { font-size: 13px; color: var(--ink-2); line-height: 18px; }
    .heat-cell { height: 18px; border-radius: 2px; background: var(--paper); }
    .heat-cell.h1 { background: var(--h1); }
    .heat-cell.h2 { background: var(--h2); }
    .heat-cell.h3 { background: var(--h3); }
    .heat-cell.h4 { background: var(--h4); }
    .heat-cell.h5 { background: var(--h5); }
    .heat-cell:hover { outline: 1.5px solid var(--ink); outline-offset: 0; }
    .heat-hours { display: grid; grid-template-columns: 30px repeat(4, minmax(0, 1fr)); font-size: 13px; color: var(--ink-2); margin-top: 4px; }
    .heat-foot { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; align-items: center; margin-top: 12px; font-size: 13px; color: var(--ink-2); }
    .scale { display: inline-flex; align-items: center; gap: 3px; }
    .scale i { display: inline-block; width: 14px; height: 10px; border-radius: 2px; }
    .scale span { margin: 0 4px; }

    /* Time histogram */
    .bins { list-style: none; font-variant-numeric: tabular-nums; }
    .bin { display: grid; grid-template-columns: 76px minmax(0, 1fr) 52px 38px; align-items: center; gap: 10px; padding: 5px 0; }
    .bin-label { color: var(--ink-2); font-size: 13px; white-space: nowrap; }
    .bin-track { height: 14px; }
    .bin-bar { height: 14px; background: var(--bar-muted); border-radius: 0 4px 4px 0; min-width: 2px; }
    .bin.read .bin-bar { background: var(--accent); }
    .bin-value { text-align: right; font-weight: 600; }
    .bin-share { text-align: right; color: var(--ink-2); }
    .callout { font-family: var(--font); font-size: 15px; line-height: 1.45; margin-bottom: 12px; text-wrap: pretty; }
    .callout strong { font-weight: 600; }

    /* Footer */
    .foot { margin-top: 24px; padding-top: 14px; border-top: 1px solid var(--rule); color: var(--ink-2); font-size: 13px; display: flex; flex-wrap: wrap; gap: 6px 24px; }
    @media (max-width: 640px) {
      .report-group { margin-top: 14px; padding: 12px; }
      .group-title { margin-bottom: 8px; }
      .row { gap: 14px; margin-top: 12px; }
      .kpi { padding: 11px 12px; }
    }

    /* Sites page */
    .sites { max-width: 760px; padding-top: 36px; }
    .sites .section { margin-bottom: 36px; }
    .sites p { margin-bottom: 10px; }
    .sites table td { white-space: normal; }
    .empty { max-width: 720px; padding-top: 48px; }
    .empty h1 { font-family: var(--font); font-weight: 600; font-size: 24px; letter-spacing: -0.012em; margin-bottom: 10px; }
    .empty p { margin-bottom: 12px; }
    .snippet-wrap { position: relative; margin: 8px 0 16px; }
    .snippet {
      background: var(--paper-2);
      border: 1px solid var(--rule);
      border-radius: 6px;
      padding: 12px 14px;
      padding-right: 84px;
      font-family: var(--mono);
      font-size: 12px;
      line-height: 1.6;
      white-space: pre-wrap;
      word-break: break-all;
    }
    .btn {
      font-size: 13px;
      font-weight: 600;
      background: var(--ink);
      color: var(--paper);
      border-radius: 6px;
      padding: 7px 14px;
    }
    .btn:hover { background: var(--accent); }
    .btn:disabled { opacity: 0.6; cursor: default; }
    .copy { position: absolute; top: 8px; right: 8px; padding: 3px 10px; font-size: 13px; }
    .add-site { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; margin-top: 12px; }
    .add-site label { display: flex; flex-direction: column; font-size: 13px; color: var(--ink-2); gap: 4px; }
    .add-site input {
      font: inherit;
      color: var(--ink);
      background: var(--paper);
      border: 1px solid var(--rule-2);
      border-radius: 6px;
      padding: 6px 10px;
      min-width: 220px;
    }
    .add-site input:focus { border-color: var(--accent); outline: none; }
    .form-error { color: var(--bad); font-size: 13px; margin-top: 8px; min-height: 1.2em; }
  </style>
</head>
<body>
  <header class="top"><div class="wrap top-inner" id="header"></div></header>
  <main class="wrap main" id="main"><p class="message">Loading…</p></main>
  <script>
  (function () {
    'use strict';

    var PERIODS = ['24h', '7d', '30d', '90d', '12mo', 'all'];
    var PERIOD_WORDS = {
      '24h': { now: 'last 24 hours', before: 'previous 24 hours' },
      '7d': { now: 'last 7 days', before: 'previous 7 days' },
      '30d': { now: 'last 30 days', before: 'previous 30 days' },
      '90d': { now: 'last 90 days', before: 'previous 90 days' },
      '12mo': { now: 'last 12 months', before: 'previous 12 months' },
      all: { now: 'all time', before: null },
    };
    var CHANNEL_FILTERS = ['direct', 'search', 'social', 'ai', 'campaign', 'other'];
    var CHANNEL_NAMES = {
      direct: 'Direct',
      search: 'Search',
      social: 'Social',
      ai: 'AI assistants',
      campaign: 'Campaigns',
      other: 'Other websites',
      internal: 'Internal',
    };
    var CHANNEL_HELP = {
      direct: 'No referrer: typed, bookmarked, or from an app',
      search: 'Search engines',
      social: 'Social sites and forums',
      ai: 'ChatGPT, Perplexity, Claude and others',
      campaign: 'Links tagged with utm_source',
      other: 'Links on other websites',
    };
    var GRANULARITY_WORDS = { hour: 'hour', day: 'day', month: 'month' };
    var METRICS = [
      { key: 'visitors', label: 'Visitors', kind: 'count', unit: 'visitors', help: 'Different people, counted without cookies.' },
      { key: 'views', label: 'Page views', kind: 'count', unit: 'page views', help: 'Every time a page was opened.' },
      { key: 'views_per_visitor', label: 'Views per visitor', kind: 'decimal', unit: 'pages per visitor', help: 'Pages one visitor opened, on average.' },
      { key: 'bounce_rate', label: 'Bounce rate', kind: 'percent', unit: 'bounced', lowerIsBetter: true, help: 'Visitors who left after one page.' },
      { key: 'avg_engaged_seconds', label: 'Time on page', kind: 'duration', unit: 'on average', help: 'How long a page stayed open and visible, on average.' },
      { key: 'likes', label: 'Likes', kind: 'count', unit: 'likes', help: 'Hearts readers gave your pages.' },
    ];
    var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    var DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    var SVG_NS = 'http://www.w3.org/2000/svg';
    var NUMBER = new Intl.NumberFormat('en-US');
    var COMPACT = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
    var TZ_OFFSET = -new Date().getTimezoneOffset();

    var regionNames = null;
    try {
      regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
    } catch (error) {
      regionNames = null;
    }

    var state = {
      site: null,
      period: '7d',
      page: null,
      channel: null,
      referrer: null,
      view: null,
      metric: null,
      metricSelectedManually: false,
      showPrevious: true,
      sites: [],
      email: null,
      data: null,
      request: 0,
    };

    var headerEl = document.getElementById('header');
    var mainEl = document.getElementById('main');
    var chartRedraw = null;
    var chartSlot = null;

    function findMetric(key) {
      return METRICS.find(function (metric) {
        return metric.key === key;
      });
    }

    function readLocation() {
      var params = new URLSearchParams(location.search);
      var period = params.get('period') === '1d' ? '24h' : params.get('period');
      var metric = params.get('metric');
      state.site = params.get('site');
      state.period = PERIODS.indexOf(period) >= 0 ? period : '7d';
      state.page = params.get('page');
      var channel = params.get('channel');
      state.channel = CHANNEL_FILTERS.indexOf(channel) >= 0 ? channel : null;
      state.referrer = params.get('referrer') || null;
      state.view = params.get('view');
      state.metric = findMetric(metric) ? metric : null;
      if (state.metric === 'likes' && !canShowLikes()) {
        state.metric = null;
        history.replaceState(null, '', href({ metric: null, view: state.view }));
      }
    }

    function hasComparison() {
      return state.period !== 'all';
    }

    function hasPreviousTraffic(data) {
      return Boolean(data && data.previous && data.previous.views > 0);
    }

    function canCompare(data, metric) {
      if (!hasComparison() || !hasPreviousTraffic(data)) {
        return false;
      }

      if (metric && !known(data.previous[metric.key])) {
        return false;
      }

      if (metric && ['visitors', 'views_per_visitor', 'bounce_rate'].indexOf(metric.key) >= 0) {
        return visitorsCounted(data.previous);
      }

      return true;
    }

    function hasFilter() {
      return Boolean(state.page || state.channel || state.referrer);
    }

    function canShowLikes() {
      return !state.channel && !state.referrer;
    }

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
      var merged = Object.assign(
        {
          site: state.site,
          period: state.period,
          page: state.page,
          channel: state.channel,
          referrer: state.referrer,
          metric: state.metric,
          view: null,
        },
        changes
      );
      var query = new URLSearchParams();
      ['site', 'period', 'page', 'channel', 'referrer', 'metric', 'view'].forEach(function (key) {
        if (merged[key]) {
          query.set(key, merged[key]);
        }
      });

      return '?' + query.toString();
    }

    // In-page navigation: a plain click keeps the page and reloads only the numbers.
    function navLink(changes, attrs) {
      var target = href(changes);
      var link = h('a', Object.assign({ href: target }, attrs || {}), Array.prototype.slice.call(arguments, 2));
      link._navChanges = changes;
      link.addEventListener('click', function (event) {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
          return;
        }

        event.preventDefault();
        var latest = href(changes);
        link.setAttribute('href', latest);
        history.pushState(null, '', latest);
        state.metricSelectedManually = false;
        if ('page' in changes || 'channel' in changes || 'referrer' in changes) {
          // A page filter changes every number, so start from the summary at the top.
          window.scrollTo(0, 0);
        }

        route();
      });

      return link;
    }

    function syncNavLinks() {
      var links = document.querySelectorAll('a');
      links.forEach(function (link) {
        if (link._navChanges) {
          link.setAttribute('href', href(link._navChanges));
        }
      });
    }

    // Formatting (en-US everywhere, so the page and the server-written notes agree)

    function integer(value) {
      if (value === null || value === undefined) {
        return '—';
      }

      return Math.abs(value) >= 10000 ? COMPACT.format(value) : NUMBER.format(Math.round(value));
    }

    function full(value) {
      if (value === null || value === undefined) {
        return '—';
      }

      return NUMBER.format(Math.round(value));
    }

    function percent(rate) {
      if (rate === null || rate === undefined) {
        return '—';
      }

      return Math.round(rate * 100) + '%';
    }

    function share(part, whole) {
      if (!whole) {
        return '0%';
      }

      var value = (part / whole) * 100;
      if (value > 0 && value < 1) {
        return '<1%';
      }

      return Math.round(value) + '%';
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

      if (rest === 0) {
        return minutes + 'm';
      }

      return minutes + 'm ' + String(rest).padStart(2, '0') + 's';
    }

    function scrollPercent(depth) {
      if (!known(depth)) {
        return '—';
      }

      return Math.round(depth) + '%';
    }

    function formatMetric(metric, value) {
      if (metric.kind === 'percent') {
        return percent(value);
      }

      if (metric.kind === 'duration') {
        return duration(value);
      }

      if (metric.kind === 'decimal') {
        return decimal(value);
      }

      return integer(value);
    }

    function offsetLabel(minutes) {
      if (minutes === 0) {
        return 'UTC';
      }

      var sign = minutes > 0 ? '+' : '−';
      var abs = Math.abs(minutes);
      var hours = Math.floor(abs / 60);
      var rest = abs % 60;
      return 'UTC' + sign + hours + (rest ? ':' + String(rest).padStart(2, '0') : '');
    }

    function zoneOf(data) {
      return offsetLabel(data.tz_offset !== undefined ? data.tz_offset : TZ_OFFSET);
    }

    function updatedLabel(data) {
      var updated = new Date(data.range.to);
      if (!known(data.range.to) || Number.isNaN(updated.getTime())) {
        return 'Update time unavailable';
      }

      return 'Updated ' + updated.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    }

    // Bucket labels are wall-clock times in the viewer's zone; read them as UTC so nothing shifts.
    function bucketDate(bucket) {
      if (bucket.length === 7) {
        return new Date(bucket + '-01T00:00:00Z');
      }

      if (bucket.length === 10) {
        return new Date(bucket + 'T00:00:00Z');
      }

      return new Date(bucket.replace(' ', 'T') + ':00Z');
    }

    function dateText(date, options) {
      return date.toLocaleDateString('en-US', Object.assign({ timeZone: 'UTC' }, options));
    }

    function bucketTick(bucket, granularity, count) {
      var date = bucketDate(bucket);
      if (granularity === 'hour') {
        return bucket.slice(11, 16);
      }

      if (granularity === 'month') {
        if (state.period === 'all') {
          return dateText(date, { month: 'short', year: '2-digit' });
        }

        var month = dateText(date, { month: 'short' });
        return date.getUTCMonth() === 0 ? month + ' ' + date.getUTCFullYear() : month;
      }

      if (count <= 8) {
        return dateText(date, { weekday: 'short' }) + ' ' + date.getUTCDate();
      }

      return dateText(date, { month: 'short', day: 'numeric' });
    }

    function bucketLong(bucket, granularity) {
      var date = bucketDate(bucket);
      if (granularity === 'hour') {
        return dateText(date, { weekday: 'short', month: 'short', day: 'numeric' }) + ', ' + bucket.slice(11, 16);
      }

      if (granularity === 'month') {
        return dateText(date, { month: 'long', year: 'numeric' });
      }

      return dateText(date, { weekday: 'short', month: 'short', day: 'numeric' });
    }

    function rangeText(data) {
      var points = data.series.points;
      if (points.length === 0) {
        return '';
      }

      var first = bucketDate(points[0].bucket);
      var last = bucketDate(points[points.length - 1].bucket);
      if (data.series.granularity === 'hour') {
        return 'Since ' + dateText(first, { weekday: 'short' }) + ' ' + points[0].bucket.slice(11, 16);
      }

      if (data.series.granularity === 'month') {
        return dateText(first, { month: 'short', year: 'numeric' }) + ' – ' + dateText(last, { month: 'short', year: 'numeric' });
      }

      return dateText(first, { month: 'short', day: 'numeric' }) + ' – ' + dateText(last, { month: 'short', day: 'numeric', year: 'numeric' });
    }

    function countryName(code) {
      if (!/^[A-Z]{2}$/.test(code)) {
        return code;
      }

      try {
        return (regionNames && regionNames.of(code)) || code;
      } catch (error) {
        return code;
      }
    }

    function capitalize(text) {
      return text.charAt(0).toUpperCase() + text.slice(1);
    }

    function known(value) {
      return value !== null && value !== undefined;
    }

    // Data access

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

    function currentSite() {
      return state.sites.find(function (site) {
        return site.id === state.site;
      });
    }

    // Header

    function brandMark() {
      return svg('svg', { class: 'brand-mark', viewBox: '0 0 14 14', 'aria-hidden': 'true' },
        svg('rect', { x: 0, y: 8, width: 3, height: 6, rx: 1, fill: 'var(--ink-3)' }),
        svg('rect', { x: 5.5, y: 4, width: 3, height: 10, rx: 1, fill: 'var(--ink-3)' }),
        svg('rect', { x: 11, y: 0, width: 3, height: 14, rx: 1, fill: 'var(--accent)' }));
    }

    function renderHeader(live) {
      var siteSelect = null;
      if (state.sites.length > 0) {
        siteSelect = h('select', {
          class: 'site-select',
          'aria-label': 'Site',
          onchange: function (event) {
            state.metricSelectedManually = false;
            history.pushState(null, '', href({
              site: event.target.value,
              page: null,
              channel: null,
              referrer: null,
              view: state.view,
            }));
            route();
          },
        }, state.sites.map(function (site) {
          var label = site.name && site.name !== site.domain ? site.name + ' · ' + site.domain : site.domain;
          return h('option', { value: site.id, selected: site.id === state.site }, label);
        }));
      }

      var onStats = state.view !== 'sites';
      var periods = null;
      if (onStats && state.site) {
        periods = h('nav', { class: 'periods', 'aria-label': 'Period' }, PERIODS.map(function (period) {
          var active = period === state.period;
          return navLink({ period: period }, { 'aria-current': active ? 'page' : null, title: 'The ' + PERIOD_WORDS[period].now }, period === 'all' ? 'All' : period);
        }));
      }

      var liveBadge = null;
      if (known(live) && onStats) {
        liveBadge = h('span', { class: 'live' + (live === 0 ? ' is-zero' : ''), title: 'Visitors in the last 5 minutes' },
          h('span', { class: 'live-dot', 'aria-hidden': 'true' }),
          integer(live) + ' online');
      }

      var headerChildren = [
        navLink({ view: null, page: null, channel: null, referrer: null }, { class: 'brand' }, brandMark(), 'Analytics'),
        siteSelect,
        periods,
        h('div', { class: 'top-meta' },
          liveBadge,
          state.email ? h('span', { class: 'email', title: state.email }, state.email) : null,
          onStats
            ? navLink({ view: 'sites', page: null, channel: null, referrer: null }, null, 'Sites')
            : navLink({ view: null, page: null, channel: null, referrer: null }, null, 'Stats'),
          h('a', { href: '/cdn-cgi/access/logout' }, 'Sign out')),
      ];
      headerEl.replaceChildren(...headerChildren.filter(Boolean));
    }

    // Shared pieces

    function section(title, aside, body) {
      return h('section', { class: 'section' },
        h('div', { class: 'section-head' }, h('h2', null, title), aside || null),
        body);
    }

    function changeOf(current, previous) {
      if (!known(current) || !known(previous) || previous === 0) {
        return null;
      }

      return (current - previous) / previous;
    }

    function deltaNode(metric, current, previous, missingLabel) {
      if (!known(current) || !known(previous)) {
        return h('span', { class: 'delta flat' }, missingLabel || 'no data before');
      }

      var text;
      var direction;
      if (metric.kind === 'percent') {
        var points = Math.round((current - previous) * 100);
        direction = Math.sign(points);
        text = Math.abs(points) + ' pts';
      } else {
        var change = changeOf(current, previous);
        if (change === null) {
          return h('span', { class: 'delta flat' }, current > 0 ? 'new' : 'none before');
        }

        var rounded = Math.round(change * 100);
        direction = Math.sign(rounded);
        text = Math.abs(rounded) > 999 ? '>999%' : Math.abs(rounded) + '%';
      }

      if (direction === 0) {
        return h('span', { class: 'delta flat' }, 'no change');
      }

      var good = metric.lowerIsBetter ? direction < 0 : direction > 0;
      return h('span', { class: 'delta ' + (good ? 'good' : 'bad') }, (direction > 0 ? '▲ ' : '▼ ') + text);
    }

    function downsample(values, limit) {
      if (values.length <= limit) {
        return values;
      }

      var size = values.length / limit;
      var out = [];
      for (var i = 0; i < limit; i++) {
        var slice = values.slice(Math.floor(i * size), Math.floor((i + 1) * size)).filter(known);
        var sum = slice.reduce(function (a, b) {
          return a + b;
        }, 0);
        out.push(slice.length ? sum / slice.length : null);
      }

      return out;
    }

    function sparkline(values, kind) {
      var points = downsample(values, 36);
      var present = points.filter(known);
      if (present.length < 2) {
        return null;
      }

      var width = 64;
      var height = 22;
      var max = Math.max.apply(null, present);
      var min = kind === 'count' ? 0 : Math.min.apply(null, present);
      var span = max - min || 1;
      var x = function (i) {
        return 1 + (i * (width - 4)) / (points.length - 1);
      };
      var y = function (v) {
        return 2 + (height - 4) - ((v - min) / span) * (height - 4);
      };
      var d = '';
      var pen = false;
      var last = null;
      points.forEach(function (v, i) {
        if (!known(v)) {
          pen = false;
          return;
        }

        d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1);
        if (!pen && !known(points[i + 1])) {
          d += 'l0 0';
        }

        pen = true;
        last = i;
      });

      return svg('svg', { class: 'kpi-spark', width: width, height: height, viewBox: '0 0 ' + width + ' ' + height, 'aria-hidden': 'true' },
        svg('path', { class: 'spark-line', d: d }),
        last === null ? null : svg('circle', { class: 'spark-end', cx: x(last), cy: y(points[last]), r: 2.25 }));
    }

    function moreButton(count, noun, onToggle) {
      var button = h('button', { type: 'button', class: 'more', 'aria-expanded': 'false' }, 'Show all ' + count + noun);
      button.addEventListener('click', function () {
        var open = button.getAttribute('aria-expanded') === 'true';
        onToggle(!open);
        button.setAttribute('aria-expanded', open ? 'false' : 'true');
        button.textContent = open ? 'Show all ' + count + noun : 'Show fewer';
      });

      return button;
    }

    function listView(rows, options) {
      if (rows.length === 0) {
        return h('p', { class: 'muted small' }, options.empty || (state.period === 'all' ? 'Nothing recorded overall.' : 'Nothing yet in the ' + PERIOD_WORDS[state.period].now + '.'));
      }

      var limit = options.limit || 8;
      var max = rows.reduce(function (m, row) {
        return Math.max(m, row.value);
      }, 0);
      var list = h('ol', { class: 'list' });

      function fill(count) {
        list.replaceChildren.apply(list, rows.slice(0, count).map(function (row) {
          var label = row.href
            ? navLink(row.href, { class: 'item-label', title: row.title || null }, row.label, row.tag || null)
            : h('span', { class: 'item-label', title: row.title || null }, row.label, row.tag || null);
          return h('li', { class: 'item' },
            label,
            row.note ? h('span', { class: row.noteClass || 'item-note hide-sm' }, row.note) : null,
            h('span', { class: 'item-value' }, full(row.value)),
            options.total ? h('span', { class: 'item-share' }, share(row.value, options.total)) : null,
            h('span', { class: 'item-bar', 'aria-hidden': 'true', style: 'width: ' + (max ? (row.value / max) * 100 : 0).toFixed(1) + '%' }));
        }));
      }

      fill(limit);
      var more = rows.length > limit
        ? moreButton(rows.length, '', function (open) {
          fill(open ? rows.length : limit);
        })
        : null;

      return h('div', null, list, more);
    }

    var floatTip = null;

    function showFloatTip(event, children) {
      if (!floatTip) {
        floatTip = h('div', { class: 'tip float-tip', role: 'presentation' });
        document.body.appendChild(floatTip);
      }

      floatTip.replaceChildren.apply(floatTip, children);
      floatTip.hidden = false;
      var rect = floatTip.getBoundingClientRect();
      var left = Math.min(window.innerWidth - rect.width - 8, event.clientX + 14);
      var top = event.clientY - rect.height - 12;
      if (top < 8) {
        top = event.clientY + 16;
      }

      floatTip.style.transform = 'translate(' + Math.max(8, left) + 'px, ' + top + 'px)';
    }

    function hideFloatTip() {
      if (floatTip) {
        floatTip.hidden = true;
      }
    }

    function tableView(headers, rows) {
      return h('details', { class: 'table-view' },
        h('summary', null, 'Show as table'),
        h('div', { class: 'scroll' },
          h('table', null,
            h('thead', null, h('tr', null, headers.map(function (header) {
              return h('th', null, header);
            }))),
            h('tbody', null, rows.map(function (row) {
              return h('tr', null, row.map(function (cell) {
                return h('td', null, cell);
              }));
            })))));
    }

    // Lede: the period in one or two plain sentences

    function pagePath(data) {
      var match = data.pages.find(function (p) {
        return p.slug === data.page;
      });
      return match ? match.path : '/' + String(data.page || '').replace(/^\/+/, '');
    }

    function lede(data) {
      var summary = data.summary;
      var previous = data.previous;
      var words = PERIOD_WORDS[state.period];
      var useVisitors = defaultMetric(data) === 'visitors';
      var value = useVisitors ? summary.visitors : summary.views;
      var before = useVisitors ? previous.visitors : previous.views;
      var noun = useVisitors ? (value === 1 ? 'visitor' : 'visitors') : (value === 1 ? 'page view' : 'page views');
      var site = currentSite();
      var subject = data.page ? 'This page' : site ? site.name || site.domain : state.site;
      var periodPhrase = state.period === 'all' ? 'overall' : 'over the ' + words.now;

      var first = [subject + ' had ', h('strong', null, full(value)), ' ' + noun + ' ' + periodPhrase];

      var metric = findMetric(useVisitors ? 'visitors' : 'views');
      var change = canCompare(data, metric) ? changeOf(value, before) : null;
      if (change !== null && Math.abs(change) < 0.03) {
        first.push(', about the same as the ' + words.before);
      } else if (change !== null && change >= 9) {
        first.push(', at least 10 times as many as in the ' + words.before);
      } else if (change !== null) {
        first.push(', ', h('strong', null, Math.round(Math.abs(change) * 100) + '%'), (change > 0 ? ' up from the ' : ' down from the ') + words.before);
      }

      first.push('.');

      return h('p', { class: 'lede' }, first);
    }

    function intro(data) {
      var eyebrow = h('div', { class: 'eyebrow' },
        h('span', null, capitalize(PERIOD_WORDS[state.period].now)),
        h('span', { class: 'sep', 'aria-hidden': 'true' }, '·'),
        h('span', null, rangeText(data)),
        h('span', { class: 'sep', 'aria-hidden': 'true' }, '·'),
        h('span', { title: 'Times on this page use your time zone' }, zoneOf(data)));

      var chips = [];
      if (data.page) {
        chips.push(filterChip('Page ' + pagePath(data), { page: null }, 'Clear page filter'));
      }
      if (state.channel) {
        chips.push(filterChip('Channel: ' + (CHANNEL_NAMES[state.channel] || state.channel), { channel: null }, 'Clear channel filter'));
      }
      if (state.referrer) {
        chips.push(filterChip('Source: ' + state.referrer, { referrer: null }, 'Clear source filter'));
      }
      chips.forEach(function (chip) {
        eyebrow.append(chip);
      });

      var refresh = h('button', {
        type: 'button',
        class: 'refresh',
        title: 'Request the latest dashboard data. A recent cached response may be returned.',
        onclick: function () {
          renderStats();
        },
      }, 'Refresh');
      var updateLine = h('div', { class: 'update-line' },
        h('span', { class: 'updated-at', title: data.range.to }, updatedLabel(data)),
        refresh);

      return h('div', { class: 'intro' },
        h('div', { class: 'report-toolbar' }, eyebrow, updateLine),
        lede(data));
    }

    function filterChip(label, changes, ariaLabel) {
      return h('span', { class: 'chip' },
        h('span', null, label),
        navLink(changes, { 'aria-label': ariaLabel, title: ariaLabel }, '✕'));
    }

    // KPI strip: each total is also the switch for the main chart

    function visitorCoverage(totals) {
      if (totals.views === 0) {
        return 100;
      }

      var counted = Math.round((totals.views_per_visitor || 0) * totals.visitors);
      return Math.max(0, Math.min(100, Math.round((counted / totals.views) * 100)));
    }

    function coverageSummary(data) {
      if (data.summary.views <= 0) {
        return null;
      }

      var notes = [];
      var visitorPercent = visitorCoverage(data.summary);
      if (visitorPercent < 100) {
        notes.push('Visitor IDs on ' + visitorPercent + '% of views');
      }

      var timeTotal = data.engagement && known(data.engagement.total) ? data.engagement.total : 0;
      var timePercent = Math.max(0, Math.min(100, Math.round((timeTotal / data.summary.views) * 100)));
      if (timePercent < 100) {
        notes.push('Time data on ' + timePercent + '% of views');
      }

      return notes.length > 0 ? h('p', { class: 'coverage-strip' }, notes.join(' · ')) : null;
    }

    function kpis(data) {
      var points = data.series.points;
      var metrics = METRICS.filter(function (metric) {
        return metric.key !== 'likes' || canShowLikes();
      });
      return h('div', {
        class: 'kpis' + (canShowLikes() ? '' : ' no-likes'),
        role: 'group',
        'aria-label': 'Totals. Choose one to chart it.',
      }, metrics.map(function (metric) {
        var current = data.summary[metric.key];
        var hasMetricComparison = canCompare(data, metric);
        var before = hasMetricComparison ? data.previous[metric.key] : null;

        var selected = metric.key === chartMetric(data);
        return h('button', {
          type: 'button',
          class: 'kpi',
          'data-metric': metric.key,
          'aria-pressed': selected ? 'true' : 'false',
          title: metric.help,
          onclick: function () {
            state.metric = metric.key;
            state.metricSelectedManually = true;
            history.replaceState(null, '', href({}));
            updateChartMetric(state.data);
          },
        },
          h('span', { class: 'kpi-label' }, metric.label),
          h('span', { class: 'kpi-value' }, formatMetric(metric, current)),
          sparkline(points.map(function (p) {
            return p[metric.key];
          }), metric.kind),
          hasMetricComparison && known(current) && known(before) ? h('span', { class: 'kpi-foot' },
            deltaNode(metric, current, before),
            known(before) ? h('span', null, 'from ' + formatMetric(metric, before)) : null) : null);
      }));
    }

    // Main chart: the chosen metric, this period against the one before

    function niceStep(raw) {
      var power = Math.pow(10, Math.floor(Math.log10(raw)));
      var multipliers = [1, 2, 5, 10];
      for (var i = 0; i < multipliers.length; i++) {
        if (multipliers[i] * power >= raw) {
          return multipliers[i] * power;
        }
      }

      return 10 * power;
    }

    function scaleFor(max, kind) {
      var step;
      if (kind === 'duration') {
        var steps = [5, 10, 15, 30, 60, 120, 180, 300, 600, 900, 1200, 1800];
        step = steps.find(function (s) {
          return s * 4 >= max;
        }) || 1800;
      } else if (kind === 'percent') {
        step = max <= 0 ? 0.25 : Math.max(0.05, niceStep(max / 4));
      } else if (kind === 'decimal') {
        step = max <= 0 ? 0.5 : niceStep(max / 4);
      } else {
        step = max <= 0 ? 1 : Math.max(1, niceStep(max / 4));
      }

      var top = Math.max(step, Math.ceil(max / step - 1e-9) * step);
      if (kind === 'percent') {
        top = Math.min(1, top);
      }

      var ticks = [];
      for (var value = 0; value <= top + 1e-9; value += step) {
        ticks.push(value);
      }

      return { max: top, ticks: ticks };
    }

    function tickText(value, kind) {
      if (kind === 'percent') {
        return Math.round(value * 100) + '%';
      }

      if (kind === 'duration') {
        return duration(value);
      }

      if (kind === 'decimal') {
        return Number.isInteger(value) ? String(value) : value.toFixed(1);
      }

      return integer(value);
    }

    function pathFor(values, x, y, from, to) {
      var d = '';
      var pen = false;
      for (var i = from; i <= to; i++) {
        if (!known(values[i])) {
          pen = false;
          continue;
        }

        d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(values[i]).toFixed(1);
        pen = true;
      }

      return d;
    }

    // A value with no known neighbour has no line to sit on, so it gets its own dot.
    function loneDots(values, x, y, className, radius) {
      return values.map(function (v, i) {
        if (!known(v) || known(values[i - 1]) || known(values[i + 1])) {
          return null;
        }

        return svg('circle', { class: className, cx: x(i), cy: y(v), r: radius });
      });
    }

    function areaFor(values, x, y, base) {
      var d = '';
      var run = [];
      var flush = function () {
        if (run.length > 1) {
          d += 'M' + x(run[0]).toFixed(1) + ' ' + base;
          run.forEach(function (i) {
            d += 'L' + x(i).toFixed(1) + ' ' + y(values[i]).toFixed(1);
          });
          d += 'L' + x(run[run.length - 1]).toFixed(1) + ' ' + base + 'Z';
        }

        run = [];
      };
      values.forEach(function (v, i) {
        if (known(v)) {
          run.push(i);
        } else {
          flush();
        }
      });
      flush();
      return d;
    }

    function peakMark(points, current, metric, granularity, x, y, width, top) {
      if (metric.kind !== 'count') {
        return null;
      }

      var index = 0;
      current.forEach(function (v, i) {
        if (v > current[index]) {
          index = i;
        }
      });
      if (!(current[index] > 0)) {
        return null;
      }

      var px = x(index);
      var py = y(current[index]);
      // Put the label on the side where the line falls away faster, so the line does not cross it.
      var leftValue = index > 0 && known(current[index - 1]) ? current[index - 1] : -1;
      var rightValue = index < current.length - 1 && known(current[index + 1]) ? current[index + 1] : -1;
      var right = rightValue <= leftValue;
      if (px > width * 0.75) {
        right = false;
      } else if (px < width * 0.25) {
        right = true;
      }

      var source = points[index].top_source;
      var note = bucketTick(points[index].bucket, granularity, 99);
      if (source && source.name !== 'Direct' && points[index].views > 0 && source.views / points[index].views >= 0.3) {
        note += ' · ' + source.name;
      }

      var tx = right ? px + 10 : px - 10;
      var ty = Math.max(top + 4, py + 1);
      var anchor = right ? 'start' : 'end';
      return svg('g', { 'aria-hidden': 'true' },
        svg('circle', { class: 'dot', cx: px, cy: py, r: 4 }),
        svg('text', { class: 'peak-value', x: tx, y: ty, 'text-anchor': anchor }, formatMetric(metric, current[index])),
        svg('text', { class: 'peak-note', x: tx, y: ty + 15, 'text-anchor': anchor }, note));
    }

    function drawChart(host, data, metric) {
      var points = data.series.points;
      var previous = data.series.previous || [];
      var showPrevious = canCompare(data, metric) && state.showPrevious;
      var granularity = data.series.granularity;
      var count = points.length;
      var lastIndex = count - 1;
      var width = Math.max(280, Math.floor(host.clientWidth));
      var height = width < 560 ? 220 : 272;
      var margin = { top: 14, right: 10, bottom: 28, left: 46 };
      var plotWidth = width - margin.left - margin.right;
      var plotHeight = height - margin.top - margin.bottom;
      var current = points.map(function (p) {
        return p[metric.key];
      });
      var before = points.map(function (p, i) {
        return showPrevious && previous[i] ? previous[i][metric.key] : null;
      });
      var max = current.concat(showPrevious ? before : []).reduce(function (m, v) {
        return known(v) && v > m ? v : m;
      }, 0);
      var scale = scaleFor(max, metric.kind);
      var stepX = count > 1 ? plotWidth / (count - 1) : 0;
      var x = function (i) {
        return count > 1 ? margin.left + i * stepX : margin.left + plotWidth / 2;
      };
      var y = function (v) {
        return margin.top + plotHeight - (v / scale.max) * plotHeight;
      };
      var baseY = (margin.top + plotHeight).toFixed(1);

      var grid = scale.ticks.map(function (tick, index) {
        var lineY = Math.round(y(tick)) + 0.5;
        return [
          svg('line', { class: index === 0 ? 'base' : 'grid', x1: margin.left, x2: width - margin.right, y1: lineY, y2: lineY }),
          svg('text', { x: margin.left - 10, y: y(tick) + 4, 'text-anchor': 'end' }, tickText(tick, metric.kind)),
        ];
      });

      var labelEvery = Math.max(1, Math.ceil(count / Math.max(2, Math.floor(plotWidth / 76))));
      var xLabels = points.map(function (p, i) {
        if (i % labelEvery !== 0) {
          return null;
        }

        var anchor = i === 0 ? 'start' : 'middle';
        if (count > 1 && x(i) > width - margin.right - 30) {
          anchor = 'end';
        }

        return svg('text', { x: x(i), y: height - 8, 'text-anchor': anchor }, bucketTick(p.bucket, granularity, count));
      });

      // The last bucket is still in progress, so its segment is dashed.
      var solidEnd = count > 1 ? lastIndex - 1 : lastIndex;
      var marks = [
        svg('path', { class: 'area', d: areaFor(current, x, y, baseY) }),
        showPrevious ? svg('path', { class: 'line-prev', d: pathFor(before, x, y, 0, lastIndex) }) : null,
        svg('path', { class: 'line', d: pathFor(current, x, y, 0, solidEnd) }),
        count > 1 ? svg('path', { class: 'line partial', d: pathFor(current, x, y, lastIndex - 1, lastIndex) }) : null,
      ].concat(showPrevious ? loneDots(before, x, y, 'lone-prev', 2) : [], loneDots(current, x, y, 'lone', 2.5));

      var cross = svg('line', { class: 'cross', y1: margin.top, y2: margin.top + plotHeight, visibility: 'hidden' });
      var dotNow = svg('circle', { class: 'dot', r: 4, visibility: 'hidden' });
      var dotBefore = svg('circle', { class: 'dot-prev', r: 3.5, visibility: 'hidden' });
      var tip = h('div', { class: 'tip', hidden: true, role: 'presentation' });
      var active = -1;
      var chartSvg;

      function place(dot, value, at) {
        if (!known(value)) {
          dot.setAttribute('visibility', 'hidden');
          return;
        }

        dot.setAttribute('cx', at);
        dot.setAttribute('cy', y(value));
        dot.setAttribute('visibility', 'visible');
      }

      function show(i) {
        active = i;
        var p = points[i];
        var at = x(i);
        cross.setAttribute('x1', Math.round(at) + 0.5);
        cross.setAttribute('x2', Math.round(at) + 0.5);
        cross.setAttribute('visibility', 'visible');
        place(dotNow, current[i], at);
        place(dotBefore, before[i], at);

        var rows = [
          h('div', { class: 'tip-date' }, bucketLong(p.bucket, granularity) + (i === lastIndex ? ' · so far' : '')),
          h('div', { class: 'tip-row' }, h('span', { class: 'key' }), h('strong', null, formatMetric(metric, current[i])), h('span', { class: 'muted' }, metric.unit)),
        ];
        if (showPrevious && previous[i]) {
          var change = metric.kind === 'percent' || i === lastIndex ? null : changeOf(current[i], before[i]);
          rows.push(h('div', { class: 'tip-row' },
            h('span', { class: 'key prev' }),
            h('span', null, formatMetric(metric, before[i]) + ' on ' + bucketLong(previous[i].bucket, granularity)),
            change === null ? null : h('span', null, '(' + (change > 0 ? '+' : '') + Math.round(change * 100) + '%)')));
        }

        var details = [
          { key: 'visitors', label: 'Visitors', value: p.visitors, text: integer(p.visitors) },
          { key: 'avg_engaged_seconds', label: 'Avg. time', value: p.avg_engaged_seconds, text: duration(p.avg_engaged_seconds) },
        ];
        if (canShowLikes()) {
          details.push({ key: 'likes', label: 'Likes', value: p.likes, text: integer(p.likes) });
        }
        details.forEach(function (detail) {
          if (metric.key !== detail.key && known(detail.value)) {
            rows.push(h('div', { class: 'tip-row tip-detail' },
              h('span', { class: 'tip-spacer', 'aria-hidden': 'true' }),
              h('span', null, detail.label),
              h('strong', null, detail.text)));
          }
        });

        if (metric.kind === 'count' && p.top_source && p.views > 0) {
          rows.push(h('div', { class: 'tip-extra' }, 'Top source: ' + p.top_source.name + ' · ' + share(p.top_source.views, p.views) + ' of views'));
        }

        tip.replaceChildren.apply(tip, rows);
        tip.hidden = false;
        var left = at + 14;
        if (left + tip.offsetWidth > width) {
          left = at - 14 - tip.offsetWidth;
        }

        tip.style.left = Math.max(0, left) + 'px';
        tip.style.top = margin.top + 'px';
      }

      function hide() {
        active = -1;
        cross.setAttribute('visibility', 'hidden');
        dotNow.setAttribute('visibility', 'hidden');
        dotBefore.setAttribute('visibility', 'hidden');
        tip.hidden = true;
      }

      function indexAt(clientX) {
        if (count <= 1) {
          return 0;
        }

        var rect = chartSvg.getBoundingClientRect();
        var i = Math.round((clientX - rect.left - margin.left) / stepX);
        return Math.max(0, Math.min(lastIndex, i));
      }

      var hit = svg('rect', {
        class: 'hit',
        x: margin.left - stepX / 2,
        y: margin.top,
        width: plotWidth + stepX,
        height: plotHeight,
        onpointermove: function (event) {
          show(indexAt(event.clientX));
        },
        onpointerdown: function (event) {
          show(indexAt(event.clientX));
        },
      });

      chartSvg = svg('svg', {
        class: 'chart',
        width: width,
        height: height,
        viewBox: '0 0 ' + width + ' ' + height,
        role: 'img',
        tabindex: 0,
        'aria-label': metric.label + ' per ' + GRANULARITY_WORDS[granularity] + ', ' + PERIOD_WORDS[state.period].now + (showPrevious ? ', compared with the ' + PERIOD_WORDS[state.period].before : '') + '. Use the arrow keys to read each value, or open the table below.',
        onpointerleave: hide,
        onblur: hide,
        onkeydown: function (event) {
          var next = active;
          if (event.key === 'ArrowRight') {
            next = active < 0 ? lastIndex : Math.min(lastIndex, active + 1);
          } else if (event.key === 'ArrowLeft') {
            next = active < 0 ? lastIndex : Math.max(0, active - 1);
          } else if (event.key === 'Home') {
            next = 0;
          } else if (event.key === 'End') {
            next = lastIndex;
          } else if (event.key === 'Escape') {
            hide();
            return;
          } else {
            return;
          }

          event.preventDefault();
          show(next);
        },
      }, grid, xLabels, marks, peakMark(points, current, metric, granularity, x, y, width, margin.top), cross, dotBefore, dotNow, hit);

      host.replaceChildren(chartSvg, tip);
    }

    function chartSection(data) {
      var metric = findMetric(chartMetric(data));
      var host = h('div', { class: 'chart-host' });
      var granularity = data.series.granularity;
      var previous = data.series.previous || [];
      var metricHasPrevious = canCompare(data, metric);
      var showPrevious = metricHasPrevious && state.showPrevious;
      var legend = metricHasPrevious ? h('div', { class: 'legend' },
        h('span', null, h('span', { class: 'key' }), 'This period'),
        h('button', {
          type: 'button',
          class: 'legend-toggle',
          'aria-pressed': showPrevious ? 'true' : 'false',
          'aria-label': (showPrevious ? 'Hide' : 'Show') + ' previous period',
          onclick: function () {
            state.showPrevious = !state.showPrevious;
            chartRedraw = null;
            chartSlot.replaceChildren(chartSection(data));
            if (chartRedraw) {
              chartRedraw();
            }
            chartSlot.querySelector('.legend-toggle').focus();
          },
        }, h('span', { class: 'key prev' }), capitalize(PERIOD_WORDS[state.period].before))) : null;
      var headers = [capitalize(GRANULARITY_WORDS[granularity]), 'This period'];
      if (showPrevious) {
        headers.push(capitalize(PERIOD_WORDS[state.period].before));
      }
      var rows = data.series.points.map(function (p, i) {
          var before = previous[i];
          var row = [
            bucketLong(p.bucket, granularity),
            formatMetric(metric, p[metric.key]),
          ];
          if (showPrevious) {
            row.push(before ? formatMetric(metric, before[metric.key]) + ' (' + bucketLong(before.bucket, granularity) + ')' : '—');
          }
          return row;
        }).reverse();
      var table = tableView(headers, rows);

      chartRedraw = function () {
        drawChart(host, data, metric);
      };

      return section(metric.label + ' per ' + GRANULARITY_WORDS[granularity], legend, [
        h('p', { class: 'sub' }, metric.help + ' The dashed end is the current ' + GRANULARITY_WORDS[granularity] + ', still in progress.'),
        host,
        table,
      ]);
    }

    // Notes written by the server from this period's data

    function notesSection(data) {
      var insights = data.insights || [];
      var body;
      if (insights.length === 0) {
        body = h('p', { class: 'notes-empty' }, (state.period === 'all' ? 'Nothing stands out overall.' : 'Nothing stands out in the ' + PERIOD_WORDS[state.period].now + '.') + ' Notes appear here when a day, a page or a source is unusual.');
      } else {
        body = h('ol', { class: 'notes' }, insights.map(function (insight) {
          var mark = insight.tone === 'good' ? '▲' : insight.tone === 'bad' ? '▼' : '●';
          return h('li', { class: 'note ' + insight.tone },
            h('span', { class: 'note-mark', 'aria-hidden': 'true' }, mark),
            h('p', null,
              h('strong', null, insight.lead),
              ' ' + insight.text,
              insight.page && !data.page ? navLink({ page: insight.page }, null, 'Open page →') : null));
        }));
      }

      return section('Worth knowing', null, body);
    }

    // Pages

    function changeCell(current, previous, hasPrevious) {
      if (!hasPrevious) {
        return h('span', { class: 'change flat' }, '—');
      }

      if (!previous) {
        return h('span', { class: 'tag', title: 'No views in the ' + PERIOD_WORDS[state.period].before }, 'NEW');
      }

      var change = Math.round(((current - previous) / previous) * 100);
      if (change === 0) {
        return h('span', { class: 'change flat' }, '0%');
      }

      return h('span', { class: 'change ' + (change > 0 ? 'good' : 'bad') }, (change > 0 ? '+' : '−') + Math.abs(change) + '%');
    }

    function pagesSection(data) {
      if (!state.pagesUi) {
        state.pagesUi = {
          mode: 'pages',
          sort: { pages: 'views', entries: 'views' },
          direction: { pages: 'desc', entries: 'desc' },
          query: { pages: '', entries: '' },
          expanded: { pages: false, entries: false },
          columnsExpanded: { pages: false, entries: false },
        };
      }

      var pagesListState = state.pagesUi;
      if (!pagesListState.columnsExpanded) {
        pagesListState.columnsExpanded = { pages: false, entries: false };
      }

      var allTab = h('button', { type: 'button', class: 'pages-tab', role: 'tab', id: 'pages-tab-all', 'aria-controls': 'pages-tabpanel', 'aria-selected': 'false', tabindex: '-1' }, 'All pages');
      var entriesTab = h('button', { type: 'button', class: 'pages-tab', role: 'tab', id: 'pages-tab-entries', 'aria-controls': 'pages-tabpanel', 'aria-selected': 'false', tabindex: '-1' }, 'Entry pages');
      var tabs = h('div', { class: 'pages-tabs', role: 'tablist', 'aria-label': 'Page list' }, allTab, entriesTab);
      var panel = h('div', { role: 'tabpanel', id: 'pages-tabpanel', tabindex: '0' });

      function numericNode(value, formatter, strong) {
        if (!known(value)) {
          return h('span', { class: 'pages-missing' }, '—');
        }

        var valueNode = h('span', { class: value === 0 ? 'pages-zero' : null }, formatter(value));
        return strong ? h('strong', null, valueNode) : valueNode;
      }

      function showMode(mode, moveFocus) {
        pagesListState.mode = mode;
        allTab.setAttribute('aria-selected', mode === 'pages' ? 'true' : 'false');
        entriesTab.setAttribute('aria-selected', mode === 'entries' ? 'true' : 'false');
        allTab.setAttribute('tabindex', mode === 'pages' ? '0' : '-1');
        entriesTab.setAttribute('tabindex', mode === 'entries' ? '0' : '-1');
        panel.setAttribute('aria-labelledby', mode === 'pages' ? 'pages-tab-all' : 'pages-tab-entries');
        panel.replaceChildren(buildPanel(mode));

        if (moveFocus) {
          (mode === 'pages' ? allTab : entriesTab).focus();
        }
      }

      function buildPanel(mode) {
        var isEntries = mode === 'entries';
        var pages = (isEntries ? data.entry_pages : data.pages) || [];
        var showChange = canCompare(data);
        var hasPrevious = showChange;
        var showLikes = !isEntries && canShowLikes();
        var searchInput = null;
        var headings = [];
        var sortKeys = ['visitors', 'views'];

        if (showChange) {
          sortKeys.push('change');
        }

        sortKeys.push('time', 'scroll');
        if (showLikes) {
          sortKeys.push('likes');
        }

        if (sortKeys.indexOf(pagesListState.sort[mode]) < 0) {
          pagesListState.sort[mode] = 'views';
          pagesListState.direction[mode] = 'desc';
        }

        function sortValue(page, key) {
          if (key === 'visitors') {
            return known(page.visitors) ? page.visitors : null;
          }

          if (key === 'views') {
            return known(page.views) ? page.views : null;
          }

          if (key === 'change') {
            if (!hasPrevious || !known(page.previous_views)) {
              return null;
            }

            if (page.previous_views === 0) {
              return page.views > 0 ? Infinity : null;
            }

            return ((page.views - page.previous_views) / page.previous_views) * 100;
          }

          if (key === 'time') {
            return known(page.avg_engaged_seconds) ? page.avg_engaged_seconds : null;
          }

          if (key === 'scroll') {
            return known(page.avg_scroll_depth) ? page.avg_scroll_depth : null;
          }

          return known(page.likes) ? page.likes : null;
        }

        function sortRows(rows) {
          var key = pagesListState.sort[mode];
          var direction = pagesListState.direction[mode] === 'asc' ? 1 : -1;
          return rows.map(function (page, index) {
            return { page: page, index: index };
          }).sort(function (left, right) {
            var a = sortValue(left.page, key);
            var b = sortValue(right.page, key);

            if (a === null && b !== null) {
              return 1;
            }

            if (b === null && a !== null) {
              return -1;
            }

            if (a === null || b === null || a === b) {
              return left.index - right.index;
            }

            return (a - b) * direction;
          }).map(function (item) {
            return item.page;
          });
        }

        function updateHeadings() {
          headings.forEach(function (heading) {
            var active = heading._pagesSortKey === pagesListState.sort[mode];
            heading.setAttribute('aria-sort', active ? (pagesListState.direction[mode] === 'asc' ? 'ascending' : 'descending') : 'none');
            heading._pagesSortIndicator.textContent = active ? (pagesListState.direction[mode] === 'asc' ? '↑' : '↓') : '';
          });
        }

        function drawRows() {
          var rawQuery = pagesListState.query[mode].trim();
          var query = rawQuery.toLowerCase();
          var rows = pages.filter(function (page) {
            var searchText = String(page.path || '') + ' ' + String(page.slug || '');
            return !query || searchText.toLowerCase().indexOf(query) >= 0;
          });
          rows = sortRows(rows);

          if (rows.length === 0) {
            var message = query
              ? 'No pages match "' + rawQuery + '".'
              : isEntries
                ? state.period === 'all' ? 'No visits began on a page overall.' : 'No visits began on a page in the ' + PERIOD_WORDS[state.period].now + '.'
                : state.period === 'all' ? 'No page views overall.' : 'No page views in the ' + PERIOD_WORDS[state.period].now + '.';
            tbody.replaceChildren(h('tr', null, h('td', { class: 'pages-empty', colspan: String(1 + sortKeys.length), role: 'status' }, message)));
            moreContainer.replaceChildren();
            return;
          }

          var limit = 10;
          var visibleRows = pagesListState.expanded[mode] ? rows : rows.slice(0, limit);
          var max = rows.reduce(function (maximum, page) {
            return Math.max(maximum, page.views || 0);
          }, 0);
          tbody.replaceChildren.apply(tbody, visibleRows.map(function (page) {
            var cells = [
              h('td', { class: 'page-cell' },
                navLink({ page: page.slug }, { class: 'page-link', title: 'Show only ' + page.path }, page.path),
                h('span', { class: 'inline-bar', 'aria-hidden': 'true', style: 'width: ' + (max ? (page.views / max) * 100 : 0).toFixed(1) + '%' })),
              h('td', { class: 'hide-sm' }, numericNode(page.visitors, full, false)),
              h('td', null, numericNode(page.views, full, true)),
            ];

            if (showChange) {
              cells.push(h('td', null, changeCell(page.views, page.previous_views, hasPrevious)));
            }

            cells.push(h('td', { class: 'hide-sm' }, numericNode(page.avg_engaged_seconds, duration, false)));
            cells.push(h('td', { class: 'hide-sm' }, numericNode(page.avg_scroll_depth, scrollPercent, false)));
            if (showLikes) {
              cells.push(h('td', { class: 'hide-sm' }, numericNode(page.likes, full, false)));
            }

            return h('tr', null, cells);
          }));

          if (rows.length > limit) {
            var button = h('button', { type: 'button', class: 'more', 'aria-expanded': pagesListState.expanded[mode] ? 'true' : 'false' }, pagesListState.expanded[mode] ? 'Show fewer' : 'Show all ' + rows.length + (isEntries ? ' entry pages' : ' pages'));
            button.addEventListener('click', function () {
              pagesListState.expanded[mode] = !pagesListState.expanded[mode];
              drawRows();
              var replacement = moreContainer.querySelector('button');
              if (replacement) {
                replacement.focus();
              }
            });
            moreContainer.replaceChildren(button);
          } else {
            moreContainer.replaceChildren();
          }
        }

        function sortedHeading(key, label, options) {
          var heading = h('th', { scope: 'col', class: options && options.class ? options.class : null, title: options && options.title ? options.title : null, 'aria-sort': 'none' });
          var button = h('button', { type: 'button', class: 'pages-sort', 'aria-label': 'Sort by ' + label });
          var indicator = h('span', { class: 'pages-sort-indicator', 'aria-hidden': 'true' });
          button.append(h('span', null, label), indicator);
          button.addEventListener('click', function () {
            if (pagesListState.sort[mode] === key) {
              pagesListState.direction[mode] = pagesListState.direction[mode] === 'asc' ? 'desc' : 'asc';
            } else {
              pagesListState.sort[mode] = key;
              pagesListState.direction[mode] = 'desc';
            }

            updateHeadings();
            drawRows();
          });
          heading.append(button);
          heading._pagesSortKey = key;
          heading._pagesSortIndicator = indicator;
          headings.push(heading);
          return heading;
        }

        var header = h('tr', null, h('th', { scope: 'col' }, 'Page'));
        header.append(sortedHeading('visitors', 'Visitors', { class: 'hide-sm' }));
        header.append(sortedHeading('views', 'Views', null));
        if (showChange) {
          header.append(sortedHeading('change', 'Change', { title: 'Views compared with the ' + PERIOD_WORDS[state.period].before }));
        }
        header.append(sortedHeading('time', 'Time', { class: 'hide-sm', title: 'Average time on page' }));
        header.append(sortedHeading('scroll', 'Scroll', { class: 'hide-sm', title: 'Average scroll depth' }));
        if (showLikes) {
          header.append(sortedHeading('likes', 'Likes', { class: 'hide-sm' }));
        }

        var table = h('table', { class: 'pages-table' + (pagesListState.columnsExpanded[mode] ? ' show-all-columns' : ''), 'aria-label': isEntries ? 'Entry page metrics' : 'Page metrics' }, h('thead', null, header), h('tbody'));
        var tbody = table.querySelector('tbody');
        var moreContainer = h('div', { class: 'pages-more' });
        if (pages.length > 10 || pagesListState.query[mode]) {
          searchInput = h('input', { type: 'search', value: pagesListState.query[mode], placeholder: 'Find a page', autocomplete: 'off', 'aria-label': 'Search ' + (isEntries ? 'entry pages' : 'pages') });
          searchInput.addEventListener('input', function () {
            pagesListState.query[mode] = searchInput.value;
            pagesListState.expanded[mode] = false;
            drawRows();
          });
        }

        updateHeadings();
        drawRows();
        var description = isEntries
          ? 'Direct and external views only.'
          : data.page
            ? 'This page only.'
            : pages.length >= 50
              ? 'Top 50 pages by views.'
              : 'Every page that received a view.';
        var columnsToggle = h('button', {
          type: 'button',
          class: 'more pages-columns-toggle',
          'aria-expanded': pagesListState.columnsExpanded[mode] ? 'true' : 'false',
        }, pagesListState.columnsExpanded[mode] ? 'Fewer columns' : 'More columns');
        columnsToggle.addEventListener('click', function () {
          pagesListState.columnsExpanded[mode] = !pagesListState.columnsExpanded[mode];
          var expanded = pagesListState.columnsExpanded[mode];
          table.classList.toggle('show-all-columns', expanded);
          columnsToggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
          columnsToggle.textContent = expanded ? 'Fewer columns' : 'More columns';
        });

        var children = [h('p', { class: 'pages-description' }, description)];
        if (searchInput) {
          children.push(h('label', { class: 'pages-search' }, h('span', null, 'Search pages'), searchInput));
        }
        children.push(columnsToggle, h('div', { class: 'pages-table-wrap' }, table), moreContainer);
        return h('div', null, children);
      }

      allTab.addEventListener('click', function () {
        showMode('pages', false);
      });
      entriesTab.addEventListener('click', function () {
        showMode('entries', false);
      });
      tabs.addEventListener('keydown', function (event) {
        var next = null;
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          next = pagesListState.mode === 'pages' ? 'entries' : 'pages';
        } else if (event.key === 'Home') {
          next = 'pages';
        } else if (event.key === 'End') {
          next = 'entries';
        }

        if (next) {
          event.preventDefault();
          showMode(next, true);
        }
      });

      showMode(pagesListState.mode, false);
      return section('Pages', null, [tabs, panel]);
    }

    // Sources

    function sourcesSection(data) {
      var channels = (data.channels || []).filter(function (c) {
        return c.channel !== 'internal';
      });
      var total = data.summary.external_views;
      var hasPrevious = canCompare(data);

      var channelList = listView(channels.map(function (c) {
        return {
          label: h('span', { class: 'channel-label' }, CHANNEL_NAMES[c.channel] || c.channel),
          title: CHANNEL_HELP[c.channel] || null,
          value: c.views,
          note: known(c.avg_engaged_seconds) ? duration(c.avg_engaged_seconds) + ' avg.' : null,
          href: { channel: c.channel },
        };
      }), { total: total, limit: 6, empty: state.period === 'all' ? 'No visits yet overall.' : 'No visits yet in the ' + PERIOD_WORDS[state.period].now + '.' });

      var referrerList = listView(data.referrers.map(function (r) {
        var isNew = hasPrevious && r.previous_views === 0;
        return {
          label: r.name,
          title: r.name + ' · ' + (CHANNEL_NAMES[r.channel] || r.channel),
          value: r.views,
          note: CHANNEL_NAMES[r.channel] || r.channel,
          noteClass: 'item-note source-channel-note',
          href: { channel: r.channel, referrer: r.name },
          tag: isNew ? h('span', { class: 'tag', title: 'No views from here in the ' + PERIOD_WORDS[state.period].before }, 'NEW') : null,
        };
      }), { total: total, limit: 8, empty: 'No other website sent visitors yet.' });

      var parts = [
        h('p', { class: 'sub' }, 'Where page views came from, with the average time on page. Clicks between your own pages are left out.'),
        channelList,
        h('h3', null, 'Websites and apps'),
        referrerList,
      ];
      if (data.campaigns.length > 0) {
        parts.push(h('h3', null, 'Campaigns'), listView(data.campaigns.map(function (c) {
          var label = [c.source, c.medium, c.campaign].filter(Boolean).join(' / ');
          return { label: label, title: label, value: c.views };
        }), { limit: 5 }));
      } else {
        parts.push(h('p', { class: 'muted small', style: 'margin-top: 14px' }, 'Add ?utm_source=newsletter to a link to see it as a campaign.'));
      }

      return section('Sources', null, parts);
    }

    // When readers arrive: weekday by hour

    function heatSection(data) {
      var cells = [];
      for (var d = 0; d < 7; d++) {
        cells.push(new Array(24).fill(0));
      }

      var total = 0;
      (data.hours || []).forEach(function (cell) {
        if (cell.day >= 0 && cell.day < 7 && cell.hour >= 0 && cell.hour < 24) {
          cells[cell.day][cell.hour] += cell.views;
          total += cell.views;
        }
      });
      // Shade against the 95th percentile, so one viral hour does not wash out the usual pattern.
      var filled = [].concat.apply([], cells).filter(function (views) {
        return views > 0;
      }).sort(function (a, b) {
        return a - b;
      });
      var max = filled.length ? filled[Math.min(filled.length - 1, Math.floor(filled.length * 0.95))] : 0;
      var zone = zoneOf(data);
      var sub = h('p', { class: 'sub' }, 'Page views by weekday and hour, in your time (' + zone + ').');

      if (total === 0) {
        return section('When readers arrive', null, [sub, h('p', { class: 'muted small' }, state.period === 'all' ? 'No page views overall.' : 'No page views in the ' + PERIOD_WORDS[state.period].now + '.')]);
      }

      var grid = h('div', { class: 'heat', role: 'img', 'aria-label': 'Page views by weekday and hour, ' + zone + '. Open the table below for the numbers.' });
      var best = { day: 0, hour: 0, views: -1 };
      cells.forEach(function (row, day) {
        grid.append(h('span', { class: 'heat-day' }, DAYS[day]));
        row.forEach(function (views, hour) {
          if (views > best.views) {
            best = { day: day, hour: hour, views: views };
          }

          var level = views === 0 ? 0 : Math.min(5, 1 + Math.floor(Math.min(1, views / max) * 4.999));
          var cell = h('span', { class: 'heat-cell' + (level ? ' h' + level : '') });
          cell.addEventListener('pointerenter', function (event) {
            showFloatTip(event, [
              h('div', { class: 'tip-date' }, DAY_NAMES[day] + ', ' + String(hour).padStart(2, '0') + ':00–' + String((hour + 1) % 24).padStart(2, '0') + ':00'),
              h('div', { class: 'tip-row' }, h('strong', null, full(views)), h('span', { class: 'muted' }, views === 1 ? 'page view' : 'page views')),
            ]);
          });
          cell.addEventListener('pointerleave', hideFloatTip);
          grid.append(cell);
        });
      });

      var hours = h('div', { class: 'heat-hours', 'aria-hidden': 'true' }, h('span'), ['00:00', '06:00', '12:00', '18:00'].map(function (label) {
        return h('span', null, label);
      }));
      var scale = h('span', { class: 'scale', 'aria-hidden': 'true' },
        h('span', null, 'Fewer'),
        [1, 2, 3, 4, 5].map(function (level) {
          return h('i', { style: 'background: var(--h' + level + ')' });
        }),
        h('span', null, 'More'));
      var busiest = h('span', null, 'Busiest hour: ' + DAY_NAMES[best.day] + ' ' + String(best.hour).padStart(2, '0') + ':00, ' + full(best.views) + ' views');
      var headers = ['Day'].concat(cells[0].map(function (v, hour) {
        return String(hour).padStart(2, '0');
      }));
      var rows = cells.map(function (row, day) {
        return [DAY_NAMES[day]].concat(row.map(full));
      });

      return section('When readers arrive', null, [sub, grid, hours, h('div', { class: 'heat-foot' }, busiest, scale), tableView(headers, rows)]);
    }

    // How long they stay

    function timeSection(data) {
      var engagement = data.engagement || { bins: [], total: 0 };
      var scroll = data.scroll || { bins: [], total: 0 };
      var sub = 'Time each page stayed open and visible';
      var parts = [];
      var aside = null;

      if (!engagement.total) {
        parts.push(
          h('p', { class: 'sub' }, sub + '.'),
          h('p', { class: 'muted small' }, 'No time on page yet. It is measured when a reader leaves or hides the page.')
        );
      } else {
        aside = h('span', { class: 'legend' }, h('span', null, 'In color: a minute or more'));
        var bins = engagement.bins;
        var max = bins.reduce(function (m, b) {
          return Math.max(m, b.views);
        }, 0);
        var reading = bins.filter(function (b) {
          return b.min_seconds >= 60;
        }).reduce(function (sum, b) {
          return sum + b.views;
        }, 0);

        var quick = bins.length > 0 ? bins[0].views : 0;
        parts.push(
          h('p', { class: 'sub' }, sub + ', for ' + full(engagement.total) + ' page views.'),
          h('p', { class: 'callout' },
            h('strong', null, share(reading, engagement.total)),
            ' of page views lasted a minute or more. ',
            h('span', { class: 'muted' }, share(quick, engagement.total) + ' ended within 10 seconds.')),
          h('ol', { class: 'bins' }, bins.map(function (b) {
            return h('li', { class: 'bin' + (b.min_seconds >= 60 ? ' read' : '') },
              h('span', { class: 'bin-label' }, b.label),
              h('span', { class: 'bin-track', 'aria-hidden': 'true' }, h('span', { class: 'bin-bar', style: 'display: block; width: ' + (max ? (b.views / max) * 100 : 0).toFixed(1) + '%' })),
              h('span', { class: 'bin-value' }, full(b.views)),
              h('span', { class: 'bin-share' }, share(b.views, engagement.total)));
          }))
        );
      }

      parts.push(h('h3', null, 'How far they scroll'));
      if (!scroll.total) {
        parts.push(h('p', { class: 'muted small' }, 'No scroll depth yet. It is measured as readers scroll down the page.'));
      } else {
        var scrollBins = scroll.bins;
        var scrollMax = scrollBins.reduce(function (m, b) {
          return Math.max(m, b.views);
        }, 0);
        var deep = scrollBins.filter(function (b) {
          return b.min_depth >= 75;
        }).reduce(function (sum, b) {
          return sum + b.views;
        }, 0);
        var avgDepth = data.summary && data.summary.avg_scroll_depth;
        parts.push(
          h('p', { class: 'sub' }, 'Farthest point reached, for ' + full(scroll.total) + ' page views. In color: 75% or more.'),
          h('p', { class: 'callout' },
            h('strong', null, share(deep, scroll.total)),
            ' of page views reached 75% or more.',
            known(avgDepth) ? [' ', h('span', { class: 'muted' }, 'Average depth: ' + scrollPercent(avgDepth) + '.')] : null),
          h('ol', { class: 'bins' }, scrollBins.map(function (b) {
            return h('li', { class: 'bin' + (b.min_depth >= 75 ? ' read' : '') },
              h('span', { class: 'bin-label' }, b.label),
              h('span', { class: 'bin-track', 'aria-hidden': 'true' }, h('span', { class: 'bin-bar', style: 'display: block; width: ' + (scrollMax ? (b.views / scrollMax) * 100 : 0).toFixed(1) + '%' })),
              h('span', { class: 'bin-value' }, full(b.views)),
              h('span', { class: 'bin-share' }, share(b.views, scroll.total)));
          }))
        );
      }

      return section('How long they stay', aside, parts);
    }

    // Locations and devices

    function locationsSection(data) {
      var mode = 'countries';
      var holder = h('div');
      var countryButton = h('button', { type: 'button' }, 'Countries');
      var cityButton = h('button', { type: 'button' }, 'Cities');

      function codeTag(code) {
        return h('span', { class: 'code', 'aria-hidden': 'true' }, /^[A-Z]{2}$/.test(code) ? code : '??');
      }

      function draw() {
        countryButton.setAttribute('aria-pressed', mode === 'countries' ? 'true' : 'false');
        cityButton.setAttribute('aria-pressed', mode === 'cities' ? 'true' : 'false');
        var rows = mode === 'countries'
          ? data.countries.map(function (c) {
            return { label: [codeTag(c.code), countryName(c.code)], title: countryName(c.code), value: c.views };
          })
          : data.cities.map(function (c) {
            return { label: [codeTag(c.country), c.city], title: c.city + ', ' + countryName(c.country), value: c.views };
          });
        holder.replaceChildren(listView(rows, { total: data.summary.views, limit: 8 }));
      }

      countryButton.addEventListener('click', function () {
        mode = 'countries';
        draw();
      });
      cityButton.addEventListener('click', function () {
        mode = 'cities';
        draw();
      });
      draw();
      return section('Locations', h('div', { class: 'tabs' }, countryButton, cityButton), [h('p', { class: 'sub' }, 'Share of all page views. Top 10 only.'), holder]);
    }

    function devicesSection(data) {
      var total = data.summary.views;
      var devices = listView(data.devices.map(function (d) {
        return {
          label: capitalize(d.name),
          value: d.views,
          note: known(d.avg_engaged_seconds) ? duration(d.avg_engaged_seconds) + ' avg.' : null,
        };
      }), { total: total, limit: 3 });
      var browsers = listView(data.browsers.map(function (b) {
        return { label: b.name, value: b.views };
      }), { total: total, limit: 5 });
      var systems = listView(data.operating_systems.map(function (o) {
        return { label: o.name, value: o.views };
      }), { total: total, limit: 5 });

      return section('Devices', null, [
        h('p', { class: 'sub' }, 'Share of all page views, with the average time on page.'),
        devices,
        h('div', { class: 'pair' },
          h('div', null, h('h3', null, 'Browsers'), browsers),
          h('div', null, h('h3', null, 'Systems'), systems)),
      ]);
    }

    function footer(data) {
      var slow = state.period === '30d' || state.period === '90d' || state.period === '12mo' || state.period === 'all';
      return h('footer', { class: 'foot' },
        h('span', null, 'Counted without cookies. One visitor is counted once per day.'),
        h('span', null, 'Times in ' + zoneOf(data) + '.'),
        h('span', null, slow ? 'Fresh responses are cached for up to 10 minutes.' : 'Fresh responses are cached for up to a minute.'));
    }

    // Empty state and the Sites page

    function copyBlock(text) {
      var code = h('pre', { class: 'snippet' }, h('code', null, text));
      var button = h('button', {
        type: 'button',
        class: 'btn copy',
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

    function emptyState() {
      var description = state.period === 'all'
        ? 'No page views have been recorded for ' + state.site + ' yet. If the tracker is not installed, add this tag to the <head> of every page:'
        : 'Nothing was recorded for ' + state.site + ' in the ' + PERIOD_WORDS[state.period].now + ' or the ' + PERIOD_WORDS[state.period].before + '. If the tracker is not installed yet, add this tag to the <head> of every page:';
      return h('div', { class: 'empty' },
        h('h1', null, 'No page views yet'),
        h('p', null, description),
        copyBlock(installSnippet(state.site)),
        h('p', { class: 'muted' }, 'Visits from localhost are skipped on purpose. More options are on the Sites page.'));
    }

    // Views recorded before visitor counting began have no visitor ID. Until most views in the
    // period have one, the visitor count is too low to lead with, so page views lead instead.
    function visitorsCounted(totals) {
      if (totals.views === 0) {
        return true;
      }

      // views_per_visitor divides only the views that carry a visitor ID, so this gives their count back.
      var counted = Math.round((totals.views_per_visitor || 0) * totals.visitors);
      return counted >= totals.views / 2;
    }

    function defaultMetric(data) {
      return visitorsCounted(data.summary) && data.summary.visitors > 0 ? 'visitors' : 'views';
    }

    function chartMetric(data) {
      return state.metric || defaultMetric(data);
    }

    function normalizeMetricSelection(data) {
      if (state.metric === 'visitors' && !state.metricSelectedManually && !visitorsCounted(data.summary)) {
        state.metric = null;
        history.replaceState(null, '', href({ metric: null }));
      }
    }

    function updateChartMetric(data) {
      var selected = chartMetric(data);
      mainEl.querySelectorAll('.kpi[data-metric]').forEach(function (button) {
        button.setAttribute('aria-pressed', button.getAttribute('data-metric') === selected ? 'true' : 'false');
      });
      if (chartSlot) {
        chartRedraw = null;
        chartSlot.replaceChildren(chartSection(data));
        if (chartRedraw) {
          chartRedraw();
        }
      }

      syncNavLinks();
    }

    function renderStatsBody(data) {
      chartRedraw = null;
      chartSlot = h('div', { class: 'chart-slot' }, chartSection(data));
      var sparseNotes = (data.insights || []).length <= 1;
      mainEl.replaceChildren(
        intro(data),
        h('section', { class: 'report-group overview-group' },
          h('h2', { class: 'group-title' }, 'Overview'),
          kpis(data),
          coverageSummary(data),
          h('div', { class: 'row row-main' + (sparseNotes ? ' sparse-notes' : '') }, chartSlot, notesSection(data))),
        h('section', { class: 'report-group' },
          h('h2', { class: 'group-title' }, 'Acquisition'),
          h('div', { class: 'row row-split' }, pagesSection(data), sourcesSection(data))),
        h('section', { class: 'report-group' },
          h('h2', { class: 'group-title' }, 'Engagement'),
          h('div', { class: 'row row-even' }, heatSection(data), timeSection(data))),
        h('section', { class: 'report-group' },
          h('h2', { class: 'group-title' }, 'Audience'),
          h('div', { class: 'row row-even' }, locationsSection(data), devicesSection(data))),
        footer(data));
      // The chart is drawn after it is in the page, at the width it really has.
      if (chartRedraw) {
        chartRedraw();
      }
    }

    function renderStats() {
      var token = ++state.request;
      if (state.data) {
        mainEl.classList.add('is-loading');
      } else {
        mainEl.replaceChildren(h('p', { class: 'message' }, 'Loading the numbers…'));
      }

      var query = new URLSearchParams({ site: state.site, period: state.period, tz: String(TZ_OFFSET) });
      if (state.page) {
        query.set('page', state.page);
      }
      if (state.channel) {
        query.set('channel', state.channel);
      }
      if (state.referrer) {
        query.set('referrer', state.referrer);
      }

      api('/dashboard/api/breakdown?' + query.toString()).then(
        function (data) {
          if (token !== state.request) {
            return;
          }

          mainEl.classList.remove('is-loading');
          state.data = data;
          var hasPageData =
            data.page === null ||
            data.summary.views > 0 ||
            canCompare(data) ||
            (canShowLikes() && data.summary.likes > 0) ||
            (canCompare(data) && canShowLikes() && data.previous.likes > 0);
          if (data.page !== state.page && hasPageData) {
            state.page = data.page;
            history.replaceState(null, '', href({}));
          }

          normalizeMetricSelection(data);
          renderHeader(data.summary.live_visitors);
          if (!data.page && !hasFilter() && data.summary.views === 0 && !canCompare(data)) {
            state.data = null;
            chartSlot = null;
            chartRedraw = null;
            mainEl.replaceChildren(emptyState());
            return;
          }

          renderStatsBody(data);
        },
        function (error) {
          if (token !== state.request) {
            return;
          }

          mainEl.classList.remove('is-loading');
          state.data = null;
          chartSlot = null;
          chartRedraw = null;
          mainEl.replaceChildren(h('div', { class: 'error-box', role: 'alert' }, error.message));
        }
      );
    }

    function renderSites() {
      state.data = null;
      chartSlot = null;
      chartRedraw = null;
      var errorText = h('p', { class: 'form-error', role: 'alert' });
      var domainInput = h('input', { name: 'domain', required: true, placeholder: 'example.com', autocomplete: 'off', spellcheck: 'false' });
      var nameInput = h('input', { name: 'name', placeholder: 'My blog', maxlength: 64, autocomplete: 'off' });
      var submit = h('button', { type: 'submit', class: 'btn' }, 'Add site');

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
              history.replaceState(null, '', href({ page: null, channel: null, referrer: null, view: 'sites' }));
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
              h('td', null, navLink({ site: site.id, page: null, channel: null, referrer: null, view: null }, null, 'View stats')));
          })));
      }

      var installs = state.sites.map(function (site) {
        return [h('p', null, h('strong', null, site.domain)), copyBlock(installSnippet(site.id))];
      });

      function block(title, children) {
        return h('section', { class: 'section' }, h('div', { class: 'section-head' }, h('h2', null, title)), children);
      }

      mainEl.replaceChildren(h('div', { class: 'sites' },
        block('Add a site', [h('p', { class: 'muted' }, 'Page views are accepted only from this domain (with or without www.).'), form, errorText]),
        block('Sites', list),
        state.sites.length > 0
          ? block('Install', [h('p', null, 'Add the tag to the <head> of every page. It records page views, time on page, scroll depth and campaign tags, and follows single-page-app navigation.'), installs])
          : null,
        block('Likes and counters', [h('p', null, 'The script also gives your pages a small API:'), copyBlock(apiExample())])));
    }

    function route() {
      var previousSite = state.site;
      var previousPeriod = state.period;
      var previousPage = state.page;
      var previousChannel = state.channel;
      var previousReferrer = state.referrer;
      readLocation();
      var match = state.sites.find(function (site) {
        return site.id === state.site || site.domain === state.site;
      });
      state.site = match ? match.id : state.sites.length > 0 ? state.sites[0].id : null;

      if (state.view === 'sites' || !state.site) {
        // Drop any stats response still on its way, so it cannot replace this page.
        state.request++;
        mainEl.classList.remove('is-loading');
        renderHeader(null);
        renderSites();
        return;
      }

      var sameData = state.data &&
        previousSite === state.site &&
        previousPeriod === state.period &&
        previousPage === state.page &&
        previousChannel === state.channel &&
        previousReferrer === state.referrer;
      if (sameData) {
        normalizeMetricSelection(state.data);
        renderHeader(state.data.summary.live_visitors);
        if (chartSlot && chartSlot.isConnected) {
          updateChartMetric(state.data);
        } else {
          renderStatsBody(state.data);
        }

        return;
      }

      if (previousSite !== state.site) {
        state.data = null;
      }

      renderHeader(state.data ? state.data.summary.live_visitors : null);
      renderStats();
    }

    var resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (chartRedraw) {
          chartRedraw();
        }
      }, 120);
    });
    window.addEventListener('popstate', function () {
      state.metricSelectedManually = false;
      route();
    });

    function start() {
      readLocation();
      Promise.all([api('/dashboard/api/me'), api('/dashboard/api/sites')]).then(
        function (results) {
          state.email = results[0].email;
          state.sites = results[1].sites;
          route();
        },
        function (error) {
          renderHeader(null);
          mainEl.replaceChildren(h('div', { class: 'error-box', role: 'alert' }, error.message));
        }
      );
    }

    start();
  })();
  </script>
</body>
</html>
`;

const RENDERED_HTML = DASHBOARD_HTML.replaceAll('__INTER_FONT_URL__', INTER_FONT_URL);

export function renderDashboardHtml(): string {
  return RENDERED_HTML;
}

const FONT_PREFIX = '/dashboard/fonts/';
const decodedFonts = new Map<string, Uint8Array>();

/**
 * Serves the dashboard's self-hosted fonts; null when the path is not a known font file.
 */
export function dashboardFontResponse(pathname: string): Response | null {
  if (!pathname.startsWith(FONT_PREFIX)) {
    return null;
  }

  const name = pathname.slice(FONT_PREFIX.length);
  const encoded = Object.hasOwn(FONT_FILES, name) ? FONT_FILES[name] : undefined;
  if (!encoded) {
    return null;
  }

  let bytes = decodedFonts.get(name);
  if (!bytes) {
    bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
    decodedFonts.set(name, bytes);
  }

  return new Response(bytes, {
    headers: {
      'Content-Type': 'font/woff2',
      // The file name carries a content hash, so the browser may keep it for a year.
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
