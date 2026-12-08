import { describe, expect, it } from "vitest";
import { collectDrafts, type ExpenseRow, type InvoiceRow, type PaymentRow, type SourceSet } from "./posting-sources";

const day = (d: string) => new Date(`${d}T10:00:00Z`);

const invoiceRow = (over: Partial<InvoiceRow> = {}): InvoiceRow => ({
  id: "inv-1",
  number: "2026001",
  documentType: "invoice",
  status: "issued",
  currency: "CZK",
  exchangeRate: null,
  issueDate: day("2026-03-10"),
  taxableSupplyDate: day("2026-03-08"),
  reverseCharge: false,
  paymentMethod: "bank_transfer",
  amountPaid: "0",
  paidAt: null,
  sealed: false,
  items: [
    { quantity: "2", unitPrice: "500", vatRate: "21" },
    { quantity: "1", unitPrice: "300", vatRate: "12" },
  ],
  ...over,
});

const expenseRow = (over: Partial<ExpenseRow> = {}): ExpenseRow => ({
  id: "exp-1",
  description: "Hosting",
  documentNumber: "FV-77",
  amount: "1210",
  vatRate: "21",
  currency: "CZK",
  exchangeRate: null,
  expenseDate: day("2026-03-20"),
  category: "services",
  reverseCharge: false,
  needsReview: false,
  ...over,
});

const paymentRow = (over: Partial<PaymentRow> = {}): PaymentRow => ({
  id: "tx-1",
  transactionDate: day("2026-04-02"),
  amount: "1546",
  currency: "CZK",
  variableSymbol: "2026001",
  invoiceId: "inv-1",
  expenseId: null,
  ...over,
});

const set = (over: Partial<SourceSet> = {}): SourceSet => {
  const invoices = over.invoices ?? [invoiceRow()];
  return {
    vatStatus: "payer",
    invoices,
    paymentTargets: new Map(invoices.map((i) => [i.id, i])),
    expenses: [],
    payments: [],
    ...over,
  };
};

/** ČNB stand-in: EUR is 26 on every day, anything else has no rate. */
const rate = async (currency: string) => (currency === "EUR" ? 26 : null);

const view = (lines: { side: string; account: string; amount: number }[]) => lines.map((l) => `${l.side} ${l.account} ${l.amount}`);

describe("collectDrafts", () => {
  it("posts an issued invoice on its DUZP from its items", async () => {
    const { drafts, skipped } = await collectDrafts(set(), rate);
    expect(skipped).toEqual([]);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.date).toBe("2026-03-08");
    expect(view(drafts[0]!.lines)).toEqual(["D 311.001 1546", "C 602.001 1300", "C 343.212 36", "C 343.221 210"]);
  });

  it("books a foreign document at the rate stored on it, not today's lookup", async () => {
    const { drafts } = await collectDrafts(set({ invoices: [invoiceRow({ currency: "EUR", exchangeRate: "25", items: [{ quantity: "1", unitPrice: "100", vatRate: "21" }] })] }), rate);
    expect(view(drafts[0]!.lines)).toEqual(["D 311.001 3025", "C 602.001 2500", "C 343.221 525"]);
  });

  it("looks the rate up when the document has none, and holds it when there is no rate", async () => {
    const eur = invoiceRow({ currency: "EUR", items: [{ quantity: "1", unitPrice: "100", vatRate: "0" }] });
    const gbp = invoiceRow({ id: "inv-2", currency: "GBP" });
    const { drafts, skipped } = await collectDrafts(set({ invoices: [eur, gbp] }), rate);
    expect(view(drafts[0]!.lines)).toEqual(["D 311.001 2600", "C 602.001 2600"]);
    expect(skipped).toEqual([{ sourceType: "invoice", sourceId: "inv-2", documentRef: "2026001", reason: "rate_unavailable" }]);
  });

  it("holds sealed invoices and expenses waiting for review", async () => {
    const { drafts, skipped } = await collectDrafts(set({ invoices: [invoiceRow({ sealed: true })], expenses: [expenseRow({ needsReview: true })] }), rate);
    expect(drafts).toEqual([]);
    expect(skipped.map((s) => `${s.sourceType}:${s.reason}`)).toEqual(["invoice:amounts_sealed", "expense:needs_review"]);
  });

  it("values a foreign payment at the payment day's rate against the invoice's booking rate", async () => {
    const inv = invoiceRow({ currency: "EUR", exchangeRate: "25", items: [{ quantity: "1", unitPrice: "100", vatRate: "21" }] });
    const { drafts } = await collectDrafts(set({ invoices: [inv], payments: [paymentRow({ currency: "EUR", amount: "121" })] }), rate);
    const payment = drafts.find((d) => d.sourceType === "bank_transaction")!;
    expect(payment.date).toBe("2026-04-02");
    expect(view(payment.lines)).toEqual(["D 221.002 3146", "C 311.001 3025", "C 663 121"]);
  });

  it("does not post a payment in another currency than its document", async () => {
    const { drafts, skipped } = await collectDrafts(set({ payments: [paymentRow({ currency: "EUR" })] }), rate);
    expect(drafts.map((d) => d.sourceType)).toEqual(["invoice"]);
    expect(skipped).toEqual([{ sourceType: "bank_transaction", sourceId: "tx-1", documentRef: "2026001", reason: "currency_mismatch" }]);
  });

  it("books a proforma payment as an advance and refuses one matched to a quote", async () => {
    const proforma = invoiceRow({ id: "pf-1", number: "ZF1", documentType: "proforma" });
    const quote = invoiceRow({ id: "q-1", number: "N1", documentType: "quote" });
    const { drafts, skipped } = await collectDrafts(
      {
        ...set({ invoices: [] }),
        paymentTargets: new Map([
          ["pf-1", proforma],
          ["q-1", quote],
        ]),
        payments: [paymentRow({ invoiceId: "pf-1", amount: "5000" }), paymentRow({ id: "tx-2", invoiceId: "q-1" })],
      },
      rate,
    );
    expect(drafts.map((d) => view(d.lines))).toEqual([["D 221.001 5000", "C 324 5000"]]);
    expect(skipped.map((s) => `${s.sourceId}:${s.reason}`)).toEqual(["tx-2:unsupported_document"]);
  });

  it("posts an expense and its payment, but not the payment of one under review", async () => {
    const { drafts, skipped } = await collectDrafts(
      set({
        invoices: [],
        expenses: [expenseRow(), expenseRow({ id: "exp-2", needsReview: true })],
        payments: [paymentRow({ invoiceId: null, expenseId: "exp-1", amount: "-1210" }), paymentRow({ id: "tx-2", invoiceId: null, expenseId: "exp-2", amount: "-50" })],
      }),
      rate,
    );
    expect(drafts.map((d) => view(d.lines))).toEqual([
      ["D 518.001 1000", "D 343.121 210", "C 321.001 1210"],
      ["D 321.001 1210", "C 221.001 1210"],
    ]);
    expect(skipped.map((s) => `${s.sourceType}:${s.sourceId}:${s.reason}`)).toEqual(["expense:exp-2:needs_review", "bank_transaction:tx-2:needs_review"]);
  });

  it("posts a cash payment for a paid cash invoice unless a bank payment already settles it", async () => {
    const cash = invoiceRow({ paymentMethod: "cash", status: "paid", paidAt: day("2026-03-12"), amountPaid: "1546" });
    const alone = await collectDrafts(set({ invoices: [cash] }), rate);
    expect(alone.drafts.map((d) => `${d.sourceType} ${d.date} ${view(d.lines).join(", ")}`)).toContain("cash_payment 2026-03-12 D 211.001 1546, C 311.001 1546");
    const withBank = await collectDrafts(set({ invoices: [cash], payments: [paymentRow()] }), rate);
    expect(withBank.drafts.map((d) => d.sourceType)).toEqual(["invoice", "bank_transaction"]);
  });

  it("takes the day in Prague, not in UTC", async () => {
    const lateNight = invoiceRow({ taxableSupplyDate: new Date("2026-03-31T22:30:00Z") });
    const { drafts } = await collectDrafts(set({ invoices: [lateNight] }), rate);
    expect(drafts[0]!.date).toBe("2026-04-01");
  });
});
