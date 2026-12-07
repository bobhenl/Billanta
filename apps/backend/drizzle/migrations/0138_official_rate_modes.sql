-- A company outside CZ and SK converts its foreign-currency documents at
-- the official list of its own currency (NBP for PLN, BNR for RON, HMRC
-- monthly rates for GBP, Riksbank for SEK…), or at an ECB cross rate when
-- that list cannot give the rate (exports/home-rates.ts). Until now such a
-- document was stored as 'cnb_daily' and its PDF claimed a ČNB rate.
--
-- Only the check is widened. Issued documents are immutable, so their
-- stored mode is not rewritten here; new documents get the real mode.
-- Drop-then-add keeps it idempotent.
ALTER TABLE "invoices" DROP CONSTRAINT IF EXISTS "invoices_exchange_rate_mode_check";
--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_exchange_rate_mode_check"
  CHECK ("exchange_rate_mode" IS NULL OR "exchange_rate_mode" IN (
    'cnb_daily', 'ecb_daily', 'ecb_cross',
    'nbp_daily', 'mnb_daily', 'bnr_daily', 'riksbank_daily', 'dnb_daily', 'norgesbank_daily',
    'hmrc_monthly', 'rba_daily', 'boc_daily', 'ustreasury_quarterly',
    'annual', 'manual', 'none'
  ));
