import { afterEach, describe, expect, it, vi } from "vitest"
import plugin from "../src/index"

type Agent = Record<string, unknown> & { id: string }

function makeCtx(overrides: Record<string, unknown> = {}) {
  const agents: Record<string, Agent> = {}
  const commands: Record<string, unknown>[] = []
  const servers: Record<string, Record<string, unknown>> = {}

  const base = {
    options: {},
    model: {
      list: async () => ({ data: [{ providerID: "opencode", modelID: "cheap", capabilities: { tools: true } }] }),
    },
    websearch: { providers: async () => ({ data: [{}] }) },
    agent: {
      transform: async (cb: (editor: unknown) => void) =>
        cb({
          update(id: string, fn: (agent: Agent) => void) {
            const agent = agents[id] ?? { id }
            fn(agent)
            agents[id] = agent
          },
        }),
    },
    command: {
      list: async () => ({ data: [] }),
      transform: async (cb: (editor: unknown) => void) =>
        cb({ add: (command: Record<string, unknown>) => commands.push(command) }),
    },
    mcp: {
      transform: async (cb: (editor: unknown) => void) =>
        cb({
          get: (name: string) => servers[name],
          update: (name: string, fn: (server: Record<string, unknown>) => void) => {
            if (servers[name]) fn(servers[name])
          },
          set: (name: string, config: Record<string, unknown>) => {
            servers[name] = config
          },
        }),
    },
    session: { switchAgent: async () => {}, prompt: async () => {} },
  }

  return { ctx: { ...base, ...overrides }, agents, commands, servers }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe("plugin setup", () => {
  it("registers the four agents and the command", async () => {
    const { ctx, agents, commands } = makeCtx()
    await plugin.setup(ctx as never)

    expect(Object.keys(agents).sort()).toEqual([
      "research/judge",
      "research/orchestrator",
      "research/planner",
      "research/worker",
    ])
    expect(agents["research/orchestrator"].mode).toBe("primary")
    expect(commands.map((command) => command.name)).toEqual(["research"])
  })

  it("loads the prompts and replaces both placeholders", async () => {
    const { ctx, agents } = makeCtx()
    await plugin.setup(ctx as never)

    const orchestrator = agents["research/orchestrator"].system as string
    const worker = agents["research/worker"].system as string
    expect(orchestrator).toContain("Subagents run in the background")
    expect(orchestrator).toContain("Project files")
    expect(orchestrator).not.toContain("you cannot read files from disk")
    expect(orchestrator).not.toContain("{{SEARCH_NOTE}}")
    expect(worker).toContain("websearch")
    expect(worker).toContain("Project files")
    expect(worker).not.toContain("{{SEARCH_TOOLS}}")
  })

  it("tells the orchestrator when no built-in search provider exists", async () => {
    const { ctx, agents } = makeCtx({ websearch: { providers: async () => ({ data: [] }) } })
    await plugin.setup(ctx as never)

    expect(agents["research/orchestrator"].system).toContain("Search availability")
  })

  it("leaves models unset when none are configured", async () => {
    const { ctx, agents } = makeCtx()
    await plugin.setup(ctx as never)

    for (const agent of Object.values(agents)) expect(agent.model).toBeUndefined()
  })

  it("warns and falls back when a configured model is missing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const { ctx, agents } = makeCtx({ options: { models: { judge: "nope/missing" } } })
    await plugin.setup(ctx as never)

    expect(agents["research/judge"].model).toBeUndefined()
    expect(warn.mock.calls.flat().join("\n")).toContain("nope/missing")
  })

  it("never assigns configured models when the model list cannot be read", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const { ctx, agents } = makeCtx({
      options: { models: { judge: "opencode/cheap" } },
      model: {
        list: async () => {
          throw new Error("unavailable")
        },
      },
    })
    await plugin.setup(ctx as never)

    expect(agents["research/judge"].model).toBeUndefined()
    expect(warn.mock.calls.flat().join("\n")).toContain("could not read the available models")
  })

  it("warns about an invalid search provider instead of falling back silently", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const { ctx } = makeCtx({ options: { search_provider: "Tavily" } })
    await plugin.setup(ctx as never)

    expect(warn.mock.calls.flat().join("\n")).toContain('"Tavily"')
  })

  it("adds the selected search server", async () => {
    const { ctx, servers } = makeCtx({ options: { search_provider: "tavily" } })
    await plugin.setup(ctx as never)

    expect(servers.tavily).toMatchObject({ type: "remote", url: "https://mcp.tavily.com/mcp", disabled: false })
  })

  it("leaves an existing research command alone", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const { ctx, commands } = makeCtx({
      command: { list: async () => ({ data: [{ name: "research" }] }), transform: async () => {} },
    })
    await plugin.setup(ctx as never)

    expect(commands).toEqual([])
    expect(warn.mock.calls.flat().join("\n")).toContain("already exists")
  })
})
