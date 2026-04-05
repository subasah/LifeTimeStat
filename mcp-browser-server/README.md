# MCP Browser Server

A plug-and-play **Model Context Protocol (MCP)** server that gives Cursor (or any MCP-compatible AI) the ability to browse the web — no API key required.

## What is MCP?

The [Model Context Protocol](https://modelcontextprotocol.io) is an open standard that lets AI assistants call external tools through a structured JSON-RPC interface. Cursor supports MCP natively. You write a server that exposes tools; Cursor discovers and calls them on your behalf.

---

## Tools Included

| Tool | What it does |
|------|-------------|
| `fetch_page` | Fetch any URL → clean readable text (strips ads, nav, scripts) |
| `extract_links` | List all hyperlinks on a page with text + href |
| `search_web` | DuckDuckGo search → top results with title, URL, snippet (no API key) |
| `extract_metadata` | Pull Open Graph, Twitter Card, author, publish date, favicon |
| `summarize_page` | Structured summary: title, headings outline, content preview |

---

## Option A — Run Locally (Fastest, stdio mode)

This requires Node 18+ on your machine. No server hosting needed.

### 1. Clone and install

```bash
git clone <this-repo>
cd mcp-browser-server
npm install
```

### 2. Add to Cursor

Open (or create) `~/.cursor/mcp.json` and add:

```json
{
  "mcpServers": {
    "browser": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-browser-server/src/index.js"]
    }
  }
}
```

Replace `/absolute/path/to/mcp-browser-server` with the real path on your machine.

### 3. Restart Cursor

Go to **Cursor Settings → MCP** and confirm the `browser` server shows as Connected with 5 tools.

---

## Option B — Run via npx (No Clone Needed)

If you publish the package to npm, anyone can run it without cloning:

```json
{
  "mcpServers": {
    "browser": {
      "command": "npx",
      "args": ["mcp-browser-server"]
    }
  }
}
```

To publish: `npm publish` (requires an npm account).

---

## Option C — Host on Railway (Free, HTTP mode)

Railway gives you a persistent public URL perfect for sharing the MCP across machines or teammates.

### Steps

1. Push this folder to a GitHub repo
2. Go to [railway.app](https://railway.app) → **New Project → Deploy from GitHub repo**
3. Select your repo; Railway auto-detects `railway.toml` and Node.js
4. Set the environment variable: `PORT=3000` (Railway injects this automatically)
5. Click **Deploy** — your URL will be something like `https://mcp-browser-server-production.up.railway.app`

### Add to Cursor (HTTP mode)

```json
{
  "mcpServers": {
    "browser": {
      "url": "https://your-app.up.railway.app/mcp"
    }
  }
}
```

Railway free tier: 500 hours/month — plenty for personal use.

---

## Option D — Host on Render (Free, HTTP mode)

1. Push this folder to GitHub
2. Go to [render.com](https://render.com) → **New → Web Service**
3. Connect your repo; Render detects `render.yaml` automatically
4. Click **Create Web Service** — free tier spins down after 15 min of inactivity (cold start ~30s)

### Add to Cursor

```json
{
  "mcpServers": {
    "browser": {
      "url": "https://your-service.onrender.com/mcp"
    }
  }
}
```

---

## Option E — Docker (Self-hosted / VPS)

```bash
docker build -t mcp-browser-server .
docker run -p 3000:3000 -e PORT=3000 mcp-browser-server
```

Then add `http://your-vps-ip:3000/mcp` to Cursor.

---

## Cursor mcp.json — Full Reference

The config file lives at:
- **macOS/Linux**: `~/.cursor/mcp.json`
- **Windows**: `%APPDATA%\Cursor\mcp.json`

### Local (stdio) example

```json
{
  "mcpServers": {
    "browser": {
      "command": "node",
      "args": ["/Users/you/projects/mcp-browser-server/src/index.js"],
      "env": {}
    }
  }
}
```

### Remote (HTTP) example

```json
{
  "mcpServers": {
    "browser": {
      "url": "https://your-deployed-server.com/mcp"
    }
  }
}
```

### Multiple servers together

```json
{
  "mcpServers": {
    "browser": {
      "url": "https://your-deployed-server.com/mcp"
    },
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/Users/you/projects"]
    }
  }
}
```

---

## Using the Tools in Cursor

Once connected, just talk to Cursor naturally:

```
Search the web for "MCP custom server tutorial 2026" and summarize the top results.

Fetch https://docs.cursor.com/context/model-context-protocol and tell me how MCP works.

Extract all links from https://news.ycombinator.com

Get the metadata for https://github.com/modelcontextprotocol/sdk
```

Cursor will automatically pick the right tool and call it.

---

## How to Build Your Own MCP Server

The pattern is straightforward — three steps:

### 1. Create the server

```js
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "my-server", version: "1.0.0" });
```

### 2. Register tools

```js
server.tool(
  "my_tool",                  // tool name
  "What this tool does",      // description (shown to the AI)
  {
    input_param: z.string().describe("What this param is for"),
  },
  async ({ input_param }) => {
    // your logic here
    return {
      content: [{ type: "text", text: `Result: ${input_param}` }],
    };
  }
);
```

### 3. Connect transport and start

```js
// stdio (local)
const transport = new StdioServerTransport();
await server.connect(transport);

// OR HTTP (hosted)
// See src/index.js for the full StreamableHTTPServerTransport example
```

### Tool return format

```js
// Success
return { content: [{ type: "text", text: "your result" }] };

// Error
return { content: [{ type: "text", text: "error message" }], isError: true };
```

### Key SDK types

| Import | Use |
|--------|-----|
| `McpServer` | Main server class |
| `StdioServerTransport` | For local/stdio connections |
| `StreamableHTTPServerTransport` | For HTTP connections (cloud hosting) |
| `z` from `zod` | Type-safe parameter schemas |

---

## Project Structure

```
mcp-browser-server/
├── src/
│   └── index.js        Main server — all 5 tools + transport logic
├── package.json        Dependencies and start script
├── railway.toml        Railway deployment config
├── render.yaml         Render deployment config
├── Dockerfile          Docker/self-hosted config
├── .gitignore
└── README.md
```

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | (unset) | If set, starts in HTTP mode on this port. If unset, uses stdio. |

---

## Extending the Server

Ideas for additional tools you can add:

- **`take_screenshot`** — Use Playwright/Puppeteer to screenshot a page (requires headless browser)
- **`fill_form`** — Automate form submission
- **`login_and_fetch`** — Authenticated page fetching (store cookies)
- **`monitor_page`** — Watch a URL for changes and notify
- **`extract_tables`** — Parse HTML tables into JSON
- **`pdf_to_text`** — Fetch a PDF URL and extract text

Each new tool follows the exact same three-argument `server.tool(name, description, schema, handler)` pattern.

---

## Troubleshooting

**Cursor shows "No tools" or server not connected**
- Check that the path in `mcp.json` is absolute, not relative
- Run `node src/index.js` manually to check for errors
- Restart Cursor fully after editing `mcp.json`

**fetch_page returns an error**
- Some sites block non-browser requests (Cloudflare, etc.)
- Try `raw_html: true` to see what was actually returned
- Consider adding realistic `User-Agent` headers or a proxy

**Railway/Render cold starts**
- Free tier services sleep after inactivity; first request may take 30s
- Upgrade to paid plan or use Railway's always-on option

**DuckDuckGo search returns 0 results**
- DuckDuckGo occasionally rate-limits scrapers; retry after a minute
- The server will return a helpful fallback message in this case
