# Buzzin Marketplace

**An internal project marketplace. Business teams post projects, tech teams express interest, and business picks the team.**

It works like a freelance platform, but inside the organisation. This is the standalone marketplace build of Buzzin, without the process-analysis and architecture-design stages.

| Role | What they do |
|---|---|
| **Business** | Posts projects with requirements, technical needs, budget and business value. Compares the interested teams side by side, then shortlists, declines or selects one. |
| **Tech team** | Keeps a team profile (capacity, skills, history of work), browses projects ranked by fit, and expresses interest with a proposal. |

## How it works

1. **Tech teams** keep a profile: capacity (total FTE and the date they're available from), tech skills (expert, proficient or familiar, with years), history of work (technologies and outcomes), and an optional day rate.
2. **Business** posts a project with its summary, requirements, technical needs (must-have or nice-to-have), budget, annual business value, start date, duration and team size. While typing technical needs, the editor suggests the skills teams actually offer.
3. **Teams express interest** with a sealed proposal: pitch, approach, FTE, cost, start date and duration. The cost is prefilled from the day rate. A team sees only its own proposal.
4. **Business compares and picks.** A side-by-side table shows every interested team, with detail cards. Business can shortlist, decline or select a team. Selecting awards the project, marks the other teams *not selected*, and commits the team's FTE for the engagement window.

### Matching

The match score (`src/shared/match.ts`) is deterministic, so the same inputs always give the same score:

| Part | Weight | How |
|---|---|---|
| Tech skills | 55% | Each need is matched to the team's best skill by normalised name ("Apache Kafka 4.1" ≈ "Kafka", "Postgres" ≈ "PostgreSQL"). A must-have counts double. The skill level scales the credit: expert 1, proficient 0.8, familiar 0.5. |
| Relevant work | 20% | Past projects that used any of the needed technologies (3 or more counts as full credit). |
| Capacity | 25% | FTE free at the peak of the project window, after subtracting awarded engagements, divided by the requested team size. Halved if the team is only available after the start date. |

### Fit Assessor (AI)

On top of the score, the **Fit Assessor** agent (`src/server/agents/fitAssessor.ts`) reads the listing, the team profile, the proposal and the match breakdown. It returns a fit score, a verdict (strong, possible or weak), strengths, risks and questions the business should ask the team. It runs in the background on every new proposal, and business can re-run it.

It submits its result through a tool whose input is validated with Zod and then with deterministic checks: the verdict must agree with the score, and the number of strengths, risks and questions is bounded. Any errors go back to the model so it can fix them and resubmit. It is told not to contradict the match facts.

### Guard rails

- One live interest per team per listing.
- A team can't propose more FTE than it has.
- An award that would overcommit the team inside the project window is refused, with the FTE actually free in the message. Awards are serialised.
- Only open listings take interest or edits. Listings can be closed and reopened.
- A team with live interests or awarded work can't be deleted.

## Run it

Requires Node.js 22+.

```bash
npm install

# Demo mode: no API key needed. The Fit Assessor's output is derived from the match,
# and the store is seeded with three tech teams, two open listings and one awarded listing.
npm run dev:demo          # → http://localhost:5173

# Real Fit Assessor
export ANTHROPIC_API_KEY=sk-ant-...
npm run dev               # API on :8787, web on :5173

# Production
npm run build && npm start   # serves the API and the built web app on :8787
```

Tests (matching, capacity windows, the agent loop against a stubbed client, and an end-to-end API flow from posting to award): `npm test` · Typecheck: `npm run typecheck`

### Configuration

| Env var | Default | |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | Claude API key (or any credential the Anthropic SDK resolves). |
| `BUZZIN_MODEL` | `claude-opus-5-5` | Model for the Fit Assessor. |
| `BUZZIN_MOCK` | unset | `1` = demo mode, no model calls, seeded data. |
| `BUZZIN_SEED` | unset | `1` = seed the demo teams and listings into an empty store, with real model calls. |
| `BUZZIN_DATA` | `./data` | Where teams and listings live (JSON files). |
| `PORT` | `8787` | API port. |

## API

| Method | Path | |
|---|---|---|
| GET / POST | `/api/teams` | List teams (with FTE committed today) / create a team |
| GET / PUT / DELETE | `/api/teams/:id` | Team detail with engagements and interests / update / delete |
| GET / POST | `/api/listings[?teamId=]` | List listings (with that team's match) / post a listing |
| GET / PUT / DELETE | `/api/listings/:id[?teamId=]` | Detail (a team view shows only its own proposal) / edit while open / delete |
| POST | `/api/listings/:id/close`, `/reopen` | Close or reopen a listing |
| POST | `/api/listings/:id/interests` | Express interest |
| PATCH | `/api/listings/:id/interests/:iid` | Business triage: `submitted`, `shortlisted` or `declined` |
| POST | `/api/listings/:id/interests/:iid/withdraw` | Team withdraws |
| POST | `/api/listings/:id/interests/:iid/select` | Award to this team |
| POST | `/api/listings/:id/interests/:iid/assess` | Re-run the Fit Assessor |

## Project layout

```
src/
  shared/marketplace.ts    Zod model: teams, listings, interests, fit assessments
  shared/match.ts          deterministic team ↔ listing matching and capacity
  server/market.ts         REST API
  server/agents/fitAssessor.ts   the Fit Assessor agent
  server/llm/runAgent.ts   generic agent loop (submit/validate/retry, streaming, demo mode)
  server/store.ts          JSON-file store
  server/mock/marketSeed.ts      demo data
  web/                     React + Tailwind UI
```

## Limitations / next steps

- There is no authentication. The Business / Tech team switch and the "acting for team" picker in the header are UI choices, not access control. Sealed proposals are enforced only in what the API returns for a team view. Put the app behind your SSO and map users to roles and teams before sharing it.
- There are no notifications yet. Teams see status changes when they open a listing.
- Storage is JSON files on one node. Swap `src/server/store.ts` for a database if you run more than one instance.
