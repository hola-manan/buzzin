import type { ReactNode } from "react";
import type { Currency, InterestStatus, ListingStatus, MatchBreakdown, SkillLevel } from "../../shared/marketplace";
import { Badge, cx, type Tone } from "../components/ui";

export const CURRENCIES: Currency[] = ["USD", "EUR", "GBP", "INR"];

export function money(amount: number | null | undefined, currency: Currency, compact = true) {
  if (amount == null) return "—";
  return new Intl.NumberFormat(undefined, { style: "currency", currency, notation: compact ? "compact" : "standard", maximumFractionDigits: compact ? 1 : 0 }).format(amount);
}
export const fmtDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
export const pct = (n: number) => `${Math.round(n * 100)}%`;

export const scoreTone = (s: number): Tone => (s >= 70 ? "green" : s >= 40 ? "amber" : "red");

export function ScoreBadge({ score, label, size = "md" }: { score: number; label?: string; size?: "sm" | "md" | "lg" }) {
  const tone = scoreTone(score);
  const ring = { green: "#10b981", amber: "#f59e0b", red: "#ef4444" }[tone as "green" | "amber" | "red"];
  const px = { sm: 34, md: 44, lg: 64 }[size];
  const r = px / 2 - 3.5;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-2" title={label ? `${label}: ${score}/100` : `${score}/100`}>
      <svg width={px} height={px} className="shrink-0 -rotate-90">
        <circle cx={px / 2} cy={px / 2} r={r} fill="none" stroke="#e2e8f0" strokeWidth={4} />
        <circle cx={px / 2} cy={px / 2} r={r} fill="none" stroke={ring} strokeWidth={4} strokeLinecap="round" strokeDasharray={`${(c * score) / 100} ${c}`} />
        <text x={px / 2} y={px / 2} transform={`rotate(90 ${px / 2} ${px / 2})`} textAnchor="middle" dominantBaseline="central" fontSize={size === "lg" ? 18 : size === "md" ? 13 : 11} fontWeight={700} fill="#0f172a">
          {score}
        </text>
      </svg>
      {label && <span className="text-[11px] font-medium leading-tight text-slate-500">{label}</span>}
    </div>
  );
}

export function Meter({ label, value, hint }: { label: string; value: number; hint?: ReactNode }) {
  const tone = value >= 0.7 ? "bg-emerald-500" : value >= 0.4 ? "bg-honey-500" : "bg-red-400";
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="tabular-nums text-slate-500">{pct(value)}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className={cx("h-full rounded-full", tone)} style={{ width: pct(Math.max(0.02, value)) }} />
      </div>
      {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
    </div>
  );
}

export const INTEREST_META: Record<InterestStatus, { label: string; tone: Tone }> = {
  submitted: { label: "Submitted", tone: "blue" },
  shortlisted: { label: "Shortlisted", tone: "violet" },
  declined: { label: "Declined", tone: "red" },
  selected: { label: "Selected", tone: "green" },
  not_selected: { label: "Not selected", tone: "slate" },
  withdrawn: { label: "Withdrawn", tone: "slate" },
};
export const InterestBadge = ({ status }: { status: InterestStatus }) => <Badge tone={INTEREST_META[status].tone}>{INTEREST_META[status].label}</Badge>;

const LISTING_META: Record<ListingStatus, { label: string; tone: Tone }> = {
  open: { label: "Open", tone: "green" },
  awarded: { label: "Awarded", tone: "violet" },
  closed: { label: "Closed", tone: "slate" },
};
export const ListingBadge = ({ status }: { status: ListingStatus }) => <Badge tone={LISTING_META[status].tone}>{LISTING_META[status].label}</Badge>;

export const LEVEL_META: Record<SkillLevel, { label: string; tone: Tone }> = {
  expert: { label: "Expert", tone: "green" },
  proficient: { label: "Proficient", tone: "blue" },
  familiar: { label: "Familiar", tone: "slate" },
};

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="text-xs font-medium text-slate-700">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>}
    </label>
  );
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cx(
        "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm shadow-sm focus:border-honey-500 focus:outline-none focus:ring-2 focus:ring-honey-200",
        props.className,
      )}
    />
  );
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold text-slate-900">{children}</dd>
    </div>
  );
}

/** Skill coverage, history and capacity, plus matched/missing technologies. */
export function MatchPanel({ match, compact }: { match: MatchBreakdown; compact?: boolean }) {
  return (
    <div className="space-y-3">
      <div className={cx("grid gap-3", compact ? "grid-cols-3" : "sm:grid-cols-3")}>
        <Meter label="Tech skills" value={match.skillCoverage} hint={compact ? undefined : `Must-haves: ${pct(match.mustHaveCoverage)}`} />
        <Meter label="Relevant work" value={match.historyRelevance} hint={compact ? undefined : `${match.relevantWork.length} related project${match.relevantWork.length === 1 ? "" : "s"}`} />
        <Meter label="Capacity" value={match.capacityFit} hint={compact ? undefined : `${match.availableFte} FTE free${match.startsLate ? " · starts late" : ""}`} />
      </div>
      {!compact && (match.matched.length > 0 || match.missing.length > 0) && (
        <div className="flex flex-wrap gap-1.5">
          {match.matched.map((m) => (
            <Badge key={m.need} tone="green">
              ✓ {m.need} · {LEVEL_META[m.level].label.toLowerCase()}
            </Badge>
          ))}
          {match.missing.map((m) => (
            <Badge key={m.need} tone={m.importance === "must" ? "red" : "slate"}>
              ✕ {m.need}
              {m.importance === "must" ? " · must-have" : ""}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

export const csv = (xs: string[]) => xs.join(", ");
export const fromCsv = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
