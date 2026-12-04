/** Demo marketplace data: three tech teams, one awarded listing and two open ones. */
import type { Interest, Listing, Team } from "../../shared/marketplace.js";
import { addDays, computeMatch, today } from "../../shared/match.js";
import { mockFit } from "../agents/fitAssessor.js";
import { listingStore, teamStore } from "../store.js";

export async function seedMarketplace() {
  if ((await teamStore.list()).length || (await listingStore.list()).length) return;
  const t0 = today();
  const ts = new Date().toISOString();
  const team = (id: string, x: Omit<Team, "id" | "createdAt" | "updatedAt">): Team => ({ ...x, id, createdAt: ts, updatedAt: ts });

  const teams: Team[] = [
    team("procplat", {
      name: "Procurement Platforms",
      lead: "Priya Raman",
      description: "Owns the source-to-pay systems: requisitions, approvals, vendor and contract management. Strong in workflow automation and SAP integration.",
      capacity: { totalFte: 8, availableFrom: t0 },
      dayRate: 650,
      currency: "USD",
      skills: [
        { name: "Spring Boot", level: "expert", years: 7 },
        { name: "Camunda", level: "expert", years: 5 },
        { name: "PostgreSQL", level: "expert", years: 8 },
        { name: "Apache Kafka", level: "proficient", years: 4 },
        { name: "React", level: "proficient", years: 4 },
        { name: "Keycloak", level: "proficient", years: 3 },
        { name: "Kubernetes", level: "proficient", years: 4 },
        { name: "SAP integration", level: "expert", years: 6 },
      ],
      history: [
        { id: "w1", title: "Invoice approval workflow", client: "Finance", year: 2025, summary: "Multi-level invoice approvals with escalations and SAP posting.", technologies: ["Camunda", "Spring Boot", "PostgreSQL", "Kafka"], outcome: "Cycle time down from 9 to 3 days; 40k invoices/month." },
        { id: "w2", title: "Contract repository", client: "Legal", year: 2024, summary: "Searchable store for signed contracts with retention rules.", technologies: ["React", "Node.js", "Ceph"], outcome: "Replaced a shared drive; audit findings closed." },
        { id: "w3", title: "Vendor portal v1", client: "Procurement", year: 2023, summary: "Self-service portal for vendors to update bank and tax details.", technologies: ["React", "Keycloak", "Kong Gateway"], outcome: "70% of vendor updates self-served." },
      ],
    }),
    team("digichan", {
      name: "Digital Channels",
      lead: "Marco Bianchi",
      description: "Customer- and partner-facing web experiences. Fast UI delivery, API gateway and edge expertise.",
      capacity: { totalFte: 6, availableFrom: addDays(t0, 21) },
      dayRate: 600,
      currency: "USD",
      skills: [
        { name: "React", level: "expert", years: 8 },
        { name: "Node.js", level: "expert", years: 7 },
        { name: "Kong Gateway", level: "proficient", years: 3 },
        { name: "Redis", level: "proficient", years: 4 },
        { name: "Keycloak", level: "familiar", years: 1 },
        { name: "OpenSearch", level: "proficient", years: 2 },
        { name: "PostgreSQL", level: "proficient", years: 5 },
      ],
      history: [
        { id: "w1", title: "Customer self-service portal", client: "Retail", year: 2025, summary: "Account, orders and returns for 2M customers.", technologies: ["React", "Node.js", "Kong Gateway", "Redis"], outcome: "Call volume down 18%." },
        { id: "w2", title: "Product search", client: "E-commerce", year: 2024, summary: "Faceted search with synonyms and merchandising rules.", technologies: ["OpenSearch", "Node.js"], outcome: "Search conversion +11%." },
      ],
    }),
    team("dataint", {
      name: "Data & Integration",
      lead: "Aisha Okafor",
      description: "Event streaming, integration adapters and the platform runtime. Runs the Kafka and Kubernetes platforms for the group.",
      capacity: { totalFte: 5, availableFrom: t0 },
      dayRate: 700,
      currency: "USD",
      skills: [
        { name: "Apache Kafka", level: "expert", years: 6 },
        { name: "Kubernetes", level: "expert", years: 6 },
        { name: "Spring Boot", level: "proficient", years: 5 },
        { name: "PostgreSQL", level: "proficient", years: 5 },
        { name: "Camunda", level: "familiar", years: 1 },
        { name: "Prometheus", level: "expert", years: 5 },
        { name: "Grafana", level: "expert", years: 5 },
      ],
      history: [
        { id: "w1", title: "Group event backbone", client: "Platform", year: 2025, summary: "Multi-tenant Kafka with schema registry and self-service topics.", technologies: ["Apache Kafka", "Kubernetes", "Prometheus"], outcome: "120 producing services, 99.95% availability." },
        { id: "w2", title: "ERP integration hub", client: "Finance", year: 2023, summary: "Adapters between SAP and 14 internal systems.", technologies: ["Spring Boot", "Apache Kafka", "PostgreSQL"], outcome: "Point-to-point interfaces cut by 60%." },
      ],
    }),
  ];
  for (const t of teams) await teamStore.create(t);

  const listing = (id: string, x: Omit<Listing, "id" | "createdAt" | "updatedAt" | "interests" | "awardedInterestId" | "status">): Listing => ({
    ...x,
    id,
    status: "open",
    awardedInterestId: null,
    interests: [],
    createdAt: ts,
    updatedAt: ts,
  });
  const interest = (l: Listing, t: Team, x: Pick<Interest, "pitch" | "approach" | "proposedFte" | "proposedCost" | "proposedStart" | "durationWeeks">, all: Listing[]): Interest => {
    const i: Interest = { ...x, teamId: t.id, id: `${l.id}-${t.id}`, status: "submitted", match: computeMatch(l, t, all), assessment: null, assessmentStatus: "done", assessmentError: null, submittedAt: ts, updatedAt: ts };
    i.assessment = mockFit(l, t, i);
    return i;
  };

  // Awarded engagement: commits 4 of Data & Integration's 5 FTE for the next ~14 weeks.
  const upgrade = listing("evtupg", {
    title: "Event platform upgrade to Kafka 4.1",
    businessUnit: "Group Technology",
    contact: "Platform Office",
    summary: "Move every cluster to KRaft mode on Kafka 4.1 and retire ZooKeeper, with no downtime for producing services.",
    requirements: ["Zero-downtime migration of all production clusters", "Retire ZooKeeper", "Runbooks and dashboards for the new topology"],
    techNeeds: [
      { name: "Apache Kafka", version: "4.1", importance: "must" },
      { name: "Kubernetes", version: "1.34", importance: "must" },
      { name: "Prometheus", version: "3.5", importance: "nice" },
    ],
    currency: "USD",
    budget: 300000,
    value: { amount: 450000, description: "Removes an end-of-life dependency and cuts platform run cost." },
    timeline: { startBy: addDays(t0, -14), durationWeeks: 16 },
    estimatedFte: 4,
  });
  const di = teams[2];
  upgrade.interests.push(
    interest(upgrade, di, { pitch: "We run these clusters today.", approach: "Rolling broker-by-broker migration per cluster, dual-running controllers, automated verification gates.", proposedFte: 4, proposedCost: 224000, proposedStart: addDays(t0, -14), durationWeeks: 16 }, []),
  );
  upgrade.status = "awarded";
  upgrade.awardedInterestId = upgrade.interests[0].id;
  upgrade.interests[0].status = "selected";
  await listingStore.create(upgrade);

  const returns = listing("returns", {
    title: "Customer returns portal",
    businessUnit: "Retail Operations",
    contact: "Hannah Lee",
    summary: "Let customers start a return online, print a label, and track the refund; store staff see incoming returns and approve refunds.",
    requirements: [
      "Customers start a return from their order history and get a carrier label",
      "Refund status visible to the customer end to end",
      "Store staff approve or reject returns with a reason",
      "Refunds above 500 USD need a second approval",
      "Returns data retained for 7 years for audit",
    ],
    techNeeds: [
      { name: "React", version: "19.2", importance: "must" },
      { name: "Node.js", version: "24 LTS", importance: "must" },
      { name: "Kong Gateway", version: "3.11", importance: "must" },
      { name: "PostgreSQL", version: "17", importance: "must" },
      { name: "Keycloak", version: "26.4", importance: "nice" },
      { name: "Apache Kafka", version: "4.1", importance: "nice" },
    ],
    currency: "USD",
    budget: 180000,
    value: { amount: 600000, description: "Cuts returns handling cost per item by about 40% and reduces 'where is my refund' calls." },
    timeline: { startBy: addDays(t0, 21), durationWeeks: 12 },
    estimatedFte: 4,
  });
  const all = [upgrade];
  returns.interests.push(
    interest(returns, teams[1], { pitch: "We built the customer self-service portal this extends; same stack, same gateway.", approach: "Extend the existing portal with a returns module: React UI, a Node.js returns service behind Kong, PostgreSQL for return cases. Carrier label API via an adapter. Two-week discovery, then 2-week increments.", proposedFte: 4, proposedCost: 144000, proposedStart: addDays(t0, 21), durationWeeks: 12 }, all),
  );
  await listingStore.create(returns);

  // Open, no interest yet: a good one to try expressing interest on.
  await listingStore.create(
    listing("supplier", {
      title: "Supplier onboarding",
      businessUnit: "Procurement",
      contact: "Head of Procurement",
      summary: "Replace the email-and-spreadsheet supplier onboarding with a workflow: request, spend-based approval, supplier self-service document upload, sanctions screening and vendor creation in SAP.",
      requirements: [
        "Requesters submit a supplier request with contact, country and estimated annual spend",
        "Spend above 50,000 EUR needs the cost-centre owner's approval",
        "Suppliers upload registration, tax and bank documents through a secure, time-limited link",
        "Sanctions and credit screening runs automatically; analysts review potential matches",
        "Approved suppliers are created in SAP with no re-keying",
        "Immutable audit trail kept for 10 years",
      ],
      techNeeds: [
        { name: "Camunda", version: "8.8", importance: "must" },
        { name: "Spring Boot", version: "3.5", importance: "must" },
        { name: "React", version: "19.2", importance: "must" },
        { name: "PostgreSQL", version: "17", importance: "must" },
        { name: "Keycloak", version: "26.4", importance: "must" },
        { name: "Apache Kafka", version: "4.1", importance: "nice" },
        { name: "SAP integration", version: null, importance: "nice" },
      ],
      currency: "USD",
      budget: 250000,
      value: { amount: 400000, description: "Onboarding time from 3 weeks to 4 days, and no more payments to unscreened suppliers." },
      timeline: { startBy: addDays(t0, 30), durationWeeks: 16 },
      estimatedFte: 5,
    }),
  );
}
