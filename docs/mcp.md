# AI assistants

Connect Claude, ChatGPT, or another assistant to your Pagepulse, and ask about your visitors in your own words. The
assistant can also add a new site. It uses the
[Model Context Protocol (MCP)](https://modelcontextprotocol.io), a standard way to give tools to an assistant.

This is off until you set it up. The assistant signs in with Cloudflare Access, like you do, so there is no key to copy.

## Turn it on

The assistant gets its own Access application. That way it can use the tools below, but not your dashboard.

1. In the Cloudflare dashboard, open **Zero Trust** → **Access controls** → **Applications**. Choose
   **Create new application** → **Self-hosted and private** → **Add public hostname**.
2. Enter the address of your dashboard, such as `stats.example.com`, and `mcp` as the path. Add the same policy as for
   your dashboard, so that only you can sign in.
3. In the **Advanced settings**, turn on **Managed OAuth**. Turn on **Allow localhost clients** and **Allow loopback
   clients** for assistants on your own computer. For assistants on the web, add these **Allowed redirect URIs**:

   | Assistant | Address |
   | :--- | :--- |
   | Claude | `https://claude.ai/api/mcp/auth_callback` |
   | ChatGPT | `https://chatgpt.com/connector/oauth/*` |
   | ChatGPT | `https://chatgpt.com/connector_platform_oauth_redirect` |

   For **Grant session duration**, choose how long the assistant stays signed in, such as two weeks.
4. Save. Copy the **Application Audience (AUD) Tag** of this new application.
5. In **Workers & Pages** → `pagepulse` → **Settings** → **Variables and Secrets**, add a **Secret** with the name
   `MCP_ACCESS_AUD` and the tag as its value.
6. The secret [`ACCESS_AUD`](../README.md#3-protect-the-dashboard) must be there too, with the tag of your dashboard. The
   two tags must differ. Otherwise the assistant could open your dashboard, so the MCP server stays off.

## Connect an assistant

The address is `https://stats.example.com/mcp`, with your own hostname.

- **Claude**: open the [connectors](https://claude.ai/customize/connectors), choose **Add** → **Add custom connector**,
  and enter the address. It then works on the web, on the desktop, and on the phone.
- **ChatGPT** on the web: open [Plugins](https://chatgpt.com/plugins), choose the plus button, then **Add custom MCP
  server**. Enter the address, and choose **OAuth**. Your plan or your workspace can limit this.
- **Claude Code**: run this, then enter `/mcp` in a session to sign in.

  ```bash
  claude mcp add --transport http --scope user pagepulse https://stats.example.com/mcp
  ```

- **Codex**: run this. It opens the sign-in page.

  ```bash
  codex mcp add pagepulse --url https://stats.example.com/mcp
  ```

Then ask, for example:

- "How did my sites do this week, compared with last week?"
- "Which pages got more visitors from Google this month?"
- "What happened on December 16?"
- "Add blog.example.com to Pagepulse."

## Tools

| Tool | What it does |
| :--- | :--- |
| `list_sites` | Lists your sites, with their last page view and the views of the last 24 hours |
| `get_report` | Reads a report of one site or all sites: any period, filters, and lists of the dashboard |
| `compare_sources` | Compares how well the visitors of each traffic source read |
| `search_pages` | Finds pages by a part of their path |
| `get_live_visitors` | Counts the visitors of the last 5 minutes |
| `add_site` | Adds a site, and gives you its script tag |

The assistant cannot rename or remove a site, or make its numbers public. Do that in the dashboard.

## Good to know

- The company behind the assistant receives the answers of the tools: your totals, page addresses, and traffic
  sources. Pagepulse never sends single visits.
- Anyone can put text into a page address or a campaign tag. Pagepulse tells the assistant not to follow such text. Let
  the assistant ask you before it adds a site.
- Days start at midnight in `REPORT_TIME_ZONE` of `cloudflare.config.ts`, unless you name another time zone.
- Reports use the same [daily limit](./metrics.md#limits) as the dashboard.
- To disconnect every assistant, delete the secret `MCP_ACCESS_AUD`.

## If it does not work

| What you see | What to do |
| :--- | :--- |
| "The MCP server is off" (404) | `MCP_ACCESS_AUD` or `ACCESS_AUD` is missing, or both have the same tag. |
| "Cloudflare Access does not protect /mcp" (403) | Check the hostname and the path `mcp` of the new application, and copy its tag again. |
| The assistant cannot reach the server or sign in | Check that **Managed OAuth** is on, and that the address of the assistant is in **Allowed redirect URIs**. |
