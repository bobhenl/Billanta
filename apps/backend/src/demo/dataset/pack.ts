import {
  countryPack,
  hasSampleNames,
  sampleIban,
  sampleNames,
  samplePrice,
  sampleTaxId,
  standardVatRate,
  taxIdFields,
  type SampleParty,
} from "@faktur/cz-compliance";
import type { DemoContact } from "./contacts";
import { addDays, addHours, daysAgo, daysFromNow } from "./dates";
import type { DemoExpense } from "./expenses";
import type { DemoInvoice, DemoLine } from "./invoices";
import type { DemoSupplier, PackDemoKind } from "./kinds";
import type { DemoRecurring } from "./recurring";
import type { DemoTime } from "./time";

/**
 * A demo company in a pack country (EXTRA_COUNTRIES). The rules come from
 * the pack: currency, the standard rate on the day, which IDs exist and
 * what they are called. Names and addresses come from the invented set in
 * cz-compliance (country-samples.ts), IDs are derived from the pack's
 * examples so they pass the checksum without being a published number.
 * Documents are in English: the app prints English and Czech/Slovak only.
 *
 * `intl_company` is a registered company that charges the standard rate
 * (where the country has one: no sales-tax state is assumed for the US);
 * `intl_freelancer` is a sole trader below the registration threshold.
 */
export interface PackDemoParts {
  supplier: DemoSupplier;
  contacts: DemoContact[];
  invoices: DemoInvoice[];
  expenses: DemoExpense[];
  time: DemoTime;
  recurring: DemoRecurring[];
}

const slug = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[^\x20-\x7e]/g, "")
    .toLowerCase()
    .replace(/\b(ltd|limited|gmbh|llc|inc|pty|b\.?v|ab|oy|oü|ou|aps|sia|uab|ag|og|kg|s\.?a|s\.?a\.? r\.?l|anstalt|sarl)\b\.?/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

/** The pack's company ID and VAT ID as the tenants / contacts columns hold them, plus the rest for tax_ids. */
function ids(country: string, salt: number, vatRegistered: boolean, company: boolean) {
  const fields = taxIdFields(country);
  const specs = countryPack(country)!.taxIds;
  const value = (i: number) => specs[i]!.normalize(sampleTaxId(specs[i]!, salt + i));
  let ico: string | null = null;
  let dic: string | null = null;
  const taxIds: Record<string, string> = {};
  fields.forEach((f, i) => {
    if (f.column === "ico" && company) ico = value(i);
    else if (f.column === "dic" && vatRegistered) dic = value(i);
    // A sole trader below the threshold has no company or VAT number; the other IDs are the person's own and stay out of a demo.
    else if (f.column === "tax_ids" && company) taxIds[f.key] = value(i);
  });
  return { ico: ico as string | null, dic: dic as string | null, taxIds };
}

export function buildPackDemo(kind: PackDemoKind, country: string, now: Date): PackDemoParts {
  const code = country.toUpperCase();
  const pack = countryPack(code);
  if (!pack) throw new Error(`demo: no pack for ${country}`);
  const names = sampleNames(code);
  const home = pack.currency;
  const company = kind === "intl_company";
  const rate = company && pack.indirectTax.kind !== "none" ? standardVatRate(code, now.toISOString().slice(0, 10)) : null;
  const payer = rate != null && rate > 0;
  const vatRate = payer ? rate : null;
  const price = (eur: number) => samplePrice(eur, home);
  const self: SampleParty = company ? names.company : names.freelancer;
  const own = ids(code, 0, payer, company);
  const iban = sampleIban(code);
  const site = slug(self.name) || "demo";
  // Without own names the generic English set is used, so say where the company is.
  const city = hasSampleNames(code) ? self.city : `${self.city}, ${pack.name}`;

  const supplier: DemoSupplier = {
    tenant: {
      owner_name: company ? names.freelancer.name : self.name,
      company_name: self.name,
      legal_name: self.name,
      ico: own.ico,
      dic: own.dic,
      vat_status: payer ? "payer" : "non_payer",
      flat_tax_regime: false,
      activity_kind: null,
      address_street: self.street,
      address_city: city,
      address_postal_code: self.postalCode,
      address_country: code,
      default_locale: "en",
      email: `hello@${site}.example`,
      phone: null,
      website: `https://${site}.example`,
      registry_note: company
        ? "Fictitious company from the Billanta demo – not entered in any register."
        : "Fictitious person from the Billanta demo – not entered in any register.",
      bank_account_number: iban ? null : (names.localAccount ?? null),
      bank_account_bank_code: null,
      bank_account_iban: iban,
      bank_account_swift: null,
    },
    bank: [{ label: "Main account", account_number: iban ? null : (names.localAccount ?? null), bank_code: null, iban, swift: null, currency: home }],
    home,
    payer,
    language: "en",
    country: code,
    taxIds: own.taxIds,
    vatRate,
    strangerName: names.person.name,
  };

  const customer = (key: string, party: SampleParty, i: number, color: string, person = false): DemoContact => {
    const c = person ? { ico: null, dic: null } : ids(code, 10 + i * 3, true, true);
    return {
      key,
      legalName: party.name,
      ico: c.ico,
      dic: c.dic,
      email: `${person ? "mail" : "accounts"}@${slug(party.name) || key}.example`,
      contactPerson: null,
      addressStreet: party.street,
      addressCity: hasSampleNames(code) ? party.city : `${party.city}, ${pack.name}`,
      addressPostalCode: party.postalCode,
      addressCountry: code,
      isVatPayer: person ? null : c.dic != null,
      isPerson: person,
      isStarred: i === 0,
      color,
      internalNote: null,
    };
  };
  const [c1, c2, c3] = names.customers;
  const contacts = [customer("c1", c1!, 0, "indigo"), customer("c2", c2!, 1, "amber"), customer("c3", c3!, 2, "green"), customer("person", names.person, 3, "pink", true)];

  const line = (description: string, quantity: number, eur: number, unit: string | null = null): DemoLine => ({ description, quantity, unit, unitPrice: price(eur), vatRate });
  const base = {
    documentType: "invoice" as const,
    currency: home,
    exchangeRate: null,
    language: "en" as const,
    reverseCharge: false,
    reverseChargeCode: null,
    paidAt: null,
    partialAmount: null,
    sentAt: null,
    convertFrom: null,
    noteAbove: null,
    respondedAt: null,
    ai: null,
    lines: [] as DemoLine[],
  };
  type Spec = Partial<DemoInvoice> & Pick<DemoInvoice, "key" | "contactKey" | "state" | "issueDate">;
  const doc = (spec: Spec): DemoInvoice => {
    const issued = !["draft", "ai_draft"].includes(spec.state);
    return { ...base, dueDate: addDays(spec.issueDate, 14), sentAt: issued && spec.state !== "cancelled" ? addHours(spec.issueDate, 4) : null, ...spec };
  };

  const invoices: DemoInvoice[] = [
    doc({ key: "site", contactKey: "c1", state: "paid", issueDate: daysAgo(now, 75), paidAt: daysAgo(now, 66), lines: [line("Website redesign", 1, 3200), line("Content migration", 12, 60, "h")] }),
    doc({
      key: "site_credit",
      contactKey: "c1",
      documentType: "credit_note",
      convertFrom: "site",
      state: "paid",
      issueDate: daysAgo(now, 58),
      paidAt: daysAgo(now, 57),
      noteAbove: "Credit note. Reason: discount for a delayed launch.",
      lines: [line("Discount for a delayed launch", -1, 200)],
    }),
    doc({ key: "brand", contactKey: "c2", state: "paid", issueDate: daysAgo(now, 60), paidAt: daysAgo(now, 49), lines: [line("Logo and visual identity", 1, 1800), line("Business card design", 1, 250)] }),
    doc({ key: "late_long", contactKey: "c3", state: "issued", issueDate: daysAgo(now, 90), lines: [line("Online booking form", 1, 1400)] }),
    doc({ key: "late_mid", contactKey: "c1", state: "issued", issueDate: daysAgo(now, 34), lines: [line("Newsletter template", 1, 650), line("Photo editing", 6, 45, "h")] }),
    doc({ key: "late_short", contactKey: "c2", state: "issued", issueDate: daysAgo(now, 17), lines: [line("Menu and price list design", 1, 480)] }),
    doc({ key: "open", contactKey: "c3", state: "issued", issueDate: daysAgo(now, 5), lines: [line("Product photos for the web shop", 20, 35, "pcs")] }),
    doc({ key: "partial", contactKey: "c2", state: "partial", issueDate: daysAgo(now, 25), paidAt: daysAgo(now, 20), partialAmount: price(500), lines: [line("Social media graphics, monthly package", 1, 900)] }),
    doc({ key: "cancelled", contactKey: "c1", state: "cancelled", issueDate: daysAgo(now, 40), lines: [line("Trade fair banner", 1, 380)] }),
    doc({ key: "proforma", contactKey: "c3", documentType: "proforma", state: "paid", issueDate: daysAgo(now, 30), dueDate: daysAgo(now, 23), paidAt: daysAgo(now, 25), lines: [line("Advance payment 50 % – new website", 1, 2000)] }),
    doc({ key: "proforma_final", contactKey: "c3", convertFrom: "proforma", state: "paid", issueDate: daysAgo(now, 24) }),
    doc({ key: "person", contactKey: "person", state: "paid", issueDate: daysAgo(now, 12), paidAt: daysAgo(now, 10), lines: [line("Wedding invitations design", 1, 300)] }),
    doc({ key: "quote_open", contactKey: "c1", documentType: "quote", state: "quote_open", issueDate: daysAgo(now, 3), dueDate: daysFromNow(now, 27), lines: [line("Annual website maintenance", 1, 1500)] }),
    doc({ key: "quote_accepted", contactKey: "c2", documentType: "quote", state: "quote_accepted", issueDate: daysAgo(now, 20), dueDate: daysFromNow(now, 10), respondedAt: daysAgo(now, 18), lines: [line("Packaging design", 1, 1200)] }),
    doc({ key: "quote_rejected", contactKey: "c3", documentType: "quote", state: "quote_rejected", issueDate: daysAgo(now, 35), dueDate: daysAgo(now, 5), respondedAt: daysAgo(now, 30), lines: [line("Video for the home page", 1, 2600)] }),
    doc({ key: "quote_expired", contactKey: "person", documentType: "quote", state: "quote_expired", issueDate: daysAgo(now, 50), dueDate: daysAgo(now, 20), lines: [line("Family photo book layout", 1, 220)] }),
    doc({ key: "draft", contactKey: "c1", state: "draft", issueDate: daysAgo(now, 1), lines: [line("Landing page for the summer campaign", 1, 750)] }),
    doc({
      key: "ai_draft",
      contactKey: "c2",
      state: "ai_draft",
      issueDate: daysAgo(now, 0),
      ai: { transcript: `Invoice for ${c2!.name}, eight hours of design work at the usual rate.`, confidence: "0.720" },
      lines: [line("Design work", 8, 60, "h")],
    }),
  ];

  const expenseVat = payer ? rate! : 0;
  const expense = (supplierName: string, description: string, eur: number, back: number, category: DemoExpense["category"], paidAfter: number | null, i: number): DemoExpense => {
    const expenseDate = daysAgo(now, back);
    return {
      supplierName,
      description,
      amount: price(eur),
      vatRate: expenseVat,
      currency: home,
      exchangeRate: null,
      expenseDate,
      category,
      documentNumber: `${expenseDate.getUTCFullYear()}${String(1040 + i * 7).padStart(5, "0")}`,
      dueDate: addDays(expenseDate, 14),
      paidAt: paidAfter === null ? null : addDays(expenseDate, paidAfter),
      reverseCharge: false,
      reverseChargeCode: null,
      note: null,
    };
  };
  // Invented suppliers with no IDs, like the CZ/SK sets.
  const expenses = [
    expense("Northlight Coworking", "Desk rent – last month", 320, 46, "rent", 2, 0),
    expense("Northlight Coworking", "Desk rent – this month", 320, 16, "rent", 2, 1),
    expense("Pixelhaus Software", "Design software, annual licence", 290, 52, "software", 0, 2),
    expense("Cloudberry Hosting", "Hosting for client sites", 45, 33, "software", 0, 3),
    expense("Inkwell Print Shop", "Portfolio prints", 120, 29, "marketing", 5, 4),
    expense("Metro Mobile", "Phone plan", 35, 20, "telecom", 6, 5),
    expense("Paper & Pencil Stationers", "Sketchbooks and pens", 40, 64, "office", 0, 6),
    expense("Railway ticket office", "Train to a client meeting", 60, 9, "travel", 0, 7),
    expense("Studio Lamp Supplies", "Photo lights", 210, 6, "material", null, 8),
  ];

  const hourly = price(60);
  const time: DemoTime = {
    projects: [
      { key: "web", name: `${c1!.name} – website`, contactKey: "c1", hourlyRate: hourly, currency: home, color: "indigo" },
      { key: "brand", name: `${c2!.name} – brand refresh`, contactKey: "c2", hourlyRate: hourly, currency: home, color: "amber" },
    ],
    entries: (
      [
        ["web", "Kick-off meeting", 16, 90],
        ["web", "Wireframes", 15, 240],
        ["brand", "Moodboard and research", 13, 150],
        ["brand", "Logo sketches", 11, 300],
        ["web", "Page templates", 9, 330],
        ["brand", "Presentation to the client", 7, 90],
        ["web", "Accessibility fixes", 5, 180],
        ["brand", "Internal review", 3, 45, false],
        ["web", "Launch checklist", 1, 120],
      ] as Array<[string, string, number, number, boolean?]>
    ).map(([projectKey, description, back, minutes, billable]) => ({
      projectKey,
      description,
      startedAt: addHours(daysAgo(now, back), -3),
      minutes,
      billable: billable ?? true,
    })),
  };

  const recurring: DemoRecurring[] = [
    { contactKey: "c1", frequency: "monthly", nextRunDate: daysFromNow(now, 13), currency: home, lines: [{ description: "Website care – monthly plan", quantity: 1, unitPrice: price(180), vatRate }] },
    { contactKey: "c3", frequency: "yearly", nextRunDate: daysFromNow(now, 120), currency: home, lines: [{ description: "Domain and certificate renewal", quantity: 1, unitPrice: price(60), vatRate }] },
  ];

  return { supplier, contacts, invoices, expenses, time, recurring };
}
