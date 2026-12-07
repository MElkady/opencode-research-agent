import { describe, expect, it } from "vitest"
import { SEARCH_TOOL_NAMES, applySearchServer, searchSetup } from "../src/search"

describe("searchSetup", () => {
  it("registers no MCP server for the built-in provider", () => {
    const setup = searchSetup("opencode")
    expect(setup.mcp).toBeUndefined()
    expect(setup.toolBlock).toContain("websearch")
    expect(setup.toolBlock).toContain("webfetch")
  })

  it("registers the Tavily remote server", () => {
    const setup = searchSetup("tavily")
    expect(setup.mcp).toEqual({
      name: "tavily",
      config: { type: "remote", url: "https://mcp.tavily.com/mcp", oauth: {}, disabled: false },
    })
    expect(setup.toolBlock).toContain("tavily_tavily_search")
  })

  it("registers the duckduckgo local server", () => {
    const setup = searchSetup("duckduckgo")
    expect(setup.mcp?.name).toBe("duckduckgo")
    expect(setup.mcp?.config).toMatchObject({
      type: "local",
      command: ["uvx", "duckduckgo-mcp-server"],
      disabled: false,
    })
    expect(setup.toolBlock).toContain("duckduckgo_search")
  })

  it("never instructs Code Mode, which the worker cannot use", () => {
    for (const provider of ["opencode", "tavily", "duckduckgo"] as const) {
      expect(searchSetup(provider).toolBlock).not.toContain("tools[")
    }
  })

  it("names only tools that the provider allowlist covers", () => {
    for (const provider of ["opencode", "tavily", "duckduckgo"] as const) {
      const block = searchSetup(provider).toolBlock
      for (const name of SEARCH_TOOL_NAMES[provider]) {
        expect(block).toContain(name)
      }
    }
  })
})

describe("applySearchServer", () => {
  const fakeEditor = (existing?: { disabled?: boolean }) => {
    const calls: string[] = []
    return {
      calls,
      editor: {
        get: () => existing,
        update: (name: string, fn: (s: { disabled?: boolean }) => void) => {
          const server = { ...existing }
          fn(server)
          calls.push(`update:${name}:${server.disabled}`)
        },
        set: (name: string) => calls.push(`set:${name}`),
      },
    }
  }

  it("does nothing without an MCP config", () => {
    const { calls, editor } = fakeEditor()
    applySearchServer(editor, searchSetup("opencode"))
    expect(calls).toEqual([])
  })

  it("enables an existing server instead of replacing it", () => {
    const { calls, editor } = fakeEditor({ disabled: true })
    applySearchServer(editor, searchSetup("tavily"))
    expect(calls).toEqual(["update:tavily:false"])
  })

  it("adds the server when it is absent", () => {
    const { calls, editor } = fakeEditor(undefined)
    applySearchServer(editor, searchSetup("tavily"))
    expect(calls).toEqual(["set:tavily"])
  })
})
