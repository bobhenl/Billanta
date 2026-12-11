import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { countryInvoiceView, indirectTaxName, localized, type CountryInvoiceView } from '@faktur/cz-compliance';
import { CountryToolShell, countryToolMetadata, resolveToolCountry } from '@/components/public-tools/country-tool-parts';
import { PackInvoiceChecklist } from '@/components/public-tools/pack-invoice-checklist';
import type { FaqEntry } from '@/components/public-tools/tool-faq';
import { intlLocale } from '@/i18n/locales';
import { countryName, countryOptions, toolToday } from '@/lib/tool-countries';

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
  const faq = await invoiceFaq(view, locale, country, day);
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
      faq={faq}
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

/**
 * Questions answered from the same pack view as the checklist and the
 * sections above, mostly in the very sentences those sections print. The
 * item list is the unconditional items only: the conditional ones depend on
 * answers the checklist asks for. Questions name the country and answers
 * open with the direct answer (yes or no, the number of years).
 */
async function invoiceFaq(view: CountryInvoiceView, locale: string, country: string, day: (d: string) => string): Promise<FaqEntry[]> {
  const t = await getTranslations('tools.countryTools.invoice');
  const f = await getTranslations('calculatorFaq.invoiceCountry');
  const always = view.requirements.filter((r) => !r.when && r.minTotal == null).map((r) => t(`fields.${r.field}`));
  const items = new Intl.ListFormat(intlLocale(locale), { type: 'conjunction' }).format(always);
  const out: FaqEntry[] = [];
  if (always.length > 0) {
    out.push({ q: f('items.q', { country }), a: f(view.statutory ? 'items.a' : 'items.practice', { country, items }) });
  }
  const numbering = [
    view.numbering.gapless ? t('gapless') : t('notGapless'),
    view.numbering.multipleSeries ? t('multipleSeries') : '',
    view.numbering.seriesRegistration ? t('seriesRegistration') : ''
  ].filter(Boolean);
  out.push({ q: f('numbering.q', { country }), a: `${f(view.numbering.gapless ? 'numbering.gapless' : 'numbering.gaps', { country })} ${numbering.slice(1).join(' ')}`.trim() });
  out.push({ q: f('retention.q', { country }), a: f('retention.a', { country, years: view.retentionYears }) });
  const mandates = view.einvoicing.map(
    (m) => `${t(`scope.${m.scope}`)} (${m.from === 'in_force' ? t('inForce') : t('from', { date: day(m.from) })}): ${t(`model.${m.model}`)}${m.platform ? ` (${m.platform})` : ''}.`
  );
  const inForce = view.einvoicing.some((m) => m.from === 'in_force' || m.from <= toolToday());
  const lead = mandates.length ? f(inForce ? 'einvoicing.yes' : 'einvoicing.planned', { country }) : f('einvoicing.no', { country });
  out.push({ q: f('einvoicing.q', { country }), a: `${lead} ${mandates.length ? mandates.join(' ') : t('einvoicingNone', { country })}` });
  return out;
}
