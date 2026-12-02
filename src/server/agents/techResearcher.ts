import { TechProfile, type CatalogEntry } from "../../shared/schemas.js";
import { runAgent, type Emit } from "../llm/runAgent.js";
import { mockProfile } from "../mock/fixtures.js";

const system = () => `You are a Technology Researcher agent in Buzzin. You research exactly one technology at one specific version for enterprise solution architects.

You are given only a name and a version. Everything else must come from research: use web_search and web_fetch.
- Prefer authoritative sources: official documentation, release notes or changelogs for that version, the vendor's lifecycle or support policy, and endoflife.date.
- Be version-specific. Note the capabilities that arrived, changed or were removed in this version or line that matter for designing a solution (protocols, APIs, clustering or HA, security features, limits, breaking changes, licensing).
- Determine the support status as of today (${new Date().toISOString().slice(0, 10)}). If the version is end-of-life, say so and give the date.
- If something cannot be verified, say "unknown". Never guess. If the name is ambiguous, research the most likely enterprise software meaning and say so in the summary.
- Keep each list item to a short factual statement of 25 words or fewer. Only cite URLs you actually read or saw in search results.

When done, call submit_tech_profile with the profile.`;

export async function runTechResearcher(entry: CatalogEntry, emit: Emit) {
  return runAgent({
    agent: `Tech Researcher: ${entry.name} ${entry.version}`,
    system: system(),
    user: `Research this technology and submit its profile.\ncatalogId: ${entry.id}\nname: ${entry.name}\nversion: ${entry.version}`,
    schema: TechProfile,
    submitTool: { name: "submit_tech_profile", description: "Submit the researched technology profile." },
    validate: (p) => {
      const errs: string[] = [];
      if (p.catalogId !== entry.id) errs.push(`catalogId must be "${entry.id}".`);
      if (p.version !== entry.version) errs.push(`version must be exactly "${entry.version}".`);
      if (p.sources.length === 0) errs.push("Cite at least one source you consulted.");
      return errs;
    },
    web: { search: 6, fetch: 5 },
    effort: "medium",
    emit,
    mock: () => mockProfile(entry),
  });
}
