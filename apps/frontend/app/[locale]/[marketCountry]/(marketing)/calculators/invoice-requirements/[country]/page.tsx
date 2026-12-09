import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { countryInvoiceView, indirectTaxName, localized } from '@faktur/cz-compliance';
import { CountryToolShell, countryToolMetadata, resolveToolCountry } from '@/components/public-tools/country-tool-parts';
import { PackInvoiceChecklist } from '@/components/public-tools/pack-invoice-checklist';
import { countryName, countryOptions } from '@/lib/tool-countries';

const TOOL = 'invoice-requirements';
type Params = { locale: string; country: string };

// Countries are switched on at run time (EXTRA_COUNTRIES): rendered on demand, refreshed daily.
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}

async function texts(locale: string, code: string) {
  const t = await getTranslations({ locale, namespace: 'tools.countryTools.invoice' });
  const view = countryInvoiceView(code)!;
  const country = countryName(code, locale);
  return view.statutory
    ? { view, country, title: t('title', { country }), description: t('description', { country, count: view.requirements.length }) }
    : { view, country, title: t('titlePractice', { country }), description: t('descriptionPractice', { country }) };
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, country } = await params;
  const code = resolveToolCountry(TOOL, locale, country);
  const { title, description } = await texts(locale, code);
  return countryToolMetadata({ tool: TOOL, code, locale, title, description });
}

export default async function CountryInvoiceRequirementsPage({ params }: { params: Promise<Params> }) {
  const { locale, country: param } = await params;
  setRequestLocale(locale);
  const code = resolveToolCountry(TOOL, locale, param);
  const { view, country, title, description } = await texts(locale, code);
  const t = await getTranslations('tools.countryTools.invoice');
  const format = await getFormatter();
  const day = (d: string) => format.dateTime(new Date(`${d}T12:00:00Z`), { dateStyle: 'long', timeZone: 'UTC' });
  const limit = view.simplifiedThreshold
    ? format.number(view.simplifiedThreshold.amount, { style: 'currency', currency: view.simplifiedThreshold.currency, maximumFractionDigits: 0 })
    : null;
  const sources = [view.source, ...view.einvoicing.map((m) => m.source)].filter((s): s is { title: string; url: string } => !!s);

  return (
    <CountryToolShell
      tool={TOOL}
      code={code}
      locale={locale}
      title={title}
      description={description}
      lead={view.statutory ? t('lead') : t('practice', { country })}
      sources={sources}
      verifiedAt={view.verifiedAt}
      after={
        <>
          {(view.title || limit) && (
            <section>
              <h2 className="text-xl font-semibold">{t('documentTitle')}</h2>
              {view.title && <p className="mt-3 text-sm leading-relaxed">{t('docTitle', { title: localized(view.title.standard, locale) })}</p>}
              {view.title?.simplified && <p className="mt-2 text-sm leading-relaxed">{t('docTitleSimplified', { title: localized(view.title.simplified, locale) })}</p>}
              {limit && <p className="mt-2 text-sm leading-relaxed">{t('simplified', { amount: limit })}</p>}
            </section>
          )}
          <section>
            <h2 className="text-xl font-semibold">{t('numberingTitle')}</h2>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
              <li>{view.numbering.gapless ? t('gapless') : t('notGapless')}</li>
              {view.numbering.multipleSeries && <li>{t('multipleSeries')}</li>}
              {view.numbering.seriesRegistration && <li>{t('seriesRegistration')}</li>}
              {view.homeCurrencyTaxRequired && <li>{t('homeCurrency', { currency: view.currency })}</li>}
              <li>{t('retention', { years: view.retentionYears })}</li>
            </ul>
          </section>
          <section>
            <h2 className="text-xl font-semibold">{t('einvoicingTitle')}</h2>
            {view.einvoicing.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">{t('einvoicingNone', { country })}</p>
            ) : (
              <ul className="mt-3 space-y-3 text-sm">
                {view.einvoicing.map((m, i) => (
                  <li key={i} className="rounded-lg border border-border p-3">
                    <p className="font-medium">
                      {t(`scope.${m.scope}`)} · {m.from === 'in_force' ? t('inForce') : t('from', { date: day(m.from) })}
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      {t(`model.${m.model}`)}
                      {m.platform ? ` (${m.platform})` : ''}
                    </p>
                    {m.formats.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{t('formats', { formats: m.formats.join(', ') })}</p>}
                    {m.appliesTo && (
                      <p lang="en" className="mt-1 text-xs text-muted-foreground">
                        {m.appliesTo}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      }
    >
      <PackInvoiceChecklist
        code={code}
        requirements={view.requirements}
        taxName={indirectTaxName(code, locale)}
        simplifiedLimit={limit}
        countries={countryOptions(TOOL, locale, false)}
      />
    </CountryToolShell>
  );
}
