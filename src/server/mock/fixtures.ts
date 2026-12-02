/**
 * Demo-mode fixtures (BUZZIN_MOCK=1). They model the bundled "Supplier onboarding"
 * sample against the default checklist & catalog, and pass the same validators as
 * real agent output — so the full UI can be explored without an API key.
 */
import type {
  CatalogEntry,
  DesignReview,
  DiagramSpec,
  ProcessAnalysis,
  TechnicalDesign,
  TechProfile,
} from "../../shared/schemas.js";

type Assess = ProcessAnalysis["checklist"][number];
const a = (itemId: string, status: Assess["status"], evidence: string, gap: string | null = null, resolution: string | null = null, isAssumption = false): Assess => ({
  itemId, status, evidence, gap, resolution, isAssumption,
});

const actorsV1: ProcessAnalysis["process"]["actors"] = [
  { id: "A1", name: "Requester", type: "human", responsibilities: "Business-unit employee who needs the supplier; raises and tracks the request." },
  { id: "A2", name: "Procurement officer", type: "human", responsibilities: "Validates the business need and invites the supplier." },
  { id: "A3", name: "Supplier", type: "external", responsibilities: "Provides company, tax and bank documents." },
  { id: "A4", name: "Compliance analyst", type: "human", responsibilities: "Reviews sanctions and credit screening results." },
  { id: "A5", name: "Finance AP clerk", type: "human", responsibilities: "Creates and activates the vendor master record." },
  { id: "A6", name: "SAP S/4HANA", type: "system", responsibilities: "System of record for vendor master data." },
  { id: "A7", name: "Screening provider", type: "external", responsibilities: "Third-party sanctions and credit screening service." },
  { id: "A8", name: "Onboarding platform", type: "system", responsibilities: "Orchestrates the process and sends notifications." },
];

const stepsBase: ProcessAnalysis["process"]["steps"] = [
  { id: "S1", name: "Submit supplier request", actorId: "A1", description: "Requester submits the supplier's name, contact email, country, goods/services needed and estimated annual spend.", inputs: ["Supplier name", "Contact email", "Country", "Goods/services", "Estimated annual spend"], outputs: ["Supplier request (Submitted)"], businessRules: ["All fields mandatory", "Duplicate check against existing vendors by name + country"], exceptions: ["Possible duplicate → requester is shown the existing vendor and may cancel"], sla: null, automationCandidate: true },
  { id: "S2", name: "Procurement review", actorId: "A2", description: "Procurement validates the business need and either invites the supplier or rejects with a reason.", inputs: ["Supplier request"], outputs: ["Invitation sent or request rejected"], businessRules: ["Rejection requires a reason"], exceptions: ["Rejected → requester notified with reason; request closed"], sla: "2 business days", automationCandidate: false },
  { id: "S3", name: "Supplier uploads documents", actorId: "A3", description: "Supplier uses a secure, time-limited link to upload registration certificate, tax ID and bank details.", inputs: ["Invitation link"], outputs: ["Supplier documents", "Bank details"], businessRules: ["PDF/JPG/PNG only, max 20 MB per file", "Link valid for 14 days"], exceptions: [], sla: null, automationCandidate: true },
  { id: "S4", name: "Compliance screening", actorId: "A4", description: "Sanctions and credit checks run automatically via the screening provider; the analyst reviews any potential match.", inputs: ["Supplier legal name", "Country", "Tax ID"], outputs: ["Screening decision (Pass / Fail)"], businessRules: ["Any confirmed sanctions match → Fail"], exceptions: ["Provider unavailable → retried automatically, then queued for manual check"], sla: "1 business day", automationCandidate: true },
  { id: "S5", name: "Create vendor in SAP", actorId: "A5", description: "Finance verifies bank details and the vendor master record is created in SAP.", inputs: ["Approved request", "Bank details"], outputs: ["SAP vendor number"], businessRules: ["Bank details verified by a second person (four-eyes)"], exceptions: ["SAP creation fails → retried, then raised to Finance"], sla: "1 business day", automationCandidate: true },
  { id: "S6", name: "Notify outcome", actorId: "A8", description: "Requester and supplier are notified of approval (with vendor number) or rejection.", inputs: ["Final status"], outputs: ["Email notifications"], businessRules: [], exceptions: ["Email bounce → procurement alerted"], sla: "Immediate", automationCandidate: true },
];

const questionsV1: ProcessAnalysis["questions"] = [
  { id: "Q1", itemId: "approvals", question: "Above what estimated annual spend does a new supplier need budget-owner approval before procurement review?", why: "Decides whether an extra approval step exists and who performs it.", blocking: true, suggestedAnswer: "Above €50,000 per year, approved by the requester's cost-centre owner." },
  { id: "Q2", itemId: "exceptions", question: "What should happen if the supplier does not upload documents before the 14-day link expires?", why: "Defines the timeout path and whether the request auto-closes.", blocking: true, suggestedAnswer: "Send a reminder on day 7 and day 12; on day 14 close the request and inform the requester." },
  { id: "Q3", itemId: "volumes", question: "Roughly how many new supplier requests do you expect per month, and are there seasonal peaks?", why: "Needed to size the solution.", blocking: false, suggestedAnswer: "About 200 per month, peaking at 500 in January." },
  { id: "Q4", itemId: "ownership", question: "Which role owns the supplier onboarding process end-to-end?", why: "Someone must be accountable for changes, SLAs and exceptions.", blocking: false, suggestedAnswer: "Head of Procurement." },
];

const checklistV1: ProcessAnalysis["checklist"] = [
  a("ownership", "gap", "No owner is mentioned.", "No accountable process owner.", null),
  a("trigger", "covered", "A business unit wants to work with a new supplier and fills in a request form."),
  a("end-states", "resolved", "Success (vendor active) and rejection are described.", "Cancellation and expiry were not described.", "Added end states: Cancelled by requester and Expired (supplier never responded).", true),
  a("actors", "resolved", "Requester, Procurement, Compliance, Finance and Supplier are named.", "Notifications had no responsible actor.", "Assigned notifications to the onboarding platform (A8).", true),
  a("inputs-outputs", "resolved", "Main inputs are named.", "Spend estimate is missing but needed for approvals.", "Added estimated annual spend to the request form.", true),
  a("business-rules", "resolved", "Checks must be 'fine'.", "Pass/fail criteria were implicit.", "Any confirmed sanctions match fails the request; credit results are advisory for the compliance analyst.", true),
  a("exceptions", "gap", "Rejection path exists.", "Supplier non-response and provider outages are not covered.", null),
  a("approvals", "gap", "Procurement reviews every request.", "No spend-based approval authority defined.", null),
  a("sla", "resolved", "No turnaround mentioned.", "No SLAs.", "Proposed 2 business days for procurement review and 1 business day each for screening and vendor creation.", true),
  a("volumes", "gap", "Not mentioned.", "Volumes unknown.", null),
  a("data-classification", "resolved", "Bank details and tax IDs are collected.", "Sensitivity not stated.", "Bank details and tax IDs are classified Confidential (financial); contact details are personal data under GDPR.", true),
  a("compliance", "resolved", "Sanctions checks are mentioned.", "No audit trail defined.", "Every status change, decision and document access is recorded in an immutable audit log kept 10 years.", true),
  a("access", "resolved", "Roles are implied.", "No access rules.", "Requesters see only their own requests; bank details are visible only to Finance.", true),
  a("integrations", "covered", "SAP is the vendor master system of record; an external screening provider is used."),
  a("notifications", "resolved", "Supplier is notified at the end.", "Requester notifications are missing.", "Email to the requester at each status change and to the supplier on invite, reminder and outcome.", true),
  a("reporting", "resolved", "Not mentioned.", "No KPIs.", "KPIs: end-to-end cycle time, % rejected per reason, and SLA breaches per step.", true),
  a("retention", "resolved", "Not mentioned.", "No retention rule.", "Keep supplier documents 10 years after the relationship ends; delete rejected requests after 2 years.", true),
  a("continuity", "resolved", "Not mentioned.", "No fallback.", "If the platform is down, procurement uses the existing paper form and enters it once the platform is restored.", true),
];

export function mockAnalysis(withAnswers: boolean): ProcessAnalysis {
  if (!withAnswers) {
    return {
      summary: "A request-driven process to vet and register new suppliers. The main gaps are spend-based approval authority, the supplier non-response path, expected volumes and process ownership.",
      process: { name: "Supplier onboarding", owner: null, trigger: "A business unit needs to buy from a supplier that is not yet registered.", outcome: "Supplier active in SAP and able to invoice, or request rejected with a reason.", actors: actorsV1, steps: stepsBase },
      checklist: checklistV1,
      questions: questionsV1,
      assumptions: ["Email is the notification channel.", "Screening uses one external provider covering sanctions and credit."],
      readiness: { score: 62, verdict: "needs_input", rationale: "Two blocking questions remain (approval thresholds, supplier non-response)." },
    };
  }
  const actors = [...actorsV1, { id: "A9", name: "Budget owner", type: "human" as const, responsibilities: "Cost-centre owner who approves high-spend supplier requests." }];
  const steps = [
    stepsBase[0],
    { id: "S7", name: "Budget-owner approval", actorId: "A9", description: "Requests with estimated annual spend above €50,000 need the cost-centre owner's approval.", inputs: ["Supplier request"], outputs: ["Approval or rejection"], businessRules: ["Only when estimated annual spend > €50,000", "The approver cannot be the requester"], exceptions: ["No decision in 3 business days → reminder; after 5 → escalated to the Head of Procurement"], sla: "3 business days", automationCandidate: false },
    stepsBase[1],
    { ...stepsBase[2], exceptions: ["No upload by day 7 and day 12 → reminder email", "No upload by day 14 → request Expired and requester informed"] },
    stepsBase[3],
    stepsBase[4],
    stepsBase[5],
  ];
  return {
    summary: "Supplier onboarding, ready for design: spend-based approval, supplier reminders and expiry, ~200 requests/month (peak 500), owned by the Head of Procurement.",
    process: { name: "Supplier onboarding", owner: "Head of Procurement", trigger: "A business unit needs to buy from a supplier that is not yet registered.", outcome: "Supplier active in SAP and able to invoice, or request rejected/expired with a reason.", actors, steps },
    checklist: checklistV1.map((c) =>
      c.status === "gap"
        ? { ...c, status: "covered" as const, evidence: `Confirmed by business answer (${questionsV1.find((q) => q.itemId === c.itemId)?.id}).`, gap: null }
        : c,
    ),
    questions: [],
    assumptions: ["Email is the notification channel.", "Screening uses one external provider covering sanctions and credit."],
    readiness: { score: 91, verdict: "ready", rationale: "All blocking gaps are closed; the remaining items are confirmed assumptions." },
  };
}

const CATEGORY: Record<string, string> = {
  react: "Front-end UI library", keycloak: "Identity & access management", kong: "API gateway", "spring-boot": "Java application framework",
  nodejs: "JavaScript runtime", camunda: "Workflow & decision automation", kafka: "Event streaming platform", postgresql: "Relational database",
  redis: "In-memory data store", ceph: "Distributed object storage", opensearch: "Search & analytics engine", prometheus: "Metrics monitoring",
  grafana: "Observability dashboards", kubernetes: "Container orchestration",
};

export function mockProfile(e: CatalogEntry): TechProfile {
  return {
    catalogId: e.id, name: e.name, version: e.version, category: CATEGORY[e.id] ?? "Software platform",
    summary: `${e.name} ${e.version}: demo-mode profile. With an API key configured, this is researched live from official documentation and release notes.`,
    versionStatus: { releaseDate: null, support: "unknown", eolDate: null, notes: "Demo mode — not researched." },
    capabilities: [`Core ${CATEGORY[e.id]?.toLowerCase() ?? "platform"} capabilities`],
    interfaces: [], integratesWith: [], constraints: [], securityFeatures: [], operationalNotes: [],
    sources: [{ title: `${e.name} documentation`, url: `https://www.google.com/search?q=${encodeURIComponent(`${e.name} ${e.version} documentation`)}` }],
  };
}

const tech = (catalogId: string, name: string, version: string) => ({ catalogId, name, version });

export function mockDesign(): TechnicalDesign {
  return {
    overview: "A small set of Spring Boot and Node.js services behind Kong, with Camunda 8 orchestrating the long-running onboarding workflow (approvals, reminders, timeouts). Kafka carries domain events, and adapters isolate SAP and the screening provider.",
    architectureStyle: "Workflow-orchestrated services with event-driven notifications",
    actors: [
      { id: "staff", name: "Internal staff", description: "Requester (A1), Budget owner (A9), Procurement (A2), Compliance (A4), Finance (A5): role-based views in one portal." },
      { id: "A3", name: "Supplier", description: "External supplier contact using a time-limited invitation." },
    ],
    components: [
      { id: "internal-portal", name: "Internal Portal", kind: "frontend", responsibility: "Request form, task inbox and case view for internal roles.", technology: tech("react", "React", "19.2"), processSteps: ["S1", "S7", "S2", "S4", "S5"], scaling: "Static assets served by CDN/ingress" },
      { id: "supplier-portal", name: "Supplier Portal", kind: "frontend", responsibility: "Document and bank-detail upload for invited suppliers.", technology: tech("react", "React", "19.2"), processSteps: ["S3"], scaling: "Static assets" },
      { id: "idp", name: "Identity Provider", kind: "identity", responsibility: "SSO for staff (corporate federation) and a separate realm for suppliers; issues OIDC tokens with role claims.", technology: tech("keycloak", "Keycloak", "26.4"), processSteps: ["S1", "S3"], scaling: "2+ replicas, clustered cache" },
      { id: "api-gateway", name: "API Gateway", kind: "gateway", responsibility: "Single entry point: JWT validation, rate limiting, routing.", technology: tech("kong", "Kong Gateway", "3.11"), processSteps: ["S1", "S3"], scaling: "Stateless, horizontally scaled" },
      { id: "gateway-cache", name: "Rate-limit Store", kind: "cache", responsibility: "Shared counters for gateway rate limiting.", technology: tech("redis", "Redis", "8.2"), processSteps: ["S3"], scaling: "Primary + replica" },
      { id: "onboarding-service", name: "Onboarding Service", kind: "service", responsibility: "Owns supplier requests, the status lifecycle, audit log and user tasks API.", technology: tech("spring-boot", "Spring Boot", "3.5"), processSteps: ["S1", "S7", "S2", "S4", "S5", "S6"], scaling: "3 replicas, stateless" },
      { id: "workflow", name: "Onboarding Workflow", kind: "workflow", responsibility: "BPMN process: approvals, timers (reminders/expiry), screening and SAP service tasks, escalations.", technology: tech("camunda", "Camunda", "8.8"), processSteps: ["S7", "S2", "S3", "S4", "S5"], scaling: "3-broker Zeebe cluster" },
      { id: "document-service", name: "Document Service", kind: "service", responsibility: "Virus-scanned uploads, encryption and pre-signed downloads for supplier documents.", technology: tech("nodejs", "Node.js", "24 LTS"), processSteps: ["S3"], scaling: "2+ replicas" },
      { id: "screening-adapter", name: "Screening Adapter", kind: "integration", responsibility: "Zeebe job worker calling the screening provider, with retries and idempotency.", technology: tech("spring-boot", "Spring Boot", "3.5"), processSteps: ["S4"], scaling: "2 replicas" },
      { id: "erp-adapter", name: "ERP Adapter", kind: "integration", responsibility: "Zeebe job worker that creates the vendor master record in SAP.", technology: tech("spring-boot", "Spring Boot", "3.5"), processSteps: ["S5"], scaling: "2 replicas" },
      { id: "notification-service", name: "Notification Service", kind: "service", responsibility: "Consumes status events and sends templated emails.", technology: tech("nodejs", "Node.js", "24 LTS"), processSteps: ["S6"], scaling: "2 replicas, consumer group" },
      { id: "event-bus", name: "Event Bus", kind: "messaging", responsibility: "Domain events: documents.uploaded, onboarding.status-changed.", technology: tech("kafka", "Apache Kafka", "4.1"), processSteps: ["S3", "S6"], scaling: "3 brokers (KRaft), RF=3" },
      { id: "onboarding-db", name: "Onboarding DB", kind: "database", responsibility: "Requests, decisions and the append-only audit log.", technology: tech("postgresql", "PostgreSQL", "17"), processSteps: ["S1", "S2", "S4", "S5"], scaling: "Primary + synchronous standby" },
      { id: "doc-store", name: "Document Store", kind: "storage", responsibility: "Encrypted object storage for supplier documents.", technology: tech("ceph", "Ceph", "19.2"), processSteps: ["S3"], scaling: "RGW (S3 API), 3x replication" },
      { id: "sap-erp", name: "SAP S/4HANA", kind: "external", responsibility: "Vendor master system of record.", technology: null, processSteps: ["S5"], scaling: "Managed by the SAP team" },
      { id: "screening-provider", name: "Screening Provider", kind: "external", responsibility: "Sanctions and credit screening API.", technology: null, processSteps: ["S4"], scaling: "SaaS" },
      { id: "smtp-relay", name: "Corporate SMTP Relay", kind: "external", responsibility: "Outbound email delivery.", technology: null, processSteps: ["S6"], scaling: "Managed by IT" },
    ],
    integrations: [
      { id: "I1", from: "staff", to: "internal-portal", protocol: "HTTPS", style: "sync", purpose: "Use the portal", data: "UI", security: "TLS 1.3" },
      { id: "I2", from: "A3", to: "supplier-portal", protocol: "HTTPS", style: "sync", purpose: "Upload documents", data: "UI", security: "TLS 1.3, invitation token" },
      { id: "I3", from: "internal-portal", to: "idp", protocol: "OIDC (Auth Code + PKCE)", style: "sync", purpose: "Staff login", data: "Tokens", security: "Corporate SSO federation" },
      { id: "I4", from: "supplier-portal", to: "idp", protocol: "OIDC (Auth Code + PKCE)", style: "sync", purpose: "Supplier login", data: "Tokens", security: "Separate supplier realm, MFA" },
      { id: "I5", from: "internal-portal", to: "api-gateway", protocol: "HTTPS/REST", style: "sync", purpose: "Requests & tasks API", data: "Requests, tasks", security: "Bearer JWT" },
      { id: "I6", from: "supplier-portal", to: "api-gateway", protocol: "HTTPS/REST", style: "sync", purpose: "Upload API", data: "Documents", security: "Bearer JWT" },
      { id: "I7", from: "api-gateway", to: "idp", protocol: "HTTPS (JWKS)", style: "sync", purpose: "Validate token signatures", data: "Public keys", security: "TLS" },
      { id: "I8", from: "api-gateway", to: "gateway-cache", protocol: "RESP", style: "sync", purpose: "Rate-limit counters", data: "Counters", security: "ACL + TLS" },
      { id: "I9", from: "api-gateway", to: "onboarding-service", protocol: "HTTPS/REST", style: "sync", purpose: "Route request & task calls", data: "Requests, tasks", security: "mTLS" },
      { id: "I10", from: "api-gateway", to: "document-service", protocol: "HTTPS/REST", style: "sync", purpose: "Route uploads", data: "Documents", security: "mTLS" },
      { id: "I11", from: "onboarding-service", to: "onboarding-db", protocol: "JDBC", style: "sync", purpose: "Persist requests & audit", data: "Requests, audit log", security: "TLS, least-privilege role" },
      { id: "I12", from: "onboarding-service", to: "workflow", protocol: "gRPC (Zeebe API)", style: "sync", purpose: "Start process, complete tasks", data: "Process variables (ids only)", security: "OAuth client credentials" },
      { id: "I13", from: "document-service", to: "doc-store", protocol: "S3 API", style: "sync", purpose: "Store encrypted files", data: "Documents", security: "SSE, scoped access keys" },
      { id: "I14", from: "document-service", to: "event-bus", protocol: "Kafka", style: "async", purpose: "Publish documents.uploaded", data: "Document metadata", security: "SASL/SCRAM + TLS" },
      { id: "I15", from: "event-bus", to: "onboarding-service", protocol: "Kafka", style: "async", purpose: "Consume documents.uploaded", data: "Document metadata", security: "SASL/SCRAM + TLS" },
      { id: "I16", from: "screening-adapter", to: "workflow", protocol: "gRPC (Zeebe job worker)", style: "sync", purpose: "Activate screening jobs", data: "Supplier id, name, country", security: "OAuth client credentials" },
      { id: "I17", from: "screening-adapter", to: "screening-provider", protocol: "HTTPS/REST", style: "sync", purpose: "Run sanctions & credit check", data: "Supplier identity", security: "API key in secret store, TLS" },
      { id: "I18", from: "erp-adapter", to: "workflow", protocol: "gRPC (Zeebe job worker)", style: "sync", purpose: "Activate vendor-creation jobs", data: "Request id", security: "OAuth client credentials" },
      { id: "I19", from: "erp-adapter", to: "sap-erp", protocol: "HTTPS/OData", style: "sync", purpose: "Create vendor master", data: "Vendor master, bank details", security: "Technical user, TLS" },
      { id: "I20", from: "onboarding-service", to: "event-bus", protocol: "Kafka", style: "async", purpose: "Publish status changes", data: "Status events", security: "SASL/SCRAM + TLS" },
      { id: "I21", from: "event-bus", to: "notification-service", protocol: "Kafka", style: "async", purpose: "Consume status changes", data: "Status events", security: "SASL/SCRAM + TLS" },
      { id: "I22", from: "notification-service", to: "smtp-relay", protocol: "SMTP (STARTTLS)", style: "async", purpose: "Send emails", data: "Notifications", security: "STARTTLS, authenticated relay" },
      { id: "I23", from: "erp-adapter", to: "onboarding-db", protocol: "JDBC", style: "sync", purpose: "Read bank details for SAP", data: "Bank details (read-only)", security: "Read-only role, column encryption" },
    ],
    dataModel: [
      { entity: "SupplierRequest", storeComponentId: "onboarding-db", ownerComponentId: "onboarding-service", classification: "internal", retention: "Rejected: 2 years; approved: relationship + 10 years" },
      { entity: "BankDetails", storeComponentId: "onboarding-db", ownerComponentId: "onboarding-service", classification: "confidential", retention: "Until synced to SAP + 30 days" },
      { entity: "AuditEvent", storeComponentId: "onboarding-db", ownerComponentId: "onboarding-service", classification: "internal", retention: "10 years, append-only" },
      { entity: "SupplierDocument", storeComponentId: "doc-store", ownerComponentId: "document-service", classification: "confidential", retention: "Relationship + 10 years" },
      { entity: "ContactPerson", storeComponentId: "onboarding-db", ownerComponentId: "onboarding-service", classification: "pii", retention: "Relationship + 2 years" },
    ],
    nfrs: [
      { category: "security", requirement: "Only authorised roles can see bank details.", approach: "Keycloak role claims enforced in the Onboarding Service; column-level encryption for bank details.", componentIds: ["idp", "onboarding-service", "onboarding-db"] },
      { category: "compliance", requirement: "Immutable 10-year audit trail.", approach: "Append-only audit table (no UPDATE/DELETE grants) written in the same transaction as each status change.", componentIds: ["onboarding-service", "onboarding-db"] },
      { category: "performance", requirement: "Handle 500 requests/month peak with <1s API p95.", approach: "Modest load; 3 stateless replicas give headroom. Gateway rate limiting protects back-ends.", componentIds: ["api-gateway", "onboarding-service"] },
      { category: "availability", requirement: "99.5% during business hours.", approach: "Replicated services, PostgreSQL standby, 3-broker Kafka and Zeebe clusters.", componentIds: ["onboarding-db", "event-bus", "workflow"] },
      { category: "observability", requirement: "SLA breaches per step are visible.", approach: "Prometheus scrapes service and Zeebe metrics; Grafana dashboards and alerts on SLA timers.", componentIds: ["workflow", "onboarding-service"] },
      { category: "disaster_recovery", requirement: "RPO 15 min, RTO 4 h.", approach: "PostgreSQL WAL archiving and Ceph multisite replication.", componentIds: ["onboarding-db", "doc-store"] },
    ],
    deployment: { topology: "All services on Kubernetes 1.34 (namespace per environment); Kafka, Camunda and PostgreSQL via operators.", environments: ["dev", "test", "prod"], notes: ["Prometheus 3.5 + Grafana 12.2 for metrics and dashboards", "Secrets in Kubernetes Secrets, encrypted at rest"] },
    decisions: [
      { id: "D1", title: "Camunda 8 orchestrates the process", decision: "Model onboarding as a BPMN process in Camunda 8.8.", rationale: "Long-running, with human tasks, timers (reminders and expiry) and escalations, which a workflow engine handles natively and visibly.", alternatives: ["Hand-built state machine in the Onboarding Service"], catalogIds: ["camunda"], sources: [] },
      { id: "D2", title: "Adapters as Zeebe job workers", decision: "Isolate SAP and the screening provider behind dedicated job-worker adapters.", rationale: "Retries and incidents are handled by Zeebe, and vendor APIs are kept out of the core domain.", alternatives: ["Direct calls from the Onboarding Service"], catalogIds: ["camunda", "spring-boot"], sources: [] },
      { id: "D3", title: "Kafka for notifications", decision: "Publish status events to Kafka; notifications are consumers.", rationale: "Decouples email delivery from the transaction and allows future consumers such as reporting.", alternatives: ["Synchronous email from the service"], catalogIds: ["kafka"], sources: [] },
      { id: "D4", title: "Separate Keycloak realm for suppliers", decision: "Staff federate with corporate SSO; suppliers use their own realm with MFA.", rationale: "Keeps external identities separate from the workforce directory.", alternatives: ["Magic-link only without accounts"], catalogIds: ["keycloak"], sources: [] },
      { id: "D5", title: "Documents in Ceph via S3 API", decision: "Store documents in Ceph RGW with server-side encryption and serve them through pre-signed URLs.", rationale: "Keeps large binaries out of PostgreSQL and uses the standard S3 API.", alternatives: ["PostgreSQL large objects"], catalogIds: ["ceph"], sources: [] },
    ],
    traceability: [
      { stepId: "S1", componentIds: ["internal-portal", "api-gateway", "onboarding-service", "onboarding-db"], integrationIds: ["I1", "I5", "I9", "I11"], notes: "Duplicate check runs in the Onboarding Service." },
      { stepId: "S7", componentIds: ["workflow", "internal-portal", "onboarding-service"], integrationIds: ["I12"], notes: "Conditional user task; timers drive reminders and escalation." },
      { stepId: "S2", componentIds: ["internal-portal", "onboarding-service", "workflow"], integrationIds: ["I5", "I9", "I12"], notes: "User task in the procurement inbox." },
      { stepId: "S3", componentIds: ["supplier-portal", "api-gateway", "document-service", "doc-store", "event-bus"], integrationIds: ["I2", "I6", "I10", "I13", "I14", "I15"], notes: "Timer events at day 7, 12 and 14." },
      { stepId: "S4", componentIds: ["workflow", "screening-adapter", "screening-provider", "internal-portal"], integrationIds: ["I16", "I17"], notes: "Potential matches create an analyst review task." },
      { stepId: "S5", componentIds: ["workflow", "erp-adapter", "sap-erp"], integrationIds: ["I18", "I19", "I23"], notes: "Four-eyes check on bank details as a user task before the service task." },
      { stepId: "S6", componentIds: ["onboarding-service", "event-bus", "notification-service", "smtp-relay"], integrationIds: ["I20", "I21", "I22"], notes: "" },
    ],
    risks: [
      { risk: "SAP OData API rate limits or maintenance windows delay vendor creation.", impact: "medium", mitigation: "Zeebe retries with backoff and an incident is raised to Finance after 24 h." },
      { risk: "Screening provider outage blocks approvals.", impact: "medium", mitigation: "Retries, then route to a manual screening task." },
    ],
    techGaps: [],
  };
}

export function mockReview(): DesignReview {
  return {
    verdict: "approve",
    summary: "The design covers every step and checklist resolution and uses the catalog technologies appropriately. There are only minor improvements.",
    findings: [
      { severity: "minor", area: "Security", finding: "The supplier upload path should virus-scan before files are stored.", recommendation: "Scan in the Document Service before the S3 put; quarantine on detection.", refs: ["document-service", "I13"] },
      { severity: "minor", area: "Resilience", finding: "Kafka consumers should be idempotent.", recommendation: "Use event ids as idempotency keys in the Onboarding and Notification services.", refs: ["I15", "I21"] },
    ],
  };
}

export function mockDiagramSpec(): DiagramSpec {
  return {
    title: "Supplier Onboarding — Solution Architecture",
    zones: [
      { id: "users", label: "Users", order: 0, memberIds: ["staff", "A3"] },
      { id: "channels", label: "Web Channels", order: 1, memberIds: ["internal-portal", "supplier-portal"] },
      { id: "edge", label: "Edge & Identity", order: 2, memberIds: ["api-gateway", "idp", "gateway-cache"] },
      { id: "services", label: "Onboarding Services", order: 3, memberIds: ["onboarding-service", "document-service", "workflow", "screening-adapter", "erp-adapter", "notification-service"] },
      { id: "data", label: "Data & Messaging", order: 4, memberIds: ["onboarding-db", "doc-store", "event-bus"] },
      { id: "external", label: "External Systems", order: 5, memberIds: ["sap-erp", "screening-provider", "smtp-relay"] },
    ],
    edgeLabels: [
      { integrationId: "I1", label: "HTTPS" },
      { integrationId: "I2", label: "HTTPS · upload" },
      { integrationId: "I3", label: "OIDC · staff SSO" },
      { integrationId: "I4", label: "OIDC · supplier login" },
      { integrationId: "I5", label: "REST · requests & tasks" },
      { integrationId: "I6", label: "REST · uploads" },
      { integrationId: "I7", label: "JWKS" },
      { integrationId: "I8", label: "RESP · rate limits" },
      { integrationId: "I9", label: "REST · mTLS" },
      { integrationId: "I10", label: "REST · mTLS" },
      { integrationId: "I11", label: "JDBC" },
      { integrationId: "I12", label: "gRPC · start/complete" },
      { integrationId: "I13", label: "S3 API" },
      { integrationId: "I14", label: "Kafka · docs.uploaded" },
      { integrationId: "I15", label: "Kafka · docs.uploaded" },
      { integrationId: "I16", label: "gRPC · job worker" },
      { integrationId: "I17", label: "REST · screening" },
      { integrationId: "I18", label: "gRPC · job worker" },
      { integrationId: "I19", label: "OData · create vendor" },
      { integrationId: "I20", label: "Kafka · status-changed" },
      { integrationId: "I21", label: "Kafka · status-changed" },
      { integrationId: "I22", label: "SMTP" },
      { integrationId: "I23", label: "JDBC · read-only" },
    ],
    notes: ["Service-to-service traffic uses mTLS.", "Runs on Kubernetes 1.34; monitored with Prometheus 3.5 + Grafana 12.2."],
  };
}
