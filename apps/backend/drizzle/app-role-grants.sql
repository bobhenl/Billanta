-- Grants for the RLS-bound runtime role `faktur_app` (created by
-- docker/postgres/init/01-app-role.sh). Run as the table-owning migration
-- role after every `db:migrate`; it is idempotent:
--
--   psql "$MIGRATION_DATABASE_URL" -f drizzle/app-role-grants.sql
--
-- Several migrations grant their own tables only when `faktur_app` already
-- exists, and the early ones grant nothing, so this file brings any database
-- to the same state as the dev database.

GRANT USAGE ON SCHEMA public TO faktur_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO faktur_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO faktur_app;

-- The outbound e-mail log is append-only for the app (abuse audit trail).
REVOKE UPDATE, DELETE ON outbound_emails FROM faktur_app;

-- Same for the activity history (migration 0038 grants only SELECT, INSERT).
REVOKE UPDATE, DELETE ON audit_log FROM faktur_app;

-- Referrals and credit grants are written only by claim_referral and the
-- reward functions (migrations 0044, 0079); the app may only record spends.
REVOKE INSERT, UPDATE, DELETE ON referrals FROM faktur_app;
REVOKE UPDATE, DELETE ON credit_ledger FROM faktur_app;
-- A partner request is approved only by the admin functions of 0079 (RLS
-- keeps the app at 'pending'), and an approved one is not the app's to delete.
REVOKE DELETE ON accountant_partner_requests FROM faktur_app;

-- The e-mail outbox keeps its history; the worker finishes rows through
-- finish_email_outbox (migration 0049). The suppression list is reached only
-- through that migration's functions.
REVOKE DELETE ON email_outbox FROM faktur_app;
REVOKE ALL ON email_suppressions FROM faktur_app;
-- Trial claims and the IČOs that had a trial are read and written only by
-- grant_welcome_trial (migrations 0051, 0085), and
-- Billanta's own proformas are marked paid only by mark_platform_proforma_paid
-- (migration 0051); the app may request (insert) a pending one for its tenant.
REVOKE ALL ON trial_claims FROM faktur_app;
REVOKE ALL ON trial_icos FROM faktur_app;
REVOKE ALL ON trial_signals FROM faktur_app;
REVOKE ALL ON trial_cards FROM faktur_app;
REVOKE UPDATE, DELETE ON platform_proformas FROM faktur_app;
-- Demo bookkeeping (per-IP hashes, AI counts) only through the demo
-- functions of migration 0068.
REVOKE ALL ON demo_sessions FROM faktur_app;
-- Classroom (0080): which teacher teaches a class and which student owns
-- which company change only through the classroom_* functions, which also
-- keep the viewer memberships in step. The app may rotate a re-entry code.
REVOKE INSERT, UPDATE, DELETE ON classroom_class_teachers FROM faktur_app;
REVOKE INSERT, DELETE ON classroom_students FROM faktur_app;
-- Wrong re-entry codes per network (0081) only through classroom_reenter.
REVOKE ALL ON classroom_reentry_misses FROM faktur_app;
-- Phase 2 (0083): team members, extra companies and accountants change only
-- through their classroom_* functions; the app names teams and may set a
-- company's label and seeding time.
REVOKE DELETE ON classroom_teams FROM faktur_app;
REVOKE INSERT, UPDATE, DELETE ON classroom_team_members, classroom_accountants FROM faktur_app;
REVOKE INSERT, UPDATE, DELETE ON classroom_companies FROM faktur_app;
GRANT UPDATE (label, seeded_at) ON classroom_companies TO faktur_app;

-- A company's promo redemption is its attribution record (migration 0071):
-- inserted once, never edited. Codes are switched off, not deleted.
REVOKE UPDATE, DELETE ON promo_redemptions FROM faktur_app;
REVOKE DELETE ON promo_codes FROM faktur_app;

-- E-invoices are tax documents with a 10-year archive duty (§ 85o ods. 15
-- ZoDPH, migration 0074): the app may never delete them, and the status log
-- is append-only.
REVOKE DELETE ON einvoice_participants, outgoing_einvoices, incoming_einvoices FROM faktur_app;
REVOKE UPDATE, DELETE ON einvoice_status_events FROM faktur_app;

-- Plan-limit counters (migration 0105) only go up or get a failed AI call
-- refunded; deleting a row would hand the month's allowance back.
REVOKE DELETE ON tenant_usage FROM faktur_app;
-- Prepaid packs (migration 0130): the app credits a paid pack and moves
-- `used`; editing `units` or deleting a row would hand paid units back.
-- The table-level REVOKE drops column grants too, so the column grant follows it.
REVOKE UPDATE, DELETE ON tenant_packs FROM faktur_app;
GRANT UPDATE (used) ON tenant_packs TO faktur_app;
-- Recurring add-ons end (ended_at), they are not deleted.
REVOKE DELETE ON tenant_addons FROM faktur_app;

-- VAT filing reminders already sent (migration 0119): a row deleted or
-- rewritten would let the cron mail the same deadline again.
REVOKE UPDATE, DELETE ON vat_filing_reminders FROM faktur_app;

-- Global catalogs the app only reads; plans and terms change via migrations.
REVOKE INSERT, UPDATE, DELETE ON subscription_plans, tos_versions FROM faktur_app;

-- SECURITY DEFINER helpers: callable by the app, not by PUBLIC.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO faktur_app;
-- Pays a held-back referral reward without checks of its own: only
-- record_referral_payment and release_due_referral_rewards (0079) call it.
REVOKE EXECUTE ON FUNCTION release_referral_reward(uuid) FROM faktur_app;
-- Not for the app to call directly. Trigger functions fire without EXECUTE
-- being checked; the helpers are called only from SECURITY DEFINER
-- functions, which run as the owner. Revoking them means a future injection
-- or careless call can't open a class, resync it or read e-mail keys out of
-- band. (tenant_is_demo / tenant_is_classroom stay: invoker triggers use them.)
REVOKE EXECUTE ON FUNCTION
  classroom_class_teachers_sync(), classroom_memberships_lock(), classroom_student_cleanup(),
  classroom_tenants_lock(), demo_email_outbox_drop(), demo_row_cap(), demo_tenant_readonly(),
  demo_tenants_lock(),
  classroom_class_open(uuid), classroom_sync_class(uuid), trial_email_key(text)
FROM faktur_app;
-- EET records (0123) are evidence of a reported sale: a mistake is corrected
-- with a negative record (§ 8 of the EET act), never by deleting the row.
REVOKE DELETE ON eet_records FROM faktur_app;

-- Billanta for platforms (0128): apps are disabled and connections revoked,
-- never deleted, so the history of who had access survives.
REVOKE DELETE ON oauth_clients, oauth_grants, order_invoices FROM faktur_app;

-- Marketplace orders (0129) are the record that an order was already invoiced.
-- Deleting one would let the next sync invoice the order again.
REVOKE DELETE ON marketplace_orders FROM faktur_app;

-- Feedback board (0133): global tables, no tenant and no RLS (an idea is about
-- Billanta, not a company's books). A vote is cast or taken back, never edited.
-- Status e-mails go out only through enqueue_feedback_status_email.
REVOKE UPDATE ON feedback_votes FROM faktur_app;

-- Site banner (0134): one settings row, edited in place, never added or removed.
REVOKE INSERT, DELETE ON site_banner FROM faktur_app;

-- Tax-deadline reminder (0135): a done mark or a muted kind is set or taken
-- back (deleted), never edited.
REVOKE UPDATE ON tax_deadline_marks, tax_deadline_mutes FROM faktur_app;

-- Buyer evidence of Billanta's own sales (0140): kept for the tax office. The
-- app records a check and later completes it from the Checkout webhook; it
-- never rewrites the check itself or deletes it.
REVOKE UPDATE, DELETE ON platform_buyer_checks FROM faktur_app;
GRANT UPDATE (checkout_country, checkout_tax_ids, checkout_mismatch, completed_at) ON platform_buyer_checks TO faktur_app;

-- Double-entry ledger (0150): the deník is append-only. A correction is a storno
-- entry plus a new one; the only update is linking an entry to its storno
-- (reversed_by_entry_id, guarded by a trigger). Accounts and the settings row
-- are edited in place, never deleted (lines point at accounts).
REVOKE UPDATE, DELETE ON journal_entries, journal_lines FROM faktur_app;
GRANT UPDATE (reversed_by_entry_id) ON journal_entries TO faktur_app;
REVOKE DELETE ON ledger_settings, ledger_accounts FROM faktur_app;
