-- A Swiss or Liechtenstein company (home currency CHF) now converts its
-- foreign-currency documents at the ESTV daily rates (MWSTV Art. 45),
-- stored as 'estv_daily'. Until now CHF fell back to an ECB cross rate.
--
-- Only the check is widened (same list as 0138 plus 'estv_daily').
-- Drop-then-add keeps it idempotent.
ALTER TABLE "invoices" DROP CONSTRAINT IF EXISTS "invoices_exchange_rate_mode_check";
--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_exchange_rate_mode_check"
  CHECK ("exchange_rate_mode" IS NULL OR "exchange_rate_mode" IN (
    'cnb_daily', 'ecb_daily', 'ecb_cross',
    'nbp_daily', 'mnb_daily', 'bnr_daily', 'riksbank_daily', 'dnb_daily', 'norgesbank_daily',
    'hmrc_monthly', 'rba_daily', 'boc_daily', 'ustreasury_quarterly', 'estv_daily',
    'annual', 'manual', 'none'
  ));
