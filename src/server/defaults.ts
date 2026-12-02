import type { Config } from "../shared/schemas.js";

/** Starter checklist — fully editable in Settings → Gap checklist. */
export const DEFAULT_CONFIG: Config = {
  checklist: [
    { id: "ownership", category: "Governance", title: "Process owner & accountability", criteria: "A named role owns the process end-to-end and is accountable for its outcomes and changes.", severity: "major", enabled: true },
    { id: "trigger", category: "Scope", title: "Clear trigger", criteria: "What starts the process, who can start it, and the minimum information required to start are explicit.", severity: "blocking", enabled: true },
    { id: "end-states", category: "Scope", title: "Defined end states", criteria: "Every successful and unsuccessful end state is defined, including what happens to in-flight work and data.", severity: "blocking", enabled: true },
    { id: "actors", category: "People", title: "Actors & roles", criteria: "Every step has exactly one responsible role (human or system); hand-offs between roles are explicit.", severity: "blocking", enabled: true },
    { id: "inputs-outputs", category: "Flow", title: "Inputs & outputs per step", criteria: "Each step lists the information it needs and the artefact or decision it produces.", severity: "major", enabled: true },
    { id: "business-rules", category: "Flow", title: "Explicit decision rules", criteria: "Every decision point has objective, testable rules (thresholds, criteria) rather than judgement alone.", severity: "blocking", enabled: true },
    { id: "exceptions", category: "Flow", title: "Exceptions & rework", criteria: "Failure, timeout, rejection and rework paths are defined for each step, including retries and escalation.", severity: "blocking", enabled: true },
    { id: "approvals", category: "Controls", title: "Approvals & segregation of duties", criteria: "Approval authority (who, at what thresholds) is defined and nobody approves their own request.", severity: "major", enabled: true },
    { id: "sla", category: "Performance", title: "SLAs & turnaround", criteria: "Target turnaround per step and end-to-end, plus what happens when an SLA is breached.", severity: "major", enabled: true },
    { id: "volumes", category: "Performance", title: "Volumes & peaks", criteria: "Expected volumes, growth and peak periods are known well enough to size the solution.", severity: "major", enabled: true },
    { id: "data-classification", category: "Data", title: "Data sensitivity", criteria: "Personal, financial or confidential data handled by the process is identified and classified.", severity: "blocking", enabled: true },
    { id: "compliance", category: "Controls", title: "Regulatory & audit trail", criteria: "Applicable regulations are identified and the audit evidence the process must retain is defined.", severity: "major", enabled: true },
    { id: "access", category: "Controls", title: "Access control", criteria: "Who can view, create, change or approve records at each step is defined.", severity: "major", enabled: true },
    { id: "integrations", category: "Systems", title: "Systems of record & external parties", criteria: "Every system or external party the process reads from or writes to is named, along with which one is the source of truth.", severity: "major", enabled: true },
    { id: "notifications", category: "Experience", title: "Notifications", criteria: "Who is told what, when and through which channel at each status change.", severity: "minor", enabled: true },
    { id: "reporting", category: "Performance", title: "KPIs & reporting", criteria: "The measures used to run and improve the process are defined.", severity: "minor", enabled: true },
    { id: "retention", category: "Data", title: "Retention & deletion", criteria: "How long records and documents are kept and how they are deleted.", severity: "minor", enabled: true },
    { id: "continuity", category: "Resilience", title: "Business continuity", criteria: "What the business does if the supporting systems are unavailable (manual fallback).", severity: "minor", enabled: true },
  ],
  /** Org-approved technologies — name + version only; agents research the rest. */
  catalog: [
    { id: "react", name: "React", version: "19.2", enabled: true },
    { id: "keycloak", name: "Keycloak", version: "26.4", enabled: true },
    { id: "kong", name: "Kong Gateway", version: "3.11", enabled: true },
    { id: "spring-boot", name: "Spring Boot", version: "3.5", enabled: true },
    { id: "nodejs", name: "Node.js", version: "24 LTS", enabled: true },
    { id: "camunda", name: "Camunda", version: "8.8", enabled: true },
    { id: "kafka", name: "Apache Kafka", version: "4.1", enabled: true },
    { id: "postgresql", name: "PostgreSQL", version: "17", enabled: true },
    { id: "redis", name: "Redis", version: "8.2", enabled: true },
    { id: "ceph", name: "Ceph", version: "19.2", enabled: true },
    { id: "opensearch", name: "OpenSearch", version: "3.2", enabled: true },
    { id: "prometheus", name: "Prometheus", version: "3.5", enabled: true },
    { id: "grafana", name: "Grafana", version: "12.2", enabled: true },
    { id: "kubernetes", name: "Kubernetes", version: "1.34", enabled: true },
  ],
};

export const SAMPLE_PROCESS = {
  name: "Supplier onboarding",
  text: `Supplier onboarding

When a business unit wants to work with a new supplier, the requester fills in a request form with the supplier's name, contact email, country and the goods or services needed.

Procurement reviews the request. If they agree, they send the supplier a link to upload company documents: registration certificate, tax ID and bank details.

Compliance runs sanctions and credit checks on the supplier. If everything is fine, Finance creates the vendor in SAP and the supplier is notified that they can start invoicing.

If the checks fail, the request is rejected and the requester is informed.`,
};
