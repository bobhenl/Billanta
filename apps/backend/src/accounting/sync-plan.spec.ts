import { describe, expect, it } from "vitest";
import { postIssuedInvoice, reversalOf, type DraftEntry } from "./posting-rules";
import { nextDay, openDate, planSync, sourceKey, type LiveEntry } from "./sync-plan";

const inv = (id: string, base: number, date = "2026-03-14") =>
  postIssuedInvoice({ id, number: id, documentType: "invoice", date, currency: "CZK", rate: 1, vatStatus: "payer", buckets: [{ ratePercent: 21, base, vat: base * 0.21 }] });

/** A ledger in memory that applies plans the way PostingService does. */
class FakeLedger {
  entries: (LiveEntry & { draft: DraftEntry; reversesEntryId: string | null; reversedBy: string | null })[] = [];
  private seq = 0;

  live(): LiveEntry[] {
    return this.entries.filter((e) => !e.reversesEntryId && !e.reversedBy);
  }

  apply(desired: DraftEntry[], hold = new Set<string>(), lockedThrough: string | null = null) {
    const plan = planSync(desired, this.live(), hold, lockedThrough);
    for (const { entry, date } of plan.reverse) {
      const original = this.entries.find((e) => e.id === entry.id)!;
      const id = `e${++this.seq}`;
      this.entries.push({ ...entry, id, entryDate: date, draft: reversalOf(original.draft, date), reversesEntryId: entry.id, reversedBy: null });
      original.reversedBy = id;
    }
    for (const { draft, date, fingerprint } of plan.post) {
      const key = sourceKey(draft);
      if (this.live().some((e) => sourceKey(e) === key)) throw new Error(`unique violation ${key}`);
      this.entries.push({ id: `e${++this.seq}`, sourceType: draft.sourceType, sourceId: draft.sourceId, fingerprint, entryDate: date, draft, reversesEntryId: null, reversedBy: null });
    }
    return plan;
  }

  /** Sum per account over every entry ever booked. */
  balances() {
    const out: Record<string, number> = {};
    for (const e of this.entries) for (const l of e.draft.lines) out[l.account] = Math.round(((out[l.account] ?? 0) + (l.side === "D" ? l.amount : -l.amount)) * 100) / 100;
    return out;
  }
}

describe("planSync", () => {
  it("posts each source once; a second run with the same documents does nothing", () => {
    const ledger = new FakeLedger();
    const first = ledger.apply([inv("a", 1000), inv("b", 300)]);
    expect(first.post).toHaveLength(2);
    const second = ledger.apply([inv("a", 1000), inv("b", 300)]);
    expect(second).toEqual({ reverse: [], post: [] });
    expect(ledger.entries).toHaveLength(2);
    expect(ledger.balances()["311.001"]).toBe(1573);
  });

  it("books a storno and a new entry when a source changes, never an edit", () => {
    const ledger = new FakeLedger();
    ledger.apply([inv("a", 1000)]);
    const plan = ledger.apply([inv("a", 1200)]);
    expect(plan.reverse).toHaveLength(1);
    expect(plan.post).toHaveLength(1);
    expect(ledger.entries).toHaveLength(3);
    expect(ledger.live()).toHaveLength(1);
    expect(ledger.balances()["311.001"]).toBe(1452);
    expect(ledger.apply([inv("a", 1200)])).toEqual({ reverse: [], post: [] });
  });

  it("reverses an entry whose source no longer posts", () => {
    const ledger = new FakeLedger();
    ledger.apply([inv("a", 1000), inv("b", 300)]);
    const plan = ledger.apply([inv("b", 300)]);
    expect(plan.reverse.map((r) => r.entry.sourceId)).toEqual(["a"]);
    expect(plan.post).toHaveLength(0);
    expect(ledger.balances()["311.001"]).toBe(363);
  });

  it("leaves an entry alone while its source is on hold", () => {
    const ledger = new FakeLedger();
    ledger.apply([inv("a", 1000)]);
    expect(ledger.apply([], new Set(["invoice:a"]))).toEqual({ reverse: [], post: [] });
    expect(ledger.live()).toHaveLength(1);
  });

  it("books into the first open day when the date falls into a locked period", () => {
    const ledger = new FakeLedger();
    ledger.apply([inv("a", 1000, "2026-01-20")]);
    const plan = ledger.apply([inv("a", 900, "2026-01-20"), inv("c", 100, "2026-02-03")], new Set(), "2026-01-31");
    expect(plan.reverse[0]!.date).toBe("2026-02-01");
    expect(plan.post.map((p) => [p.draft.sourceId, p.date])).toEqual([
      ["a", "2026-02-01"],
      ["c", "2026-02-03"],
    ]);
  });

  it("refuses two postings for one source", () => {
    expect(() => planSync([inv("a", 1), inv("a", 2)], [], new Set(), null)).toThrow(/duplicate_posting_source/);
  });
});

describe("dates", () => {
  it("steps over month and year ends", () => {
    expect(nextDay("2026-02-28")).toBe("2026-03-01");
    expect(nextDay("2024-02-28")).toBe("2024-02-29");
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
  });

  it("keeps an open date and moves a locked one", () => {
    expect(openDate("2026-02-01", "2026-01-31")).toBe("2026-02-01");
    expect(openDate("2026-01-31", "2026-01-31")).toBe("2026-02-01");
    expect(openDate("2025-06-30", null)).toBe("2025-06-30");
  });
});
