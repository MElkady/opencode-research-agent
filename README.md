# research-agent

Deep research inside [OpenCode](https://opencode.ai): a planner breaks the question down, three workers gather real sources in parallel, and a judge audits the draft before you get an answer.

The answer arrives in chat with footnotes and a `What I could not verify` section. Agents can read project files and write output to disk when asked. No invented sources.

```
/research how should I prepare for a systems architect interview at <company>
```

## Install

```sh
opencode plugin add research-agent@git+https://github.com/MElkady/opencode-research-agent.git
```

Or add it to `opencode.jsonc` yourself:

```jsonc
{
  "plugins": [{ "package": "research-agent@git+https://github.com/MElkady/opencode-research-agent.git" }],
}
```

Then restart OpenCode. `/research` appears as a command, and four agents are registered under the `research/` namespace.

A fresh install needs no configuration: it runs every role on whatever model your session already uses.

## Configure

Options are optional and passed through the plugin entry:

```jsonc
{
  "plugins": [
    {
      "package": "research-agent@git+https://github.com/MElkady/opencode-research-agent.git",
      "options": {
        "search_provider": "opencode",
        "models": {
          "planner": "anthropic/claude-haiku-5-5",
          "worker": "opencode/gpt-6-luna",
          "writer": "opencode/gpt-6-luna",
          "judge": "anthropic/claude-opus-5-5",
        },
      },
    },
  ],
}
```

### `models`

| Role      | Job                                                              | Guidance                                         |
| --------- | ---------------------------------------------------------------- | ------------------------------------------------ |
| `planner` | Turns the question into 5–8 sub-questions with evidence criteria | Cheap and fast is fine                           |
| `worker`  | Searches, reads pages, returns claims with quotes and URLs       | Runs 3× per research, so keep it cheap           |
| `writer`  | Orchestrates and writes the final answer                         | The one role that benefits from a stronger model |
| `judge`   | Audits grounding, citations, gaps, and filler                    | Second most valuable place to spend              |

Any role you leave out inherits the session model. Roles are set per provider/model. A role that is misspelled, unknown, or backed by a model without tool calling logs a warning and falls back to the session model instead of breaking the plugin.

### `search_provider`

| Value                | What workers use                             | Extra setup                                             |
| -------------------- | -------------------------------------------- | ------------------------------------------------------- |
| `opencode` (default) | OpenCode's built-in `websearch` + `webfetch` | Configure a search provider in OpenCode if you have not |
| `tavily`             | Tavily MCP (`search`, `extract`, `research`) | Authenticate once with `/mcps` → `tavily`               |
| `duckduckgo`         | DuckDuckGo MCP (`search`, `fetch_content`)   | Needs `uvx` on `PATH`                                   |

The plugin adds the MCP server for `tavily` or `duckduckgo` if it is missing. If you already have a server with that name, it is enabled and left untouched.

> The `ddg` value was renamed to `duckduckgo`; update your config if you used the old name.

If `search_provider` is `opencode` and no built-in search provider is configured, the orchestrator is told to say so rather than inventing sources.

## How it works

```
/research <question>
   │
   ├─ research/planner      plan 5–8 sub-questions + evidence criteria
   ├─ research/worker ×3    search, read pages, return claims + quotes (parallel)
   ├─ research/orchestrator draft from worker findings only
   ├─ research/judge        audit: grounding, citations, gaps, generic filler
   └─ research/orchestrator apply fixes once, then answer
```

Enforced by prompts and permissions:

- Every factual claim carries a footnote URL that a worker actually fetched.
- Anything unverifiable is listed under `What I could not verify`.
- One revision round, one audit. No loops.
- The orchestrator and workers can read and write files inside the current project; the planner and judge cannot. Shell commands, external directory access, and unrecognised tools are denied for every agent, so a run never stalls on a permission prompt.

## Requirements

- OpenCode 2.x.
- A search path: the built-in websearch provider, a Tavily account, or `uvx` for DuckDuckGo.
- Chat models with tool calling for any role you configure explicitly.

## Troubleshooting

- **`/research` is missing** — run `opencode plugin list` and confirm the plugin is `active`, then restart OpenCode.
- **Workers return nothing** — check the selected `search_provider`. With Tavily, run `/mcps` and finish the OAuth flow. With DuckDuckGo, confirm `uvx --version` works.
- **A warning says a model "was not found"** — the model is not available to your account, or the provider/model string is wrong. The role falls back to the session model.
- **Answers look thin** — the judge is the most valuable upgrade. Point it at a stronger model.

## Development

```sh
npm install
git config --local core.hooksPath .githooks
npm test
npm run typecheck
```

Run the `git config` command once per clone. Before each commit, Prettier formats and re-stages the staged TypeScript changes while preserving unstaged edits.

To load the working copy instead of the published package, point a project's config at the repository:

```jsonc
{ "plugins": [{ "package": "../opencode-research-agent" }] }
```

## License

MIT
