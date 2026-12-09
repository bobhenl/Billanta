/**
 * Shared-schema, multi-tenant Postgres schema (blueprint §4).
 *
 * Every tenant-owned table carries a `tenantId` column and is protected by a
 * Postgres Row-Level Security policy (see `rls-policies.sql`) rather than
 * relying on application code to always remember `WHERE tenant_id = ...`.
 * A handful of tables are deliberately NOT tenant-scoped — they're global
 * catalog/reference data (see the comment on each) — and have no RLS policy.
 *
 * This file is the source of truth for `drizzle-kit generate`/`migrate`.
 * RLS policies themselves live in `rls-policies.sql`, applied separately
 * (Drizzle Kit has no first-class RLS DSL in the version pinned here).
 */
import type { TaxAdvancePeriod } from "@faktur/cz-compliance";
import type { CardCurrency } from "../src/billing/plan-currencies";
import type { StoredRateMode } from "../src/invoices/exchange-rate-mode";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  type AnyPgColumn,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

/** How much of one area a member sees and edits (tenant_memberships, 0122). */
export type RecordScope = "all" | "edit_own" | "own";
/** Who besides the holder and the company owner sees a locked record (0122). */
export type AccessLockLevel = "private" | "admin" | "accountant";

// A locked record is seen by its holder, the company owner and the roles the
// level lets in (app_lock_allows in rls-policies.sql); null = no lock.
function accessLockColumns() {
  return {
    accessLock: varchar("access_lock", { length: 12 }).$type<AccessLockLevel>(),
    accessLockUserId: uuid("access_lock_user_id").references(() => users.id, { onDelete: "set null" }),
  };
}

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const tenantRoleEnum = pgEnum("tenant_role", [
  "owner",
  "admin",
  "accountant",
  "viewer",
]);

export const invoiceStatusEnum = pgEnum("invoice_status", [
  "draft",
  "pending_review",
  "issued",
  "paid",
  "cancelled",
]);

// NOTE: the already-built `apps/ai-service` (see its `app/pipeline/schemas.py`
// `Channel` enum) only knows about bare "telegram" / "whatsapp" as a
// messaging channel identifier, not "ai_telegram" / "ai_whatsapp". The
// mapping from one to the other happens in `InvoicesService.createDraft`
// (backend-side), not here — see the comment there. Keeping the blueprint's
// original `ai_telegram` / `ai_whatsapp` values in the DB enum so
// `source` unambiguously distinguishes an AI-originated invoice from a
// manually created or API-created one at the storage layer.
// `"recurring"` added by the recurring-invoice-templates generation job
// (src/recurring-invoices/recurring-invoice-generation.service.ts): the
// daily `@Cron` scan materializes a real `invoices` row from a due
// `recurring_invoice_templates` row, and that row's origin needs its own
// `source` value distinct from `manual`/`api`/AI-originated — reusing e.g.
// `api` would misrepresent an unattended scheduled job as an authenticated
// API-key caller. NOTE for whichever task owns this schema file: this value
// was added by the recurring-invoices build, not the original
// schema-extension pass — flagging it explicitly per that task's brief.
export const invoiceSourceEnum = pgEnum("invoice_source", [
  "manual",
  "ai_telegram",
  "ai_whatsapp",
  "api",
  "recurring",
  // Historical documents brought over from another invoicing system (CSV
  // import, src/invoices/invoice-import.util.ts). Never emailed or reminded.
  "import",
  // A visitor ordered from the company's public profile (Služby a ceník).
  // Always a draft for the owner to review; see public-profiles/profile-orders.service.ts.
  "profile_order",
  // A voice note recorded in the dashboard (often offline), transcribed into a
  // pending_review draft once it synced. See docs/offline-drafts-plan.md.
  "ai_voice",
  // A paid order from a connected marketplace (src/marketplaces/). A draft
  // unless the owner turned on auto-issue for that connection.
  "marketplace",
]);

// What kind of document an `invoices` row is. Quotes and proformas are not
// tax documents; a credit note ("opravný daňový doklad") always points at
// the invoice it corrects via `relatedInvoiceId`.
export const documentTypeEnum = pgEnum("document_type", ["invoice", "proforma", "credit_note", "quote"]);

export const paymentMethodEnum = pgEnum("payment_method", [
  "bank_transfer",
  "cash",
  "card",
  "cash_on_delivery",
  "other",
]);

export const channelTypeEnum = pgEnum("channel_type", ["telegram", "whatsapp"]);

// How a tenant's AI features (invoice pre-fill from text) are powered:
// `platform` = Billanta's own Anthropic key, `own` = the tenant's own key
// (stored encrypted, see src/ai/), `off` = no AI calls at all.
export const aiModeEnum = pgEnum("ai_mode", ["off", "platform", "own"]);

export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "trialing",
  "active",
  "past_due",
  "canceled",
]);

export const billingProviderEnum = pgEnum("billing_provider", ["stripe", "gopay", "paddle"]);

export const recurringFrequencyEnum = pgEnum("recurring_frequency", [
  "weekly",
  "monthly",
  "quarterly",
  "yearly",
]);

export const bankStatementSourceEnum = pgEnum("bank_statement_source", [
  "csv",
  "mt940",
  "fio",
  "psd2",
  "paypal",
  "camt053",
  "gpc",
  "stripe",
  "ofx",
]);

export const bankTransactionStatusEnum = pgEnum("bank_transaction_status", [
  "unmatched",
  "matched",
  "ignored",
]);

// Per-tenant backup/export destinations (NOT the platform-wide `apps/backup`
// pg_dump-to-founder's-Drive sidecar — see the "Per-tenant backup
// destinations" section of README.md for the distinction between the two
// "backup" features living in this codebase). A tenant OWNER can point their
// own application-level data export at either their own Google Drive or a
// webhook URL they control.
// "local" added for the on-demand SQLite-file download destination
// (`sqlite-export.service.ts`) — no OAuth token, no webhook URL, nothing to
// authenticate against: the "destination" is just the tenant's own browser
// download, so `configEncrypted`/`webhookUrl`/`googleDriveFolderId` are all
// left null for a `local` row. Its `schedule` is constrained to `manual`
// only — enforced at the DTO/service validation layer (see
// `create-backup-destination.dto.ts` and
// `BackupDestinationsService.update`), NOT here, since there's no clean way
// to express "this enum value implies that other column can only hold one
// value" as a column-level Postgres CHECK without a trigger.
export const backupDestinationTypeEnum = pgEnum("backup_destination_type", [
  "google_drive",
  "webhook",
  "local",
  // The company's own server over SFTP (SQLite file per run, see `sftp.client.ts`).
  "sftp",
  // OAuth app-folder storages and key-based ones (0162, see `storage/`).
  "dropbox",
  "onedrive",
  "s3",
  "github",
]);

export const backupScheduleEnum = pgEnum("backup_schedule", ["daily", "weekly", "manual"]);

export const vatStatusEnum = pgEnum("vat_status", ["payer", "identified", "non_payer"]);

// ---------------------------------------------------------------------------
// tenants — the tenant root row itself. Not "tenant-scoped" in the tenant_id
// sense (it IS the tenant); see rls-policies.sql for how it's still RLS'd
// via its own `id`, and the bootstrap caveat noted there.
// ---------------------------------------------------------------------------
export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyName: text("company_name").notNull(),
  legalName: text("legal_name").notNull(),
  ico: varchar("ico", { length: 20 }),
  dic: varchar("dic", { length: 20 }),
  // Tax country (0087): VAT rules, deadlines and exports follow it, not addressCountry.
  // Chosen at onboarding, locked after the first issued invoice (TenantsService).
  // No DB default: the tenants_fill_country trigger derives it from addressCountry
  // when an insert leaves it out, so the default here only makes it optional.
  country: char("country", { length: 2 }).notNull().default(sql`NULL`),
  // Currency of the books (0087), filled by the same trigger: CZK, EUR for SK.
  homeCurrency: char("home_currency", { length: 3 }).notNull().default(sql`NULL`),
  // Further company ids keyed by kind (SK IČ DPH, Steuernummer …), see 0087.
  taxIds: jsonb("tax_ids").$type<Record<string, string>>().notNull().default({}),
  // Legacy flag, kept equal to vatStatus === "payer" (CHECK in 0041); new code reads vatStatus.
  dicVatPayer: boolean("dic_vat_payer").notNull().default(false),
  // Plátce / identifikovaná osoba (§6g–6l ZDPH, SK §7a) / neplátce, see VAT_STATUSES in @faktur/cz-compliance.
  vatStatus: vatStatusEnum("vat_status").notNull().default("non_payer"),
  // OSVČ monthly advances typed in by the owner, with history (0044): [{ from: "YYYY-MM", social?, health?, flat_tax? }]
  // in the tenant's currency, each valid from its month on. Read through normalizeTaxAdvances / advancesFor (@faktur/cz-compliance).
  taxAdvances: jsonb("tax_advances").$type<TaxAdvancePeriod[]>().notNull().default([]),
  // OSVČ answers in Settings (0053), null = not answered: paušální režim (decides which
  // minimums "Použít" fills and the default deadlines) and hlavní / vedlejší činnost ('main' | 'secondary').
  flatTaxRegime: boolean("flat_tax_regime"),
  activityKind: text("activity_kind").$type<"main" | "secondary">(),
  // The days of the vedlejší činnost (0121), null = open on that side; outside them the activity is the main one.
  // Read by the "Po zdanění" report (netIncomeSecondaryMonths in @faktur/cz-compliance).
  secondaryActivityFrom: date("secondary_activity_from", { mode: "string" }),
  secondaryActivityTo: date("secondary_activity_to", { mode: "string" }),
  addressStreet: text("address_street"),
  addressCity: text("address_city"),
  addressPostalCode: varchar("address_postal_code", { length: 10 }),
  addressCountry: varchar("address_country", { length: 2 }).notNull().default("CZ"),
  // Land / canton whose holidays count for due dates and the tax calendar (0145),
  // e.g. DE-BY or CH-ZH; null = national holidays. Only for packs with holidayRegions.
  holidayRegion: varchar("holiday_region", { length: 6 }),
  bankAccountNumber: text("bank_account_number"),
  bankAccountBankCode: varchar("bank_account_bank_code", { length: 4 }),
  bankAccountIban: text("bank_account_iban"),
  defaultLocale: varchar("default_locale", { length: 5 }).notNull().default("cs"),
  // FK declared with a lazy () => ... reference because subscriptionPlans is
  // defined further down this file (Drizzle resolves these at query-build
  // time, not at module-evaluation time, so forward references are fine).
  subscriptionPlanId: uuid("subscription_plan_id").references(() => subscriptionPlans.id),
  subscriptionStatus: subscriptionStatusEnum("subscription_status")
    .notNull()
    .default("trialing"),
  stripeCustomerId: text("stripe_customer_id"),
  gopayPayerId: text("gopay_payer_id"),
  aiMode: aiModeEnum("ai_mode").notNull().default("platform"),
  // AES-256-GCM `<iv>:<tag>:<ciphertext>` (backup-destinations/encryption.util);
  // never returned by any endpoint — only `aiApiKeyLast4` is.
  aiApiKeyEncrypted: text("ai_api_key_encrypted"),
  aiApiKeyLast4: varchar("ai_api_key_last4", { length: 4 }),
  // The company's OWN Stripe secret/restricted key for card payments from the
  // invoice link (`card-payments` module), AES-256-GCM like the AI key; never returned.
  stripeSecretKeyEncrypted: text("stripe_secret_key_encrypted"),
  stripeAccountName: text("stripe_account_name"),
  cardPaymentsEnabled: boolean("card_payments_enabled").notNull().default(false),
  // EET 2.0 (0123, `src/eet/`, docs/eet.md): opt-in. The pokladní certifikát
  // (.p12 and its password as one JSON) is AES-256-GCM like the AI key and never
  // returned; only its public details are. Production has to be chosen explicitly.
  eetEnabled: boolean("eet_enabled").notNull().default(false),
  eetEnvironment: varchar("eet_environment", { length: 16 }).$type<"playground" | "production">().notNull().default("playground"),
  eetIdJednotky: varchar("eet_id_jednotky", { length: 9 }),
  eetIdPokl: varchar("eet_id_pokl", { length: 20 }),
  // Card payments taken at the counter or by the courier are kontaktní platby (§ 5), online ones are not.
  eetCardInPerson: boolean("eet_card_in_person").notNull().default(false),
  eetCertificateEncrypted: text("eet_certificate_encrypted"),
  eetCertificateInfo: jsonb("eet_certificate_info").$type<{ commonName: string | null; serialNumber: string; validFrom: string; validTo: string; issuer: string; fingerprint256: string }>(),
  // Last pořadové číslo dokladu handed out (unique per id_pokl, § 6 odst. 1 písm. d).
  eetLastPoradCis: integer("eet_last_porad_cis").notNull().default(0),
  // --- Company profile & invoice defaults (Settings -> Company) ---
  email: text("email"),
  phone: varchar("phone", { length: 32 }),
  website: text("website"),
  // e.g. "Fyzická osoba zapsaná v živnostenském rejstříku" / "C 1234 vedená u MS v Praze".
  registryNote: text("registry_note"),
  // ID datové schránky (7 chars). Public, so plain text; prefills the yearly přehled for ČSSZ.
  dataBoxId: varchar("data_box_id", { length: 7 }),
  // Offices the yearly and VAT filings go to (CZ code lists in
  // @faktur/cz-compliance cz-tax-offices / cz-social-offices); null = not set,
  // the files then leave them for EPO / the portal to ask (migration 0124).
  taxOffice: smallint("tax_office"),
  taxWorkplace: smallint("tax_workplace"),
  healthInsurer: varchar("health_insurer", { length: 3 }),
  socialOffice: smallint("social_office"),
  // An OSVČ's trvalý pobyt when it differs from the business address. The
  // tax office knows the person by it (§ 13 daňového řádu), so VAT filings of
  // a natural person use it in VetaP.
  residenceStreet: text("residence_street"),
  residenceCity: text("residence_city"),
  residencePostalCode: varchar("residence_postal_code", { length: 10 }),
  // Contact for VetaP of the filings, when it should not be printed on invoices like email/phone are.
  filingEmail: text("filing_email"),
  filingPhone: varchar("filing_phone", { length: 32 }),
  bankAccountSwift: varchar("bank_account_swift", { length: 11 }),
  defaultDueDays: integer("default_due_days").notNull().default(14),
  defaultPaymentMethod: paymentMethodEnum("default_payment_method").notNull().default("bank_transfer"),
  defaultNoteBelow: text("default_note_below"),
  /** Company logo printed on documents: base64 PNG/JPEG (≤ 512 kB), never returned by GET /tenants/me. */
  logoData: text("logo_data"),
  logoMime: varchar("logo_mime", { length: 32 }),
  // Which optional invoice-form fields start expanded, preset custom-field
  // labels, default "issued by"/place — see `tenants/invoice-form-prefs.ts`.
  invoiceFormPrefs: jsonb("invoice_form_prefs").notNull().default({}),
  // Settings → Country and documents (0155): the company's own choice for
  // country-dependent features (payment QR, e-invoice format…); a missing key
  // follows the country pack. See countryPrefsOf in @faktur/cz-compliance.
  countryPrefs: jsonb("country_prefs").notNull().default({}),
  // Emails to customers: subject/text templates, sender name, reply-to,
  // what to attach — see `tenants/email-prefs.ts`.
  emailPrefs: jsonb("email_prefs").notNull().default({}),
  // The company's own `{placeholders}` for emails and document notes — see `tenants/template-vars.ts`.
  templateVars: jsonb("template_vars").notNull().default([]),
  // Custom payment methods ({id,label,instructions}[]) offered in the invoice form.
  paymentMethods: jsonb("payment_methods").notNull().default([]),
  // Public business-card page at /p/<slug> — see `tenants/public-profile.ts`.
  publicProfile: jsonb("public_profile").notNull().default({}),
  // Dashboard sections the company switched off (`tenants/modules.ts`); missing = on.
  enabledModules: jsonb("enabled_modules").notNull().default({}),
  // Outgoing webhooks (Discord, Slack, or plain JSON) fired on the same events
  // as member notifications — see `integrations/webhooks.ts`.
  webhooks: jsonb("webhooks").notNull().default([]),
  // What AI assistants may do beyond the safe default (0160): { abilities: string[], contactIds: string[] | null }.
  // Owners and admins change it in Settings → Integrations → AI assistant; see src/mcp/assistant-abilities.ts.
  assistantPrefs: jsonb("assistant_prefs").notNull().default({}),
  // Own number pattern per document type ({"invoice": "{N}/{MM}/{YYYY}"});
  // null or a missing type = built-in `{series}{YYYY}-{NNNN}` (`tenants/number-formats.ts`).
  numberFormats: jsonb("number_formats"),
  // Report "Po zdanění": flat-rate expenses, tax and insurance rates, partners
  // and their shares; null = single-OSVČ defaults (`net-income/tax-model.ts`).
  taxModel: jsonb("tax_model"),
  // Abuse protection (`abuse/sending-guard.ts`): a suspended company can't send
  // and its share links show a notice; paused only blocks outgoing e-mail
  // (set automatically after repeated recipient reports, cleared by the operator).
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  suspensionReason: text("suspension_reason"),
  emailPausedAt: timestamp("email_paused_at", { withTimezone: true }),
  // Referral programme (migration 0044, `src/referrals/`): the invite code
  // (/signup?ref=CODE, created lazily) and which programme it pays out under.
  referralCode: varchar("referral_code", { length: 12 }),
  referralProgram: varchar("referral_program", { length: 16 }).$type<"friend" | "accountant">().notNull().default("friend"),
  // A plan paid with credits (`credit_ledger`), see ReferralsService.redeem.
  prepaidPlan: varchar("prepaid_plan", { length: 16 }),
  prepaidUntil: date("prepaid_until"),
  // Free trial of the top plan (0051, `billing/plan-access.ts`): granted once by
  // grant_welcome_trial (0085) and never cleared, so it can't be started twice.
  trialPlan: varchar("trial_plan", { length: 16 }),
  trialStartedAt: timestamp("trial_started_at", { withTimezone: true }),
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  // Smallest "days left" the ending reminder already went out for (3, 1, 0 = ended).
  trialRemindedDays: integer("trial_reminded_days"),
  // How the trial started (0086): 'welcome' (the IČO), 'card' (extended with a
  // card); null for promo codes and older trials. trial_withheld_at: an abuse
  // signal or a used IČO kept the no-card trial back, a card clears it.
  trialSource: varchar("trial_source", { length: 8 }).$type<"welcome" | "card">(),
  trialWithheldAt: timestamp("trial_withheld_at", { withTimezone: true }),
  // Plan limits apply (features above the plan turn read-only). False for
  // companies created before 0051, which keep everything as before.
  planEnforced: boolean("plan_enforced").notNull().default(false),
  // Plan and interval of the Stripe subscription, from the Checkout metadata.
  subscriptionPlan: varchar("subscription_plan", { length: 16 }),
  subscriptionInterval: varchar("subscription_interval", { length: 8 }).$type<"month" | "year">(),
  // The live Stripe subscription as the billing panel shows it (0063): written by
  // the webhook and after a change from the panel. cancel_at is set while the
  // subscription is due to end instead of renewing.
  stripeSubscriptionId: text("stripe_subscription_id"),
  subscriptionCurrency: varchar("subscription_currency", { length: 3 }).$type<CardCurrency>(),
  subscriptionPeriodEnd: timestamp("subscription_period_end", { withTimezone: true }),
  subscriptionCancelAt: timestamp("subscription_cancel_at", { withTimezone: true }),
  // The same for a Paddle subscription (0152, BILLING_PROVIDER=paddle). The
  // currency, period end and cancel_at columns above are shared.
  paddleCustomerId: text("paddle_customer_id"),
  paddleSubscriptionId: text("paddle_subscription_id"),
  // "Prepaid period ends in 14 / 3 days" (0063, PrepaidRemindersCron): the
  // smallest stage sent, valid only for the prepaid_until it was sent for.
  prepaidReminderUntil: date("prepaid_reminder_until"),
  prepaidRemindedDays: integer("prepaid_reminded_days"),
  // Fields a customer must fill in on a buyer-details link (0054): email, phone, ico, dic.
  // A link can carry its own list (invoices.buyer_details_required); this is the default.
  buyerDetailsRequired: text("buyer_details_required").array().notNull().default(sql`'{email,ico}'::text[]`),
  // Demo playground (0068, `src/demo/`): a fictional company that exists for
  // demo_expires_at - now. Its identity is locked by a trigger.
  isDemo: boolean("is_demo").notNull().default(false),
  demoExpiresAt: timestamp("demo_expires_at", { withTimezone: true }),
  demoKind: text("demo_kind").$type<"cz_vat_sro" | "cz_freelancer" | "cz_pausal" | "sk_vat_sro" | "sk_freelancer" | "sk_vat_freelancer" | "intl_company" | "intl_freelancer">(),
  // Classroom mode (0080, `src/classroom/`): a practice company of a class.
  // Always a demo tenant too; set only by classroom_join.
  classroomClassId: uuid("classroom_class_id"),
  // Billanta for platforms (0127, src/order-invoices/): a connected shop may
  // issue order invoices directly only while this is set. The person who
  // switched it on is the issuer on those invoices; null = drafts only.
  orderIssuingEnabledAt: timestamp("order_issuing_enabled_at", { withTimezone: true }),
  orderIssuingEnabledBy: uuid("order_issuing_enabled_by").references(() => users.id, { onDelete: "set null" }),
  // Over either limit an order still becomes an invoice, as a draft for review.
  orderIssuingDailyLimit: integer("order_issuing_daily_limit").notNull().default(50),
  // In the home currency; null = the default for it (order-issuing.ts).
  orderIssuingMaxAmount: numeric("order_issuing_max_amount", { precision: 14, scale: 2 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// users — NOT tenant-scoped (no tenant_id): a user can belong to multiple
// tenants via `tenant_memberships`. Auth.js/NextAuth (blueprint §2) owns the
// session/credential flow; this table is just the identity record.
//
// `name`/`emailVerified`/`image` are the columns `@auth/drizzle-adapter`'s
// standard Postgres adapter expects on the users table it manages (it reads
// `emailVerified`, not `email_verified`, at the JS/TS property level — the
// snake_case DB column name below is fine, Drizzle handles the mapping).
// `passwordHash` stays: the adapter itself never reads or writes it — it's
// only consulted by this app's own Credentials-provider logic — so it
// coexists with the adapter-managed columns without conflict.
// ---------------------------------------------------------------------------
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 320 }).notNull(),
    // Nullable: a user who only ever signs in via Google OAuth has no
    // local password hash.
    passwordHash: text("password_hash"),
    name: text("name"),
    emailVerified: timestamp("email_verified", { withTimezone: true }),
    image: text("image"),
    // Two-factor sign-in, managed by the frontend (apps/frontend/lib/two-factor.ts).
    // The secret is AES-GCM encrypted; recovery codes are SHA-256 hashes.
    totpSecret: text("totp_secret"),
    totpEnabledAt: timestamp("totp_enabled_at", { withTimezone: true }),
    totpRecoveryCodes: text("totp_recovery_codes").array(),
    totpLastStep: integer("totp_last_step"),
    // The password-less owner of a demo company (0068); deleted with it.
    isDemo: boolean("is_demo").notNull().default(false),
    // First-touch utm_* / referrer of the signup (0075), from the frontend's
    // billanta_src cookie; signup_source is its source alone, for counting.
    signupAttribution: jsonb("signup_attribution"),
    signupSource: varchar("signup_source", { length: 100 }),
    // Optional signup checkboxes (0079): keeps clients' books, teaches.
    managesClients: boolean("manages_clients").notNull().default(false),
    isTeacher: boolean("is_teacher").notNull().default(false),
    // "What's new" dot in the dashboard (0132): changelog entries published after this are unread.
    lastSeenChangelogAt: timestamp("last_seen_changelog_at", { withTimezone: true }),
    // Status e-mails about the user's own feedback items (0133); the unsubscribe link turns it off.
    feedbackEmails: boolean("feedback_emails").notNull().default(true),
    // Last successful sign-in (0147), stamped when the session is created; no IP or user agent kept. Read by the owner insights page.
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    emailUnique: uniqueIndex("users_email_unique").on(table.email),
  }),
);

// ---------------------------------------------------------------------------
// accounts / sessions / verification_tokens — Auth.js (`@auth/drizzle-
// adapter`) tables, standard Postgres adapter shape. Like `users` above,
// these are user-level identity data, NOT tenant-owned business data: a
// single user's OAuth accounts/sessions aren't scoped to any one tenant (the
// same user can hold memberships in several tenants via
// `tenant_memberships`, which IS tenant-scoped and RLS'd). None of these
// four tables carries a `tenant_id` column, and none has an RLS policy in
// `rls-policies.sql` — same category of exemption as `users` itself
// (identity-only, no tenant concept applies), NOT the same category as the
// `channel_links` exemption (which does have a `tenant_id` but is exempted
// for a chicken-and-egg bootstrap reason — see rls-policies.sql). See
// rls-policies.sql's "Deliberately EXCLUDED" section for the matching note.
// ---------------------------------------------------------------------------
export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refreshToken: text("refresh_token"),
    accessToken: text("access_token"),
    expiresAt: integer("expires_at"),
    tokenType: text("token_type"),
    scope: text("scope"),
    idToken: text("id_token"),
    sessionState: text("session_state"),
  },
  (table) => ({
    providerAccountUnique: uniqueIndex("accounts_provider_provider_account_id_unique").on(
      table.provider,
      table.providerAccountId,
    ),
  }),
);

export const sessions = pgTable("sessions", {
  sessionToken: text("session_token").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { withTimezone: true }).notNull(),
  // A user with 2FA on starts every session pending; entering a code clears
  // it and stamps two_factor_at (migration 0045).
  twoFactorPending: boolean("two_factor_pending").notNull().default(false),
  twoFactorAt: timestamp("two_factor_at", { withTimezone: true }),
  // When the sign-in happened (migration 0087); passwordless re-auth reads it.
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { withTimezone: true }).notNull(),
  },
  (table) => ({
    compositePk: primaryKey({ columns: [table.identifier, table.token] }),
  }),
);

// ---------------------------------------------------------------------------
// tenant_memberships — join table binding users to tenants with a role.
// Tenant-scoped: RLS'd.
// ---------------------------------------------------------------------------
export const tenantMemberships = pgTable(
  "tenant_memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: tenantRoleEnum("role").notNull().default("viewer"),
    // Per-area access overriding the role's defaults (null = role defaults),
    // see src/tenancy/permissions.ts.
    permissions: jsonb("permissions"),
    // This person's own quick-action tiles on the dashboard (null = defaults),
    // see src/dashboard/dashboard-tiles.ts for the shape.
    dashboardTiles: jsonb("dashboard_tiles"),
    // Which events reach this person and how (in-app/browser, email), plus
    // the weekly digest and quiet hours — see src/notifications/notification-prefs.ts.
    notificationPrefs: jsonb("notification_prefs").notNull().default({}),
    // Secret of this person's read-only calendar (iCal) and RSS feeds
    // (Settings → Integrace); null = feeds off. Resolved without a session
    // through `find_feed_owner` in drizzle/rls-policies.sql.
    feedToken: uuid("feed_token"),
    // Per area: 'all' = sees and edits the whole company; 'edit_own' = sees
    // it all, edits only own records; 'own' = sees only own records (their
    // clients, what they created and their clients' documents). Enforced by
    // RLS via app_scope() (0100, 0122). Ignored for owners and admins.
    contactScope: varchar("contact_scope", { length: 8 }).$type<RecordScope>().notNull().default("all"),
    invoiceScope: varchar("invoice_scope", { length: 8 }).$type<RecordScope>().notNull().default("all"),
    expenseScope: varchar("expense_scope", { length: 8 }).$type<RecordScope>().notNull().default("all"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    tenantUserUnique: uniqueIndex("tenant_memberships_tenant_user_unique").on(
      table.tenantId,
      table.userId,
    ),
    feedTokenUnique: uniqueIndex("tenant_memberships_feed_token_unique").on(table.feedToken),
  }),
);

// ---------------------------------------------------------------------------
// contacts — tenant-scoped counterparties (customers/suppliers).
// ---------------------------------------------------------------------------
export const contacts = pgTable("contacts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  ico: varchar("ico", { length: 20 }),
  dic: varchar("dic", { length: 20 }),
  taxIds: jsonb("tax_ids").$type<Record<string, string>>().notNull().default({}),
  legalName: text("legal_name").notNull(),
  // Added for the invoice-emailing / overdue-payment-reminder feature: both
  // `EmailService.sendInvoiceEmail`/`sendPaymentReminderEmail` need a real
  // recipient address, and neither the blueprint §4 representative schema
  // nor the original `contacts` table had one. Nullable — a contact created
  // without an email (e.g. from an AI voice draft, ARES lookup, or manual
  // entry before the email is known) simply can't be emailed yet;
  // `InvoicesService.sendInvoice`/`InvoiceRemindersCron` both check for this
  // explicitly rather than assuming it's always set.
  email: text("email"),
  // Filled in by the customer on a buyer-details link or typed by the user (0054); never printed.
  phone: text("phone"),
  // The person to deal with at the customer (0065). Copied onto each new
  // document (invoices.buyer_contact_person), where it can be changed.
  contactPerson: text("contact_person"),
  addressStreet: text("address_street"),
  addressCity: text("address_city"),
  // text since 0114: a sealed ZIP code (Důvěrný režim) is longer than 10.
  addressPostalCode: text("address_postal_code"),
  addressCountry: varchar("address_country", { length: 2 }).notNull().default("CZ"),
  aresVerifiedAt: timestamp("ares_verified_at", { withTimezone: true }),
  // Nullable tri-state on purpose: null = "unknown/unverified", never
  // defaulted to false — surfacing a confirmed false as unverified data
  // would be worse than surfacing "needs verification" (blueprint §6 step 7,
  // §1 ARES/ADISREG gap).
  isVatPayer: boolean("is_vat_payer"),
  // Starred customers are listed first in the contacts list and offered as
  // one-tap picks on a new invoice.
  isStarred: boolean("is_starred").notNull().default(false),
  // A private individual (no IČO/DIČ): the editor hides the company fields
  // and the invoice never prints them for this customer.
  isPerson: boolean("is_person").notNull().default(false),
  // Colour label shown as a dot next to the customer everywhere (CONTACT_COLORS); null = none.
  color: varchar("color", { length: 16 }),
  // Who the customer belongs to in the team (0100): defaults to whoever
  // created it. An access lock hides it, with its documents and payments,
  // from everyone the lock leaves out (0122, member_visibility).
  ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "set null" }),
  ...accessLockColumns(),
  // Private note about the customer (payment habits, contact person …); never printed or sent.
  internalNote: text("internal_note"),
  // Client portal link (/c/:portalToken) listing every issued document for this customer;
  // null = no portal. Unique index in migration 0030.
  portalToken: uuid("portal_token"),
  // The short key in the readable portal link (/c/{name}-{key}); resolves to
  // portalToken, which stays valid for links sent before. Set and cleared with
  // portalToken. Unique index in migration 0057.
  portalKey: text("portal_key"),
  // A name the user picked for the portal link instead of the customer's
  // name (/c/{slug}-{key}). Cosmetic like the rest of the prefix, so it is
  // not unique. Migration 0058.
  portalSlug: text("portal_slug"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// invoices — tenant-scoped. Carries the liability audit-trail fields from
// §9 (issuedByUserId/issuedAt/aiDraftReviewedAt) plus a few fields beyond the
// §4 "representative schema" list that are needed to actually implement §6
// step 8 ("storing raw transcript + extracted JSON + ARES match
// confidence") and step 10 (needs_attention flag) — called out inline.
// ---------------------------------------------------------------------------
/**
 * Extra bank accounts besides the primary one on `tenants` (e.g. an EUR
 * account for foreign invoices). Idea from faktorio (MIT, © Jiri Spac).
 */
export const tenantBankAccounts = pgTable("tenant_bank_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  label: text("label").notNull(),
  accountNumber: text("account_number"),
  bankCode: varchar("bank_code", { length: 4 }),
  iban: text("iban"),
  swift: varchar("swift", { length: 11 }),
  /** When set, invoices in this currency use this account automatically. */
  currency: varchar("currency", { length: 3 }),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // onDelete: "restrict" (not "cascade") deliberately — §8 notes CZ/SK tax
    // law requires ~10-year invoice retention; a tenant row must never be
    // deletable in a way that silently cascades away financial records.
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "restrict" }),
    // Nullable: a draft (status = pending_review) has no number yet — CZ/SK
    // law requires immutable sequential numbering allocated only at issue
    // time (blueprint §6 step 8).
    invoiceNumber: varchar("invoice_number", { length: 32 }),
    variableSymbol: varchar("variable_symbol", { length: 10 }),
    issueDate: timestamp("issue_date", { withTimezone: true, mode: "date" }),
    dueDate: timestamp("due_date", { withTimezone: true, mode: "date" }),
    currency: varchar("currency", { length: 3 }).notNull().default("CZK"),
    status: invoiceStatusEnum("status").notNull().default("draft"),
    source: invoiceSourceEnum("source").notNull().default("manual"),
    aiConfidenceScore: numeric("ai_confidence_score", { precision: 4, scale: 3 }),
    // --- Liability audit trail (blueprint §9) ---
    // The "Issue" button click is the legally significant moment a human
    // takes responsibility for the invoice content — tracked independently
    // from whenever an AI draft was originally produced.
    issuedByUserId: uuid("issued_by_user_id").references(() => users.id),
    // Whoever created the draft (0100, column default from app.current_user_id);
    // a member who sees only their own clients still sees what they made.
    createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    aiDraftReviewedAt: timestamp("ai_draft_reviewed_at", { withTimezone: true }),
    // --- Additions beyond the §4 list, needed for §6 step 8/10 ---
    // True if ARES lookup failed or extraction confidence was low; the
    // draft is still created (never silently dropped), just flagged for a
    // human to look at more carefully during review.
    needsAttention: boolean("needs_attention").notNull().default(false),
    // Verbatim { rawTranscript, extractedData, aresEnrichment } payload as
    // received from the AI microservice, kept for audit purposes alongside
    // the liability trail above — see InvoicesService.createDraft.
    rawAiPayload: jsonb("raw_ai_payload"),
    // --- Client-portal + email-reminder additions ---
    // Shareable, unguessable id for the no-auth client-portal view (a client
    // opens `/portal/invoices/:publicToken` without ever authenticating).
    // Deliberately a SEPARATE random value from `id`, not `id` itself: `id`s
    // are sequentially-ish generated uuids used internally in URLs/logs/FKs
    // throughout the app, so treating `id` as the public secret would mean
    // every internal reference doubles as a bearer credential. Looking an
    // invoice up by this column requires bypassing RLS via a narrow
    // SECURITY DEFINER function (see `get_public_invoice_view` in
    // rls-policies.sql) since no tenant context exists yet at that point —
    // same pattern as `find_tenant_id_by_stripe_customer_id`.
    publicToken: uuid("public_token").notNull().defaultRandom(),
    // The secret part of the readable link /i/{number}-{key} (12 base62 chars,
    // ~71 bits; public-links/public-link.ts). Only the key is looked up, the
    // prefix is cosmetic. Old /i/{publicToken} links keep working.
    publicKey: text("public_key").default(sql`gen_public_key()`),
    // The user's own name for this link (/i/web-redesign-{key}), replacing the
    // prefix from Settings → Faktury. Cosmetic and not unique. Migration 0058.
    publicSlug: text("public_slug"),
    // Set when the invoice is actually emailed/delivered to the contact;
    // null means "never sent" (e.g. still a draft, or issued but not yet
    // dispatched). Distinct from `issuedAt` — an invoice can be issued
    // (numbered, legally final) before it's sent.
    sentAt: timestamp("sent_at", { withTimezone: true }),
    lastReminderSentAt: timestamp("last_reminder_sent_at", { withTimezone: true }),
    reminderCount: integer("reminder_count").notNull().default(0),
    // Client-portal link analytics (bumped by `record_public_invoice_view`).
    publicViewCount: integer("public_view_count").notNull().default(0),
    publicFirstViewedAt: timestamp("public_first_viewed_at", { withTimezone: true }),
    publicLastViewedAt: timestamp("public_last_viewed_at", { withTimezone: true }),
    // --- Document details (what competitors' invoice forms carry) ---
    documentType: documentTypeEnum("document_type").notNull().default("invoice"),
    // Credit note -> corrected invoice; invoice -> the proforma/quote it came from.
    relatedInvoiceId: uuid("related_invoice_id").references((): AnyPgColumn => invoices.id, {
      onDelete: "restrict",
    }),
    // DUZP (datum uskutečnění zdanitelného plnění). Null = same as issue date.
    taxableSupplyDate: timestamp("taxable_supply_date", { withTimezone: true, mode: "date" }),
    paymentMethod: paymentMethodEnum("payment_method").notNull().default("bank_transfer"),
    // Custom method name / payment instructions printed instead of the built-in label.
    paymentMethodLabel: text("payment_method_label"),
    paymentInstructions: text("payment_instructions"),
    constantSymbol: varchar("constant_symbol", { length: 4 }),
    specificSymbol: varchar("specific_symbol", { length: 10 }),
    orderNumber: varchar("order_number", { length: 64 }),
    // Printed above / below the items; the internal note is never printed.
    noteAbove: text("note_above"),
    noteBelow: text("note_below"),
    internalNote: text("internal_note"),
    language: varchar("language", { length: 2 }).notNull().default("cs"),
    // Přenesená daňová povinnost (§92a ZDPH): VAT is not charged on the invoice.
    reverseCharge: boolean("reverse_charge").notNull().default(false),
    // Kód předmětu plnění for domestic reverse charge (REVERSE_CHARGE_CODES in
    // cz-compliance): kontrolní hlášení A.1 needs it per document. Null = not
    // chosen yet; the KH export then warns instead of guessing (migration 0056).
    reverseChargeCode: text("reverse_charge_code"),
    /** Home currency (CZK, EUR for SK companies) per 1 unit of `currency`, set at issue; null for the home currency. */
    exchangeRate: numeric("exchange_rate", { precision: 20, scale: 10 }),
    /** How `exchangeRate` was chosen at issue (exchange-rate-mode.ts); null = issued before the setting existed. */
    exchangeRateMode: text("exchange_rate_mode").$type<StoredRateMode>(),
    /** Day of the official list for the daily modes (ČNB, ECB, NBP…), the first day of the month or quarter for `hmrc_monthly` / `ustreasury_quarterly`, 1 January of the rate's year for `annual`; null otherwise. */
    exchangeRateDate: date("exchange_rate_date", { mode: "string" }),
    /** Account printed for payment; null = auto (matching currency, else the company's primary account). */
    bankAccountId: uuid("bank_account_id").references(() => tenantBankAccounts.id, { onDelete: "set null" }),
    // "Místo vystavení" and "Vystavil" (person) as printed on the document.
    issuePlace: text("issue_place"),
    issuedByName: text("issued_by_name"),
    // Free label/value pairs printed in the document header (Invoice Ninja's
    // custom fields): [{ label, value }].
    customFields: jsonb("custom_fields").$type<{ label: string; value: string; kind?: "text" | "amount" | "percent" | "formula"; internal?: boolean }[]>().notNull().default([]),
    // Quote accepted/rejected by the client from the portal link (Invoice
    // Ninja's "approve quote"): 'accepted' | 'rejected', null = no answer yet.
    clientResponse: varchar("client_response", { length: 16 }).$type<"accepted" | "rejected">(),
    clientRespondedAt: timestamp("client_responded_at", { withTimezone: true }),
    clientResponseName: text("client_response_name"),
    clientResponseNote: text("client_response_note"),
    // "Odběratel si doplní údaje sám" (migration 0042): a draft sent to the
    // customer to fill in their own billing details at /d/:buyerDetailsToken.
    // The token is a separate secret from `publicToken` and only works while
    // the document is a draft and nothing has been submitted yet; null = no
    // request open. `buyerDetailsOutcome` says what happened to the contact.
    // Text since 0054: new links get 12 base62 characters, older ones keep their UUID.
    buyerDetailsToken: text("buyer_details_token"),
    buyerDetailsRequestedAt: timestamp("buyer_details_requested_at", { withTimezone: true }),
    buyerDetailsRequestedBy: uuid("buyer_details_requested_by").references(() => users.id, { onDelete: "set null" }),
    buyerDetailsEmail: text("buyer_details_email"),
    buyerDetailsAutoIssue: boolean("buyer_details_auto_issue").notNull().default(false),
    buyerDetailsSubmittedAt: timestamp("buyer_details_submitted_at", { withTimezone: true }),
    buyerDetailsOutcome: jsonb("buyer_details_outcome").$type<BuyerDetailsOutcome>(),
    // Required fields for this link; null = the company's tenants.buyer_details_required.
    buyerDetailsRequired: text("buyer_details_required").array(),
    // Sum received so far (partial payments); the status flips to "paid" once it reaches the total.
    amountPaid: numeric("amount_paid", { precision: 14, scale: 2 }).notNull().default("0"),
    // Důvěrný režim, category "amounts": the document's totals sealed in the
    // browser (`enc:v1:`, under the document key). Set means every line item
    // holds its amounts in `invoice_line_items.enc_amounts` and placeholders
    // in the plain columns, so server sums of this document are 0, not real.
    encAmounts: text("enc_amounts"),
    // Sealed amounts (0117): "partly_paid" when the browser found the sealed
    // payments short of the total; null otherwise. The sums stay envelopes.
    sealedPaymentState: text("sealed_payment_state").$type<"partly_paid">(),
    // Sealed amounts: the plain sum the user allowed to be charged by card for
    // this one document (Stripe needs a number). Null = no card payment.
    cardAmount: numeric("card_amount", { precision: 14, scale: 2 }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    // POK of the latest confirmed EET record of this document (0123); the history is in eet_records.
    eetPok: varchar("eet_pok", { length: 39 }),
    // Locked by an owner/admin: opening it needs a fresh re-auth (src/invoices/invoice-lock.ts).
    // Lists, totals and exports still count it.
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    lockedBy: uuid("locked_by"),
    // Who else may see it (0122, member_visibility in rls-policies.sql).
    ...accessLockColumns(),
    // Kept by the payment provider (PayPal, Stripe, Wise…), in the invoice currency.
    paymentFees: numeric("payment_fees", { precision: 14, scale: 2 }).notNull().default("0"),
    // What actually landed on the account, in CZK; null = not recorded.
    receivedCzk: numeric("received_czk", { precision: 14, scale: 2 }),
    // Who this income belongs to in the "Po zdanění" report ({partnerId: weight});
    // null = the tax model's default shares. Internal, never printed.
    partnerShares: jsonb("partner_shares").$type<Record<string, number>>(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    // Supplier / buyer as printed on the document on its issue date (§29, §34–35
    // ZDPH): captured when the document leaves the draft stage, or taken from
    // the source document on import. Null = a draft, or issued before migration
    // 0040: renderers then read the live tenant / contact. See `invoices/party-snapshot.ts`.
    sellerSnapshot: jsonb("seller_snapshot"),
    buyerSnapshot: jsonb("buyer_snapshot"),
    // "Kontaktní osoba odběratele" printed in the buyer block (0065). Taken from
    // contacts.contact_person when the customer is picked, then the document's
    // own value: editing the contact later never changes it, so issued
    // documents keep what they were issued with without a snapshot key.
    buyerContactPerson: text("buyer_contact_person"),
    // The recurring schedule that made this document and the run it belongs
    // to (0146). Unique together, so a retried cron run can never make (or
    // issue and e-mail) a second invoice for the same run.
    recurringTemplateId: uuid("recurring_template_id").references((): AnyPgColumn => recurringInvoiceTemplates.id, {
      onDelete: "set null",
    }),
    recurringRunDate: date("recurring_run_date", { mode: "string" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    recurringRunUnique: uniqueIndex("invoices_recurring_run_unique")
      .on(table.recurringTemplateId, table.recurringRunDate)
      .where(sql`recurring_template_id IS NOT NULL`),
    // A given invoice number must be unique per tenant per (implied) year —
    // enforced together with invoice_number_sequences at issuance time; this
    // index guards against two concurrent issuances colliding.
    tenantInvoiceNumberUnique: uniqueIndex("invoices_tenant_invoice_number_unique").on(
      table.tenantId,
      table.invoiceNumber,
    ),
    publicTokenUnique: uniqueIndex("invoices_public_token_unique").on(table.publicToken),
    publicKeyUnique: uniqueIndex("invoices_public_key_unique").on(table.publicKey),
    buyerDetailsTokenUnique: uniqueIndex("invoices_buyer_details_token_unique").on(table.buyerDetailsToken),
  }),
);

/**
 * What a customer's own billing details did to the address book
 * (`invoices.buyerDetailsOutcome`): `existing` = matched a saved contact by
 * IČO/DIČ, `filled` = completed the contact already on the draft, `created` =
 * a new contact. `filled` lists the fields that were empty and got a value;
 * `conflicts` the ones that differ and were left unchanged.
 * `pending_seal` = a new contact for a company that encrypts contacts: the
 * answer waits in `pending` until a member's browser seals it, and
 * `contactId` is whatever the draft had (maybe none).
 */
export type BuyerDetailsOutcome = {
  mode: "existing" | "filled" | "created" | "pending_seal";
  contactId: string | null;
  pending?: {
    legalName: string;
    isPerson: boolean;
    email: string | null;
    phone: string | null;
    ico: string | null;
    dic: string | null;
    addressStreet: string | null;
    addressCity: string | null;
    addressPostalCode: string | null;
    addressCountry: string;
  };
  filled: string[];
  conflicts: { field: string; saved: string | null; submitted: string | null }[];
  autoIssue: "issued" | "sent" | "skipped" | "failed" | null;
  autoIssueError?: string | null;
};

// ---------------------------------------------------------------------------
// invoice_line_items — tenant-scoped.
// ---------------------------------------------------------------------------
/**
 * Files attached to an invoice (timesheet, contract, delivery note…), sent
 * along with the invoice email and/or listed in the client portal. Stored
 * base64 in the row like the logo — small files, no object store yet.
 */
export const invoiceAttachments = pgTable("invoice_attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  filename: varchar("filename", { length: 200 }).notNull(),
  mime: varchar("mime", { length: 100 }).notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  data: text("data").notNull(),
  /** Encrypted in the browser (migration 0112): file key, name and type sealed; `data` is ciphertext. */
  encMeta: text("enc_meta"),
  sendWithEmail: boolean("send_with_email").notNull().default(true),
  showInPortal: boolean("show_in_portal").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Payments of a document whose amounts are sealed (migration 0117). The sum,
 * fee and home-currency proceeds are one envelope under the document key
 * (`@faktur/cz-compliance` vault-payments.ts); the rest is plain.
 */
export const invoiceSealedPayments = pgTable("invoice_sealed_payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  /** Null: the sum carried over when the document's amounts were sealed. */
  paidAt: date("paid_at", { mode: "string" }),
  variableSymbol: text("variable_symbol"),
  bankTransactionId: uuid("bank_transaction_id").references((): AnyPgColumn => bankTransactions.id, { onDelete: "set null" }),
  encAmount: text("enc_amount").notNull(),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Files attached to an expense: the receipt or received invoice itself
 * (migration 0112). Plain, or encrypted in the browser like invoice
 * attachments; an encrypted row keeps placeholders in filename/mime.
 */
export const expenseAttachments = pgTable("expense_attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  expenseId: uuid("expense_id")
    .notNull()
    .references(() => expenses.id, { onDelete: "cascade" }),
  filename: varchar("filename", { length: 200 }).notNull(),
  mime: varchar("mime", { length: 100 }).notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  data: text("data").notNull(),
  encMeta: text("enc_meta"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** In-app notification feed per member ("Faktura 2026-0004 byla zaplacena"). */
export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  kind: varchar("kind", { length: 40 }).notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  body: text("body"),
  link: varchar("link", { length: 300 }),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const invoiceLineItems = pgTable("invoice_line_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  description: text("description").notNull(),
  quantity: numeric("quantity", { precision: 12, scale: 3 }).notNull().default("1"),
  // 4 decimals: a net price derived from a gross one ("prices incl. VAT")
  // must sum back to the exact gross total.
  unitPrice: numeric("unit_price", { precision: 14, scale: 4 }).notNull(),
  vatRate: numeric("vat_rate", { precision: 5, scale: 2 }),
  // "ks", "hod", "m²"… free text, printed next to the quantity.
  unit: varchar("unit", { length: 16 }),
  // Item / product code (SKU, EAN, catalogue number), printed as its own column.
  code: varchar("code", { length: 32 }),
  discountPercent: numeric("discount_percent", { precision: 5, scale: 2 }).notNull().default("0"),
  // Sealed quantity, unit price, VAT rate and discount (category "amounts");
  // the plain columns then hold SEALED_ITEM_PLACEHOLDER.
  encAmounts: text("enc_amounts"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// invoice_number_sequences — tenant-scoped. One row per (tenant, year);
// legally required sequential numbering (blueprint §4, §6 step 8/9).
// ---------------------------------------------------------------------------
export const invoiceNumberSequences = pgTable(
  "invoice_number_sequences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    // One counter per document series: "" invoices, "ZF" proformas,
    // "OD" credit notes, "NA" quotes (see invoice-numbering.util.ts).
    series: varchar("series", { length: 8 }).notNull().default(""),
    year: integer("year").notNull(),
    // 1–12 for a monthly counter (a pattern with {MM}), 0 for the yearly one.
    month: integer("month").notNull().default(0),
    lastNumber: integer("last_number").notNull().default(0),
  },
  (table) => ({
    tenantSeriesYearMonthUnique: uniqueIndex("invoice_number_sequences_tenant_series_year_month_unique").on(
      table.tenantId,
      table.series,
      table.year,
      table.month,
    ),
  }),
);

// ---------------------------------------------------------------------------
// subscription_plans — GLOBAL catalog table, not tenant-scoped, no RLS.
// Prices stored as integer minor units (halere/cents) to avoid float
// rounding issues.
// ---------------------------------------------------------------------------
export const subscriptionPlans = pgTable("subscription_plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  priceCzkMinor: integer("price_czk_minor").notNull(),
  priceEurMinor: integer("price_eur_minor").notNull(),
  // null = unlimited.
  invoiceLimit: integer("invoice_limit"),
  features: jsonb("features").notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// subscription_events — tenant-scoped. Webhook idempotency log (blueprint
// §5): every Stripe/GoPay event lands here, keyed by (provider,
// provider_event_id), BEFORE any side effect is processed.
// ---------------------------------------------------------------------------
export const subscriptionEvents = pgTable(
  "subscription_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    provider: billingProviderEnum("provider").notNull(),
    providerEventId: text("provider_event_id").notNull(),
    eventType: text("event_type").notNull(),
    rawPayload: jsonb("raw_payload").notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    providerEventUnique: uniqueIndex("subscription_events_provider_event_unique").on(
      table.provider,
      table.providerEventId,
    ),
  }),
);

// ---------------------------------------------------------------------------
// channel_links — tenant-scoped. Binds a Telegram/WhatsApp external user id
// to a tenant (blueprint §6 step 2).
// ---------------------------------------------------------------------------
export const channelLinks = pgTable(
  "channel_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    channel: channelTypeEnum("channel").notNull(),
    externalUserId: text("external_user_id"),
    // Shown in Settings → Kanály ("@username"), captured at activation.
    externalDisplayName: text("external_display_name"),
    linkingToken: text("linking_token"),
    isActive: boolean("is_active").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    channelExternalUserUnique: uniqueIndex(
      "channel_links_channel_external_user_unique",
    ).on(table.channel, table.externalUserId),
    linkingTokenUnique: uniqueIndex("channel_links_linking_token_unique").on(
      table.linkingToken,
    ),
  }),
);

// ---------------------------------------------------------------------------
// ares_cache — GLOBAL, not tenant-scoped, no RLS. ARES registry data is
// public and identical regardless of which tenant looked it up; caching it
// per-tenant would just multiply redundant calls against ARES's undocumented
// rate limit (blueprint §1 known gap, §6 step 7).
// ---------------------------------------------------------------------------
export const aresCache = pgTable("ares_cache", {
  ico: varchar("ico", { length: 20 }).primaryKey(),
  responsePayload: jsonb("response_payload").notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// sk_companies – GLOBAL, not tenant-scoped, no RLS. The active part of the
// Slovak register (RPO), loaded from its bulk export so the SK typeahead does
// not wait 3-9 s for the live RPO search (migration 0058,
// src/contacts/sk-companies/). The trigram index on name_norm lives only in
// the migration.
// ---------------------------------------------------------------------------
export const skCompanies = pgTable(
  "sk_companies",
  {
    rpoId: bigint("rpo_id", { mode: "number" }).primaryKey(),
    ico: varchar("ico", { length: 8 }).notNull(),
    name: text("name").notNull(),
    nameNorm: text("name_norm").notNull(),
    street: text("street"),
    city: text("city"),
    postalCode: varchar("postal_code", { length: 10 }),
    legalForm: varchar("legal_form", { length: 3 }),
    establishedOn: date("established_on", { mode: "string" }),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    icoIdx: index("sk_companies_ico_idx").on(table.ico),
  }),
);

/** Single row (id = 1): how far the sk_companies import got. */
export const skCompaniesSync = pgTable("sk_companies_sync", {
  id: smallint("id").primaryKey().default(1),
  initDate: date("init_date", { mode: "string" }),
  dailyDate: date("daily_date", { mode: "string" }),
  rowCount: integer("row_count").notNull().default(0),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  lastError: text("last_error"),
});

// ---------------------------------------------------------------------------
// tos_versions — GLOBAL, not tenant-scoped, no RLS. One row per published
// VOP/ToS version (blueprint §9).
// ---------------------------------------------------------------------------
export const tosVersions = pgTable(
  "tos_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    version: varchar("version", { length: 32 }).notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
    contentHash: text("content_hash").notNull(),
  },
  (table) => ({
    versionUnique: uniqueIndex("tos_versions_version_unique").on(table.version),
  }),
);

// ---------------------------------------------------------------------------
// tos_acceptances — tenant-scoped. Liability evidence trail (blueprint §9):
// every signup and every material VOP update requires a fresh, timestamped,
// logged acceptance.
// ---------------------------------------------------------------------------
export const tosAcceptances = pgTable("tos_acceptances", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  tosVersionId: uuid("tos_version_id")
    .notNull()
    .references(() => tosVersions.id),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  // Stored as text rather than the Postgres-native `inet` type for
  // portability across Drizzle versions in this scaffold — swap to a native
  // `inet` column later if IP-range querying is ever needed.
  ipAddress: varchar("ip_address", { length: 45 }),
});

// ---------------------------------------------------------------------------
// recurring_invoice_templates — tenant-scoped. A saved "issue an invoice
// like this every N weeks/months/quarters/years" template; a scheduler job
// (not implemented here) reads `is_active` templates whose `next_run_date`
// has arrived and creates a real draft invoice from the snapshot.
// ---------------------------------------------------------------------------
/** `recurring_invoice_templates.last_outcome`. `issued` = issued, but the e-mail waits or failed. */
export type RecurringRunOutcome = {
  invoiceId: string | null;
  runDate: string;
  result: "draft" | "issued" | "sent" | "skipped";
  reason?: string | null;
};

export const recurringInvoiceTemplates = pgTable("recurring_invoice_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  // Restrict, not cascade: a contact with an active recurring template
  // shouldn't be silently deletable out from under a standing billing
  // arrangement — same reasoning as `invoices.contactId`, just without the
  // 10-year legal-retention angle (this is a template, not an issued
  // document).
  contactId: uuid("contact_id")
    .notNull()
    .references(() => contacts.id, { onDelete: "restrict" }),
  frequency: recurringFrequencyEnum("frequency").notNull(),
  // e.g. frequency=monthly, intervalCount=2 => every 2 months.
  intervalCount: integer("interval_count").notNull().default(1),
  nextRunDate: timestamp("next_run_date", { withTimezone: true, mode: "date" }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull().default("CZK"),
  // Deliberate simplification vs. real relational `invoice_line_items`:
  // templates aren't real invoices yet (no invoice_id to hang line items
  // off), so the line-item shape is snapshotted as jsonb instead:
  // Array<{ description, quantity, unitPrice, vatRate }>. The scheduler job
  // that materializes a real invoice from this template is responsible for
  // copying these into proper `invoice_line_items` rows.
  lineItemsSnapshot: jsonb("line_items_snapshot").notNull().default(sql`'[]'::jsonb`),
  // Sealed totals copied as they are into every draft (category "amounts").
  encAmounts: text("enc_amounts"),
  // false = paused (also set once the schedule has ended or was deleted).
  isActive: boolean("is_active").notNull().default(true),
  // 0146. "draft": each run makes a draft for review. "auto": each run issues
  // the invoice and e-mails it, through the normal issue path, in the name of
  // `autoIssueUserId` (the member who switched it on and was allowed to issue
  // and send). Anything that stops a run from issuing leaves a draft and a
  // notification instead (schedule.ts `autoIssueSkip`).
  mode: varchar("mode", { length: 8 }).$type<"draft" | "auto">().notNull().default("draft"),
  autoIssueUserId: uuid("auto_issue_user_id").references(() => users.id, { onDelete: "set null" }),
  // The first run; its day of the month is the day every later run aims for
  // (the 31st runs on the last day of shorter months).
  startDate: timestamp("start_date", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  // Optional end: no run after this day, or after `maxRuns` invoices.
  endDate: timestamp("end_date", { withTimezone: true, mode: "date" }),
  maxRuns: integer("max_runs"),
  runsCount: integer("runs_count").notNull().default(0),
  // Days from the run to the due date; null = the company's default.
  dueInDays: integer("due_in_days"),
  // Deleted from the list. The row stays so generated invoices keep their link.
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  // What the last run did: { invoiceId, result: draft|issued|sent|skipped, reason? }.
  lastOutcome: jsonb("last_outcome").$type<RecurringRunOutcome>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// expenses — tenant-scoped incoming invoices / cost records. Like
// `invoices`, these are real accounting documents subject to CZ/SK
// retention requirements (blueprint §8), so `tenantId` uses `onDelete:
// "restrict"` rather than "cascade" for the same reason `invoices` does.
// ---------------------------------------------------------------------------
export const expenses = pgTable("expenses", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  // Nullable + "set null" on delete: not every expense has a matched
  // contact record (e.g. a one-off receipt from a supplier never entered as
  // a contact), and losing the contact match later shouldn't take the
  // expense record down with it — `supplierNameRaw` is the fallback.
  supplierContactId: uuid("supplier_contact_id").references(() => contacts.id, {
    onDelete: "set null",
  }),
  supplierNameRaw: text("supplier_name_raw"),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  vatRate: numeric("vat_rate", { precision: 5, scale: 2 }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull().default("CZK"),
  expenseDate: timestamp("expense_date", { withTimezone: true, mode: "date" }).notNull(),
  category: text("category"),
  receiptFileUrl: text("receipt_file_url"),
  // Whoever entered it (0100, column default from app.current_user_id).
  createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
  // Who else may see it (0122).
  ...accessLockColumns(),
  // The supplier's own document number and payment details as printed on
  // the received invoice (typed in, or read by AI from a photo/PDF).
  documentNumber: varchar("document_number", { length: 64 }),
  variableSymbol: varchar("variable_symbol", { length: 10 }),
  supplierIco: varchar("supplier_ico", { length: 20 }),
  /** Supplier's DIČ — the VAT control statement (KH, B.2) lists received documents by it. */
  supplierDic: varchar("supplier_dic", { length: 20 }),
  /** Home currency (CZK, EUR for SK companies) per 1 unit of `currency`; null for the home currency (looked up when missing). */
  exchangeRate: numeric("exchange_rate", { precision: 20, scale: 10 }),
  // Received in domestic reverse charge (§92a ZDPH): the supplier charged no
  // VAT, so `amount` is the net and the company self-assesses `vatRate` on
  // it (DPHDP3 ř. 10/11, deduction ř. 43/44, KH B.1). Migration 0058.
  reverseCharge: boolean("reverse_charge").notNull().default(false),
  /** Kód předmětu plnění for KH B.1 (REVERSE_CHARGE_CODES); null = not chosen, the export warns. */
  reverseChargeCode: text("reverse_charge_code"),
  dueDate: timestamp("due_date", { withTimezone: true, mode: "date" }),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  note: text("note"),
  /** Created by a bank rule from a payment and not checked by a person yet (migration 0091). */
  needsReview: boolean("needs_review").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// api_keys — tenant-scoped credentials for the public API (blueprint-
// adjacent, new surface). Only `key_prefix` (for UI identification, e.g.
// "fk_live_ab12...") and a `key_hash` are ever stored — the plaintext key is
// shown to the user exactly once at creation time and never persisted.
// ---------------------------------------------------------------------------
export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyPrefix: text("key_prefix").notNull(),
    keyHash: text("key_hash").notNull(),
    // e.g. ['invoices:write', 'invoices:read'].
    scopes: text("scopes").array().notNull().default(sql`'{}'::text[]`),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Soft-revocation: keys are marked revoked, never deleted, so a leaked/
    // rotated key's audit trail (name, prefix, last use) survives revocation.
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => ({
    keyHashUnique: uniqueIndex("api_keys_key_hash_unique").on(table.keyHash),
  }),
);

// ---------------------------------------------------------------------------
// bank_statement_imports — tenant-scoped. One row per uploaded CSV/MT940
// bank-statement file; `bank_transactions` rows below hang off it.
// ---------------------------------------------------------------------------
export const bankStatementImports = pgTable("bank_statement_imports", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  source: bankStatementSourceEnum("source").notNull(),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// bank_transactions — tenant-scoped. Individual statement lines, optionally
// reconciled against an issued invoice (`matchedInvoiceId`) for automated
// payment tracking.
// ---------------------------------------------------------------------------
export const bankTransactions = pgTable("bank_transactions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  importId: uuid("import_id")
    .notNull()
    .references(() => bankStatementImports.id, { onDelete: "cascade" }),
  transactionDate: timestamp("transaction_date", {
    withTimezone: true,
    mode: "date",
  }).notNull(),
  /** The exact moment, when the source sends one; orders payments within a day. */
  occurredAt: timestamp("occurred_at", { withTimezone: true, mode: "date" }),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull().default("CZK"),
  variableSymbol: text("variable_symbol"),
  /** KS and SS as the bank sent them (migration 0096); a draft made from the payment takes them over. */
  constantSymbol: text("constant_symbol"),
  specificSymbol: text("specific_symbol"),
  counterpartyAccount: text("counterparty_account"),
  counterpartyName: text("counterparty_name"),
  // Nullable + "set null": an invoice being deleted/renumbered shouldn't
  // take the underlying bank-statement row down with it — the transaction
  // itself is a fact about the tenant's real bank account regardless of
  // reconciliation state.
  matchedInvoiceId: uuid("matched_invoice_id").references(() => invoices.id, {
    onDelete: "set null",
  }),
  status: bankTransactionStatusEnum("status").notNull().default("unmatched"),
  // Bank-side movement id (e.g. Fio "ID pohybu") for synced rows; unique per
  // tenant so a re-sync of an overlapping period inserts nothing twice.
  // Uploaded camt.053/GPC rows carry the bank's reference when the file has
  // one ("camt:…", "gpc:…"); null for CSV imports.
  externalId: text("external_id"),
  /** Fee kept by the payment provider (PayPal), in `currency`. Null for bank rows. */
  fee: numeric("fee", { precision: 14, scale: 2 }),
  /** What arrived after PayPal converted the payment (fee and rate applied), in `net_currency`. Migration 0089. */
  netAmount: numeric("net_amount", { precision: 14, scale: 2 }),
  netCurrency: varchar("net_currency", { length: 3 }),
  /**
   * When PayPal converted a payment held on a foreign balance (usually at a
   * withdrawal). Null when it converted on arrival or never. Migration 0106.
   */
  netAt: timestamp("net_at", { withTimezone: true, mode: "date" }),
  /** The payer's note ("zpráva pro příjemce"), shown for manual review. Migration 0063. */
  message: text("message"),
  /** The bank rule that ignored this payment or drafted its expense/invoice (migration 0091). */
  appliedRuleId: uuid("applied_rule_id").references((): AnyPgColumn => bankRules.id, { onDelete: "set null" }),
  /** An outgoing payment a bank rule turned into an expense draft (migration 0091). */
  matchedExpenseId: uuid("matched_expense_id").references(() => expenses.id, { onDelete: "set null" }),
  /**
   * The other leg of the company's own transfer: a PayPal withdrawal and the
   * bank credit it became point at each other, and both stay "ignored" so
   * neither counts as income (migration 0097).
   */
  transferPairId: uuid("transfer_pair_id").references((): AnyPgColumn => bankTransactions.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// bank_rules – tenant-scoped. "Pravidla pro platby": what to do with a bank
// payment no invoice matched (ignore it, or turn it into an expense or
// invoice draft to review). Lower `position` runs first and the first rule
// that fits wins. `conditions` has the shape `ruleConditionsSchema` in
// src/bank-reconciliation/bank-rules.ts validates. Migration 0091.
// `import_only` rules instead decide which PSD2 movements are stored at all
// (migration 0099, which replaced bank_connections.import_filter).
// ---------------------------------------------------------------------------
export const bankRules = pgTable(
  "bank_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    position: integer("position").notNull().default(0),
    conditions: jsonb("conditions").notNull(),
    action: varchar("action", { length: 32 }).notNull(),
    /** draft_expense: category of the new expense. */
    expenseCategory: text("expense_category"),
    /** draft_invoice: bill this contact instead of looking up the payer. */
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    /**
     * import_only: the connection the rule is for; null means every PSD2
     * connection. Payments do not record their connection, so the other
     * actions cannot be scoped. Cascade: a rule about a deleted account must
     * not start filtering the others. Migration 0099.
     */
    connectionId: uuid("connection_id").references((): AnyPgColumn => bankConnections.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    tenantPositionIdx: index("bank_rules_tenant_position_idx").on(table.tenantId, table.position),
  }),
);

// ---------------------------------------------------------------------------
// "Důvěrný režim" (migration 0101) — tenant-scoped. The browser encrypts item
// descriptions and invoice notes with a per-company data key; these tables
// hold only that key wrapped per member (vault password or passkey PRF) and
// by the recovery code. See `@faktur/cz-compliance` confidential.ts.
// ---------------------------------------------------------------------------
export const tenantVaults = pgTable("tenant_vaults", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  /** A known text sealed with the data key: lets a browser check an unwrapped key. */
  keyCheck: text("key_check").notNull(),
  /** The invoice editor encrypts new documents by default. */
  sealNew: boolean("seal_new").notNull().default(true),
  /** What the company encrypts (`VaultCategory`); only "texts" is implemented so far. */
  categories: text("categories").array().notNull().default(["texts"]),
  /**
   * Sending an encrypted document whose e-mail should carry its PDF, which the
   * server cannot render: "link_now" sends the link e-mail and queues the PDF
   * for a browser, "wait" holds the whole e-mail until a browser sends it with
   * the PDF, "link_only" sends the link e-mail and nothing more.
   */
  emailMode: varchar("email_mode", { length: 16 }).notNull().default("link_now").$type<"link_now" | "wait" | "link_only">(),
  /** A browser with the vault unlocked sends the queue without a click (the PDF still passes the server once). */
  autoSendPdf: boolean("auto_send_pdf").notNull().default(false),
  enabledBy: uuid("enabled_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const vaultKeyWraps = pgTable("vault_key_wraps", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenantVaults.tenantId, { onDelete: "cascade" }),
  /** Null for the company's recovery-code wrap. */
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
  kind: varchar("kind", { length: 16 }).notNull().$type<"password" | "recovery" | "passkey">(),
  kdf: varchar("kdf", { length: 16 }).notNull().$type<"pbkdf2-sha256" | "hkdf-sha256">(),
  iterations: integer("iterations"),
  salt: text("salt").notNull(),
  iv: text("iv").notNull(),
  wrappedKey: text("wrapped_key").notNull(),
  /** Passkey wraps: the WebAuthn credential id (base64url) to ask the authenticator for. */
  credentialId: text("credential_id"),
  /**
   * Passkey wraps that can confirm a step-up: the credential's public key
   * (SPKI DER, base64url), its COSE algorithm (-7 ES256, -257 RS256) and the
   * last signature counter. Null on passkeys added before 0113: those only unlock.
   */
  publicKey: text("public_key"),
  publicKeyAlg: integer("public_key_alg"),
  signCount: bigint("sign_count", { mode: "number" }).notNull().default(0),
  label: text("label"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// webauthn_challenges – tenant-scoped. One challenge per passkey step-up
// attempt, tied to the member, short-lived and deleted when used, so an
// assertion can't be replayed (src/vault/passkey-step-up.ts).
// ---------------------------------------------------------------------------
export const webauthnChallenges = pgTable(
  "webauthn_challenges",
  {
    challenge: text("challenge").primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ userIdx: index("webauthn_challenges_user_idx").on(t.userId) }),
);

// ---------------------------------------------------------------------------
// vault_email_queue – tenant-scoped. E-mails of an encrypted document that
// should carry its PDF, which only a browser with the vault unlocked can
// render. A row holds no text of the document, only what to send to whom;
// the PDF itself passes through the server once and is never stored.
// ---------------------------------------------------------------------------
export const vaultEmailQueue = pgTable(
  "vault_email_queue",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    /** "invoice": nothing was sent yet; "invoice_pdf": the link e-mail went out, this is the PDF follow-up. */
    kind: varchar("kind", { length: 16 }).notNull().$type<"invoice" | "invoice_pdf">(),
    recipient: text("recipient").notNull(),
    /** The customer already had the document: the e-mail says it replaces the earlier copy. */
    corrected: boolean("corrected").notNull().default(false),
    status: varchar("status", { length: 12 }).notNull().default("waiting").$type<"waiting" | "sent" | "dismissed">(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    doneBy: uuid("done_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => ({
    waitingOnce: uniqueIndex("vault_email_queue_waiting_once").on(t.tenantId, t.invoiceId).where(sql`${t.status} = 'waiting'`),
  }),
);

// ---------------------------------------------------------------------------
// bank_connections — tenant-scoped. Read-only bank API tokens (Fio for now)
// that the hourly sync uses to pull incoming payments automatically. The
// token is stored encrypted and never returned by the API.
// ---------------------------------------------------------------------------
export const bankConnections = pgTable("bank_connections", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  provider: text("provider").$type<"fio" | "enable_banking" | "paypal" | "stripe">().notNull().default("fio"),
  label: text("label"),
  /** Fio API token, PayPal `{clientId, secret, sandbox}` JSON or a Stripe restricted key (encrypted). Null for PSD2 connections. */
  tokenEncrypted: text("token_encrypted"),
  /** PSD2: `pending` until the bank redirects back, `expired` once consent runs out. */
  status: text("status").$type<"pending" | "active" | "expired">().notNull().default("active"),
  bankName: text("bank_name"),
  bankCountry: varchar("bank_country", { length: 2 }),
  /** PSD2: random value sent through the bank redirect, cleared once used. */
  authState: text("auth_state"),
  externalSessionId: text("external_session_id"),
  externalAccountId: text("external_account_id"),
  consentExpiresAt: timestamp("consent_expires_at", { withTimezone: true }),
  /**
   * PSD2: the smallest "expires in N days" warning already sent (7 or 1),
   * null until the first one. Renewing the consent clears it. Migration 0119.
   */
  consentWarnedDays: smallint("consent_warned_days"),
  accountNumber: text("account_number"),
  enabled: boolean("enabled").notNull().default(true),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  lastError: text("last_error"),
  /** Fio: highest "ID pohybu" stored, where `set-last-id` rewinds Fio's cursor to. Migration 0063. */
  fioLastId: bigint("fio_last_id", { mode: "number" }),
  /** Fio: whether Fio's server-side cursor is known to sit at `fioLastId` (false until set-last-id/-date ran). */
  fioCursorReady: boolean("fio_cursor_ready").notNull().default(false),
  /** Last call to the provider with this token; Fio refuses a second one within 30 s. */
  lastRequestAt: timestamp("last_request_at", { withTimezone: true }),
  /**
   * PayPal only: unmatched payments from this moment on become invoice
   * drafts; older ones are taken as invoiced already. Migration 0089.
   */
  autoDraftFrom: timestamp("auto_draft_from", { withTimezone: true }),
  /**
   * Deprecated: read by nothing since migration 0099 turned each value into an
   * import_only bank rule scoped to this connection. Kept so the previous
   * release still finds it on a rollback; drop it in a later migration.
   */
  importFilter: text("import_filter"),
  /** PSD2: the account's currency, which tells apart sub-accounts sharing an IBAN. Migration 0098. */
  currency: varchar("currency", { length: 3 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// marketplace_connections / marketplace_orders: paid marketplace orders
// (Allegro, Kaufland, eMAG) turned into invoices (`src/marketplaces/`),
// migration 0129. A connection holds the seller's encrypted credentials and
// the sync cursor. Every order seen gets one marketplace_orders row, and its
// unique key is what keeps an order from being invoiced twice.
// ---------------------------------------------------------------------------
export type MarketplaceId = "allegro" | "kaufland" | "emag";

export const marketplaceConnections = pgTable(
  "marketplace_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    marketplace: text("marketplace").$type<MarketplaceId>().notNull(),
    label: text("label"),
    /** Allegro: the sandbox environment instead of allegro.pl. */
    sandbox: boolean("sandbox").notNull().default(false),
    /** eMAG: ro | hu | bg. Kaufland: one storefront (cz, sk, de…) or null for all. */
    region: varchar("region", { length: 8 }),
    /** `pending` until Allegro's OAuth redirect comes back, `error` once the credentials stop working. */
    status: text("status").$type<"pending" | "active" | "error">().notNull().default("pending"),
    /** JSON with the tokens or keys, encrypted like bank tokens. Never returned by the API. */
    credentialsEncrypted: text("credentials_encrypted"),
    /** Allegro: random value sent through the OAuth redirect, cleared once used. */
    authState: text("auth_state"),
    externalAccountId: text("external_account_id"),
    /** Adapter-specific position: Allegro's last order event id, an ISO time for the others. */
    cursor: text("cursor"),
    enabled: boolean("enabled").notNull().default(true),
    /** Off by default; only an owner or admin may turn it on (`autoIssueUserId` records who). */
    autoIssue: boolean("auto_issue").notNull().default(false),
    autoIssueDailyCap: integer("auto_issue_daily_cap").notNull().default(20),
    /** Recorded as `issued_by` on auto-issued invoices. */
    autoIssueUserId: uuid("auto_issue_user_id").references(() => users.id, { onDelete: "set null" }),
    /** The company is registered for OSS: EU B2C orders from other countries get the buyer country's rate. */
    ossEnabled: boolean("oss_enabled").notNull().default(false),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    tenantIdx: index("marketplace_connections_tenant_idx").on(table.tenantId),
  }),
);

export const marketplaceOrders = pgTable(
  "marketplace_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id").references(() => marketplaceConnections.id, { onDelete: "set null" }),
    marketplace: text("marketplace").$type<MarketplaceId>().notNull(),
    externalOrderId: varchar("external_order_id", { length: 64 }).notNull(),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    outcome: text("outcome").$type<"drafted" | "issued" | "skipped" | "failed">().notNull(),
    /** Stable codes (marketplace-mapping.ts) for why the order needs a human look. */
    reviewReasons: text("review_reasons").array().notNull().default(sql`'{}'::text[]`),
    /** Why auto-issue fell back to a draft (cap reached, review needed, issue failed). */
    autoIssueNote: text("auto_issue_note"),
    uploadStatus: text("upload_status")
      .$type<"not_needed" | "pending" | "uploaded" | "failed" | "unsupported">()
      .notNull()
      .default("not_needed"),
    uploadError: text("upload_error"),
    externalDocumentId: text("external_document_id"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }),
    orderTotal: numeric("order_total", { precision: 14, scale: 2 }),
    currency: varchar("currency", { length: 3 }),
    orderedAt: timestamp("ordered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    orderUnique: uniqueIndex("marketplace_orders_order_unique").on(table.tenantId, table.marketplace, table.externalOrderId),
    invoiceIdx: index("marketplace_orders_invoice_idx").on(table.invoiceId),
  }),
);

// ---------------------------------------------------------------------------
// backup_destinations — tenant-scoped, tenant-configurable APPLICATION-LEVEL
// export destinations (`src/backup-destinations/`). NOT the platform-wide
// `apps/backup` pg_dump-to-founder's-Drive sidecar (whole-database, admin-
// only, ops/disaster-recovery) — see README.md's "Per-tenant backup
// destinations" section for the full distinction between the two features.
// Each row is one destination a tenant OWNER connected for THEIR OWN data
// (queried through the normal RLS-scoped path, never a raw DB dump) to be
// periodically exported to.
// ---------------------------------------------------------------------------
export const backupDestinations = pgTable("backup_destinations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  type: backupDestinationTypeEnum("type").notNull(),
  schedule: backupScheduleEnum("schedule").notNull().default("weekly"),
  isActive: boolean("is_active").notNull().default(true),
  // Holds EITHER the Google Drive OAuth refresh token (type = google_drive)
  // OR the webhook HMAC secret (type = webhook) — AES-256-GCM ciphertext
  // (IV + auth tag + ciphertext, see `encryption.util.ts`), NEVER plaintext.
  // Unlike `api_keys.key_hash` (one-way — only ever needs to be *verified*),
  // this needs to be DECRYPTABLE later (a refresh token must be presented to
  // Google again; a webhook secret must be used to compute an HMAC), so a
  // one-way hash cannot substitute for encryption here — see that file's
  // doc comment for the full reasoning and `BACKUP_CONFIG_ENCRYPTION_KEY`.
  configEncrypted: text("config_encrypted"),
  // NOT secret — the destination URL itself, only used when type = webhook.
  webhookUrl: text("webhook_url"),
  // NOT secret — only used when type = google_drive.
  googleDriveFolderId: text("google_drive_folder_id"),
  // type = sftp: where to upload. Auth is the generated key in
  // `config_encrypted` (its public half below, to paste into authorized_keys)
  // or a password stored there instead. The host key fingerprint is pinned on
  // the first successful connection, later mismatches fail the run.
  sftpHost: text("sftp_host"),
  sftpPort: integer("sftp_port"),
  sftpUsername: text("sftp_username"),
  sftpPath: text("sftp_path"),
  sftpPublicKey: text("sftp_public_key"),
  sftpHostFingerprint: text("sftp_host_fingerprint"),
  // Optional age encryption of uploaded files: a public key (`age1…`, only the
  // company can decrypt) or a passphrase (AES-GCM encrypted like the secrets).
  encryptionRecipient: text("encryption_recipient"),
  encryptionPassphraseEncrypted: text("encryption_passphrase_encrypted"),
  // json | sqlite | zip; null = the type's historical default (`backup-format.ts`).
  format: text("format"),
  // Keep only the newest N backup files at the target; null keeps everything.
  retentionCount: integer("retention_count"),
  // Non-secret provider settings: s3 {endpoint, region, bucket, prefix,
  // pathStyle}, github {owner, repo}. Keys and tokens go to config_encrypted.
  settings: jsonb("settings").$type<Record<string, unknown>>(),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  // e.g. "success", or an error message string when the last run failed —
  // see `backup_runs` below for the full per-run history/audit trail this
  // single column can't hold on its own.
  lastRunStatus: text("last_run_status"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

// ---------------------------------------------------------------------------
// backup_artifacts – a webhook destination's ZIP backup waiting to be
// downloaded. The webhook gets only a signed notification with a short-lived
// signed link (`download-token.util.ts`); the file stays here until the link
// expires, then the hourly backup cron deletes it.
// ---------------------------------------------------------------------------
export const backupArtifacts = pgTable("backup_artifacts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  destinationId: uuid("destination_id")
    .notNull()
    .references(() => backupDestinations.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  contentType: text("content_type").notNull(),
  content: bytea("content").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  sha256: text("sha256").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// backup_runs — tenant-scoped history log, one row per export attempt
// (scheduled or manual "run now"), so a tenant can see their own export
// history/troubleshoot a failure rather than only ever seeing the single
// latest status on `backup_destinations.last_run_status`.
// ---------------------------------------------------------------------------
export const backupRuns = pgTable("backup_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  destinationId: uuid("destination_id")
    .notNull()
    .references(() => backupDestinations.id, { onDelete: "cascade" }),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  status: text("status").notNull(),
  errorMessage: text("error_message"),
  // How many invoices/contacts/etc. rows were included in the export bundle
  // — for the tenant's own visibility, not enforced/validated against
  // anything.
  recordCount: integer("record_count"),
});

// ---------------------------------------------------------------------------
// invoice_templates — tenant-scoped reusable invoice blueprints ("Monthly
// retainer", "Website maintenance"…). Optional default customer; line items
// snapshotted as jsonb like recurring_invoice_templates. Used from the
// template gallery, dashboard tiles, `?template=` on the form, and bulk
// invoicing (one draft per chosen customer).
// ---------------------------------------------------------------------------
export const invoiceTemplates = pgTable("invoice_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  // An emoji shown on the gallery card.
  icon: varchar("icon", { length: 16 }),
  contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
  documentType: documentTypeEnum("document_type").notNull().default("invoice"),
  currency: varchar("currency", { length: 3 }).notNull().default("CZK"),
  dueInDays: integer("due_in_days"),
  paymentMethod: paymentMethodEnum("payment_method").notNull().default("bank_transfer"),
  noteAbove: text("note_above"),
  noteBelow: text("note_below"),
  // Array<{ description, quantity, unit, unitPrice, vatRate, discountPercent }>
  lineItems: jsonb("line_items").notNull().default(sql`'[]'::jsonb`),
  usageCount: integer("usage_count").notNull().default(0),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// tenant_invitations — tenant-scoped. An owner/admin invites someone (e.g.
// their accountant) by email; only a sha256 of the emailed token is stored.
// Accepting happens before the invitee has any membership, so it goes
// through the SECURITY DEFINER `accept_tenant_invitation` (rls-policies.sql).
// ---------------------------------------------------------------------------
export const tenantInvitations = pgTable(
  "tenant_invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: tenantRoleEnum("role").notNull().default("accountant"),
    // Copied onto the membership when accepted.
    permissions: jsonb("permissions"),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    invitedByUserId: uuid("invited_by_user_id").references(() => users.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    tokenHashUnique: uniqueIndex("tenant_invitations_token_hash_unique").on(table.tokenHash),
  }),
);

// ---------------------------------------------------------------------------
// outbound_emails — one row per e-mail sent to a customer (invoice, reminder),
// counted for the daily sending caps in `abuse/sending-guard.ts`. Tenant-scoped.
// ---------------------------------------------------------------------------
export const outboundEmails = pgTable("outbound_emails", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  recipient: text("recipient").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// email_outbox — every e-mail the backend sends, written first and delivered
// by `EmailOutboxWorker` with retries (src/email/). Tenant-scoped: the app
// inserts and merges rows under RLS; the cross-tenant worker only claims and
// finishes rows through SECURITY DEFINER functions (migration 0049).
// Indexes and CHECKs live in the migration.
// ---------------------------------------------------------------------------
/** `contentId`: an inline image the HTML shows as `cid:<id>` (the payment QR). */
export type OutboxAttachment = { filename: string; contentType?: string; content: string; contentId?: string };
export type OutboxItem = { kind: string; title: string; body?: string | null; url?: string | null; at: string };

export const emailOutbox = pgTable("email_outbox", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Null = an account e-mail (password reset, e-mail change) queued by the
  // frontend through enqueue_account_email (migration 0059). No tenant
  // context can see those rows.
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
  // The member it goes to (notifications, digest); null for customers and invitees.
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  kind: varchar("kind", { length: 40 }).notNull(),
  // transactional | notification | digest | newsletter – decides quiet hours, batching and List-Unsubscribe.
  category: varchar("category", { length: 16 }).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 200 }).notNull(),
  batchKey: varchar("batch_key", { length: 120 }),
  recipient: varchar("recipient", { length: 320 }).notNull(),
  fromName: text("from_name"),
  replyTo: text("reply_to"),
  bcc: text("bcc"),
  subject: varchar("subject", { length: 300 }).notNull(),
  html: text("html").notNull(),
  textBody: text("text_body").notNull(),
  headers: jsonb("headers").$type<Record<string, string>>().notNull().default({}),
  // Base64 content; cleared once sent.
  attachments: jsonb("attachments").$type<OutboxAttachment[]>(),
  // Batched notifications merged into this row.
  items: jsonb("items").$type<OutboxItem[]>(),
  status: varchar("status", { length: 12 }).notNull().default("queued"),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(6),
  sendAfter: timestamp("send_after", { withTimezone: true }).notNull().defaultNow(),
  // The worker drops a queued row past this (its link has expired).
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  lastError: text("last_error"),
  providerMessageId: varchar("provider_message_id", { length: 100 }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// email_suppressions — GLOBAL list of addresses that hard-bounced or marked
// our mail as spam (Resend webhook). RLS on with no policy: only the
// SECURITY DEFINER functions of migration 0049 read or write it.
// ---------------------------------------------------------------------------
export const emailSuppressions = pgTable("email_suppressions", {
  address: varchar("address", { length: 320 }).primaryKey(),
  reason: varchar("reason", { length: 16 }).notNull(),
  detail: text("detail"),
  providerMessageId: varchar("provider_message_id", { length: 100 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// abuse_reports — recipients flagging a document as fraudulent/unexpected via
// the client portal. No app-role policy: written only by the SECURITY DEFINER
// `report_invoice_abuse()`, reviewed by the operator.
// ---------------------------------------------------------------------------
export const abuseReports = pgTable("abuse_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  invoiceId: uuid("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  message: text("message"),
  reporterEmail: text("reporter_email"),
  reporterBucket: text("reporter_bucket").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

// ---------------------------------------------------------------------------
// projects / time_entries — time tracking (Invoice Ninja's projects and
// tasks, Fakturoid's timer). Tenant-scoped. A running timer is an entry
// without `endedAt`; billed entries point at the invoice they went on.
// ---------------------------------------------------------------------------
export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  hourlyRate: numeric("hourly_rate", { precision: 14, scale: 2 }),
  currency: varchar("currency", { length: 3 }).notNull().default("CZK"),
  color: varchar("color", { length: 16 }),
  archived: boolean("archived").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One Stripe Checkout attempt from the invoice link (`card-payments` module). */
export const cardPaymentSessions = pgTable("card_payment_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  invoiceId: uuid("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
  provider: varchar("provider", { length: 16 }).notNull().default("stripe"),
  sessionId: text("session_id").notNull(),
  /** Null only once a sealed document's card payment is sealed or dropped (0118). */
  amount: numeric("amount", { precision: 14, scale: 2 }),
  currency: varchar("currency", { length: 3 }).notNull(),
  status: varchar("status", { length: 16 }).$type<"open" | "paid" | "expired">().notNull().default("open"),
  /** Kept by Stripe, in the invoice currency (null when unknown). */
  fee: numeric("fee", { precision: 14, scale: 2 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  /**
   * Paid on a document with sealed amounts (0118): 'pending' keeps the plain
   * amount and fee until a browser with the key seals them into
   * invoice_sealed_payments ('sealed'); 'dropped' after mark-unpaid.
   */
  sealState: text("seal_state").$type<"pending" | "sealed" | "dropped">(),
  sealedPaymentId: uuid("sealed_payment_id").references((): AnyPgColumn => invoiceSealedPayments.id, { onDelete: "set null" }),
});

/**
 * One evidovaná tržba (0123, `src/eet/`): a kontaktní platba of an invoice,
 * or its reversal with a negative amount (§ 8). The <Data> values are stored
 * exactly as sent, because a § 20 resend must repeat them unchanged. Kept as
 * evidence: the app may not delete rows (app-role-grants.sql).
 */
export const eetRecords = pgTable(
  "eet_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    kind: varchar("kind", { length: 8 }).$type<"sale" | "refund">().notNull(),
    environment: varchar("environment", { length: 16 }).$type<"playground" | "production">().notNull(),
    eicPopl: varchar("eic_popl", { length: 12 }).notNull(),
    idJednotky: varchar("id_jednotky", { length: 9 }).notNull(),
    idPokl: varchar("id_pokl", { length: 20 }).notNull(),
    poradCis: varchar("porad_cis", { length: 25 }).notNull(),
    datTrzby: varchar("dat_trzby", { length: 25 }).notNull(),
    celkTrzba: numeric("celk_trzba", { precision: 14, scale: 2 }).notNull(),
    // pending: no answer yet, resent by EetCron; overdue: still none after 48 h (§ 20).
    status: varchar("status", { length: 16 }).$type<"pending" | "confirmed" | "rejected" | "overdue">().notNull().default("pending"),
    pok: varchar("pok", { length: 39 }),
    // The answer carried test="true" (playground or a production test message).
    test: boolean("test"),
    attempts: integer("attempts").notNull().default(0),
    // Stable code: EET error (eet_error_<kod>), timeout, network, soap_fault…
    lastError: varchar("last_error", { length: 64 }),
    warnings: jsonb("warnings").$type<{ code: number; text: string }[]>().notNull().default([]),
    transactionId: varchar("transaction_id", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  },
  (table) => ({
    poradCisUnique: uniqueIndex("eet_records_porad_cis_uniq").on(table.tenantId, table.idPokl, table.poradCis),
  }),
);

export const timeEntries = pgTable("time_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  description: text("description").notNull().default(""),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  minutes: integer("minutes").notNull().default(0),
  // Overrides the project's rate; null = the project's.
  hourlyRate: numeric("hourly_rate", { precision: 14, scale: 2 }),
  billable: boolean("billable").notNull().default(true),
  invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One audited change; see migrations/0038_audit_log.sql (append-only, actor from the request). */
export type AuditChange = { field: string; from: unknown; to: unknown };

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    // Filled by the column default from `app.current_user_id`; never set by the app.
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    actor: varchar("actor", { length: 40 }).notNull().default(sql`coalesce(nullif(current_setting('app.current_actor', true), ''), 'system')`),
    entityType: varchar("entity_type", { length: 40 }).notNull(),
    entityId: uuid("entity_id"),
    entityLabel: text("entity_label"),
    action: varchar("action", { length: 40 }).notNull(),
    changes: jsonb("changes").$type<AuditChange[]>().notNull().default([]),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // Indexes (tenant + time, tenant + entity) live in the migration.
);

// ---------------------------------------------------------------------------
// referrals — tenant-scoped, OWNED BY THE INVITER (tenant_id). Read-only for
// the app role; written by claim_referral (0044) and the reward functions of
// 0079. The reward is fixed by the first payment (pending_credits) and paid
// once the invited company is past the refund window (rewards.ts).
// ---------------------------------------------------------------------------
export const referrals = pgTable("referrals", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  referredTenantId: uuid("referred_tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  program: varchar("program", { length: 16 }).$type<"friend" | "accountant">().notNull(),
  rewardedAt: timestamp("rewarded_at", { withTimezone: true }),
  rewardCredits: integer("reward_credits"),
  firstPaidAt: timestamp("first_paid_at", { withTimezone: true }),
  paidCount: smallint("paid_count").notNull().default(0),
  pendingCredits: integer("pending_credits"),
  // Annual plans: paid by the daily cron after this. Monthly: null, paid on the second payment.
  releaseAfter: timestamp("release_after", { withTimezone: true }),
  voidedAt: timestamp("voided_at", { withTimezone: true }),
  voidReason: varchar("void_reason", { length: 16 }).$type<"refunded" | "canceled">(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// credit_ledger — tenant-scoped, append-only. 1 credit = 1 Kč. Positive rows
// only come from the referral functions; the app may insert spends
// (amount < 0, reason 'plan_purchase') for its own tenant.
// ---------------------------------------------------------------------------
export const creditLedger = pgTable("credit_ledger", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(),
  reason: varchar("reason", { length: 32 })
    .$type<"referral_welcome" | "referral_reward" | "plan_purchase" | "adjustment">()
    .notNull(),
  referralId: uuid("referral_id").references(() => referrals.id, { onDelete: "set null" }),
  plan: varchar("plan", { length: 16 }),
  months: integer("months"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// platform_proformas – tenant-scoped (RLS). A proforma from Billanta itself
// for a plan paid by bank transfer (`billing/bank-transfer.service.ts`). The
// app only inserts pending rows; a platform admin marks one paid through
// mark_platform_proforma_paid (0051), which also extends tenants.prepaid_*.
// trial_claims (one trial per user and e-mail), trial_icos (one per IČO,
// 0085), trial_signals and trial_cards (0086) have no Drizzle model on
// purpose: only the welcome-trial functions in rls-policies.sql read or
// write them.
// ---------------------------------------------------------------------------
export const platformProformas = pgTable("platform_proformas", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  number: varchar("number", { length: 20 }).notNull(),
  variableSymbol: varchar("variable_symbol", { length: 10 }).notNull(),
  // What it pays for (0130): a plan period, a pack (`item` = PACKS key,
  // `units` credited, months 0) or a recurring add-on (`item` =
  // RECURRING_ADDONS key, `quantity` units for `months`). `plan` is set for plans only.
  kind: varchar("kind", { length: 8 }).$type<"plan" | "pack" | "addon">().notNull().default("plan"),
  plan: varchar("plan", { length: 16 }),
  item: varchar("item", { length: 32 }),
  quantity: integer("quantity").notNull().default(1),
  units: integer("units"),
  months: integer("months").notNull(),
  currency: varchar("currency", { length: 3 }).notNull().default("CZK"),
  // Without VAT; total = amount + VAT at vat_rate (percent).
  amountMinor: integer("amount_minor").notNull(),
  vatRate: integer("vat_rate").notNull().default(0),
  totalMinor: integer("total_minor").notNull(),
  status: varchar("status", { length: 10 }).$type<"pending" | "paid" | "canceled">().notNull().default("pending"),
  dueDate: date("due_date").notNull(),
  createdByUserId: uuid("created_by_user_id"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  paidBy: text("paid_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// platform_buyer_checks (0140): why a company was sold a plan or add-on as a business
// (src/billing/buyer-evidence.ts). Insert-only for the app, except the checkout_* columns
// the Stripe webhook fills in afterwards.
export const platformBuyerChecks = pgTable("platform_buyer_checks", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
  purpose: varchar("purpose", { length: 16 }).$type<"subscription" | "pack" | "proforma">().notNull(),
  country: char("country", { length: 2 }).notNull(),
  treatment: varchar("treatment", { length: 20 }).$type<"domestic" | "eu_reverse_charge" | "outside_eu">().notNull(),
  idKind: varchar("id_kind", { length: 10 }).notNull(),
  idKey: varchar("id_key", { length: 32 }).notNull(),
  idValue: text("id_value").notNull(),
  idSource: varchar("id_source", { length: 8 }).$type<"format" | "vies">().notNull(),
  vatId: text("vat_id"),
  viesState: varchar("vies_state", { length: 16 }),
  viesConsultationNumber: text("vies_consultation_number"),
  viesRequestDate: text("vies_request_date"),
  viesName: text("vies_name"),
  stripeSessionId: text("stripe_session_id"),
  proformaId: uuid("proforma_id"),
  checkoutCountry: char("checkout_country", { length: 2 }),
  checkoutTaxIds: jsonb("checkout_tax_ids").$type<{ type: string; value: string }[]>(),
  checkoutMismatch: boolean("checkout_mismatch"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

// ---------------------------------------------------------------------------
// partners — GLOBAL catalogue (no tenant, no RLS) behind /partners and the
// footer strip; managed by platform admins (`src/partners/`).
// ---------------------------------------------------------------------------
export const partners = pgTable("partners", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: varchar("slug", { length: 60 }).notNull(),
  name: text("name").notNull(),
  url: text("url").notNull(),
  description: text("description"),
  logoUrl: text("logo_url"),
  category: varchar("category", { length: 16 })
    .$type<"accounting" | "banking" | "software" | "service" | "other">()
    .notNull()
    .default("other"),
  featured: boolean("featured").notNull().default(false),
  showInFooter: boolean("show_in_footer").notNull().default(false),
  weight: integer("weight").notNull().default(0),
  active: boolean("active").notNull().default(true),
  clicks: integer("clicks").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// promo_codes — GLOBAL (no tenant, no RLS), like partners. Codes Billanta
// staff hand out at events, to creators and to schools (`src/promo-codes/`).
// `code` is stored upper case; the unique index is on upper(code) (0071).
// redemption_count is bumped in the redeeming company's transaction under a
// row lock, so max_redemptions holds without counting other tenants' rows.
// ---------------------------------------------------------------------------
export const promoCodes = pgTable("promo_codes", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: varchar("code", { length: 32 }).notNull(),
  /** Other modules (class codes) add their own kinds with a PromoKindHandler. */
  kind: varchar("kind", { length: 16 }).notNull(),
  benefitType: varchar("benefit_type", { length: 16 }).$type<"trial_days" | "free_months">().notNull(),
  benefitPlan: varchar("benefit_plan", { length: 16 }).$type<"start" | "plus" | "business">().notNull(),
  /** Days for trial_days, months for free_months. */
  benefitValue: integer("benefit_value").notNull(),
  maxRedemptions: integer("max_redemptions"),
  redemptionCount: integer("redemption_count").notNull().default(0),
  /** Inclusive `YYYY-MM-DD` bounds; null = open. */
  validFrom: date("valid_from"),
  validUntil: date("valid_until"),
  active: boolean("active").notNull().default(true),
  /** Who the code belongs to: the creator, event or school. */
  ownerLabel: text("owner_label"),
  note: text("note"),
  /** The creator or coworking's invite code (tenants.referral_code): they get the referral credit. */
  referralCode: varchar("referral_code", { length: 16 }),
  /** A BUSINESS_PRESETS key (frontend): the join link preselects that company type. */
  businessPreset: varchar("business_preset", { length: 32 }),
  defaultLocale: varchar("default_locale", { length: 2 }).$type<"cs" | "sk" | "en">(),
  createdBy: text("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// promo_redemptions — tenant-scoped (RLS), one per company: which code it
// came with (attribution for events and creators) and what it got, copied
// so a later edit of the code doesn't rewrite history. The app may insert
// its own row; nothing changes or deletes one afterwards. Per-code totals
// across companies only through promo_code_stats() (0071).
// ---------------------------------------------------------------------------
export const promoRedemptions = pgTable("promo_redemptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  promoCodeId: uuid("promo_code_id")
    .notNull()
    .references(() => promoCodes.id),
  code: varchar("code", { length: 32 }).notNull(),
  benefitType: varchar("benefit_type", { length: 16 }).$type<"trial_days" | "free_months">().notNull(),
  benefitPlan: varchar("benefit_plan", { length: 16 }).$type<"start" | "plus" | "business">().notNull(),
  benefitValue: integer("benefit_value").notNull(),
  source: varchar("source", { length: 16 }).$type<"signup" | "billing">().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// blog_posts — GLOBAL (no tenant, no RLS) articles behind /blog. AI writes
// only drafts; a platform admin publishes (`src/blog/`). One row per locale,
// rows of the same article share `translation_key` (hreflang).
// ---------------------------------------------------------------------------
export interface BlogSource {
  title: string;
  url: string;
}

/** manual: written by a person; brief: AI from an admin's facts; the rest: AI from our own data (blog-drafts.service.ts). */
export type BlogPostKind = "manual" | "brief" | "tax_deadlines" | "tool_howto" | "trade_invoicing";

export const blogPosts = pgTable("blog_posts", {
  id: uuid("id").primaryKey().defaultRandom(),
  locale: varchar("locale", { length: 2 }).$type<"cs" | "sk" | "en">().notNull(),
  slug: varchar("slug", { length: 100 }).notNull(),
  translationKey: varchar("translation_key", { length: 100 }).notNull(),
  /** ISO code of the country the post is about; null = every country (/blog lists the visitor's first). */
  country: varchar("country", { length: 2 }),
  title: text("title").notNull(),
  description: text("description").notNull(),
  /** Restricted markdown: `## ` headings, `- ` lists, **bold**, [links](https://…). */
  body: text("body").notNull(),
  kind: varchar("kind", { length: 16 }).$type<BlogPostKind>().notNull().default("manual"),
  status: varchar("status", { length: 16 })
    .$type<"draft" | "pending_review" | "published" | "rejected">()
    .notNull()
    .default("draft"),
  sources: jsonb("sources").$type<BlogSource[]>().notNull().default([]),
  /** Facts the AI was given; the number check compares the prose against them. */
  facts: text("facts"),
  /** Blocker codes from `blog-checks.ts` at the last save. */
  warnings: jsonb("warnings").$type<string[]>().notNull().default([]),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  /** Went live without a click (blog_autopublish); counts towards the weekly cap. */
  autoPublished: boolean("auto_published").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Auto-publish switch per generated kind, set in /admin/blog (migration 0078).
 * A missing row means off. Briefs and hand-written posts have no switch.
 */
export const blogAutopublish = pgTable("blog_autopublish", {
  kind: varchar("kind", { length: 16 }).$type<BlogPostKind>().primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// newsletter_subscribers / newsletter_issues – GLOBAL (no tenant), like
// blog_posts: the "we'll let you know when something changes" newsletter
// (migration 0076). A subscriber row is also the consent record (wording
// shown, when given, when confirmed, when withdrawn). Issues are mailed
// only through enqueue_newsletter_email, which checks the opt-in itself.
// ---------------------------------------------------------------------------
/** `einvoicing` = the e-invoicing mandate of a pack country; CZ / SK subscribers keep the first four. */
export const NEWSLETTER_TOPICS = ["tax_rates", "limits", "deadlines", "sk_einvoicing", "einvoicing"] as const;
export type NewsletterTopic = (typeof NEWSLETTER_TOPICS)[number];

export const newsletterSubscribers = pgTable("newsletter_subscribers", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: varchar("email", { length: 320 }).notNull(),
  locale: varchar("locale", { length: 2 }).$type<"cs" | "sk" | "en">().notNull().default("cs"),
  /** CZ, SK or an open pack country (0156_newsletter_any_country). */
  country: varchar("country", { length: 2 }).notNull().default("CZ"),
  topics: text("topics").array().$type<NewsletterTopic[]>().notNull().default(sql`'{}'`),
  status: varchar("status", { length: 16 }).$type<"pending" | "confirmed" | "unsubscribed">().notNull().default("pending"),
  /** Where the form was: blog, guides, calculators, sk_einvoicing, settings. */
  source: varchar("source", { length: 24 }).notNull().default("blog"),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  /** The consent wording exactly as shown next to the form or toggle. */
  consentText: text("consent_text").notNull(),
  consentAt: timestamp("consent_at", { withTimezone: true }).notNull().defaultNow(),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
  /** sha256 (hex) of the double opt-in link's token; cleared once confirmed. */
  confirmTokenHash: varchar("confirm_token_hash", { length: 64 }),
  confirmSentAt: timestamp("confirm_sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const newsletterIssues = pgTable("newsletter_issues", {
  id: uuid("id").primaryKey().defaultRandom(),
  locale: varchar("locale", { length: 2 }).$type<"cs" | "sk" | "en">().notNull().default("cs"),
  /** Null = subscribers from every country. */
  country: varchar("country", { length: 2 }),
  /** Goes to subscribers who chose at least one of these. */
  topics: text("topics").array().$type<NewsletterTopic[]>().notNull().default(sql`'{}'`),
  subject: varchar("subject", { length: 200 }).notNull(),
  /** Restricted markdown like blog_posts.body. */
  body: text("body").notNull(),
  status: varchar("status", { length: 16 }).$type<"draft" | "sending" | "sent">().notNull().default("draft"),
  queuedCount: integer("queued_count").notNull().default(0),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  sendStartedAt: timestamp("send_started_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// changelog_entries – GLOBAL (no tenant, no RLS) like blog_posts: what
// shipped, behind /changelog and the dashboard's "Novinky" panel
// (migration 0132, `src/changelog/`). One row per locale; rows of the same
// change share `series_key`, so a locale without its own row falls back to
// another one (requested locale, then cs/sk/en, then en).
// ---------------------------------------------------------------------------
export const CHANGELOG_KINDS = ["new", "improved", "fixed"] as const;
export type ChangelogKind = (typeof CHANGELOG_KINDS)[number];

export const changelogEntries = pgTable(
  "changelog_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seriesKey: varchar("series_key", { length: 100 }).notNull(),
    locale: varchar("locale", { length: 2 }).notNull(),
    slug: varchar("slug", { length: 100 }).notNull(),
    title: text("title").notNull(),
    /** Restricted markdown like blog_posts.body. */
    body: text("body").notNull(),
    kind: varchar("kind", { length: 16 }).$type<ChangelogKind>().notNull().default("new"),
    /** The date shown on the entry; set on the first publish unless the admin picked one. */
    publishedAt: timestamp("published_at", { withTimezone: true }),
    published: boolean("published").notNull().default(false),
    /** When the series was posted to the platform Discord, so it is posted once. */
    announcedAt: timestamp("announced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    localeSlugUnique: uniqueIndex("changelog_entries_locale_slug_unique").on(table.locale, table.slug),
    seriesLocaleUnique: uniqueIndex("changelog_entries_series_locale_unique").on(table.seriesKey, table.locale),
  }),
);

// ---------------------------------------------------------------------------
// feedback / feedback_votes – GLOBAL (no tenant, no RLS): ideas and bug
// reports about Billanta itself, behind /feedback and /admin/feedback
// (migration 0133, `src/feedback/`). Privacy lives in the API: public reads
// use a fixed column list and only approved non-bug rows; email, user_id
// and page_url never leave the admin endpoints.
// ---------------------------------------------------------------------------
export const FEEDBACK_KINDS = ["bug", "idea", "other"] as const;
export const FEEDBACK_STATUSES = ["open", "planned", "done", "declined"] as const;
export const FEEDBACK_REVIEWS = ["pending", "approved", "rejected"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
export type FeedbackReview = (typeof FEEDBACK_REVIEWS)[number];

export const feedback = pgTable("feedback", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: varchar("kind", { length: 8 }).$type<FeedbackKind>().notNull().default("idea"),
  subject: varchar("subject", { length: 120 }).notNull(),
  body: text("body").notNull(),
  /** The page the author was on (path only). Private: it may hold a token path. */
  pageUrl: varchar("page_url", { length: 500 }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  /** The author's address when they wrote it, for staff to reply. Private. */
  email: varchar("email", { length: 320 }),
  /** UI language of the author, for the status e-mail. */
  locale: varchar("locale", { length: 2 }).notNull().default("cs"),
  status: varchar("status", { length: 12 }).$type<FeedbackStatus>().notNull().default("open"),
  /** Nothing is public until staff approve it; bug reports never are. */
  review: varchar("review", { length: 12 }).$type<FeedbackReview>().notNull().default("pending"),
  /** Cache of feedback_votes rows, for sorting. */
  votes: integer("votes").notNull().default(0),
  /** Staff reply shown on the public board. */
  adminNote: text("admin_note"),
  statusChangedAt: timestamp("status_changed_at", { withTimezone: true }),
  /** The status the author was last e-mailed about (claimed by enqueue_feedback_status_email). */
  mailedStatus: varchar("mailed_status", { length: 12 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const feedbackVotes = pgTable(
  "feedback_votes",
  {
    feedbackId: uuid("feedback_id")
      .notNull()
      .references(() => feedback.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.feedbackId, table.userId] }),
  }),
);

// ---------------------------------------------------------------------------
// site_banner – GLOBAL single row (id = 1, migration 0134): the banner staff
// set at /admin/site-banner, shown on the public site and the dashboard.
// ---------------------------------------------------------------------------
export const SITE_BANNER_PRESETS = ["", "maintenance", "incident", "new_feature"] as const;
export const SITE_BANNER_SEVERITIES = ["info", "warn", "err"] as const;
export type SiteBannerPreset = (typeof SITE_BANNER_PRESETS)[number];
export type SiteBannerSeverity = (typeof SITE_BANNER_SEVERITIES)[number];

export const siteBanner = pgTable("site_banner", {
  id: smallint("id").primaryKey().default(1),
  enabled: boolean("enabled").notNull().default(false),
  /** A translated message in the frontend (`banner.presets.*`); '' = custom text only. */
  preset: varchar("preset", { length: 24 }).$type<SiteBannerPreset>().notNull().default(""),
  /** Preset params, e.g. `{ at: ISO time }` for maintenance. */
  params: jsonb("params").$type<{ at?: string }>().notNull().default({}),
  /** Staff's own text, shown as is in every language (after the preset, if both are set). */
  customText: text("custom_text"),
  severity: varchar("severity", { length: 8 }).$type<SiteBannerSeverity>().notNull().default("info"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
});

// ---------------------------------------------------------------------------
// accountant_listings — an accountant's entry in the public directory
// (/accountants), one per company. RLS: the
// company may only store 'pending' or 'withdrawn'; approval goes through
// review_accountant_listing (platform admins, migration 0050).
// ---------------------------------------------------------------------------
export const accountantListings = pgTable(
  "accountant_listings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    bio: text("bio"),
    regions: varchar("regions", { length: 8 }).array().notNull().default(sql`'{}'`),
    remote: boolean("remote").notNull().default(false),
    services: varchar("services", { length: 24 }).array().notNull().default(sql`'{}'`),
    languages: varchar("languages", { length: 4 }).array().notNull().default(sql`'{}'`),
    priceHint: text("price_hint"),
    contactEmail: text("contact_email"),
    website: text("website"),
    status: varchar("status", { length: 12 }).$type<"pending" | "approved" | "rejected" | "withdrawn">().notNull().default("pending"),
    reviewNote: text("review_note"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    tenantUnique: uniqueIndex("accountant_listings_tenant_unique").on(table.tenantId),
  }),
);

// ---------------------------------------------------------------------------
// accountant_partner_requests: a company asking for the accountant partner
// tier (higher referral rates). One row per company. RLS: the company may
// only store 'pending'; review_accountant_listing / review_accountant_partner
// (platform admins, migration 0079) approve it and switch the tier.
// ---------------------------------------------------------------------------
export const accountantPartnerRequests = pgTable("accountant_partner_requests", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  status: varchar("status", { length: 12 }).$type<"pending" | "approved" | "rejected">().notNull().default("pending"),
  requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewNote: text("review_note"),
});

/**
 * NOT tenant-scoped. Official pages the tax constants come from, with a hash
 * of the part that matters (legislation monitor, migration 0052).
 * `confirmed_at` = last time the page was seen unchanged, or a platform
 * admin reviewed a change; it drives the "last checked" date per dataset.
 */
export const legislationSources = pgTable("legislation_sources", {
  key: varchar("key", { length: 40 }).primaryKey(),
  url: text("url").notNull(),
  hash: text("hash"),
  excerpt: text("excerpt"),
  status: varchar("status", { length: 16 }).$type<"new" | "ok" | "changed" | "error">().notNull().default("new"),
  lastError: text("last_error"),
  lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
  lastChangedAt: timestamp("last_changed_at", { withTimezone: true }),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
});

/**
 * NOT tenant-scoped. Every sitemap URL the IndexNow job has reported, with
 * the lastmod it had then (src/indexnow/). The table mirrors the live
 * sitemap after each successful run.
 */
export const indexnowSent = pgTable("indexnow_sent", {
  url: text("url").primaryKey(),
  lastmod: text("lastmod"),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
});

/** NOT tenant-scoped. Alerts for Billanta staff, e.g. a watched legislation page changed. */
export const platformAlerts = pgTable(
  "platform_alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: varchar("kind", { length: 40 }).notNull(),
    sourceKey: varchar("source_key", { length: 40 }),
    message: text("message").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
  },
  (table) => ({
    openIdx: index("platform_alerts_open_idx").on(table.createdAt).where(sql`${table.acknowledgedAt} IS NULL`),
  }),
);

/** NOT tenant-scoped (0126). The EPO XSD per form and whether our sample exports still pass it. */
export const formSchemas = pgTable("form_schemas", {
  form: varchar("form", { length: 20 }).primaryKey(),
  url: text("url").notNull(),
  hash: text("hash"),
  xsd: text("xsd"),
  status: varchar("status", { length: 16 }).$type<"ok" | "blocked">().notNull().default("ok"),
  errors: text("errors"),
  lastError: text("last_error"),
  lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
  lastChangedAt: timestamp("last_changed_at", { withTimezone: true }),
  blockedAt: timestamp("blocked_at", { withTimezone: true }),
});

// ---------------------------------------------------------------------------
// demo_sessions – one row per demo company (0068): the visitor's salted IP
// hash for the per-IP limits and the AI call count. Not readable by the app
// role; only through the demo functions of that migration.
// ---------------------------------------------------------------------------
export const demoSessions = pgTable("demo_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  userId: uuid("user_id").notNull(),
  kind: text("kind").notNull(),
  ipBucket: char("ip_bucket", { length: 64 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  aiCalls: integer("ai_calls").notNull().default(0),
  cleanupStartedAt: timestamp("cleanup_started_at", { withTimezone: true }),
  cleanedAt: timestamp("cleaned_at", { withTimezone: true }),
  // Migration 0069: rows created after this are the visitor's own work, and
  // the hash of the one-time token that moves them into a real account.
  seededAt: timestamp("seeded_at", { withTimezone: true }),
  transferTokenHash: char("transfer_token_hash", { length: 64 }),
  transferredAt: timestamp("transferred_at", { withTimezone: true }),
});

// ---------------------------------------------------------------------------
// Classroom mode (0080, `src/classroom/`, docs/classroom-mode-plan.md).
// Global tables: the backend checks who may see what. Students, their
// companies and the teachers' viewer memberships change only through the
// classroom_* functions of that migration.
// ---------------------------------------------------------------------------
export type ClassroomSchoolLevel = "zs" | "ss" | "vos" | "vs" | "course";
export type ClassroomTrack = "basic" | "standard" | "advanced";

export const classroomSchools = pgTable(
  "classroom_schools",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // CZ, SK or an open pack country (migration 0153).
    country: char("country", { length: 2 }).notNull(),
    // IČO for CZ / SK; elsewhere the school's own official ID, or none.
    ico: varchar("ico", { length: 40 }),
    name: text("name").notNull(),
    level: text("level").$type<ClassroomSchoolLevel>().notNull(),
    legalForm: text("legal_form"),
    address: text("address"),
    webUrl: text("web_url"),
    emailDomain: text("email_domain"),
    verification: text("verification").$type<"pending" | "verified" | "rejected">().notNull().default("pending"),
    maxActiveStudents: integer("max_active_students").notNull().default(2000),
    suspendedAt: timestamp("suspended_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
  },
  (table) => ({
    countryIcoUnique: uniqueIndex("classroom_schools_country_ico_unique").on(table.country, table.ico),
  }),
);

export const classroomTeachers = pgTable(
  "classroom_teachers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => classroomSchools.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    subject: text("subject"),
    expectedStudents: integer("expected_students"),
    status: text("status").$type<"pending" | "approved" | "rejected">().notNull().default("pending"),
    invitedBy: uuid("invited_by").references((): AnyPgColumn => classroomTeachers.id, { onDelete: "set null" }),
    termsVersion: text("terms_version").notNull(),
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (table) => ({
    userUnique: uniqueIndex("classroom_teachers_user_unique").on(table.userId),
    schoolIdx: index("classroom_teachers_school_idx").on(table.schoolId),
  }),
);

// An approved teacher vouches for a colleague of the same school.
export const classroomTeacherInvites = pgTable("classroom_teacher_invites", {
  id: uuid("id").primaryKey().defaultRandom(),
  schoolId: uuid("school_id")
    .notNull()
    .references(() => classroomSchools.id, { onDelete: "cascade" }),
  email: varchar("email", { length: 320 }).notNull(),
  invitedBy: uuid("invited_by")
    .notNull()
    .references(() => classroomTeachers.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const classroomClasses = pgTable(
  "classroom_classes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => classroomSchools.id, { onDelete: "cascade" }),
    ownerTeacherId: uuid("owner_teacher_id")
      .notNull()
      .references(() => classroomTeachers.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    track: text("track").$type<ClassroomTrack>().notNull(),
    language: text("language").$type<"cs" | "sk" | "en">().notNull(),
    kinds: text("kinds").array().notNull(),
    seeded: boolean("seeded").notNull().default(true),
    modules: jsonb("modules").notNull().default({}),
    // Stored without the dash; a stub until the shared group codes land.
    joinCode: varchar("join_code", { length: 16 }).notNull(),
    enrolmentOpen: boolean("enrolment_open").notNull().default(true),
    maxStudents: integer("max_students").notNull().default(60),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    // Smallest "days before deletion" reminder already sent.
    remindedDays: integer("reminded_days"),
    cleanupStartedAt: timestamp("cleanup_started_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    joinCodeUnique: uniqueIndex("classroom_classes_join_code_unique").on(table.joinCode),
    ownerIdx: index("classroom_classes_owner_idx").on(table.ownerTeacherId),
    endsIdx: index("classroom_classes_ends_idx").on(table.endsAt),
  }),
);

export const classroomClassTeachers = pgTable(
  "classroom_class_teachers",
  {
    classId: uuid("class_id")
      .notNull()
      .references(() => classroomClasses.id, { onDelete: "cascade" }),
    teacherId: uuid("teacher_id")
      .notNull()
      .references(() => classroomTeachers.id, { onDelete: "cascade" }),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.classId, table.teacherId] }),
  }),
);

export const classroomStudents = pgTable(
  "classroom_students",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    classId: uuid("class_id")
      .notNull()
      .references(() => classroomClasses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    nickname: text("nickname").notNull(),
    kind: text("kind").notNull(),
    // HMAC for the lookup, AES-GCM so the teacher can show the code.
    reentryCodeHash: char("reentry_code_hash", { length: 64 }).notNull(),
    reentryCodeEncrypted: text("reentry_code_encrypted").notNull(),
    // When the dataset was in: what is newer is the student's own work.
    seededAt: timestamp("seeded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    userUnique: uniqueIndex("classroom_students_user_unique").on(table.userId),
    tenantUnique: uniqueIndex("classroom_students_tenant_unique").on(table.tenantId),
  }),
);

// Classroom phase 2 (migration 0083). Members, companies and accountants
// change only through the classroom_* functions, which keep the
// memberships in step.
export const classroomTeams = pgTable(
  "classroom_teams",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    classId: uuid("class_id")
      .notNull()
      .references(() => classroomClasses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    classNameUnique: uniqueIndex("classroom_teams_class_name_unique").on(
      table.classId,
      sql`lower(${table.name})`,
    ),
  }),
);

export const classroomTeamMembers = pgTable(
  "classroom_team_members",
  {
    studentId: uuid("student_id")
      .primaryKey()
      .references(() => classroomStudents.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => classroomTeams.id, { onDelete: "cascade" }),
    classId: uuid("class_id")
      .notNull()
      .references(() => classroomClasses.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    teamIdx: index("classroom_team_members_team_idx").on(table.teamId),
  }),
);

// A company beyond a student's home one: a second company of a student or
// the company of a team (exactly one of the two is set).
export const classroomCompanies = pgTable(
  "classroom_companies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    classId: uuid("class_id")
      .notNull()
      .references(() => classroomClasses.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    label: text("label"),
    studentId: uuid("student_id").references(() => classroomStudents.id, { onDelete: "cascade" }),
    teamId: uuid("team_id").references(() => classroomTeams.id, { onDelete: "cascade" }),
    seededAt: timestamp("seeded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    tenantUnique: uniqueIndex("classroom_companies_tenant_unique").on(table.tenantId),
    classIdx: index("classroom_companies_class_idx").on(table.classId),
  }),
);

// A student keeping the books of another company of the class; the mode
// decides the membership's permissions (src/classroom/accountants.ts).
export const classroomAccountants = pgTable(
  "classroom_accountants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    classId: uuid("class_id")
      .notNull()
      .references(() => classroomClasses.id, { onDelete: "cascade" }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => classroomStudents.id, { onDelete: "cascade" }),
    mode: text("mode").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    tenantStudentUnique: uniqueIndex("classroom_accountants_tenant_student_unique").on(
      table.tenantId,
      table.studentId,
    ),
    classIdx: index("classroom_accountants_class_idx").on(table.classId),
  }),
);

// Wrong re-entry codes per class and network (salted IP hash, migration
// 0081); only classroom_reenter reads and writes it.
export const classroomReentryMisses = pgTable(
  "classroom_reentry_misses",
  {
    classId: uuid("class_id")
      .notNull()
      .references(() => classroomClasses.id, { onDelete: "cascade" }),
    ipHash: char("ip_hash", { length: 64 }).notNull(),
    misses: integer("misses").notNull().default(0),
    windowStartedAt: timestamp("window_started_at", { withTimezone: true }),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.classId, table.ipHash] }),
    updatedIdx: index("classroom_reentry_misses_updated_idx").on(table.updatedAt),
  }),
);

// idempotency_keys — tenant-scoped (migration 0072). One row per
// Idempotency-Key a client sent with a create (offline drafts, see
// docs/offline-drafts-plan.md); a retry with the same key returns
// `resource_id` instead of creating another row. Kept for 30 days.
// ---------------------------------------------------------------------------
export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    key: varchar("key", { length: 100 }).notNull(),
    // What the key created ("invoice", "contact"): the same key can't replay into another kind.
    scope: varchar("scope", { length: 40 }).notNull(),
    resourceId: uuid("resource_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.tenantId, table.key] }),
    createdIdx: index("idempotency_keys_created_idx").on(table.tenantId, table.createdAt),
  }),
);

// E-invoicing over Peppol (migration 0074, docs/sk-einvoicing-2027.md). A
// certified provider is the access point; these tables record what went
// through it. Tenant-scoped with the standard policy. Never deleted by the
// app (10-year archive, § 85o ods. 15 ZoDPH).
// ---------------------------------------------------------------------------
export type EInvoiceParticipantStatus = "pending" | "registered" | "failed" | "deregistered";
export type OutgoingEInvoiceStatus = "queued" | "sent" | "delivered" | "reported" | "rejected" | "failed";
export type IncomingEInvoiceReviewStatus = "pending_review" | "accepted" | "rejected";
export type EInvoiceDocumentType = "invoice" | "credit_note";

export const einvoiceParticipants = pgTable("einvoice_participants", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "restrict" }),
  provider: varchar("provider", { length: 32 }).notNull(),
  /** `scheme:id` from the company's country (0245:DIČ in SK, 0208 in BE, 0192 in NO). Unique among registered (verified) rows across all tenants; pending claims hold nothing (0144). */
  participantId: varchar("participant_id", { length: 64 }).notNull(),
  status: varchar("status", { length: 16 }).$type<EInvoiceParticipantStatus>().notNull().default("pending"),
  /** The provider's own ID of the registration, for later calls. */
  providerRef: varchar("provider_ref", { length: 128 }),
  lastError: text("last_error"),
  /** Where the owner finishes a pending registration (e.g. the provider's company verification page). */
  actionUrl: text("action_url"),
  registeredAt: timestamp("registered_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const outgoingEInvoices = pgTable("outgoing_einvoices", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "restrict" }),
  invoiceId: uuid("invoice_id").notNull().references(() => invoices.id, { onDelete: "restrict" }),
  provider: varchar("provider", { length: 32 }).notNull(),
  senderParticipantId: varchar("sender_participant_id", { length: 64 }).notNull(),
  receiverParticipantId: varchar("receiver_participant_id", { length: 64 }).notNull(),
  documentType: varchar("document_type", { length: 16 }).$type<EInvoiceDocumentType>().notNull(),
  /** The exact XML handed to the provider: the archived tax document. */
  xml: text("xml").notNull(),
  xmlSha256: char("xml_sha256", { length: 64 }).notNull(),
  providerMessageId: varchar("provider_message_id", { length: 128 }),
  status: varchar("status", { length: 16 }).$type<OutgoingEInvoiceStatus>().notNull().default("queued"),
  statusReason: text("status_reason"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  /** When the provider confirmed the report to FR SR. */
  reportedAt: timestamp("reported_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const incomingEInvoices = pgTable("incoming_einvoices", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "restrict" }),
  provider: varchar("provider", { length: 32 }).notNull(),
  providerMessageId: varchar("provider_message_id", { length: 128 }).notNull(),
  senderParticipantId: varchar("sender_participant_id", { length: 64 }).notNull(),
  receiverParticipantId: varchar("receiver_participant_id", { length: 64 }).notNull(),
  documentType: varchar("document_type", { length: 16 }).$type<EInvoiceDocumentType>().notNull(),
  documentNumber: varchar("document_number", { length: 128 }),
  issueDate: date("issue_date"),
  supplierName: text("supplier_name"),
  currency: varchar("currency", { length: 3 }),
  total: numeric("total", { precision: 14, scale: 2 }),
  xml: text("xml").notNull(),
  xmlSha256: char("xml_sha256", { length: 64 }).notNull(),
  /** Expense fields read from the UBL; becomes an expense only when a person accepts it. */
  draft: jsonb("draft").$type<Record<string, unknown>>().notNull(),
  reviewStatus: varchar("review_status", { length: 16 }).$type<IncomingEInvoiceReviewStatus>().notNull().default("pending_review"),
  expenseId: uuid("expense_id").references(() => expenses.id, { onDelete: "set null" }),
  reviewedBy: uuid("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});

export const einvoiceStatusEvents = pgTable("einvoice_status_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "restrict" }),
  outgoingEInvoiceId: uuid("outgoing_einvoice_id").notNull().references(() => outgoingEInvoices.id, { onDelete: "restrict" }),
  status: varchar("status", { length: 16 }).$type<OutgoingEInvoiceStatus>().notNull(),
  reason: text("reason"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// tenant_usage – tenant-scoped counters for plan limits (0105): issued
// documents, AI credits, API requests and the "taste" uses of a paid feature.
// `period` is `YYYY-MM` (Prague calendar month) or `all` for a lifetime
// allowance. Written only through src/billing/usage.repository.ts with an
// upsert that checks the limit in the same statement; the app may not delete
// rows, so a counter cannot be reset from code.
// ---------------------------------------------------------------------------
export const tenantUsage = pgTable(
  "tenant_usage",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    metric: varchar("metric", { length: 48 }).notNull(),
    period: varchar("period", { length: 7 }).notNull(),
    count: integer("count").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.tenantId, table.metric, table.period] }),
  }),
);

// ---------------------------------------------------------------------------
// tenant_packs – tenant-scoped (0130). Prepaid packs (PACKS in
// src/billing/plans.ts): `units` bought, `used` spent so far. Spent only
// after the plan's own allowance, oldest first (usage.repository.ts).
// `reference` (Stripe Checkout session or proforma id) is unique, so a
// webhook delivered twice credits once. The app may insert and move `used`;
// no other update and no delete.
// ---------------------------------------------------------------------------
export const tenantPacks = pgTable(
  "tenant_packs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    pack: varchar("pack", { length: 32 }).notNull(),
    units: integer("units").notNull(),
    used: integer("used").notNull().default(0),
    source: varchar("source", { length: 10 }).$type<"card" | "transfer" | "admin">().notNull(),
    reference: varchar("reference", { length: 120 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    referenceUnique: uniqueIndex("tenant_packs_reference_unique").on(table.reference),
    tenantPackIdx: index("tenant_packs_tenant_idx").on(table.tenantId, table.pack, table.createdAt),
  }),
);

// ---------------------------------------------------------------------------
// tenant_addons – tenant-scoped (0130). Recurring add-ons (RECURRING_ADDONS).
// A card row mirrors one item of the Stripe subscription (`stripe_item_id`,
// quantity synced from Stripe, `ended_at` once the item is gone); a transfer
// row is one paid proforma, live from `active_from` to `active_until`
// (inclusive, like tenants.prepaid_until). No delete.
// ---------------------------------------------------------------------------
export const tenantAddons = pgTable(
  "tenant_addons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    addon: varchar("addon", { length: 32 }).notNull(),
    quantity: integer("quantity").notNull(),
    source: varchar("source", { length: 10 }).$type<"card" | "transfer">().notNull(),
    stripeItemId: varchar("stripe_item_id", { length: 64 }),
    reference: varchar("reference", { length: 120 }),
    activeFrom: date("active_from").notNull(),
    activeUntil: date("active_until"),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    stripeItemUnique: uniqueIndex("tenant_addons_stripe_item_unique").on(table.stripeItemId),
    referenceUnique: uniqueIndex("tenant_addons_reference_unique").on(table.reference),
    tenantAddonIdx: index("tenant_addons_tenant_idx").on(table.tenantId, table.addon),
  }),
);

// ---------------------------------------------------------------------------
// vat_filing_reminders – tenant-scoped. The VAT filing reminders a company
// already got (src/exports/vat-filing-reminders.cron.ts): one row per
// deadline kind, tax period ("2026-10", "2026-Q3") and stage ("ahead" =
// a few days before, "due_day"). The daily cron skips what is here, so a
// restart or a second run never mails the same deadline twice. Insert-only.
// ---------------------------------------------------------------------------
export const vatFilingReminders = pgTable(
  "vat_filing_reminders",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 32 }).notNull(),
    period: varchar("period", { length: 7 }).notNull(),
    stage: varchar("stage", { length: 16 }).notNull(),
    dueDate: date("due_date", { mode: "string" }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.tenantId, table.kind, table.period, table.stage] }),
  }),
);

// ---------------------------------------------------------------------------
// Billanta for platforms (migration 0128, src/oauth/, src/order-invoices/).
// oauth_clients is GLOBAL: apps (a marketplace, a shop builder) registered by
// Billanta staff. Only the secret's SHA-256 is kept, shown once at creation.
// ---------------------------------------------------------------------------
export const oauthClients = pgTable(
  "oauth_clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // The public identifier the platform sends (`bcl_...`).
    clientId: varchar("client_id", { length: 64 }).notNull(),
    name: text("name").notNull(),
    homepageUrl: text("homepage_url"),
    // Exact-match allowlist; no prefixes or wildcards.
    redirectUris: text("redirect_uris").array().notNull().default(sql`'{}'::text[]`),
    // false = a public client (a mobile or browser app) that can't keep a secret; PKCE alone.
    confidential: boolean("confidential").notNull().default(true),
    secretHash: text("secret_hash"),
    secretPrefix: varchar("secret_prefix", { length: 16 }),
    allowedScopes: text("allowed_scopes").array().notNull().default(sql`'{read,write}'::text[]`),
    // Registered itself over RFC 7591 (an AI assistant): its tokens work on the MCP endpoint only (0160).
    dynamic: boolean("dynamic").notNull().default(false),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    // A disabled app's tokens stop working at once (find_active_oauth_access_token_by_hash).
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
  },
  (table) => ({
    clientIdUnique: uniqueIndex("oauth_clients_client_id_unique").on(table.clientId),
  }),
);

/** A company's "yes" to an app: which scopes, who said it, and whether it still stands. Tenant-scoped. */
export const oauthGrants = pgTable("oauth_grants", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  clientId: uuid("client_id")
    .notNull()
    .references(() => oauthClients.id, { onDelete: "cascade" }),
  grantedByUserId: uuid("granted_by_user_id").references(() => users.id, { onDelete: "set null" }),
  scopes: text("scopes").array().notNull().default(sql`'{}'::text[]`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revokedByUserId: uuid("revoked_by_user_id").references(() => users.id, { onDelete: "set null" }),
  // Partial unique index (one live grant per company and app) lives in the migration.
});

/** One-time codes from the consent screen; single use, minutes long. Tenant-scoped. */
export const oauthAuthorizationCodes = pgTable(
  "oauth_authorization_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    grantId: uuid("grant_id")
      .notNull()
      .references(() => oauthGrants.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    redirectUri: text("redirect_uri").notNull(),
    scopes: text("scopes").array().notNull(),
    // PKCE S256 challenge (base64url SHA-256 of the verifier).
    codeChallenge: varchar("code_challenge", { length: 128 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    codeHashUnique: uniqueIndex("oauth_authorization_codes_hash_unique").on(table.codeHash),
  }),
);

/** Access and refresh tokens of a grant, hashed like API keys. Tenant-scoped. */
export const oauthTokens = pgTable(
  "oauth_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    grantId: uuid("grant_id")
      .notNull()
      .references(() => oauthGrants.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 8 }).$type<"access" | "refresh">().notNull(),
    tokenHash: text("token_hash").notNull(),
    scopes: text("scopes").array().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    // A refresh token that was exchanged; presenting it again revokes the grant's tokens.
    rotatedAt: timestamp("rotated_at", { withTimezone: true }),
  },
  (table) => ({
    tokenHashUnique: uniqueIndex("oauth_tokens_hash_unique").on(table.tokenHash),
    grantIdx: index("oauth_tokens_grant_idx").on(table.grantId),
  }),
);

/**
 * Orders a platform turned into invoices (POST /v1/invoices/from-order). The
 * row goes in first, inside the request's transaction, so a retried webhook
 * waits on the primary key and then gets the first invoice back. Tenant-scoped.
 */
export const orderInvoices = pgTable(
  "order_invoices",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    // "oauth:<oauth_clients.id>" or "key:<api_keys.id>".
    credential: varchar("credential", { length: 64 }).notNull(),
    orderId: varchar("order_id", { length: 100 }).notNull(),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    issued: boolean("issued").notNull().default(false),
    // Why it stayed a draft (order-issuing.ts), null when issued.
    draftReason: varchar("draft_reason", { length: 40 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.tenantId, table.credential, table.orderId] }),
  }),
);

// ---------------------------------------------------------------------------
// payout_import_rows – tenant-scoped. Every payment of a creator platform
// export (Tebex, Herohero, …) that went into drafts (src/payout-imports/),
// keyed by the platform's own payment id, so a second or overlapping upload
// creates nothing twice. A row whose drafts were all deleted is released and
// can be imported again; a row that never got a document (a month netting
// to zero) stays imported.
// ---------------------------------------------------------------------------
export const payoutImportRows = pgTable(
  "payout_import_rows",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    platform: varchar("platform", { length: 24 }).notNull(),
    externalId: varchar("external_id", { length: 200 }).notNull(),
    period: varchar("period", { length: 7 }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull(),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    expenseId: uuid("expense_id").references(() => expenses.id, { onDelete: "set null" }),
    /** The income draft is the platform's self-billed invoice: recorded under its number, never issued. */
    selfBilled: boolean("self_billed").notNull().default(false),
    hadDocuments: boolean("had_documents").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    externalUnique: uniqueIndex("payout_import_rows_external_uniq").on(table.tenantId, table.platform, table.externalId),
    invoiceIdx: index("payout_import_rows_invoice_idx").on(table.invoiceId),
  }),
);

// ---------------------------------------------------------------------------
// tax_deadline_marks / tax_deadline_mutes – tenant-scoped (0135). What the
// company did with the deadline reminder: one row per occurrence marked as
// paid or filed (kind + its due day, the key cz-compliance `taxDeadlineKey`
// builds), and one row per kind it does not want reminded at all (e.g. an
// insurance advance paid by a standing order). Undo deletes the row, so the
// app never updates either table.
// ---------------------------------------------------------------------------
export const taxDeadlineMarks = pgTable(
  "tax_deadline_marks",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 32 }).notNull(),
    /** The due day as shown (moved past weekends and holidays). */
    dueDate: date("due_date").notNull(),
    doneAt: timestamp("done_at", { withTimezone: true }).notNull().defaultNow(),
    doneBy: uuid("done_by").references(() => users.id, { onDelete: "set null" }),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.tenantId, table.kind, table.dueDate] }),
  }),
);

export const taxDeadlineMutes = pgTable(
  "tax_deadline_mutes",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 32 }).notNull(),
    mutedAt: timestamp("muted_at", { withTimezone: true }).notNull().defaultNow(),
    mutedBy: uuid("muted_by").references(() => users.id, { onDelete: "set null" }),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.tenantId, table.kind] }),
  }),
);

// ---------------------------------------------------------------------------
// Double-entry accounting, phase 1 (migration 0150, src/accounting/,
// docs/accounting/double-entry.md). All three tables are tenant-scoped.
// The ledger is derived from invoices, expenses and bank matches; it never
// writes back to them. Entries and lines are append-only: a correction is a
// storno entry plus a new one (`reverses_entry_id` / `reversed_by_entry_id`).
// ---------------------------------------------------------------------------

/** A (aktivní), P (pasivní), N (náklad), V (výnos), Z (závěrkový), U (podrozvahový). */
export type LedgerAccountKind = "A" | "P" | "N" | "V" | "Z" | "U";

/**
 * The feature flag and the period lock, one row per company. No row or a
 * null `enabled_at` = off. `locked_through` only moves forward (trigger).
 */
export const ledgerSettings = pgTable("ledger_settings", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "restrict" }),
  enabledAt: timestamp("enabled_at", { withTimezone: true }),
  enabledBy: uuid("enabled_by").references(() => users.id, { onDelete: "set null" }),
  lockedThrough: date("locked_through", { mode: "string" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Účtový rozvrh: the seeded směrná účtová osnova plus the company's own analytics. */
export const ledgerAccounts = pgTable(
  "ledger_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    /** "221" (synthetic) or "221.001" (analytic). */
    code: varchar("code", { length: 16 }).notNull(),
    /** The three-digit synthetic account the code starts with. */
    synthetic: char("synthetic", { length: 3 }).notNull(),
    name: text("name").notNull(),
    kind: char("kind", { length: 1 }).$type<LedgerAccountKind>().notNull(),
    /** Seeded from the chart (not added by the company). */
    isSystem: boolean("is_system").notNull().default(false),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    tenantCodeUnique: uniqueIndex("ledger_accounts_tenant_code_unique").on(table.tenantId, table.code),
  }),
);

/** Účetní zápis (header). Lines carry the amounts; their sides balance (deferred trigger). */
export const journalEntries = pgTable(
  "journal_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    /** Pořadové číslo in the deník, per company. */
    number: integer("number").notNull(),
    entryDate: date("entry_date", { mode: "string" }).notNull(),
    /** YYYYMM of `entry_date` (CHECK). */
    period: integer("period").notNull(),
    description: text("description").notNull(),
    /** Invoice number, supplier document number or the payment's VS, as shown in the deník. */
    documentRef: text("document_ref"),
    sourceType: varchar("source_type", { length: 24 }).$type<"invoice" | "expense" | "bank_transaction" | "cash_payment">().notNull(),
    sourceId: uuid("source_id").notNull(),
    /** SHA-256 of the posting as derived from the source; a different one means the source changed. */
    fingerprint: varchar("fingerprint", { length: 64 }).notNull(),
    reversesEntryId: uuid("reverses_entry_id").references((): AnyPgColumn => journalEntries.id, { onDelete: "restrict" }),
    reversedByEntryId: uuid("reversed_by_entry_id").references((): AnyPgColumn => journalEntries.id, { onDelete: "restrict" }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    tenantNumberUnique: uniqueIndex("journal_entries_tenant_number_unique").on(table.tenantId, table.number),
    // One live posting per source: what makes a re-run idempotent.
    activeSourceUnique: uniqueIndex("journal_entries_active_source_unique")
      .on(table.tenantId, table.sourceType, table.sourceId)
      .where(sql`reverses_entry_id IS NULL AND reversed_by_entry_id IS NULL`),
    reversesUnique: uniqueIndex("journal_entries_reverses_unique").on(table.reversesEntryId),
    tenantDateIdx: index("journal_entries_tenant_date_idx").on(table.tenantId, table.entryDate),
  }),
);

/** One side of an entry, in CZK. Negative amounts are a red storno (same side, minus). */
export const journalLines = pgTable(
  "journal_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => journalEntries.id, { onDelete: "restrict" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => ledgerAccounts.id, { onDelete: "restrict" }),
    /** D = má dáti (debit), C = dal (credit). */
    side: char("side", { length: 1 }).$type<"D" | "C">().notNull(),
    amount: numeric("amount", { precision: 16, scale: 2 }).notNull(),
    /** The document's own currency, when it is not CZK; all three or none. */
    currency: char("currency", { length: 3 }),
    foreignAmount: numeric("foreign_amount", { precision: 16, scale: 2 }),
    rate: numeric("rate", { precision: 20, scale: 10 }),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => ({
    entryIdx: index("journal_lines_entry_idx").on(table.entryId),
    tenantAccountIdx: index("journal_lines_tenant_account_idx").on(table.tenantId, table.accountId),
  }),
);
