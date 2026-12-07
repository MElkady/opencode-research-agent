import { readFileSync } from "node:fs"
import { Model, Plugin } from "@opencode/plugin"
import { buildAgents } from "./definitions"
import type { AvailableModel, ModelRef } from "./options"
import { filterModels, resolveOptions } from "./options"
import type { ResolvedOptions } from "./options"
import { applySearchServer, searchSetup } from "./search"

const PLUGIN_ID = "research-agent"

const warn = (message: string) => console.warn(`[${PLUGIN_ID}] ${message}`)

function readPrompt(name: string): string {
  return readFileSync(new URL(`./prompts/${name}.md`, import.meta.url), "utf8")
}

/** Converts a plain provider/model ref into the branded type OpenCode's agent schema expects. */
function toAgentModel(ref: ModelRef | undefined) {
  if (!ref) return undefined
  try {
    return Model.Ref.parse(`${ref.providerID}/${ref.id}`)
  } catch {
    return undefined
  }
}

async function availableModels(ctx: {
  model: {
    list(): Promise<{
      data: readonly {
        providerID: string
        modelID: string
        capabilities: { tools: boolean }
        enabled?: boolean
      }[]
    }>
  }
}): Promise<AvailableModel[] | undefined> {
  try {
    const result = await ctx.model.list()
    return result.data.map((model) => ({
      providerID: model.providerID,
      id: model.modelID,
      tools: model.capabilities.tools,
      enabled: model.enabled,
    }))
  } catch {
    return undefined
  }
}

/** Tells the orchestrator when the built-in provider has nothing to search with. */
async function searchNote(
  ctx: { websearch: { providers(): Promise<{ data: readonly unknown[] }> } },
  options: ResolvedOptions,
): Promise<string> {
  if (options.searchProvider !== "opencode") return ""
  try {
    const providers = await ctx.websearch.providers()
    if (providers.data.length > 0) return ""
  } catch {
    return ""
  }
  return [
    "",
    "## Search availability",
    "",
    "This OpenCode install has no built-in websearch provider configured, so the `websearch` tool may be unavailable.",
    "If you cannot gather sources, say so plainly in `What I could not verify` and tell the user to configure a search",
    "provider, or to set the plugin's `search_provider` option to `tavily` or `duckduckgo`.",
    "",
  ].join("\n")
}

export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const raw = resolveOptions(ctx.options)
    for (const warning of raw.warnings) warn(warning)

    let options = raw
    const models = await availableModels(ctx)
    if (models) {
      const filtered = filterModels(raw.models, models)
      options = { ...raw, models: filtered.models }
      for (const warning of filtered.warnings) warn(warning)
    } else if (Object.keys(raw.models).length > 0) {
      // Without the model list we cannot tell a valid model from a broken one, so inherit instead.
      warn("could not read the available models; using the session model for every role.")
      options = { ...raw, models: {} }
    }

    const search = searchSetup(options.searchProvider)
    const prompts = {
      orchestrator: readPrompt("orchestrator").replace("{{SEARCH_NOTE}}", await searchNote(ctx, options)),
      planner: readPrompt("planner"),
      worker: readPrompt("worker").replace("{{SEARCH_TOOLS}}", search.toolBlock),
      judge: readPrompt("judge"),
    }

    if (search.mcp) {
      await ctx.mcp.transform((editor) => applySearchServer(editor, search))
    }

    await ctx.agent.transform((editor) => {
      for (const spec of buildAgents(options, prompts)) {
        editor.update(spec.id, (agent) => {
          agent.description = spec.description
          agent.mode = spec.mode
          agent.system = spec.system
          agent.permissions = spec.permissions
          agent.model = toAgentModel(spec.model)
        })
      }
    })

    let commandTaken = false
    try {
      const commands = await ctx.command.list()
      commandTaken = commands.data.some((command) => command.name === "research")
    } catch {
      // If commands cannot be listed, register ours and let OpenCode resolve the order.
    }

    if (commandTaken) {
      warn('a command named "research" already exists; leaving it in place.')
    } else {
      await ctx.command.transform((editor) => {
        editor.add({
          name: "research",
          description: "Deep research with cited, grounded output",
          execute: async ({ sessionID, prompt, delivery }) => {
            await ctx.session.switchAgent({ sessionID, agent: "research/orchestrator" })
            await ctx.session.prompt({
              ...prompt,
              sessionID,
              text: `Research this thoroughly: ${prompt.text}`,
              delivery,
            })
          },
        })
      })
    }
  },
})
