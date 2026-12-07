import { platformCheckoutNotice, platformInvoiceNote, stripeTaxIdFor } from "@faktur/cz-compliance";
import { eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type Stripe from "stripe";
import * as schema from "../../drizzle/schema";
import type { BuyerEvidence } from "./business-buyer";

type TenantDb = PostgresJsDatabase<typeof schema>;

/** Stripe invoice languages we write the VAT note in; others read English. */
export function invoiceLang(locale: string | null | undefined): "cs" | "sk" | "en" {
  return locale === "cs" || locale === "sk" ? locale : "en";
}

/**
 * What the Stripe invoice of a buyer must carry, from the check that let it
 * buy: the tax IDs printed in the header (verified by us, never typed in
 * Checkout), IDs Stripe has no type for as custom fields, and the VAT note
 * as the footer. https://docs.stripe.com/billing/customer/tax-ids (2026-12-07):
 * Checkout skips its own tax ID form for a customer that already has one, and
 * we never turn that form on, so the buyer cannot swap the ID at payment.
 */
export function stripeInvoiceSettings(ev: BuyerEvidence, locale: string | null | undefined) {
  const taxIds: { type: string; value: string }[] = [];
  const customFields: { name: string; value: string }[] = [];
  const add = (kind: "company" | "vat", key: string, label: string, value: string) => {
    const mapped = stripeTaxIdFor(ev.country, { kind, key, value });
    if (mapped) {
      if (!taxIds.some((t) => t.type === mapped.type)) taxIds.push(mapped);
    } else if (customFields.length < 4) {
      // Stripe caps a custom field at 40 characters for the name, 140 for the value.
      customFields.push({ name: label.slice(0, 40), value: value.slice(0, 140) });
    }
  };
  if (ev.treatment === "outside_eu") {
    for (const id of ev.otherIds) add(id.kind, id.key, id.label, id.value);
  } else {
    if (ev.vatId) add("vat", "dic", "VAT ID", ev.vatId);
    // The IČO of a CZ / SK buyer identifies it on the invoice (§ 29 odst. 1 písm. c) ZDPH asks for the buyer's identification).
    if (ev.proof.kind === "ico") customFields.push({ name: "IČO", value: ev.proof.value });
  }
  const lang = invoiceLang(locale);
  return { taxIds, customFields, footer: platformInvoiceNote(ev.treatment, lang, ev.country), preferredLocales: [lang] };
}

/**
 * The Checkout session fields that show a notice above the pay button: the
 * Japanese reverse-charge notice, which the law wants before the sale, not
 * only on the invoice (platformCheckoutNotice). Empty for everyone else.
 */
export function checkoutNoticeParams(ev: Pick<BuyerEvidence, "country">): { custom_text?: { submit: { message: string } } } {
  const message = platformCheckoutNotice(ev.country);
  return message ? { custom_text: { submit: { message } } } : {};
}

/**
 * Puts the verified IDs, the custom fields, the VAT note and the language on
 * the Stripe customer before Checkout: tax IDs that differ are deleted
 * (Stripe cannot edit one), missing ones created. Every later invoice of the
 * subscription reads them from the customer.
 */
export async function syncStripeCustomer(stripe: Stripe, customer: string, ev: BuyerEvidence, locale: string | null | undefined) {
  const want = stripeInvoiceSettings(ev, locale);
  const existing = await stripe.customers.listTaxIds(customer, { limit: 20 });
  const keep = new Set<string>();
  for (const t of existing.data) {
    const match = want.taxIds.find((w) => w.type === t.type && w.value === t.value);
    if (match && !keep.has(match.type)) keep.add(match.type);
    else await stripe.customers.deleteTaxId(customer, t.id);
  }
  const customFields = [...want.customFields];
  for (const w of want.taxIds) {
    if (keep.has(w.type)) continue;
    try {
      await stripe.customers.createTaxId(customer, { type: w.type as Stripe.CustomerCreateTaxIdParams.Type, value: w.value });
    } catch {
      // A number Stripe's own format check refuses still goes on the invoice.
      if (customFields.length < 4) customFields.push({ name: "VAT / tax ID", value: w.value });
    }
  }
  await stripe.customers.update(customer, {
    preferred_locales: want.preferredLocales,
    invoice_settings: { custom_fields: customFields.length ? customFields : "", footer: want.footer ?? "" },
  });
  return { ...want, customFields };
}

/** Writes the evidence of a passed check. */
export async function recordBuyerCheck(
  db: TenantDb,
  tenantId: string,
  ev: BuyerEvidence,
  purpose: "subscription" | "pack" | "proforma",
  refs: { stripeSessionId?: string | null; proformaId?: string | null } = {},
): Promise<void> {
  await db.insert(schema.platformBuyerChecks).values({
    tenantId,
    purpose,
    country: ev.country === "EL" ? "GR" : ev.country,
    treatment: ev.treatment,
    idKind: ev.proof.kind,
    idKey: ev.proof.key,
    idValue: ev.proof.value,
    idSource: ev.proof.source,
    vatId: ev.vatId,
    viesState: ev.vies?.state ?? null,
    viesConsultationNumber: ev.vies?.consultationNumber ?? null,
    viesRequestDate: ev.vies?.requestDate ?? null,
    viesName: ev.vies?.name ?? null,
    stripeSessionId: refs.stripeSessionId ?? null,
    proformaId: refs.proformaId ?? null,
  });
}

/**
 * Whether what the buyer confirmed in Checkout disagrees with the check:
 * another billing country, or a tax ID that is not one we put there. Stripe
 * still took the money, so this is flagged for a person, not refused.
 */
export function checkoutMismatch(
  check: { country: string; vatId: string | null },
  session: { country: string | null; taxIds: { type: string; value: string | null }[] },
): boolean {
  const norm = (c: string | null) => {
    const u = (c ?? "").toUpperCase();
    return u === "EL" ? "GR" : u;
  };
  if (session.country && norm(session.country) !== norm(check.country)) return true;
  const clean = (v: string | null) => (v ?? "").replace(/[\s.-]/g, "").toUpperCase();
  if (check.vatId && session.taxIds.length) {
    const want = clean(check.vatId);
    return !session.taxIds.some((t) => clean(t.value).endsWith(want.replace(/^[A-Z]{2}/, "")));
  }
  return false;
}

/** Completes the check of a paid Checkout with what Stripe recorded. Returns whether it disagrees. */
export async function completeBuyerCheck(db: TenantDb, session: Stripe.Checkout.Session): Promise<{ found: boolean; mismatch: boolean }> {
  const [check] = await db
    .select()
    .from(schema.platformBuyerChecks)
    .where(eq(schema.platformBuyerChecks.stripeSessionId, session.id))
    .limit(1);
  if (!check) return { found: false, mismatch: false };
  const country = session.customer_details?.address?.country ?? null;
  const taxIds = (session.customer_details?.tax_ids ?? []).map((t) => ({ type: String(t.type), value: t.value ?? "" }));
  const mismatch = checkoutMismatch({ country: check.country, vatId: check.vatId }, { country, taxIds });
  await db
    .update(schema.platformBuyerChecks)
    .set({ checkoutCountry: country, checkoutTaxIds: taxIds, checkoutMismatch: mismatch, completedAt: new Date() })
    .where(eq(schema.platformBuyerChecks.id, check.id));
  return { found: true, mismatch };
}
