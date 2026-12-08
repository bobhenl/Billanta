'use client';

import { ArrowRight, MapPin } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useMarketingCountry } from '@/components/marketing-country';
import { Link } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locales';
import { FEATURE_SCOPES, outsideScope } from '@/lib/marketing-copy';
import type { MarketingCountryFacts } from '@/lib/marketing-facts';
import { cn } from '@/lib/utils';

/**
 * Notes for the public pages whose content is Czech or Slovak by nature
 * (templates under Czech law, ISDOC, the EPO filing, the CZ comparison). They
 * stay as they are; a visitor whose country (the header picker, else the CDN
 * guess) is outside them is told so instead of reading it as their own.
 * Server HTML renders the locale's default country like the homepage, so a
 * Czech page ships without the note and a crawler sees what a Czech visitor sees.
 */

function useNames() {
  const locale = useLocale();
  const intl = intlLocale(locale);
  const names = new Intl.DisplayNames([intl], { type: 'region' });
  const name = (code: string) => names.of(code) ?? code;
  const list = (codes: readonly string[]) => new Intl.ListFormat(intl, { type: 'conjunction' }).format(codes.map(name));
  return { name, list };
}

const noteClass = 'flex gap-2.5 rounded-xl border border-primary/30 bg-primary/5 p-3.5 text-sm leading-relaxed';

function Note({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn(noteClass, className)} role="note">
      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** /compare and the homepage teaser compare the apps and prices of one market (lib/competitors.ts). */
export function CompareCountryNote({ defaultCountry, market, className }: { defaultCountry: string; market: string; className?: string }) {
  const t = useTranslations('marketing.countryScope');
  const { country } = useMarketingCountry(defaultCountry);
  const { name } = useNames();
  if (country === market) return null;
  return (
    <Note className={className}>
      {t('compare', { market: name(market), country: name(country) })}{' '}
      <Link href="/pricing" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
        {t('compareLink', { country: name(country) })}
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </Note>
  );
}

/** The invoice templates follow one country's law (templateLawCountry); the guest editor knows the visitor's. */
export function TemplatesCountryNote({ defaultCountry, law, className }: { defaultCountry: string; law: string; className?: string }) {
  const t = useTranslations('marketing.countryScope');
  const { country } = useMarketingCountry(defaultCountry);
  const { name } = useNames();
  if (country === law) return null;
  return (
    <Note className={className}>
      {t('templates', { law: name(law), country: name(country) })}{' '}
      <Link href={`/create-invoice?country=${country}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
        {t('templatesLink', { country: name(country) })}
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </Note>
  );
}

type FeatureProps = { feature: string; facts: Record<string, MarketingCountryFacts>; defaultCountry: string };

/** What a feature page's visitor gets in their own country, or null where the page already describes it. */
function useFeatureText({ feature, facts, defaultCountry }: FeatureProps): string | null {
  const t = useTranslations('marketing.countryScope');
  const tf = useTranslations('marketing.features');
  const { country } = useMarketingCountry(defaultCountry);
  const { name, list } = useNames();
  const f = facts[country];
  if (!f) return null;
  // The QR page is about the Czech QR Platba; every other country prints its own code, or none.
  if (feature === 'qr') return country === 'CZ' ? null : f.qr ? tf(`qr.${f.qr}`) : t('qrNone', { country: name(country) });
  const scope = FEATURE_SCOPES[feature];
  if (!scope || !outsideScope(country, scope)) return null;
  const instead = feature === 'isdoc' ? t('ubl') : feature === 'vat' && f.vat?.kind === 'pack' ? tf('vat.pack', { form: f.vat.form }) : null;
  return [t('only', { countries: list(scope) }), instead].filter(Boolean).join(' ');
}

/** Under a feature page's lead. */
export function FeatureCountryNote(props: FeatureProps & { className?: string }) {
  const t = useTranslations('marketing.countryScope');
  const { country } = useMarketingCountry(props.defaultCountry);
  const { name } = useNames();
  const text = useFeatureText(props);
  if (!text) return null;
  return (
    <Note className={props.className}>
      <span className="font-semibold">{t('yourCountry', { country: name(country) })}</span> {text}
    </Note>
  );
}

/** A feature card on /features: the server's description, with the visitor's country's line under it when it differs. */
export function FeatureCardNote(props: FeatureProps) {
  const text = useFeatureText(props);
  if (!text) return null;
  return <span className="mt-2 block text-xs leading-relaxed text-primary">{text}</span>;
}
