import { z } from "zod/v4";
import { isAllowedAiRate, type AiCountryContext } from "./ai-country-context";

/**
 * The "describe the invoice" prompt and output schema for a company outside
 * CZ / SK. Everything country-specific (languages, number and date
 * conventions, tax rates, buyer IDs, currencies) comes from the country
 * context, so a German, British or Swiss company gets its own rules and
 * CZ / SK keep the original prompt in ai.service.ts untouched.
 */

const RATE_KIND_NAMES: Record<string, string> = {
  standard: "standard",
  reduced: "reduced",
  super_reduced: "super-reduced",
  parking: "parking",
  zero: "zero / exempt",
};

export function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** 5 December 2026 written the way the locale writes it, as an example for the model. */
function dateExample(locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 11, 5)));
}

function numberExample(locale: string): string {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(1234.5);
}

function taxLabel(ctx: AiCountryContext): string {
  return ctx.taxName ?? (ctx.taxKind === "gst" ? "GST" : ctx.taxKind === "sales_tax" ? "sales tax" : "VAT");
}

/** What the model may put in vat_rate, in words. */
export function rateRule(ctx: AiCountryContext): string {
  const tax = taxLabel(ctx);
  if (ctx.taxKind === "none") return `${ctx.countryName} has no VAT or GST: vat_rate is always null.`;
  if (!ctx.vatPayer) return `The issuing business is not registered for ${tax}: vat_rate is always null.`;
  if (ctx.openRates) {
    return `${tax} depends on the state or province of the sale: set vat_rate only when the text names a rate, else null. Never guess one.`;
  }
  const list = ctx.vatRates.map((r) => `${r.rate} % (${RATE_KIND_NAMES[r.kind] ?? r.kind})`).join(", ");
  return `${tax} rates in ${ctx.countryName}: ${list}. Use only these; when the text names another rate or none, vat_rate is null.`;
}

export function packSystemPrompt(ctx: AiCountryContext): string {
  const languages = ctx.inputLanguages.map(languageName);
  const ids = ctx.taxIdKinds.map((t) => `${t.label} (e.g. ${t.example})`).join("; ");
  const reverse = ctx.euVat
    ? "A customer in another EU country with a VAT ID usually means reverse charge; set reverse_charge true only when the text says so (reverse charge, the customer accounts for the VAT, or the same in the speaker's language)."
    : "Set reverse_charge true only when the text explicitly says the customer accounts for the tax (reverse charge).";
  return `You turn a short, informal description of an invoice into structured fields for an invoicing app used by a business registered in ${ctx.countryName}.
The user most likely writes or speaks in ${languages.join(", ")}, but may use any language; read it in whatever language it comes and keep item descriptions in that language.
Only extract what the text says or unambiguously implies. When a field is not given, return null for it; never invent customers, IDs, prices or dates.
Numbers and dates follow ${ctx.numberLocale}: decimal separator "${ctx.decimalSeparator}", thousands separator "${ctx.groupSeparator.trim() ? ctx.groupSeparator : "a space"}" (e.g. ${numberExample(ctx.numberLocale)}); dates are written ${ctx.dateOrder.split("").join("-")} (e.g. ${dateExample(ctx.numberLocale)} is 5 December 2026). Numbers may also be spelled out in words. Return plain JSON numbers and dates as YYYY-MM-DD.
Amounts: numbers only, no currency symbols; unit prices exclude ${taxLabel(ctx)} unless the text clearly says the amount includes it, in which case convert to the price without it.
${rateRule(ctx)}
Customer IDs in ${ctx.countryName}: ${ids || "none in particular"}. Put a company registration number into customer.ico and a VAT / tax number into customer.vat_id, exactly as given (keep a country prefix such as DE or ATU). customer.country is the customer's ISO country code when stated or clear from a VAT prefix, else null.
${reverse}
Default currency is ${ctx.homeCurrency} unless the text indicates another (a symbol, code or currency name).
The person reviews every field before anything is saved, so leaving a field empty is always better than guessing.`;
}

export function packContextLine(ctx: AiCountryContext, today: string): string {
  const tax = taxLabel(ctx);
  const status =
    ctx.taxKind === "none"
      ? "There is no VAT in its country, so vat_rate must be null"
      : ctx.vatPayer
        ? `registered for ${tax}`
        : `NOT registered for ${tax}, so vat_rate must be null`;
  return `Today is ${today}. The issuing business is in ${ctx.countryName} and is ${status}.`;
}

export function packSuggestionSchema(ctx: AiCountryContext) {
  const ids = ctx.taxIdKinds.filter((t) => t.kind === "company").map((t) => `${t.label}, e.g. ${t.example}`).join("; ");
  const rates = ctx.openRates ? "the percent the text states" : ctx.vatRates.map((r) => r.rate).join(", ");
  return z.object({
    customer: z.object({
      ico: z.string().nullable().describe(`Customer's company registration number if the text states one (${ids || "any official company number"}), else null`),
      vat_id: z.string().nullable().describe("Customer's VAT / tax number as stated, with its country prefix if given, else null"),
      country: z.string().nullable().describe("Customer's country as an ISO 3166-1 alpha-2 code if stated or clear from the VAT prefix, else null"),
      name: z.string().nullable().describe("Customer company or person name as written, else null"),
    }),
    items: z
      .array(
        z.object({
          description: z.string(),
          quantity: z.number(),
          unit_price: z.number().describe(`Price per unit WITHOUT ${taxLabel(ctx)}, in the invoice currency`),
          vat_rate: z.number().nullable().describe(`${taxLabel(ctx)} percent (${rates}) if stated or clearly implied, else null`),
        }),
      )
      .describe("Billable line items; empty if the text names none"),
    currency: z.enum(ctx.currencies),
    due_in_days: z.number().nullable().describe("Payment term in days if stated (e.g. 'zahlbar in 14 Tagen' -> 14), else null"),
    issue_date: z.string().nullable().describe("Issue date as YYYY-MM-DD if stated, else null"),
    reverse_charge: z.boolean().describe("True only when the text says the customer accounts for the tax (reverse charge)"),
  });
}

type PackSuggestion = z.infer<ReturnType<typeof packSuggestionSchema>>;

/**
 * What the model returned, held to the pack: a rate the company cannot put
 * on a line becomes null (the person picks one), a currency outside the
 * list becomes the home currency, and a business that charges no tax gets
 * no rates and no reverse charge.
 */
export function applyPackRules<T extends Pick<PackSuggestion, "items" | "currency" | "reverse_charge">>(suggestion: T, ctx: AiCountryContext): T {
  return {
    ...suggestion,
    currency: ctx.currencies.includes(suggestion.currency) ? suggestion.currency : ctx.homeCurrency,
    reverse_charge: ctx.vatPayer && ctx.taxKind !== "none" ? suggestion.reverse_charge : false,
    items: suggestion.items.map((item) => (isAllowedAiRate(ctx, item.vat_rate) ? item : { ...item, vat_rate: null })),
  };
}
