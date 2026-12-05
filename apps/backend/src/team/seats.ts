import { ACCOUNTANT_SEATS, addonOnPlan, PLAN_SEATS, planFor, planRank, type PaidPlan, type PlanKey } from "../billing/plans";

export interface SeatRefusal {
  /** Which allowance ran out: team members, or the separate accountant one. */
  pool: "members" | "accountants";
  limit: number;
  /** The cheapest plan with room, null when no plan has more. */
  plan: PaidPlan | null;
  /** The add-on that would make room on the current plan, when it sells one. */
  addon: "extra_user" | null;
}

/**
 * Whether one more person with `role` fits. `taken` are the roles of current
 * members and of invitations still waiting, without the person being added
 * or changed, so re-inviting an address or editing a member doesn't count
 * them twice. `extra` are bought extra_user seats that count on this plan.
 */
export function seatRefusal(plan: PlanKey, taken: string[], role: string, extra = 0): SeatRefusal | null {
  if (role === "accountant") {
    const used = taken.filter((r) => r === "accountant").length;
    return used < ACCOUNTANT_SEATS ? null : { pool: "accountants", limit: ACCOUNTANT_SEATS, plan: null, addon: null };
  }
  const used = taken.filter((r) => r !== "accountant").length;
  const limit = PLAN_SEATS[plan] + extra;
  if (used < limit) return null;
  const upgrade = planFor(PLAN_SEATS, used + 1);
  return {
    pool: "members",
    limit,
    plan: upgrade && planRank(upgrade) > planRank(plan) ? upgrade : null,
    addon: addonOnPlan("extra_user", plan) ? "extra_user" : null,
  };
}
