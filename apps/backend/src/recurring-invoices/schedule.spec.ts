import { describe, expect, it } from "vitest";
import { advanceNextRunDate, autoIssueSkip, firstRunOnOrAfter, isScheduleEnded, isTemplateDue, scheduleStatus } from "./schedule";

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const ymd = (date: Date) => date.toISOString().slice(0, 10);

describe("advanceNextRunDate", () => {
  it("advances weekly by 7 x intervalCount days", () => {
    expect(advanceNextRunDate(new Date("2026-01-01T00:00:00.000Z"), "weekly", 1)).toEqual(
      new Date("2026-01-08T00:00:00.000Z"),
    );
    expect(advanceNextRunDate(new Date("2026-01-01T00:00:00.000Z"), "weekly", 3)).toEqual(
      new Date("2026-01-22T00:00:00.000Z"),
    );
  });

  it("advances monthly by intervalCount months", () => {
    expect(advanceNextRunDate(new Date("2026-01-15T00:00:00.000Z"), "monthly", 1)).toEqual(
      new Date("2026-02-15T00:00:00.000Z"),
    );
    expect(advanceNextRunDate(new Date("2026-01-15T00:00:00.000Z"), "monthly", 2)).toEqual(
      new Date("2026-03-15T00:00:00.000Z"),
    );
  });

  it("wraps monthly across a year boundary", () => {
    expect(advanceNextRunDate(new Date("2026-11-30T00:00:00.000Z"), "monthly", 2)).toEqual(
      new Date("2027-01-30T00:00:00.000Z"),
    );
  });

  it("advances quarterly as 3 x intervalCount months", () => {
    expect(advanceNextRunDate(new Date("2026-01-15T00:00:00.000Z"), "quarterly", 1)).toEqual(
      new Date("2026-04-15T00:00:00.000Z"),
    );
    expect(advanceNextRunDate(new Date("2026-01-15T00:00:00.000Z"), "quarterly", 2)).toEqual(
      new Date("2026-07-15T00:00:00.000Z"),
    );
  });

  it("advances yearly by intervalCount years", () => {
    expect(advanceNextRunDate(new Date("2026-01-15T00:00:00.000Z"), "yearly", 1)).toEqual(
      new Date("2027-01-15T00:00:00.000Z"),
    );
    expect(advanceNextRunDate(new Date("2026-01-15T00:00:00.000Z"), "yearly", 3)).toEqual(
      new Date("2029-01-15T00:00:00.000Z"),
    );
  });

  it("clamps Feb 29 + 1 year to Feb 28 in a non-leap year", () => {
    expect(ymd(advanceNextRunDate(d("2028-02-29"), "yearly", 1))).toBe("2029-02-28");
  });

  it("runs a schedule started on the 31st on the last day of shorter months, then on the 31st again", () => {
    const dates: string[] = [];
    let next = d("2026-01-31");
    for (let i = 0; i < 4; i++) {
      next = advanceNextRunDate(next, "monthly", 1, 31);
      dates.push(ymd(next));
    }
    expect(dates).toEqual(["2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31"]);
  });

  it("clamps to Feb 29 in a leap year and keeps the anchor for quarters", () => {
    expect(ymd(advanceNextRunDate(d("2028-01-31"), "monthly", 1, 31))).toBe("2028-02-29");
    expect(ymd(advanceNextRunDate(d("2026-11-30"), "quarterly", 1, 31))).toBe("2027-02-28");
    expect(ymd(advanceNextRunDate(d("2027-02-28"), "quarterly", 1, 31))).toBe("2027-05-31");
  });

  it("uses the day of the given date when there is no anchor", () => {
    expect(ymd(advanceNextRunDate(d("2026-01-31"), "monthly", 1))).toBe("2026-02-28");
  });

  it("does not mutate the input date", () => {
    const input = new Date("2026-01-01T00:00:00.000Z");
    const copy = new Date(input.getTime());
    advanceNextRunDate(input, "monthly", 1);
    expect(input).toEqual(copy);
  });

  it("throws on an unrecognized frequency instead of silently no-op-ing", () => {
    expect(() =>
      advanceNextRunDate(new Date("2026-01-01T00:00:00.000Z"), "biweekly" as never, 1),
    ).toThrow(/unknown recurring frequency/i);
  });
});

describe("isTemplateDue", () => {
  const asOf = new Date("2026-09-09T00:00:00.000Z");

  it("is due when nextRunDate is exactly asOf", () => {
    expect(isTemplateDue({ isActive: true, nextRunDate: asOf }, asOf)).toBe(true);
  });

  it("is due when nextRunDate is in the past", () => {
    expect(
      isTemplateDue({ isActive: true, nextRunDate: new Date("2026-09-01T00:00:00.000Z") }, asOf),
    ).toBe(true);
  });

  it("is not due when nextRunDate is in the future", () => {
    expect(
      isTemplateDue({ isActive: true, nextRunDate: new Date("2026-09-10T00:00:00.000Z") }, asOf),
    ).toBe(false);
  });

  it("is never due when isActive is false, even if nextRunDate is overdue", () => {
    expect(
      isTemplateDue({ isActive: false, nextRunDate: new Date("2020-01-01T00:00:00.000Z") }, asOf),
    ).toBe(false);
  });

  it("compares by UTC calendar day only, ignoring time-of-day", () => {
    // asOf carries a non-midnight time; nextRunDate is midnight the same day.
    const laterSameDay = new Date("2026-09-09T23:59:59.000Z");
    expect(isTemplateDue({ isActive: true, nextRunDate: asOf }, laterSameDay)).toBe(true);
    const earlierSameDay = new Date("2026-09-09T00:00:01.000Z");
    expect(isTemplateDue({ isActive: true, nextRunDate: asOf }, earlierSameDay)).toBe(true);
  });

  it("only picks up the subset of templates that are both active and due", () => {
    const templates = [
      { id: "a", isActive: true, nextRunDate: new Date("2026-09-01T00:00:00.000Z") }, // due
      { id: "b", isActive: true, nextRunDate: new Date("2026-12-01T00:00:00.000Z") }, // not due yet
      { id: "c", isActive: false, nextRunDate: new Date("2020-01-01T00:00:00.000Z") }, // inactive
      { id: "d", isActive: true, nextRunDate: asOf }, // due today
    ];

    const due = templates.filter((t) => isTemplateDue(t, asOf)).map((t) => t.id);

    expect(due).toEqual(["a", "d"]);
  });
});

describe("schedule end", () => {
  it("ends when the run count is used up", () => {
    expect(isScheduleEnded({ isActive: true, nextRunDate: d("2026-05-01"), maxRuns: 3, runsCount: 3 })).toBe(true);
    expect(isScheduleEnded({ isActive: true, nextRunDate: d("2026-05-01"), maxRuns: 3, runsCount: 2 })).toBe(false);
  });

  it("ends when the next run falls after the end date, the end day itself still runs", () => {
    expect(isScheduleEnded({ isActive: true, nextRunDate: d("2026-06-01"), endDate: d("2026-05-31") })).toBe(true);
    expect(isScheduleEnded({ isActive: true, nextRunDate: d("2026-05-31"), endDate: d("2026-05-31") })).toBe(false);
  });

  it("is never due once ended or deleted, even when the date has come", () => {
    const asOf = d("2026-06-01");
    expect(isTemplateDue({ isActive: true, nextRunDate: d("2026-06-01"), maxRuns: 1, runsCount: 1 }, asOf)).toBe(false);
    expect(isTemplateDue({ isActive: true, nextRunDate: d("2026-06-01"), endDate: d("2026-05-01") }, asOf)).toBe(false);
    expect(isTemplateDue({ isActive: true, nextRunDate: d("2026-06-01"), deletedAt: d("2026-05-02") }, asOf)).toBe(false);
  });

  it("tells active, paused and ended apart", () => {
    expect(scheduleStatus({ isActive: true, nextRunDate: d("2026-06-01") })).toBe("active");
    expect(scheduleStatus({ isActive: false, nextRunDate: d("2026-06-01") })).toBe("paused");
    expect(scheduleStatus({ isActive: false, nextRunDate: d("2026-06-01"), maxRuns: 2, runsCount: 2 })).toBe("ended");
  });
});

describe("firstRunOnOrAfter", () => {
  it("skips the periods missed while paused and keeps the anchor day", () => {
    const { date, skipped } = firstRunOnOrAfter(d("2026-01-31"), d("2026-04-10"), "monthly", 1, 31);
    expect(ymd(date)).toBe("2026-04-30");
    expect(skipped).toBe(3);
  });

  it("keeps a date that is today or later", () => {
    expect(ymd(firstRunOnOrAfter(d("2026-04-10"), d("2026-04-10"), "weekly", 1, 10).date)).toBe("2026-04-10");
    expect(firstRunOnOrAfter(d("2026-05-01"), d("2026-04-10"), "monthly", 1, 1).skipped).toBe(0);
  });
});

describe("autoIssueSkip", () => {
  const ok = { subscriptionStatus: "active", issuerAllowed: true, contactEmail: "a@b.cz", emailSealed: false, documentSealed: false };

  it("issues with an active or trialing subscription, an allowed issuer and an e-mail", () => {
    expect(autoIssueSkip(ok)).toBeNull();
    expect(autoIssueSkip({ ...ok, subscriptionStatus: "trialing" })).toBeNull();
  });

  it("skips when the plan lapsed", () => {
    expect(autoIssueSkip({ ...ok, subscriptionStatus: "past_due" })).toBe("plan_lapsed");
    expect(autoIssueSkip({ ...ok, subscriptionStatus: "canceled" })).toBe("plan_lapsed");
  });

  it("skips without an e-mail, an allowed issuer or a readable document", () => {
    expect(autoIssueSkip({ ...ok, contactEmail: " " })).toBe("no_email");
    expect(autoIssueSkip({ ...ok, contactEmail: null })).toBe("no_email");
    expect(autoIssueSkip({ ...ok, emailSealed: true })).toBe("email_sealed");
    expect(autoIssueSkip({ ...ok, issuerAllowed: false })).toBe("no_issuer");
    expect(autoIssueSkip({ ...ok, documentSealed: true })).toBe("sealed");
  });
});
