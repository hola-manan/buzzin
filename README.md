# Buzzin

**From business process → closed gaps → technical design → architecture diagram.**

Buzzin is a multi-agent system for two kinds of users:

| Role | What they do in Buzzin |
|---|---|
| **Business** | Describes a process in plain language, answers the gap questions the agent can't close itself, and approves the process. |
| **Tech Architect** | Owns the approved technology catalog, reviews and revises the technical design, and approves the architecture diagram. |

![Sample architecture diagram generated in demo mode](docs/sample-architecture.png)

## How it works

```
                 ┌──────────────────── Orchestrator (deterministic, human gates) ────────────────────┐
 Business text → │ ① Process Analyst ──► questions ⇄ Business answers ──► [Business approves]        │
                 │        ▲ checklist (configurable)                                                  │
                 │ ② Tech Researcher × N (parallel, web search + fetch, cached per name@version)      │
                 │        ▼ tech profiles                                                             │
                 │    Solution Architect ──► Design Reviewer ──(revise once if needed)──►             │
                 │        ▲ catalog scope enforced            [Tech Architect approves / revises]     │
                 │ ③ Diagram Architect ──► deterministic graph build + ELK layout ──► [approve]       │
                 └────────────────────────────────────────────────────────────────────────────────────┘
```

| Agent | Job | Tools | Guard rails (deterministic, in `src/shared/validate.ts`) |
|---|---|---|---|
| **Process Analyst** | Structures the process (actors and steps), assesses every checklist item, closes the gaps it safely can (and marks them as assumptions), and asks the business only what only the business can decide. | — | Every enabled checklist item assessed exactly once; every gap has a question; steps reference real actors; "ready" is impossible while blocking questions remain. |
| **Tech Researcher** (one per catalog entry) | Gets **only name + version** and researches the rest on the web: version-specific capabilities, protocols, constraints, support/EOL status and sources. | `web_search`, `web_fetch` | Exact version echoed; at least one cited source. Cached in `data/profiles/<id>@<version>.json`. |
| **Solution Architect** | Designs components, integrations, data model, NFRs, decisions (with sources), deployment, risks and traceability. | `web_search`, `web_fetch` (compatibility checks) | Every technology must be an enabled catalog entry with the exact name and version; no dangling references; no orphan components; every process step traced; data stores really are stores. Anything the catalog can't cover becomes an explicit **tech gap**. |
| **Design Reviewer** | An independent principal-architect review covering coverage, version accuracy, security, data ownership, resilience and simplicity. It triggers one automatic revision. | — | The verdict must match the severity of the findings. |
| **Diagram Architect** | Decides only the *presentation*: zones and their order, short edge labels, title and notes. | — | Every actor and component is placed in exactly one zone; every integration is labelled (≤ 28 chars). |

### Why the diagram is correct by construction

The diagram agent never invents boxes or arrows. `buildGraph()` projects the **approved design** 1:1: each actor or component becomes one node and each integration becomes one edge, and technology labels are copied from the catalog version. Five correctness checks run on every diagram and are shown in the UI. If the diagram agent fails, a deterministic tiered layout is used instead.

Layout is fully deterministic: [ELK](https://eclipse.dev/elk/) layered algorithm, orthogonal edge routing, and zones pinned to tiers via partitioning. Buzzin lays the graph out both **left → right** and **top → down** and starts with whichever fits the screen better; you can toggle between them. The SVG uses plain presentation attributes, so the **SVG/PNG export is identical** to what is on screen. Hover a box to trace its connections; click one for details.

Each agent submits its result through a `submit_*` tool. Its input is validated with Zod and then with the deterministic checks above, and any errors go back to the model as an error `tool_result` so it fixes and resubmits (up to 4–5 attempts).

## Run it

Requires Node.js 22+.

```bash
npm install

# Demo mode: no API key needed. Canned agent outputs for the bundled "Supplier onboarding"
# sample, so you can click through the whole flow.
npm run dev:demo          # → http://localhost:5173

# Real agents
export ANTHROPIC_API_KEY=sk-ant-...
npm run dev               # API on :8787, web on :5173

# Production
npm run build && npm start   # serves the API and the built web app on :8787
```

Tests (validators plus the agent loop against a stubbed client): `npm test` · Typecheck: `npm run typecheck`

### Configuration

| Env var | Default | |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | Claude API key (or any credential the Anthropic SDK resolves, e.g. `ant auth login`). |
| `BUZZIN_MODEL` | `claude-opus-5-5` | Model for all agents. |
| `BUZZIN_MOCK` | unset | `1` = demo mode, no model calls. |
| `BUZZIN_DATA` | `./data` | Where config, projects, events and cached research live (JSON files). |
| `BUZZIN_RESEARCH_CONCURRENCY` | `4` | Parallel Tech Researcher agents. |
| `PORT` | `8787` | API port. |

**Gap checklist** and **technology catalog** are edited in the UI (Settings) and stored in `data/config.json`. Defaults are in `src/server/defaults.ts`. Only Tech Architects can edit the catalog.

### Model & API details

- Messages API with the official TypeScript SDK, streaming every turn, adaptive thinking, and per-agent `effort` (high for the analyst, architect and reviewer; medium for researchers and the diagram).
- Server-side `web_search_20260209` / `web_fetch_20260209` tools; `pause_turn` is resumed automatically.
- Server-side refusal fallbacks are on (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`). Remove them in `src/server/llm/runAgent.ts` if you don't want them.
- Prompt caching on the system prompt and the growing conversation.

## Project layout

```
src/
  shared/schemas.ts        Zod domain model (agent outputs, project state)
  shared/validate.ts       deterministic checks + graph projection
  server/llm/runAgent.ts   generic agent loop (tools, submit/validate/retry, streaming, demo mode)
  server/agents/*.ts       the five agents (prompts + inputs)
  server/orchestrator.ts   stage pipeline + approval gates
  server/index.ts          REST API + SSE activity stream
  web/                     React + Tailwind UI; web/diagram/ = ELK layout + SVG renderer
```

## Limitations / next steps

- There is no authentication. The Business / Tech Architect switch in the header is a UI role, not access control. Put Buzzin behind your SSO and map roles before sharing it.
- Storage is JSON files on one node. Swap `src/server/store.ts` for a database if you run more than one instance.
- A run interrupted by a server restart is marked as an error and must be re-run.
