export type SearchProvider = "opencode" | "tavily" | "duckduckgo"

export interface ModelRef {
  providerID: string
  id: string
}

export type ModelRole = "planner" | "worker" | "judge" | "writer"

export interface ResolvedOptions {
  searchProvider: SearchProvider
  models: Partial<Record<ModelRole, string>>
  warnings: string[]
}

const SEARCH_PROVIDERS: readonly SearchProvider[] = ["opencode", "tavily", "duckduckgo"]
const MODEL_ROLES: readonly ModelRole[] = ["planner", "worker", "judge", "writer"]

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

export function resolveOptions(raw: unknown): ResolvedOptions {
  const input = isRecord(raw) ? raw : {}
  const warnings: string[] = []

  let searchProvider: SearchProvider = "opencode"
  if (input.search_provider !== undefined) {
    if (SEARCH_PROVIDERS.includes(input.search_provider as SearchProvider)) {
      searchProvider = input.search_provider as SearchProvider
    } else {
      warnings.push(
        `search_provider ${JSON.stringify(input.search_provider)} is not one of ${SEARCH_PROVIDERS.join(", ")}; using "opencode".`,
      )
    }
  }

  const models: ResolvedOptions["models"] = {}
  if (input.models !== undefined) {
    if (!isRecord(input.models)) {
      warnings.push('models must be an object of role: "provider/model" pairs; using the session model instead.')
    } else {
      for (const key of Object.keys(input.models)) {
        if (!MODEL_ROLES.includes(key as ModelRole)) {
          warnings.push(`models.${key} is not a known role (${MODEL_ROLES.join(", ")}); ignored.`)
        }
      }
      for (const role of MODEL_ROLES) {
        const value = input.models[role]
        if (typeof value === "string" && value.trim() !== "") {
          models[role] = value.trim()
        } else if (value !== undefined) {
          warnings.push(`models.${role} must be a "provider/model" string; using the session model instead.`)
        }
      }
    }
  }

  return { searchProvider, models, warnings }
}

export function parseModelRef(value: string | undefined): ModelRef | undefined {
  if (!value) return undefined
  const separator = value.indexOf("/")
  if (separator <= 0 || separator === value.length - 1) return undefined
  return {
    providerID: value.slice(0, separator),
    id: value.slice(separator + 1),
  }
}

export interface AvailableModel {
  providerID: string
  id: string
  tools: boolean
  enabled?: boolean
}

export interface FilteredModels {
  models: ResolvedOptions["models"]
  warnings: string[]
}

/** Keeps only configured models that exist, are enabled, and can call tools; reports the rest. */
export function filterModels(models: ResolvedOptions["models"], available: readonly AvailableModel[]): FilteredModels {
  const kept: ResolvedOptions["models"] = {}
  const warnings: string[] = []

  for (const role of MODEL_ROLES) {
    const value = models[role]
    if (!value) continue

    const ref = parseModelRef(value)
    if (!ref) {
      warnings.push(
        `models.${role} "${value}" is not a valid provider/model reference; using the session model instead.`,
      )
      continue
    }

    // A variant suffix ("#fast") is not part of the listed model ID.
    const id = ref.id.split("#")[0]
    const match = available.find((model) => model.providerID === ref.providerID && model.id === id)
    if (!match) {
      warnings.push(`models.${role} "${value}" was not found; using the session model instead.`)
      continue
    }
    if (match.enabled === false) {
      warnings.push(`models.${role} "${value}" is not enabled; using the session model instead.`)
      continue
    }
    if (!match.tools) {
      warnings.push(`models.${role} "${value}" does not support tool calling; using the session model instead.`)
      continue
    }

    kept[role] = value
  }

  return { models: kept, warnings }
}
