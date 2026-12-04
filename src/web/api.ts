import type { Interest, InterestInput, Listing, ListingInput, MatchBreakdown, Team, TeamInput } from "../shared/marketplace";

/** UI role, not access control: who you are acting as. */
export type Role = "business" | "team";

export type Capacity = { committedFte: number; availableFte: number };
export type TeamSummary = Team & Capacity & { activeInterests: number; engagements: number };
export type TeamDetail = Capacity & {
  team: Team;
  engagements: { listingId: string; title: string; fte: number; start: string; end: string }[];
  interests: { listingId: string; listingTitle: string; listingStatus: Listing["status"]; interestId: string; status: Interest["status"]; score: number; submittedAt: string }[];
};
export type ListingSummary = Omit<Listing, "interests"> & {
  interestCount: number;
  myInterest: { id: string; status: Interest["status"] } | null;
  match: MatchBreakdown | null;
  awardedTeam: { id: string; name: string } | null;
};
export type ListingDetail = {
  listing: Listing;
  interestCount: number;
  teams: Record<string, Team & Capacity>;
  match: MatchBreakdown | null;
};
export type ListingDraft = Omit<ListingInput, "budget"> & { budget: number | null };

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error ?? res.statusText);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  meta: () => req<{ mock: boolean; model: string }>("GET", "/api/meta"),
  teams: () => req<TeamSummary[]>("GET", "/api/teams"),
  team: (id: string) => req<TeamDetail>("GET", `/api/teams/${id}`),
  createTeam: (t: TeamInput) => req<Team>("POST", "/api/teams", t),
  saveTeam: (id: string, t: TeamInput) => req<Team>("PUT", `/api/teams/${id}`, t),
  deleteTeam: (id: string) => req<void>("DELETE", `/api/teams/${id}`),
  listings: (teamId?: string | null) => req<ListingSummary[]>("GET", `/api/listings${teamId ? `?teamId=${encodeURIComponent(teamId)}` : ""}`),
  listing: (id: string, teamId?: string | null) => req<ListingDetail>("GET", `/api/listings/${id}${teamId ? `?teamId=${encodeURIComponent(teamId)}` : ""}`),
  createListing: (l: ListingInput) => req<Listing>("POST", "/api/listings", l),
  saveListing: (id: string, l: ListingInput) => req<Listing>("PUT", `/api/listings/${id}`, l),
  closeListing: (id: string) => req<Listing>("POST", `/api/listings/${id}/close`),
  reopenListing: (id: string) => req<Listing>("POST", `/api/listings/${id}/reopen`),
  deleteListing: (id: string) => req<void>("DELETE", `/api/listings/${id}`),
  expressInterest: (listingId: string, i: InterestInput) => req<Interest>("POST", `/api/listings/${listingId}/interests`, i),
  setInterestStatus: (listingId: string, iid: string, status: "submitted" | "shortlisted" | "declined") => req<Listing>("PATCH", `/api/listings/${listingId}/interests/${iid}`, { status }),
  withdrawInterest: (listingId: string, iid: string) => req<Listing>("POST", `/api/listings/${listingId}/interests/${iid}/withdraw`),
  selectInterest: (listingId: string, iid: string) => req<Listing>("POST", `/api/listings/${listingId}/interests/${iid}/select`),
  reassess: (listingId: string, iid: string) => req<{ ok: true }>("POST", `/api/listings/${listingId}/interests/${iid}/assess`),
};
