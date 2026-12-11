import type { Metadata } from 'next';
import { UserSearch } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { countryFeatures, homeCurrencyForCountry, lookupCzOffices, type CzOfficeTable } from '@faktur/cz-compliance';
import czOffices from '@/data/cz-offices.json';
import { Link } from '@/i18n/navigation';
import { buttonClass } from '@/lib/ui-classes';
import { checkedDate } from '@/lib/legislation-checked';
import { fetchTenant, fetchUsage, taxCountryOf, vatStatusOf } from '@/lib/tenant';
import { SettingsHeader } from '@/components/settings-header';
import { AnnualFilings } from './annual-filings';
import { AnnualSummary } from './annual-summary';
import { ExportPicker } from './export-picker';
import { VatFilings } from './vat-filings';
import { EpoGuide } from './epo-guide';
import { settingsGate } from '@/components/settings-gate';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('settings.exports');
  return { title: t('title') };
}

export default async function ExportsPage() {
  const gate = await settingsGate('exports');
  if (gate) return gate;
  const t = await getTranslations('settings.exports');
  const tDir = await getTranslations('accountantDirectory.promo');
  // The page works without it (CZ, nothing prefilled); the cards load their own figures.
  const [tenant, usage] = await Promise.all([fetchTenant().catch(() => null), fetchUsage()]);
  const features = usage?.features;
  const country = tenant ? taxCountryOf(tenant) : undefined;
  // Slovak companies file in eDane, so they get the SK forms and no EPO guide.
  const sk = country === 'SK';
  // A pack country has no VAT forms, EPO or DPFO here yet: just the CSV files (docs/country-packs.md).
  const cz = countryFeatures(country ?? 'CZ');
  // Office codes from the address, looked up here so the 60 kB table never reaches the browser.
  const offices = tenant && !sk ? lookupCzOffices(czOffices as unknown as CzOfficeTable, tenant.addressPostalCode, tenant.addressCity) : null;
  // Offices picked in Settings → Company win: the business address is not always the trvalý pobyt that decides them.
  // The pracoviště goes with its own office, never with the looked-up one.
  const ownOffice = tenant?.taxOffice != null;
  const prefill = {
    taxOffice: ownOffice ? tenant!.taxOffice! : (offices?.taxOffice ?? null),
    taxWorkplace: ownOffice ? (tenant!.taxWorkplace ?? null) : (offices?.taxWorkplace ?? null),
    ossz: tenant?.socialOffice != null ? String(tenant.socialOffice) : (offices?.ossz ?? null),
    dataBox: tenant?.dataBoxId ?? null,
    insurer: tenant?.healthInsurer ?? null
  };
  return (
    <div className="mx-auto max-w-3xl">
      <SettingsHeader title={t('title')} description={t('description')} />
      <ExportPicker home={homeCurrencyForCountry(country)} accounting={features?.accounting_export} czAccounting={cz.accountingExports} country={country} fiAccounting={country === 'FI'} />
      {cz.vatFilings && (
      <div className="mt-5">
        <VatFilings country={sk ? 'SK' : 'CZ'} identified={!sk && vatStatusOf(tenant) === 'identified'} checked={await checkedDate('vat_forms')} usage={features?.vat_filings} />
      </div>
      )}
      {cz.vatFilings && !sk && (
        <div className="mt-5">
          <EpoGuide />
        </div>
      )}
      {cz.selfEmployedTaxTools && (
      <div className="mt-5">
        <AnnualSummary country={sk ? 'SK' : 'CZ'} />
      </div>
      )}
      {/* The DPFO and ČSSZ files are Czech forms; Slovak filing XML is not built. */}
      {cz.selfEmployedTaxTools && !sk && (
        <div className="mt-5">
          <AnnualFilings prefill={prefill} usage={features?.income_tax_export} />
        </div>
      )}
      {/* Exports are what people hand to an accountant, so this is where the question comes up.
          The directory lists Czech and Slovak accountants only. */}
      {cz.accountantDirectory && (
      <aside className="mt-5 flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center">
        <UserSearch className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
        <div className="flex-1">
          <h2 className="font-bold">{tDir('title')}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{tDir('body')}</p>
        </div>
        <Link href="/accountants" className={buttonClass.secondary}>
          {tDir('cta')}
        </Link>
      </aside>
      )}
    </div>
  );
}
