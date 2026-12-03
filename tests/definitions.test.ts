import { describe, expect, it } from "vitest"
import { buildAgents } from "../src/definitions"
import { resolveOptions } from "../src/options"
import { SEARCH_TOOL_NAMES } from "../src/search"

const prompts = { orchestrator: "O", planner: "P", worker: "W", judge: "J" }

describe("buildAgents", () => {
  it("creates the four namespaced agents", () => {
    const agents = buildAgents(resolveOptions(undefined), prompts)
    expect(agents.map((a) => a.id)).toEqual([
      "research/orchestrator",
      "research/planner",
      "research/worker",
      "research/judge",
    ])
  })

  it("makes only the orchestrator primary", () => {
    const agents = buildAgents(resolveOptions(undefined), prompts)
    expect(agents.filter((a) => a.mode === "primary").map((a) => a.id)).toEqual(["research/orchestrator"])
  })

  it("leaves models undefined when unset", () => {
    const agents = buildAgents(resolveOptions(undefined), prompts)
    expect(agents.every((a) => a.model === undefined)).toBe(true)
  })

  it("applies configured models to the matching roles", () => {
    const agents = buildAgents(
      resolveOptions({ models: { judge: "amazon-bedrock/sonnet", writer: "opencode/luna" } }),
      prompts,
    )
    const byId = Object.fromEntries(agents.map((a) => [a.id, a]))
    expect(byId["research/judge"].model).toEqual({ providerID: "amazon-bedrock", id: "sonnet" })
    expect(byId["research/orchestrator"].model).toEqual({ providerID: "opencode", id: "luna" })
    expect(byId["research/planner"].model).toBeUndefined()
  })

  it("denies everything by default on every agent", () => {
    const agents = buildAgents(resolveOptions(undefined), prompts)
    for (const agent of agents) {
      expect(agent.permissions[0]).toEqual({ action: "*", resource: "*", effect: "deny" })
    }
  })

  it("lets only the orchestrator and workers read and write project files", () => {
    const agents = buildAgents(resolveOptions(undefined), prompts)
    const byId = Object.fromEntries(agents.map((a) => [a.id, a]))

    for (const id of ["research/orchestrator", "research/worker"]) {
      expect(byId[id].permissions).toContainEqual({ action: "read", resource: "*", effect: "allow" })
      expect(byId[id].permissions).toContainEqual({ action: "edit", resource: "*", effect: "allow" })
    }

    for (const id of ["research/planner", "research/judge"]) {
      expect(
        byId[id].permissions.some(
          (rule) => (rule.action === "read" || rule.action === "edit") && rule.effect === "allow",
        ),
      ).toBe(false)
    }
  })

  it("does not allow any agent to access external directories", () => {
    const agents = buildAgents(resolveOptions(undefined), prompts)
    for (const agent of agents) {
      expect(agent.permissions.some((rule) => rule.action === "external_directory" && rule.effect === "allow")).toBe(
        false,
      )
    }
  })

  it("lets only the orchestrator ask questions and launch the three children", () => {
    const agents = buildAgents(resolveOptions(undefined), prompts)
    const orchestrator = agents.find((a) => a.id === "research/orchestrator")!
    expect(orchestrator.permissions).toContainEqual({ action: "question", resource: "*", effect: "allow" })
    expect(orchestrator.permissions).toContainEqual({
      action: "subagent",
      resource: "research/planner",
      effect: "allow",
    })
    const worker = agents.find((a) => a.id === "research/worker")!
    expect(worker.permissions.some((rule) => rule.action === "subagent" && rule.effect === "allow")).toBe(false)
  })

  it("carries the supplied prompts", () => {
    const agents = buildAgents(resolveOptions(undefined), prompts)
    const byId = Object.fromEntries(agents.map((a) => [a.id, a]))
    expect(byId["research/orchestrator"].system).toBe("O")
    expect(byId["research/worker"].system).toBe("W")
  })

  it("lets workers use every supported search tool without prompting", () => {
    const agents = buildAgents(resolveOptions(undefined), prompts)
    const worker = agents.find((a) => a.id === "research/worker")!
    for (const name of new Set(Object.values(SEARCH_TOOL_NAMES).flat())) {
      expect(worker.permissions).toContainEqual({ action: name, resource: "*", effect: "allow" })
    }
  })

  it("lets the judge fetch a cited URL but not search for new sources", () => {
    const agents = buildAgents(resolveOptions(undefined), prompts)
    const judge = agents.find((a) => a.id === "research/judge")!
    expect(judge.permissions).toContainEqual({ action: "webfetch", resource: "*", effect: "allow" })
    expect(judge.permissions.some((rule) => rule.action === "websearch")).toBe(false)
  })

  it("does not give the planner any web tools", () => {
    const agents = buildAgents(resolveOptions(undefined), prompts)
    const planner = agents.find((a) => a.id === "research/planner")!
    expect(planner.permissions.some((rule) => rule.action === "webfetch" || rule.action === "websearch")).toBe(false)
  })
})
