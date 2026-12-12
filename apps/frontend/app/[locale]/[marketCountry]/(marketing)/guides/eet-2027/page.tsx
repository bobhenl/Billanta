import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ExternalLink } from 'lucide-react';
import { GuidePage, GuideSection, guideMetadata } from '@/components/public-tools/guide-page';
import { Link } from '@/i18n/navigation';
import { getGuide, isPublishedIn } from '@/lib/public-tools';

const SLUG = 'eet-2027';
type Params = { locale: string };

/**
 * The date the facts below were checked against eet.gov.cz (docs/eet.md
 * has the research behind the in-app EET). Move it only after re-checking
 * them, since the page prints it as "updated".
 */
const CHECKED = '2026-12-12';
const OFFICIAL_URL = 'https://eet.gov.cz/cs/koho-se-eet-tyka/kdo-musi-evidovat-trzby';
const LINKS = {
  law: 'https://e-sbirka.gov.cz/sb/2026/180',
  exempt: 'https://eet.gov.cz/cs/koho-se-eet-tyka/co-je-z-evidence-trzeb-vyjmuto',
  app: 'https://eet.gov.cz/cs/zacinam-s-eet/webova-aplikace-moje-eet'
} as const;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale } = await params;
  return guideMetadata(SLUG, locale);
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {items.map((i) => (
        <li key={i}>{i}</li>
      ))}
    </ul>
  );
}

export default async function EetGuide({ params }: { params: Promise<Params> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('tools.guides.items.eet');
  const sources = { checked: CHECKED, officialUrl: OFFICIAL_URL, officialLabel: t('officialSource'), disclaimer: t('disclaimer') };
  // Czech rules: outside cs and en GuidePage shows the Czech-rules notice instead.
  if (!isPublishedIn(getGuide(SLUG)!, locale))
    return (
      <GuidePage slug={SLUG} locale={locale} sources={sources}>
        {null}
      </GuidePage>
    );

  return (
    <GuidePage slug={SLUG} locale={locale} sources={sources}>
      <GuideSection title={t('whatTitle')}>
        <p>{t('what')}</p>
        <Bullets items={t.raw('contact') as string[]} />
        <p>{t('cashAlways')}</p>
      </GuideSection>
      <GuideSection title={t('invoicesTitle')}>
        <p>{t('invoices')}</p>
        <Bullets items={t.raw('notRecorded') as string[]} />
        <p>{t('invoicesOnSite')}</p>
      </GuideSection>
      <GuideSection title={t('exemptTitle')}>
        <p>{t('exempt')}</p>
      </GuideSection>
      <GuideSection title={t('howTitle')}>
        <p>{t('how')}</p>
      </GuideSection>
      <GuideSection title={t('billantaTitle')}>
        <p>{t('billanta')}</p>
        <p>
          <Link href="/create-invoice" className="font-medium text-primary hover:underline">
            {t('generatorLink')}
          </Link>
        </p>
      </GuideSection>
      <GuideSection title={t('linksTitle')}>
        <ul className="space-y-1.5">
          {(['law', 'exempt', 'app'] as const).map((k) => (
            <li key={k}>
              <a href={LINKS[k]} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                {t(`links.${k}`)}
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      </GuideSection>
    </GuidePage>
  );
}
