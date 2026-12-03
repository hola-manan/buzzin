# Buzzin

**From business process → closed gaps → technical design → architecture diagram.**

Buzzin is a multi-agent system for two kinds of users:

| Role | What they do in Buzzin |
|---|---|
| **Business** | Describes a process in plain language, answers the gap questions the agent can't close itself, and approves the process. |
| **Tech Architect** | Owns the approved technology catalog, reviews and revises the technical design, and approves the architecture diagram. On the marketplace, acts for a tech team. |

Buzzin also includes an internal **project marketplace**. Business posts a project, tech teams express interest, and business picks one (see [Marketplace](#marketplace)).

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

## Marketplace

It works like a freelance platform, but inside the organisation.

1. **Tech teams** keep a profile: capacity (total FTE and the date they're available from), tech skills (expert, proficient or familiar, with years), history of work (technologies and outcomes), and an optional day rate.
2. **Business** posts a project with its summary, requirements, technical needs (must-have or nice-to-have), budget, annual business value, start date, duration and team size. A Buzzin project with an approved design can be posted in one click. Requirements are prefilled from the process steps, NFRs and tech gaps, and technical needs from the design's technologies.
3. **Teams express interest** with a sealed proposal: pitch, approach, FTE, cost, start date and duration. The cost is prefilled from the day rate. A team sees only its own proposal.
4. **Business compares and picks.** A side-by-side table shows every interested team, with detail cards. Business can shortlist, decline or select a team. Selecting awards the project, marks the other teams *not selected*, and commits the team's FTE for the engagement window.

Matching (`src/shared/match.ts`) is deterministic, so the same inputs always give the same score:

| Part | Weight | How |
|---|---|---|
| Tech skills | 55% | Each need is matched to the team's best skill by normalised name ("Apache Kafka 4.1" ≈ "Kafka", "Postgres" ≈ "PostgreSQL"). A must-have counts double. The skill level scales the credit: expert 1, proficient 0.8, familiar 0.5. |
| Relevant work | 20% | Past projects that used any of the needed technologies (3 or more counts as full credit). |
| Capacity | 25% | FTE free at the peak of the project window, after subtracting awarded engagements, divided by the requested team size. Halved if the team is only available after the start date. |

On top of the score, the **Fit Assessor** agent (`src/server/agents/fitAssessor.ts`) reads the listing, the team profile, the proposal, the match breakdown and, when the listing is linked, the approved design. It returns a fit score, a verdict, strengths, risks and questions to ask the team. It runs in the background on every new proposal. It must not contradict the match facts, and its verdict must agree with its score.

Guard rails: one live interest per team per listing; a team can't propose more FTE than it has; an award that would overcommit the team inside the project window is refused (awards are serialised); only open listings take interest or edits; a team with live interests or awarded work can't be deleted.

## Run it

Requires Node.js 22+.

```bash
npm install

# Demo mode: no API key needed. Canned agent outputs for the bundled "Supplier onboarding"
# sample, so you can click through the whole flow. The marketplace is seeded with three tech
# teams, one open listing and one awarded listing.
npm run dev:demo          # → http://localhost:5173

# Real agents
export ANTHROPIC_API_KEY=sk-ant-...
npm run dev               # API on :8787, web on :5173

# Production
npm run build && npm start   # serves the API and the built web app on :8787
```

Tests (validators, matching, the agent loop against a stubbed client, and an end-to-end marketplace API flow): `npm test` · Typecheck: `npm run typecheck`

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
  shared/marketplace.ts    marketplace model (teams, listings, interests, fit assessments)
  shared/match.ts          deterministic team ↔ listing matching and capacity
  server/llm/runAgent.ts   generic agent loop (tools, submit/validate/retry, streaming, demo mode)
  server/agents/*.ts       the six agents (prompts + inputs), incl. the marketplace Fit Assessor
  server/market.ts         marketplace REST API (teams, listings, interests, award)
  server/orchestrator.ts   stage pipeline + approval gates
  server/index.ts          REST API + SSE activity stream
  web/                     React + Tailwind UI; web/diagram/ = ELK layout + SVG renderer
```

## Limitations / next steps

- There is no authentication. The Business / Tech Architect switch and the "acting for team" picker in the header are UI choices, not access control. Sealed proposals are enforced only in what the API returns for a team view. Put Buzzin behind your SSO and map users to roles and teams before sharing it.
- The marketplace has no notifications yet. Teams see status changes when they open a listing.
- Storage is JSON files on one node. Swap `src/server/store.ts` for a database if you run more than one instance.
- A run interrupted by a server restart is marked as an error and must be re-run.
