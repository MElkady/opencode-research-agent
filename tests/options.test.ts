import { describe, expect, it } from "vitest"
import { filterModels, parseModelRef, resolveOptions } from "../src/options"

describe("resolveOptions", () => {
  it("defaults to the opencode provider with no models", () => {
    expect(resolveOptions(undefined)).toEqual({ searchProvider: "opencode", models: {}, warnings: [] })
  })

  it("keeps valid values", () => {
    expect(resolveOptions({ search_provider: "tavily", models: { judge: "a/b" } })).toEqual({
      searchProvider: "tavily",
      models: { judge: "a/b" },
      warnings: [],
    })
  })

  it("warns and falls back on an unknown provider", () => {
    const result = resolveOptions({ search_provider: "Tavily" })
    expect(result.searchProvider).toBe("opencode")
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain('"Tavily"')
  })

  it("drops non-string model values and warns", () => {
    const result = resolveOptions({ models: { judge: 42 } })
    expect(result.models).toEqual({})
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain("models.judge")
  })

  it("warns on unknown role keys", () => {
    const result = resolveOptions({ models: { plannr: "a/b" } })
    expect(result.models).toEqual({})
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain("plannr")
  })

  it("warns when models is not an object", () => {
    const result = resolveOptions({ models: "a/b" })
    expect(result.models).toEqual({})
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain("models must be an object")
  })

  it("ignores a non-object payload", () => {
    expect(resolveOptions("nope")).toEqual({ searchProvider: "opencode", models: {}, warnings: [] })
  })
})

describe("parseModelRef", () => {
  it("splits on the first slash only", () => {
    expect(parseModelRef("openrouter/anthropic/claude-sonnet")).toEqual({
      providerID: "openrouter",
      id: "anthropic/claude-sonnet",
    })
  })

  it("rejects values without a provider", () => {
    expect(parseModelRef("claude-sonnet")).toBeUndefined()
    expect(parseModelRef(undefined)).toBeUndefined()
  })

  it("rejects empty halves", () => {
    expect(parseModelRef("/sonnet")).toBeUndefined()
    expect(parseModelRef("amazon-bedrock/")).toBeUndefined()
  })
})

describe("filterModels", () => {
  const available = [
    { providerID: "opencode", id: "gpt-6-luna", tools: true },
    { providerID: "amazon-bedrock", id: "sonnet", tools: true },
    { providerID: "local", id: "no-tools", tools: false },
    { providerID: "local", id: "disabled", tools: true, enabled: false },
  ]

  it("keeps models that exist and support tools", () => {
    const result = filterModels({ judge: "amazon-bedrock/sonnet" }, available)
    expect(result.models).toEqual({ judge: "amazon-bedrock/sonnet" })
    expect(result.warnings).toEqual([])
  })

  it("drops a model that does not exist and names it", () => {
    const result = filterModels({ judge: "nope/missing" }, available)
    expect(result.models).toEqual({})
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain("nope/missing")
  })

  it("drops a model without tool support", () => {
    const result = filterModels({ worker: "local/no-tools" }, available)
    expect(result.models).toEqual({})
    expect(result.warnings[0]).toContain("local/no-tools")
  })

  it("drops a disabled model", () => {
    const result = filterModels({ judge: "local/disabled" }, available)
    expect(result.models).toEqual({})
    expect(result.warnings[0]).toContain("not enabled")
  })

  it("matches a variant model by its base ID and keeps the variant", () => {
    const result = filterModels({ worker: "opencode/gpt-6-luna#fast" }, available)
    expect(result.models).toEqual({ worker: "opencode/gpt-6-luna#fast" })
    expect(result.warnings).toEqual([])
  })

  it("drops an unparsable reference", () => {
    const result = filterModels({ planner: "just-a-name" }, available)
    expect(result.models).toEqual({})
    expect(result.warnings[0]).toContain("just-a-name")
  })

  it("leaves unset roles alone", () => {
    const result = filterModels({}, available)
    expect(result.models).toEqual({})
    expect(result.warnings).toEqual([])
  })
})
