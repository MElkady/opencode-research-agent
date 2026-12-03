import type { ModelRef, ResolvedOptions } from "./options"
import { parseModelRef } from "./options"
import { SEARCH_TOOL_NAMES } from "./search"

export interface PermissionRule {
  action: string
  resource: string
  effect: "allow" | "deny"
}

export interface AgentSpec {
  id: string
  description: string
  mode: "primary" | "subagent"
  system: string
  model?: ModelRef
  permissions: PermissionRule[]
}

export interface PromptSet {
  orchestrator: string
  planner: string
  worker: string
  judge: string
}

const DENY = (action: string, resource = "*"): PermissionRule => ({ action, resource, effect: "deny" })
const ALLOW = (action: string, resource: string): PermissionRule => ({ action, resource, effect: "allow" })

/**
 * Deny-all baseline. Anything not explicitly allowed is refused outright instead of
 * prompting, so a research run can never stall waiting for a permission decision.
 */
const LOCKED_DOWN: PermissionRule[] = [DENY("*")]

/** Project-local file access. The deny-all baseline still blocks external directories. */
const FILE_TOOLS: PermissionRule[] = [ALLOW("read", "*"), ALLOW("edit", "*")]

/** Every tool a provider's prompt can name, so prompt and permissions cannot drift apart. */
const SEARCH_TOOLS: PermissionRule[] = [...new Set(Object.values(SEARCH_TOOL_NAMES).flat())].map((name) =>
  ALLOW(name, "*"),
)

export function buildAgents(options: ResolvedOptions, prompts: PromptSet): AgentSpec[] {
  return [
    {
      id: "research/orchestrator",
      description:
        "Deep research orchestrator that plans, gathers evidence, drafts, and has the draft audited before answering",
      mode: "primary",
      system: prompts.orchestrator,
      model: parseModelRef(options.models.writer),
      permissions: [
        ...LOCKED_DOWN,
        ...FILE_TOOLS,
        ALLOW("question", "*"),
        ALLOW("subagent", "research/planner"),
        ALLOW("subagent", "research/worker"),
        ALLOW("subagent", "research/judge"),
      ],
    },
    {
      id: "research/planner",
      description: "Turns a research question into sub-questions and evidence criteria",
      mode: "subagent",
      system: prompts.planner,
      model: parseModelRef(options.models.planner),
      permissions: [...LOCKED_DOWN],
    },
    {
      id: "research/worker",
      description: "Searches and reads sources for assigned sub-questions, returns claims with quotes and URLs",
      mode: "subagent",
      system: prompts.worker,
      model: parseModelRef(options.models.worker),
      permissions: [...LOCKED_DOWN, ...FILE_TOOLS, ...SEARCH_TOOLS],
    },
    {
      id: "research/judge",
      description: "Audits a research draft for grounding, citation accuracy, gaps, and generic filler",
      mode: "subagent",
      system: prompts.judge,
      model: parseModelRef(options.models.judge),
      permissions: [...LOCKED_DOWN, ALLOW("webfetch", "*")],
    },
  ]
}
