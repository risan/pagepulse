export const REPO = 'https://github.com/risan/pagepulse';
export const DEPLOY = `https://deploy.workers.cloudflare.com/?url=${REPO}`;

export interface Guide {
  id: string;
  /** The address below /docs/. */
  slug?: string;
  name: string;
  title: string;
  description: string;
  source: string;
  /** Shows the description, for a guide without its own first sentence. */
  intro?: boolean;
}

export const GUIDES: Guide[] = [
  {
    id: 'start',
    name: 'Get started',
    title: 'Install Pagepulse on Cloudflare',
    description:
      'Install Pagepulse in your own Cloudflare account: deploy it, protect the dashboard, and add your first site.',
    source: 'README.md',
    intro: true,
  },
  {
    id: 'setup',
    slug: 'setup',
    name: 'Emails and settings',
    title: 'Emails and settings',
    description:
      'Turn on the weekly report and the traffic emails, deploy each push automatically, and see every Pagepulse setting.',
    source: 'docs/setup.md',
  },
  {
    id: 'tracking',
    slug: 'tracking',
    name: 'Tracking',
    title: 'Tracking: script, campaigns, and likes',
    description:
      'Every option of the Pagepulse script: ignore your own visits, find missing pages, tag campaigns, and show views and likes.',
    source: 'docs/tracking.md',
  },
  {
    id: 'dashboard',
    slug: 'dashboard',
    name: 'Dashboard',
    title: 'How to use the dashboard',
    description: 'Choose periods, filter reports, find pages, add notes to the chart, and export the numbers as CSV.',
    source: 'docs/dashboard.md',
  },
  {
    id: 'mcp',
    slug: 'mcp',
    name: 'AI assistants',
    title: 'Connect Claude, ChatGPT, and other AI assistants',
    description:
      'Ask Claude, ChatGPT, or another AI assistant about your website visitors, and let it add new sites, with the MCP server of Pagepulse.',
    source: 'docs/mcp.md',
  },
  {
    id: 'metrics',
    slug: 'metrics',
    name: 'Metrics and privacy',
    title: 'Metrics and privacy',
    description:
      'What Pagepulse stores, what it does not store, and how visitors, bounce rate, reading time, and exits are counted.',
    source: 'docs/metrics.md',
  },
  {
    id: 'api',
    slug: 'api',
    name: 'HTTP API',
    title: 'HTTP API',
    description:
      'Read view counts and popular pages, or send views and likes from your own code. All routes, limits, and errors.',
    source: 'docs/api.md',
  },
  {
    id: 'upgrading',
    slug: 'upgrading',
    name: 'Upgrading',
    title: 'Upgrade Pagepulse',
    description: 'Get a new version of Pagepulse: which database changes to run, and in which order.',
    source: 'docs/upgrading.md',
    intro: true,
  },
];

export function guidePath({ slug }: Guide): string {
  return slug ? `/docs/${slug}/` : '/docs/';
}
