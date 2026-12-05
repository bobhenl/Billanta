import { countryPack, isEuCountry, VAT_RATES, type VatStatus } from "@faktur/cz-compliance";
import { computeVatBreakdown, round2 } from "../invoices/invoice-total.util";
import type { MarketplaceOrder, OrderLine, ReviewReason } from "./marketplace.types";

/**
 * How an order is taxed, decided from the buyer's country and IDs only.
 * Anything but `domestic` needs a human: we cannot check the buyer's VAT ID
 * in VIES, the distance-sales threshold or the customs export proof here.
 */
export type VatTreatment = "domestic" | "eu_b2b" | "eu_b2c" | "oss" | "export";

export interface PlannedLine {
  description: string;
  quantity: string;
  /** Net unit price, 4 decimals like invoice_line_items.unit_price. */
  unitPrice: string;
  vatRate: string | null;
  code: string | null;
}

export interface InvoicePlan {
  lines: PlannedLine[];
  reasons: ReviewReason[];
  treatment: VatTreatment;
  /** The invoice total these lines add up to (computeVatBreakdown). */
  total: number;
  b2b: boolean;
  buyerCountry: string | null;
}

export interface Seller {
  country: "CZ" | "SK";
  vatStatus: VatStatus;
  ossEnabled: boolean;
}

const round4 = (n: number) => Math.round((n + Number.EPSILON) * 10_000) / 10_000;

/**
 * VAT rates in force in `country` on `day`, standard first. CZ and SK come
 * from VAT_RATES like everywhere else in the app; other EU countries from
 * their country pack. Null when we have no data for the country.
 */
export function ratesIn(country: string, day: Date): number[] | null {
  const code = country.toUpperCase() === "EL" ? "GR" : country.toUpperCase();
  if (code === "CZ" || code === "SK") return [...VAT_RATES[code].rates];
  const pack = countryPack(code);
  if (!pack || pack.indirectTax.kind !== "vat") return null;
  const iso = day.toISOString().slice(0, 10);
  const set = [...pack.indirectTax.rateSets].filter((s) => s.validFrom <= iso).sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
  if (!set) return null;
  const standard = set.rates.filter((r) => r.kind === "standard").map((r) => r.rate);
  const others = set.rates.filter((r) => r.kind !== "standard").map((r) => r.rate);
  return standard.length ? [...standard, ...others] : null;
}

export function vatTreatment(seller: Seller, buyerCountry: string | null, b2b: boolean): VatTreatment {
  if (!buyerCountry || buyerCountry === seller.country) return "domestic";
  if (!isEuCountry(buyerCountry)) return "export";
  if (b2b) return "eu_b2b";
  return seller.ossEnabled && seller.vatStatus === "payer" ? "oss" : "eu_b2c";
}

const TREATMENT_REASON: Partial<Record<VatTreatment, ReviewReason>> = {
  eu_b2b: "eu_b2b_cross_border",
  eu_b2c: "eu_b2c_cross_border",
  oss: "oss_rate",
  export: "export_outside_eu",
};

/**
 * Turns a marketplace order into the lines and review reasons of an invoice.
 * Never guesses quietly: a rate that had to be assumed, a cross-border sale
 * or a total that does not match what the buyer paid all add a reason, and a
 * reason keeps the invoice a draft.
 */
export function planInvoice(order: MarketplaceOrder, seller: Seller, today: Date): InvoicePlan {
  const reasons = new Set<ReviewReason>(order.reviewReasons);
  const buyerCountry = order.buyer.country?.trim().toUpperCase() || null;
  const b2b = Boolean(order.buyer.dic || order.buyer.ico);
  if (!order.paidAt) reasons.add("not_paid");
  if (!order.buyer.name.trim()) reasons.add("buyer_name_missing");
  if (!buyerCountry) reasons.add("buyer_country_missing");
  if (order.buyer.companyName && !b2b) reasons.add("company_without_vat_id");
  if (order.lines.length === 0) reasons.add("no_lines");

  const treatment = vatTreatment(seller, buyerCountry, b2b);
  const treatmentReason = TREATMENT_REASON[treatment];
  if (treatmentReason) reasons.add(treatmentReason);

  // Only a payer charges VAT. Outside `domestic` the home rate is provisional:
  // the reason above makes someone decide (reverse charge, exemption, OSS).
  const payer = seller.vatStatus === "payer";
  let rates = ratesIn(seller.country, today)!;
  if (treatment === "oss") {
    const destination = ratesIn(buyerCountry!, today);
    if (destination) rates = destination;
    else reasons.add("oss_rate_unknown");
  }
  const rateFor = (stated: number | null): number | null => {
    if (!payer) return null;
    if (stated != null && rates.includes(stated)) return stated;
    // OSS: the marketplace states the seller's own rate, which does not apply abroad.
    if (treatment === "oss") return rates[0];
    reasons.add(stated == null ? "vat_rate_missing" : "vat_rate_unexpected");
    return rates[0];
  };

  const goods = order.lines.map((line) => ({ line, rate: rateFor(line.vatRate) }));
  const all = [...goods];
  if (order.shipping && order.shipping.unitPrice !== 0) {
    all.push({ line: order.shipping, rate: shippingRate(order.shipping, goods.map((g) => g.rate), payer, rates, reasons) });
  }

  const lines: PlannedLine[] = all.map(({ line, rate }) => ({
    description: line.description.slice(0, 500),
    quantity: String(line.quantity),
    unitPrice: (order.prices === "gross" && rate ? round4(line.unitPrice / (1 + rate / 100)) : round4(line.unitPrice)).toFixed(4),
    vatRate: rate == null ? null : rate.toFixed(2),
    code: line.code ? line.code.slice(0, 32) : null,
  }));

  if (order.prices === "gross" && !fitGrossPrices(lines, all.map((a) => a.line))) reasons.add("rounding_difference");
  const total = computeVatBreakdown(lines).totalWithVat;
  if (order.expectedTotal != null && Math.abs(total - order.expectedTotal) > 0.005) reasons.add("total_mismatch");

  return { lines, reasons: [...reasons], treatment, total, b2b, buyerCountry };
}

/**
 * Delivery follows the rate of the goods it delivers (§ 36 odst. 3 ZDPH, § 22
 * ZoDPH). With goods at several rates the split is the seller's call, so the
 * highest rate is only a placeholder and the order goes to review.
 */
function shippingRate(shipping: OrderLine, goodsRates: (number | null)[], payer: boolean, rates: number[], reasons: Set<ReviewReason>): number | null {
  if (!payer) return null;
  if (shipping.vatRate != null && rates.includes(shipping.vatRate)) return shipping.vatRate;
  const distinct = [...new Set(goodsRates.filter((r): r is number => r != null))];
  if (distinct.length === 1) return distinct[0];
  if (distinct.length > 1) reasons.add("shipping_mixed_rates");
  return distinct.length ? Math.max(...distinct) : rates[0];
}

/**
 * Net prices derived from gross ones must add back up to exactly what the
 * buyer paid, per VAT rate, after the invoice's own rounding. When they are
 * a cent off, nudge the last line of that rate by 0.0001 steps until they
 * match. Returns false when no nudge within ±0.05 fixes it.
 */
export function fitGrossPrices(lines: PlannedLine[], source: OrderLine[]): boolean {
  const byRate = new Map<string, number[]>();
  lines.forEach((l, i) => {
    const key = l.vatRate ?? "none";
    byRate.set(key, [...(byRate.get(key) ?? []), i]);
  });
  let ok = true;
  for (const indexes of byRate.values()) {
    const target = round2(indexes.reduce((sum, i) => sum + source[i].quantity * source[i].unitPrice, 0));
    const bucket = () => computeVatBreakdown(indexes.map((i) => lines[i])).totalWithVat;
    if (bucket() === target) continue;
    const last = indexes[indexes.length - 1];
    const start = Number(lines[last].unitPrice);
    let fitted = false;
    for (let k = 1; k <= 500 && !fitted; k++) {
      for (const step of [k, -k]) {
        lines[last].unitPrice = round4(start + step / 10_000).toFixed(4);
        if (bucket() === target) {
          fitted = true;
          break;
        }
      }
    }
    if (!fitted) {
      lines[last].unitPrice = start.toFixed(4);
      ok = false;
    }
  }
  return ok;
}

export type AutoIssueDecision = { issue: true } | { issue: false; note: "review_needed" | "daily_cap" | "off" | "no_issuer" };

/** Auto-issue only a clean order, within the connection's daily cap, with someone to issue it as. */
export function decideAutoIssue(input: { autoIssue: boolean; issuerId: string | null; reasons: readonly string[]; issuedToday: number; dailyCap: number }): AutoIssueDecision {
  if (!input.autoIssue) return { issue: false, note: "off" };
  if (!input.issuerId) return { issue: false, note: "no_issuer" };
  if (input.reasons.length > 0) return { issue: false, note: "review_needed" };
  if (input.issuedToday >= input.dailyCap) return { issue: false, note: "daily_cap" };
  return { issue: true };
}

/** The draft's internal note (never printed): where it came from and what to check. */
export function marketplaceInternalNote(input: { marketplaceName: string; externalOrderId: string; reasons: readonly ReviewReason[]; email: string | null }): string {
  const parts = [`Objednávka z ${input.marketplaceName}, číslo ${input.externalOrderId}.`];
  if (input.email) parts.push(`E-mail zákazníka: ${input.email}.`);
  for (const reason of input.reasons) parts.push(`Zkontrolujte: ${REVIEW_NOTE_CS[reason]}`);
  return parts.join("\n");
}

/** Czech text of each review reason for the internal note; the dashboard translates the codes itself. */
const REVIEW_NOTE_CS: Record<ReviewReason, string> = {
  not_paid: "objednávka zatím není zaplacená (dobírka nebo neznámá platba).",
  buyer_name_missing: "chybí jméno odběratele.",
  buyer_country_missing: "marketplace neposlal zemi odběratele.",
  company_without_vat_id: "odběratel uvedl firmu bez IČO a DIČ, ověřte, jestli nejde o firemní nákup.",
  eu_b2b_cross_border: "firma z jiného státu EU: ověřte DIČ ve VIES a použijte osvobozené dodání nebo přenesení daňové povinnosti.",
  eu_b2c_cross_border: "prodej spotřebiteli do jiného státu EU: ověřte limit 10 000 EUR pro zásilkový prodej a případně OSS.",
  oss_rate: "použita základní sazba DPH země odběratele (OSS), ověřte sazbu pro dané zboží.",
  oss_rate_unknown: "sazby DPH země odběratele neznáme, doplňte sazbu podle OSS.",
  export_outside_eu: "vývoz mimo EU: DPH se uplatní jen s dokladem o vývozu.",
  vat_rate_missing: "marketplace neuvedl sazbu DPH, použili jsme základní.",
  vat_rate_unexpected: "marketplace uvedl sazbu DPH, která u vás neplatí, použili jsme základní.",
  shipping_mixed_rates: "zboží má různé sazby DPH, rozdělte dopravu podle nich.",
  total_mismatch: "součet faktury nesedí s částkou, kterou zákazník zaplatil.",
  rounding_difference: "ceny bez DPH nejdou zaokrouhlit přesně na zaplacenou částku.",
  no_lines: "objednávka nemá žádné položky.",
  discount_applied: "objednávka má slevu nebo voucher, ověřte, že je v cenách správně.",
};
