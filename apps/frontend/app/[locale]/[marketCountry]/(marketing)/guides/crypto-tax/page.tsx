import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ArrowRight, CheckCircle2, ExternalLink, MinusCircle } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { GuidePage, GuideSection, guideMetadata } from '@/components/public-tools/guide-page';
import { CRYPTO_TAX_CHECKED, CRYPTO_TAX_SLUG, cryptoCountryPath, HEDQVIST_URL, liveCryptoCountries } from '@/lib/crypto-tax';
import { getGuide, isPublishedIn } from '@/lib/public-tools';
import { countryName } from '@/lib/tool-countries';

type Params = { locale: string };

// The country table lists pack countries switched on at run time (EXTRA_COUNTRIES).
export const revalidate = 86400;

const GFR_2022 = 'https://financnisprava.gov.cz/assets/cs/prilohy/d-seznam-dani/Info_kryptomeny_GFR.pdf';

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale } = await params;
  return guideMetadata(CRYPTO_TAX_SLUG, locale);
}

function Paragraphs({ items }: { items: string[] }) {
  return (
    <>
      {items.map((p) => (
        <p key={p}>{p}</p>
      ))}
    </>
  );
}

/**
 * The general part of the crypto tax guide and the table of country pages.
 * No FAQPage or HowTo markup: GuidePage emits the Article node, and the
 * country rows are plain links, not claims about the countries' law.
 */
export default async function CryptoTaxGuide({ params }: { params: Promise<Params> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!isPublishedIn(getGuide(CRYPTO_TAX_SLUG)!, locale)) {
    return (
      <GuidePage slug={CRYPTO_TAX_SLUG} locale={locale}>
        {null}
      </GuidePage>
    );
  }
  const t = await getTranslations('tools.guides.items.cryptoTax');
  const raw = (key: string) => t.raw(key) as string[];
  const countries = liveCryptoCountries(locale);

  return (
    <GuidePage
      slug={CRYPTO_TAX_SLUG}
      locale={locale}
      sources={{ checked: CRYPTO_TAX_CHECKED, officialUrl: HEDQVIST_URL, officialLabel: t('officialSource'), disclaimer: t('disclaimer') }}
    >
      <GuideSection title={t('principlesTitle')}>
        <Paragraphs items={raw('principles')} />
      </GuideSection>
      <GuideSection title={t('holdingTitle')}>
        <Paragraphs items={raw('holding')} />
      </GuideSection>
      <GuideSection title={t('swapsTitle')}>
        <Paragraphs items={raw('swaps')} />
      </GuideSection>
      <GuideSection title={t('incomeTitle')}>
        <Paragraphs items={raw('income')} />
      </GuideSection>
      <GuideSection title={t('vatTitle')}>
        <Paragraphs items={raw('vat')} />
      </GuideSection>
      <GuideSection title={t('freelancerTitle')}>
        <Paragraphs items={raw('freelancer')} />
      </GuideSection>
      <GuideSection title={t('countriesTitle')}>
        <p>{t('countriesLead')}</p>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-secondary/50 text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">
                  {t('colCountry')}
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  {t('colRule')}
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  {t('colHolding')}
                </th>
              </tr>
            </thead>
            <tbody>
              {countries.map((c) => (
                <tr key={c.code} className="border-t border-border align-top">
                  <th scope="row" className="px-3 py-2 font-semibold">
                    <Link href={cryptoCountryPath(c.code)} className="inline-flex items-center gap-1 text-primary hover:underline">
                      {countryName(c.code, locale)}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </th>
                  <td className="px-3 py-2">{t(`countries.${c.code}.summary`)}</td>
                  <td className="px-3 py-2">{t(`countries.${c.code}.holdingShort`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GuideSection>
      <GuideSection title={t('billantaTitle')}>
        <ul className="space-y-2">
          {raw('billanta').map((f) => (
            <li key={f} className="flex gap-2">
              <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{f}</span>
            </li>
          ))}
          <li className="flex gap-2 text-muted-foreground">
            <MinusCircle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('billantaNot')}</span>
          </li>
        </ul>
      </GuideSection>
      <GuideSection title={t('sourcesTitle')}>
        <ul className="space-y-1.5">
          {[
            { url: HEDQVIST_URL, label: t('sourceHedqvist') },
            { url: GFR_2022, label: t('sourceGfr') }
          ].map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                {s.label}
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground">{t('sourcesCountries')}</p>
      </GuideSection>
    </GuidePage>
  );
}
