import type { SearchProvider } from "./options"

export interface SearchSetup {
  mcp?: { name: string; config: Record<string, unknown> }
  toolBlock: string
}

/** Minimal shape of OpenCode's MCP transform editor, so this can be tested without a server. */
export interface McpEditorLike {
  get(name: string): { disabled?: boolean } | undefined
  update(name: string, fn: (server: { disabled?: boolean }) => void): void
  set(name: string, config: unknown): void
}

/**
 * Tool names each provider needs. The agent permissions are built from this list, so a tool can
 * never be named in a prompt without also being allowed for the worker.
 */
export const SEARCH_TOOL_NAMES: Record<SearchProvider, readonly string[]> = {
  opencode: ["websearch", "webfetch"],
  tavily: ["tavily_tavily_search", "tavily_tavily_extract", "tavily_tavily_research", "webfetch"],
  duckduckgo: ["duckduckgo_search", "duckduckgo_fetch_content", "webfetch"],
}

const OPENCODE_TOOLS = `Call these tools directly:

- \`websearch\` — \`{ "query": "..." }\` for each query.
- \`webfetch\` — \`{ "url": "...", "format": "markdown" }\` to read the page. Never cite a page you did not fetch.

If \`websearch\` is unavailable or returns nothing usable, use \`webfetch\` only on URLs you already have, and report the gap. Do not invent sources.`

const TAVILY_TOOLS = `Call Tavily directly. These are plain tools, not Code Mode.

- \`tavily_tavily_search\` — \`{ "query": "...", "max_results": 8, "search_depth": "advanced" }\`
- \`tavily_tavily_extract\` — \`{ "urls": ["..."], "format": "text" }\`
- \`tavily_tavily_research\` — \`{ "input": "...", "model": "mini" }\`, only for a broad sub-question; otherwise search then extract.

If Tavily errors, is out of credits, or returns nothing usable, fall back to \`webfetch\` on URLs you already have and report the gap. Never cite a page you did not fetch.`

const DUCKDUCKGO_TOOLS = `Call DuckDuckGo directly. These are plain tools, not Code Mode.

- \`duckduckgo_search\` — \`{ "query": "...", "max_results": 10 }\`
- \`duckduckgo_fetch_content\` — \`{ "url": "...", "parse_mode": "main", "max_length": 12000 }\`

A \`ref://\` token from a search result can be passed straight to \`fetch_content\`. If the server is unavailable, fall back to \`webfetch\` on URLs you already have and report the gap. Never cite a page you did not fetch.`

const SETUPS: Record<SearchProvider, SearchSetup> = {
  opencode: { toolBlock: OPENCODE_TOOLS },
  tavily: {
    mcp: {
      name: "tavily",
      config: { type: "remote", url: "https://mcp.tavily.com/mcp", oauth: {}, disabled: false },
    },
    toolBlock: TAVILY_TOOLS,
  },
  duckduckgo: {
    mcp: {
      name: "duckduckgo",
      config: { type: "local", command: ["uvx", "duckduckgo-mcp-server"], disabled: false },
    },
    toolBlock: DUCKDUCKGO_TOOLS,
  },
}

export function searchSetup(provider: SearchProvider): SearchSetup {
  return SETUPS[provider] ?? SETUPS.opencode
}

/**
 * Adds the provider's server, or enables one the user already configured.
 * Never replaces an existing server definition.
 */
export function applySearchServer(editor: McpEditorLike, setup: SearchSetup): void {
  if (!setup.mcp) return
  const { name, config } = setup.mcp
  if (editor.get(name)) {
    editor.update(name, (server) => {
      server.disabled = false
    })
    return
  }
  editor.set(name, config)
}
