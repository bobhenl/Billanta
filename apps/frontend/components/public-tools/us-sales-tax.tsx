import { ExternalLink } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { countryPack, NO_STATE_SALES_TAX, US_ECONOMIC_NEXUS, US_STATES } from '@faktur/cz-compliance';
import { intlLocale } from '@/i18n/locales';

/**
 * US sales tax on /invoicing-in/us: the economic-nexus threshold of every
 * state and the states with no state sales tax, rendered from
 * US_ECONOMIC_NEXUS and NO_STATE_SALES_TAX in the US pack, nothing typed in
 * by hand. The pack's own caveat says where the thresholds come from (tax
 * software publishers' summaries, cross-checked, not every revenue
 * department), so the page says that too, with the date the pack was
 * checked. What counts as sales is English text in the pack and is shown
 * as such (lang="en").
 *
 * What Billanta does is limited to what the product does: the rate typed on
 * the invoice, printed separately, and the return summary in Reports, which
 * groups by rate because no state is stored per line
 * (countries/us/return-summary.ts). No nexus advice, no filing.
 */
export async function UsSalesTaxSection({ locale }: { locale: string }) {
  const t = await getTranslations('usSalesTax');
  const pack = countryPack('US');
  if (!pack) return null;
  const names = new Map(US_STATES.map((s) => [s.code, s.name]));
  const usd = new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  const num = new Intl.NumberFormat(intlLocale(locale));
  const day = (iso: string) => new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
  const rows = US_ECONOMIC_NEXUS.filter((r) => r.sales != null).sort((a, b) => (names.get(a.subdivision) ?? '').localeCompare(names.get(b.subdivision) ?? ''));
  const noTax = US_STATES.filter((s) => NO_STATE_SALES_TAX.has(s.code)).map((s) => s.name);
  const wayfair = pack.sources.find((s) => s.title.includes('Wayfair'));

  return (
    <section>
      <h2 className="mt-12 text-xl font-bold tracking-tight">{t('title')}</h2>
      <div className="mt-3 space-y-3 text-sm leading-relaxed">
        <p>{t('intro')}</p>
        <p>
          {t('nexus')}{' '}
          {wayfair && (
            <a href={wayfair.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
              {t('wayfairLink')}
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
          )}
        </p>
        <p>{t('period')}</p>
      </div>

      <h3 className="mt-8 text-lg font-bold">{t('tableTitle')}</h3>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead className="text-muted-foreground">
            <tr className="border-b border-border">
              <th className="py-2 pr-4 font-medium">{t('stateCol')}</th>
              <th className="py-2 pr-4 font-medium">{t('salesCol')}</th>
              <th className="py-2 pr-4 font-medium">{t('countCol')}</th>
              <th className="py-2 font-medium">{t('notesCol')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const name = names.get(r.subdivision) ?? r.subdivision;
              const notes = [
                ...(r.transactions != null && r.combine === 'and' ? [t('bothNeeded')] : []),
                ...(r.transactions == null && r.transactionsDroppedFrom ? [t('countDropped', { date: day(r.transactionsDroppedFrom) })] : []),
                ...(NO_STATE_SALES_TAX.has(r.subdivision) ? [t('localOnly')] : [])
              ];
              return (
                <tr key={r.subdivision} className="border-b border-border/60 align-top">
                  <td className="py-2 pr-4 font-medium">
                    {r.source ? (
                      <a href={r.source.url} target="_blank" rel="noopener" className="text-primary hover:underline" title={r.source.title}>
                        {name}
                      </a>
                    ) : (
                      name
                    )}
                  </td>
                  <td className="py-2 pr-4 tabular-nums">{usd.format(r.sales!)}</td>
                  <td className="py-2 pr-4 tabular-nums">{r.transactions != null ? t('count', { n: num.format(r.transactions) }) : t('noCount')}</td>
                  <td className="py-2 text-muted-foreground">
                    {notes.join(' ')}
                    {r.measures && (
                      <>
                        {notes.length > 0 && ' '}
                        {t('measures')} <span lang="en">{r.measures}</span>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h3 className="mt-8 text-lg font-bold">{t('noTaxTitle')}</h3>
      <p className="mt-2 text-sm leading-relaxed">{t('noTax', { states: new Intl.ListFormat(intlLocale(locale), { type: 'conjunction' }).format(noTax) })}</p>

      <h3 className="mt-8 text-lg font-bold">{t('billantaTitle')}</h3>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
        <li>{t('billantaRate')}</li>
        <li>{t('billantaSummary')}</li>
        <li>{t('billantaNot')}</li>
      </ul>

      <p className="mt-6 rounded-xl border border-border bg-card p-4 text-xs leading-relaxed text-muted-foreground">{t('dataNote', { date: day(pack.verifiedAt) })}</p>
    </section>
  );
}
