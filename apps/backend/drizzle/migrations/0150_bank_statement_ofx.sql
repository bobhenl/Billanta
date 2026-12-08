-- Uploads also take OFX / QFX ("Money / Quicken" downloads of US, UK and
-- some EU banks). MT940 already has its value; camt.052 and camt.054 are
-- stored as camt053, so a movement in an intraday report and later in the
-- day's statement is the same row.
ALTER TYPE "bank_statement_source" ADD VALUE IF NOT EXISTS 'ofx';
