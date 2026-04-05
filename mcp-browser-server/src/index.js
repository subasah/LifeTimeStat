import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import * as cheerio from "cheerio";
import fetch from "node-fetch";
import http from "http";

// ─── Shared browser-like headers ──────────────────────────────────────────────
const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (compatible; MCPBrowser/1.0; +https://github.com/cursor-mcp)",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

const REQUEST_TIMEOUT_MS = 15_000;

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function fetchUrl(url, { maxBytes = 500_000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const res = await fetch(url, {
    headers: DEFAULT_HEADERS,
    signal: controller.signal,
    redirect: "follow",
  }).finally(() => clearTimeout(timer));

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText} — ${url}`);
  }

  const contentType = res.headers.get("content-type") ?? "";
  const isHtml =
    contentType.includes("text/html") ||
    contentType.includes("application/xhtml");

  let body;
  if (maxBytes) {
    const buf = await res.buffer();
    body = buf.slice(0, maxBytes).toString("utf-8");
  } else {
    body = await res.text();
  }

  return { body, contentType, isHtml, finalUrl: res.url };
}

function htmlToReadableText($) {
  // Remove noise elements
  $(
    "script, style, noscript, iframe, nav, footer, header, aside, [role='banner'], [role='navigation'], [role='complementary'], .ad, .ads, .advertisement, .cookie-banner, .popup"
  ).remove();

  // Extract meaningful text
  const text = $("body").text();
  return text
    .replace(/\t/g, " ")
    .replace(/[ ]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function truncate(str, maxLen) {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen) + `\n\n... [truncated — ${str.length - maxLen} more chars]`;
}

// ─── MCP Server ───────────────────────────────────────────────────────────────

const server = new McpServer({
  name: "mcp-browser-server",
  version: "1.0.0",
});

// ── Tool 1: fetch_page ────────────────────────────────────────────────────────
server.tool(
  "fetch_page",
  "Fetch the content of any URL and return it as clean readable text. Strips ads, nav, scripts, and other noise. Ideal for reading articles, documentation, or any web page.",
  {
    url: z.string().url().describe("The full URL to fetch (must include https:// or http://)"),
    max_chars: z
      .number()
      .int()
      .positive()
      .max(50_000)
      .default(8_000)
      .describe("Maximum characters to return (default 8000, max 50000)"),
    raw_html: z
      .boolean()
      .default(false)
      .describe("Return raw HTML instead of extracted plain text"),
  },
  async ({ url, max_chars, raw_html }) => {
    try {
      const { body, contentType, isHtml, finalUrl } = await fetchUrl(url);
      let content;

      if (raw_html || !isHtml) {
        content = body;
      } else {
        const $ = cheerio.load(body);
        const title = $("title").text().trim();
        const metaDesc =
          $('meta[name="description"]').attr("content") ?? "";
        const readable = htmlToReadableText($);
        content = [
          `URL: ${finalUrl}`,
          title ? `Title: ${title}` : null,
          metaDesc ? `Description: ${metaDesc}` : null,
          "",
          readable,
        ]
          .filter(Boolean)
          .join("\n");
      }

      return {
        content: [
          {
            type: "text",
            text: truncate(content, max_chars),
          },
        ],
      };
    } catch (err) {
      return {
        content: [{ type: "text", text: `Error fetching page: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// ── Tool 2: extract_links ─────────────────────────────────────────────────────
server.tool(
  "extract_links",
  "Fetch a URL and return all hyperlinks found on the page, including their text and href. Useful for discovering navigation, related articles, or site structure.",
  {
    url: z.string().url().describe("The URL to extract links from"),
    filter_text: z
      .string()
      .optional()
      .describe("Only return links whose anchor text or href contains this substring (case-insensitive)"),
    include_external: z
      .boolean()
      .default(true)
      .describe("Include links pointing to external domains"),
    limit: z
      .number()
      .int()
      .positive()
      .max(200)
      .default(50)
      .describe("Max number of links to return (default 50)"),
  },
  async ({ url, filter_text, include_external, limit }) => {
    try {
      const { body, isHtml, finalUrl } = await fetchUrl(url);
      if (!isHtml) {
        return {
          content: [{ type: "text", text: "The URL does not return HTML content." }],
          isError: true,
        };
      }

      const $ = cheerio.load(body);
      const baseOrigin = new URL(finalUrl).origin;
      const links = [];

      $("a[href]").each((_, el) => {
        const href = $(el).attr("href") ?? "";
        const text = $(el).text().trim().replace(/\s+/g, " ");

        // Resolve relative URLs
        let absoluteHref;
        try {
          absoluteHref = new URL(href, finalUrl).href;
        } catch {
          return; // skip malformed
        }

        // Skip non-http links (mailto:, javascript:, etc.)
        if (!absoluteHref.startsWith("http")) return;

        const isExternal = !absoluteHref.startsWith(baseOrigin);
        if (!include_external && isExternal) return;

        if (filter_text) {
          const lf = filter_text.toLowerCase();
          if (
            !text.toLowerCase().includes(lf) &&
            !absoluteHref.toLowerCase().includes(lf)
          )
            return;
        }

        links.push({ text: text || "(no text)", href: absoluteHref, external: isExternal });
      });

      const deduplicated = Array.from(
        new Map(links.map((l) => [l.href, l])).values()
      ).slice(0, limit);

      const output = deduplicated
        .map((l) => `[${l.external ? "ext" : "int"}] ${l.text}\n    → ${l.href}`)
        .join("\n\n");

      return {
        content: [
          {
            type: "text",
            text: `Found ${deduplicated.length} link(s) on ${finalUrl}:\n\n${output}`,
          },
        ],
      };
    } catch (err) {
      return {
        content: [{ type: "text", text: `Error extracting links: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// ── Tool 3: search_web ────────────────────────────────────────────────────────
server.tool(
  "search_web",
  "Search the web using DuckDuckGo and return the top results with title, URL, and snippet. No API key required.",
  {
    query: z.string().min(1).describe("The search query"),
    num_results: z
      .number()
      .int()
      .min(1)
      .max(20)
      .default(8)
      .describe("Number of results to return (default 8, max 20)"),
  },
  async ({ query, num_results }) => {
    try {
      // DuckDuckGo HTML search (no API key needed)
      const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
      const { body } = await fetchUrl(searchUrl);
      const $ = cheerio.load(body);

      const results = [];
      $(".result").each((i, el) => {
        if (results.length >= num_results) return false;

        const titleEl = $(el).find(".result__title a");
        const snippetEl = $(el).find(".result__snippet");
        const title = titleEl.text().trim();
        const href = titleEl.attr("href") ?? "";
        const snippet = snippetEl.text().trim();

        // DuckDuckGo wraps links in a redirect; extract the real URL
        let cleanUrl = href;
        try {
          const parsed = new URL(href, "https://duckduckgo.com");
          cleanUrl = parsed.searchParams.get("uddg") ?? href;
        } catch {
          // keep raw href
        }

        if (title && cleanUrl) {
          results.push({ title, url: cleanUrl, snippet });
        }
      });

      if (results.length === 0) {
        return {
          content: [
            {
              type: "text",
              text: `No results found for: "${query}". DuckDuckGo may be blocking automated requests — try a different query or use fetch_page with a specific URL.`,
            },
          ],
        };
      }

      const text = results
        .map(
          (r, i) =>
            `${i + 1}. ${r.title}\n   URL: ${r.url}\n   ${r.snippet}`
        )
        .join("\n\n");

      return {
        content: [
          {
            type: "text",
            text: `Search results for "${query}":\n\n${text}`,
          },
        ],
      };
    } catch (err) {
      return {
        content: [{ type: "text", text: `Search error: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// ── Tool 4: extract_metadata ──────────────────────────────────────────────────
server.tool(
  "extract_metadata",
  "Fetch a URL and extract structured metadata: Open Graph tags, Twitter Card tags, canonical URL, favicon, author, publication date, and more.",
  {
    url: z.string().url().describe("The URL to extract metadata from"),
  },
  async ({ url }) => {
    try {
      const { body, isHtml, finalUrl } = await fetchUrl(url);
      if (!isHtml) {
        return {
          content: [{ type: "text", text: "Not an HTML page — no metadata available." }],
        };
      }

      const $ = cheerio.load(body);

      const meta = {
        url: finalUrl,
        title: $("title").first().text().trim() || null,
        description:
          $('meta[name="description"]').attr("content") ??
          $('meta[property="og:description"]').attr("content") ??
          null,
        canonical: $('link[rel="canonical"]').attr("href") ?? null,
        author:
          $('meta[name="author"]').attr("content") ??
          $('meta[property="article:author"]').attr("content") ??
          null,
        published:
          $('meta[property="article:published_time"]').attr("content") ??
          $('meta[name="date"]').attr("content") ??
          null,
        og: {
          title: $('meta[property="og:title"]').attr("content") ?? null,
          description: $('meta[property="og:description"]').attr("content") ?? null,
          image: $('meta[property="og:image"]').attr("content") ?? null,
          type: $('meta[property="og:type"]').attr("content") ?? null,
          site_name: $('meta[property="og:site_name"]').attr("content") ?? null,
        },
        twitter: {
          card: $('meta[name="twitter:card"]').attr("content") ?? null,
          title: $('meta[name="twitter:title"]').attr("content") ?? null,
          description: $('meta[name="twitter:description"]').attr("content") ?? null,
          image: $('meta[name="twitter:image"]').attr("content") ?? null,
        },
        favicon:
          $('link[rel="icon"]').attr("href") ??
          $('link[rel="shortcut icon"]').attr("href") ??
          "/favicon.ico",
        lang: $("html").attr("lang") ?? null,
      };

      // Resolve favicon URL
      if (meta.favicon && !meta.favicon.startsWith("http")) {
        try {
          meta.favicon = new URL(meta.favicon, finalUrl).href;
        } catch {
          // leave as-is
        }
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(meta, null, 2),
          },
        ],
      };
    } catch (err) {
      return {
        content: [{ type: "text", text: `Error extracting metadata: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// ── Tool 5: screenshot_as_text ────────────────────────────────────────────────
server.tool(
  "summarize_page",
  "Fetch a URL and return a structured summary: title, description, main topics, and key facts extracted from the page content.",
  {
    url: z.string().url().describe("The URL to summarize"),
    focus: z
      .string()
      .optional()
      .describe("Optional topic or keyword to focus the summary on"),
  },
  async ({ url, focus }) => {
    try {
      const { body, isHtml, finalUrl } = await fetchUrl(url);
      if (!isHtml) {
        return {
          content: [{ type: "text", text: "Not an HTML page — cannot summarize." }],
        };
      }

      const $ = cheerio.load(body);

      const title = $("title").first().text().trim();
      const description =
        $('meta[name="description"]').attr("content") ??
        $('meta[property="og:description"]').attr("content") ??
        "";

      // Collect all headings for structure
      const headings = [];
      $("h1, h2, h3").each((_, el) => {
        const text = $(el).text().trim().replace(/\s+/g, " ");
        if (text) headings.push(`  • ${text}`);
      });

      // Get the first few paragraphs
      const paragraphs = [];
      $("p").each((_, el) => {
        const text = $(el).text().trim().replace(/\s+/g, " ");
        if (text.length > 60) paragraphs.push(text);
      });

      const focusNote = focus
        ? `\n[Focused on: "${focus}"]\n`
        : "";

      const summary = [
        `URL: ${finalUrl}`,
        `Title: ${title}`,
        description ? `Description: ${description}` : null,
        focusNote,
        headings.length
          ? `\nPage Structure (headings):\n${headings.slice(0, 20).join("\n")}`
          : null,
        paragraphs.length
          ? `\nContent Preview:\n${paragraphs.slice(0, 5).join("\n\n")}`
          : null,
      ]
        .filter(Boolean)
        .join("\n");

      return {
        content: [
          {
            type: "text",
            text: truncate(summary, 6_000),
          },
        ],
      };
    } catch (err) {
      return {
        content: [{ type: "text", text: `Error summarizing page: ${err.message}` }],
        isError: true,
      };
    }
  }
);

// ─── Transport selection ───────────────────────────────────────────────────────
// Run as HTTP server when PORT env var is set (for cloud hosting),
// otherwise use stdio (for local Cursor integration via npx / node).

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : null;

if (PORT) {
  // ── HTTP / SSE mode (Railway, Render, Fly.io, etc.) ──────────────────────
  const httpServer = http.createServer(async (req, res) => {
    // Health check endpoint used by hosting platforms
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", server: "mcp-browser-server" }));
      return;
    }

    if (req.url === "/mcp") {
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined, // stateless
      });
      res.on("close", () => transport.close());
      await server.connect(transport);
      await transport.handleRequest(req, res);
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found. Use POST /mcp for MCP requests or GET /health.");
  });

  httpServer.listen(PORT, () => {
    console.error(`[mcp-browser-server] HTTP mode — listening on port ${PORT}`);
    console.error(`  MCP endpoint : http://localhost:${PORT}/mcp`);
    console.error(`  Health check : http://localhost:${PORT}/health`);
  });
} else {
  // ── stdio mode (local Cursor via mcp config) ──────────────────────────────
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[mcp-browser-server] stdio mode — ready");
}
