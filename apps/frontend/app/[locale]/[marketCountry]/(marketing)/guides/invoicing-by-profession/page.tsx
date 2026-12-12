import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ArrowRight, ExternalLink } from 'lucide-react';
import { VAT_RATES, type VatCountry } from '@faktur/cz-compliance';
import { GuidePage, GuideSection, guideMetadata } from '@/components/public-tools/guide-page';
import { LawLink } from '@/components/public-tools/invoice-template';
import { CountryVariants } from '@/components/marketing-country-gate';
import { Link } from '@/i18n/navigation';
import { pricingCountries } from '@/lib/pricing-caps';
import { PROFESSIONS, type NoteKey, type UnitKey } from '@/lib/profession-presets';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

const SLUG = 'invoicing-by-profession';
type Params = { locale: string };

// The VAT notes switch with the visitor's country, and the default country comes from the open packs (a run-time value).
export const revalidate = 3600;

/**
 * The date the notes below were checked against their sources (each note
 * links its own). Move it only after re-checking them, since the page
 * prints it as "updated".
 */
const CHECKED = '2026-12-12';
const LINKS = {
  yourEurope: 'https://europa.eu/youreurope/business/taxation/vat/cross-border-vat/index_en.htm',
  oss: 'https://vat-one-stop-shop.ec.europa.eu/one-stop-shop_en',
  eet: 'https://eet.gov.cz/cs/koho-se-eet-tyka/kdo-musi-evidovat-trzby',
  ekasa: 'https://podpora.financnasprava.sk/574000-Pokladni%C4%8Dn%C3%BD-doklad-z-pokladnice-e-kasa-klient-pri-%C3%BAhrade-fakt%C3%BAry-alebo-jej-%C4%8Dasti'
} as const;

/** The variants of the notes: Czech rules, Slovak rules, or generic for anywhere else. */
type Variant = 'cz' | 'sk' | 'intl';
const VARIANT_OF: Readonly<Record<string, Variant>> = { CZ: 'cz', SK: 'sk' };

/** Where each note's claim comes from, per variant: a section of the act, an official page, or our own template. */
type Source = { rule: string } | { href: string; label: keyof typeof LINKS } | { path: string; label: 'identified' };
const SOURCES: Readonly<Record<NoteKey, Partial<Record<Variant | 'all', Source>>>> = {
  reverseCharge: { cz: { rule: '§92e ZDPH' }, sk: { rule: '§69/12 ZoDPH' } },
  education: { cz: { rule: '§57/1 ZDPH' } },
  cash: { cz: { href: LINKS.eet, label: 'eet' }, sk: { href: LINKS.ekasa, label: 'ekasa' } },
  license: {},
  euServices: {
    cz: { path: '/invoice-templates/identified-person', label: 'identified' },
    sk: { rule: '§7a/1 ZoDPH' },
    intl: { href: LINKS.yourEurope, label: 'yourEurope' }
  },
  oss: { all: { href: LINKS.oss, label: 'oss' } }
};

type Note = Partial<Record<Variant | 'all', string>>;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale } = await params;
  return guideMetadata(SLUG, locale);
}

const rates = (country: VatCountry) =>
  VAT_RATES[country].rates
    .filter((r) => r > 0)
    .map((r) => `${r} %`)
    .join(', ');

export default async function ProfessionsGuide({ params }: { params: Promise<Params> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('tools.guides.items.professions');
  const notes = t.raw('notes') as Record<NoteKey, Note>;
  // The country the server renders first, as on /pricing: the locale's own, else the first pack that speaks it.
  const { defaultCountry } = pricingCountries(locale);

  async function SourceLink({ source }: { source: Source }) {
    if ('rule' in source) return <LawLink rule={source.rule} />;
    if ('path' in source)
      return (
        <Link href={source.path} className="font-medium text-primary hover:underline">
          {t(`sources.${source.label}`)}
        </Link>
      );
    return (
      <a href={source.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
        {t(`sources.${source.label}`)}
        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
      </a>
    );
  }

  /** A profession's notes in one variant; a note without text for it is left out, not told in another country's terms. */
  function Notes({ keys, variant }: { keys: readonly NoteKey[]; variant: Variant }) {
    const shown = keys.flatMap((k) => {
      const text = notes[k]?.[variant] ?? notes[k]?.all;
      return text ? [{ k, text, source: SOURCES[k][variant] ?? SOURCES[k].all }] : [];
    });
    if (!shown.length) return null;
    return (
      <ul className="space-y-2 rounded-xl border border-border bg-card p-4 text-sm leading-6">
        {shown.map(({ k, text, source }) => (
          <li key={k}>
            <span className="font-semibold">{t(`noteTitles.${k}`)}:</span> {text}
            {source && (
              <>
                {' '}
                <SourceLink source={source} />
              </>
            )}
          </li>
        ))}
      </ul>
    );
  }

  const variants = (render: (v: Variant) => React.ReactNode) => (
    <CountryVariants
      defaultCountry={defaultCountry}
      variantOf={VARIANT_OF}
      fallback="intl"
      variants={{ cz: render('cz'), sk: render('sk'), intl: render('intl') }}
    />
  );

  return (
    <GuidePage
      slug={SLUG}
      locale={locale}
      sources={{ checked: CHECKED, officialUrl: LINKS.yourEurope, officialLabel: t('officialSource'), disclaimer: t('disclaimer') }}
    >
      <GuideSection title={t('howTitle')}>
        <p>{t('how')}</p>
        {variants((v) => (
          <p className="text-muted-foreground">{t(`rules.${v}`, v === 'intl' ? {} : { rates: rates(v === 'cz' ? 'CZ' : 'SK') })}</p>
        ))}
        <nav aria-label={t('listTitle')}>
          <ul className="flex flex-wrap gap-2">
            {PROFESSIONS.map((p) => (
              <li key={p.slug}>
                <a href={`#${p.slug}`} className="inline-block rounded-full border border-border px-3 py-1 text-sm hover:border-primary hover:text-primary">
                  {t(`list.${p.slug}.name`)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </GuideSection>
      {PROFESSIONS.map((p) => {
        const items = t.raw(`list.${p.slug}.items`) as string[];
        return (
          <section key={p.slug} id={p.slug} className="scroll-mt-24">
            <h2 className="text-xl font-bold tracking-tight">{t(`list.${p.slug}.name`)}</h2>
            <div className="mt-3 space-y-3 text-[15px] leading-7 text-foreground/90">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('itemsLabel')}</p>
              <ul className="divide-y divide-border rounded-xl border border-border">
                {p.items.map((i, n) => (
                  <li key={i.text.en} className="flex justify-between gap-4 px-4 py-2 text-sm">
                    <span>{items[n]}</span>
                    <span className="shrink-0 text-muted-foreground">{t(`units.${i.unit as UnitKey}`)}</span>
                  </li>
                ))}
              </ul>
              <p>
                <span className="font-semibold">{t('depositLabel')}:</span> {t(`list.${p.slug}.deposit`)}
              </p>
              {variants((v) => (
                <Notes keys={p.notes} variant={v} />
              ))}
              <Link href={`/create-invoice?profession=${p.slug}`} className={cn(buttonClass.primary, 'w-full px-5 py-2.5 sm:w-auto')}>
                {t('button')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </section>
        );
      })}
      <GuideSection title={t('depositsTitle')}>
        <p>{t('deposits')}</p>
        <p>
          <Link href="/create-invoice?template=proforma-invoice" className="font-medium text-primary hover:underline">
            {t('proformaLink')}
          </Link>
        </p>
      </GuideSection>
    </GuidePage>
  );
}

