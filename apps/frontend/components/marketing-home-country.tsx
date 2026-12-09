'use client';

import type { ComponentType } from 'react';
import { BellRing, FileSpreadsheet, Mic, QrCode, RefreshCw, Repeat, Receipt, Users, Wallet } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMarketingCountry } from '@/components/marketing-country';
import { FaqAccordion } from '@/components/segment-page';
import { featureDescriptionKey, featureTitleKey, homeFaqKeys, homeFeatureKeys, isHomeCountry, type HomeFaqKey, type HomeFeatureKey } from '@/lib/marketing-copy';
import type { MarketingCountryFacts } from '@/lib/marketing-facts';

type Icon = ComponentType<{ className?: string }>;

const ICONS: Record<HomeFeatureKey, Icon> = {
  aiVoice: Mic,
  qr: QrCode,
  bankSync: RefreshCw,
  reminders: BellRing,
  vat: FileSpreadsheet,
  taxEstimate: Wallet,
  recurring: Repeat,
  clientPortal: Users,
  expenses: Receipt
};

type Props = { facts: Record<string, MarketingCountryFacts>; defaultCountry: string };

function useFacts({ facts, defaultCountry }: Props) {
  const { country } = useMarketingCountry(defaultCountry);
  return facts[country] ? { country, f: facts[country] } : { country: defaultCountry, f: facts[defaultCountry]! };
}

/**
 * The homepage's six features for the visitor's country: every line is
 * something a company registered there gets (lib/marketing-copy.ts), and a
 * country without one of them gets a feature that works everywhere instead.
 */
export function HomeFeatures(props: Props) {
  const t = useTranslations('marketing.features');
  const { f } = useFacts(props);
  return (
    <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {homeFeatureKeys(f).map((key, slot) => {
        const FeatureIcon = ICONS[key];
        return (
          // Keyed by slot, not feature: when the visitor's country swaps a feature out after hydration,
          // the cards keep their place and only their text changes, instead of React moving them around
          // the grid (a layout shift).
          <li key={slot} className="flex gap-3 rounded-xl border border-border bg-card p-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <FeatureIcon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-bold leading-snug">{t(featureTitleKey(key, f))}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {t(featureDescriptionKey(key, f), { form: f.vat?.kind === 'pack' ? f.vat.form : '' })}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The homepage FAQ for the visitor's country. The server renders the locale's
 * default country, the same entries the FAQPage markup lists; a visitor who
 * picks another country sees its own price and drops the Czech/Slovak-only
 * questions.
 */
export function HomeFaq(props: Props & { answers: Partial<Record<HomeFaqKey, string>>; answersAbroad: Partial<Record<HomeFaqKey, string>>; className?: string }) {
  const t = useTranslations('marketing.faq.items');
  const { country, f } = useFacts(props);
  // `answers`: the ones the server puts together (the open countries), as the FAQPage markup quotes them.
  // Abroad a question can be worded without Czechia and Slovakia (qAbroad), and its answer leaves out their extras.
  const home = isHomeCountry(country);
  const answers = home ? props.answers : props.answersAbroad;
  const faq = homeFaqKeys(country).map((key) => ({
    q: !home && t.has(`${key}.qAbroad`) ? t(`${key}.qAbroad`) : t(`${key}.q`),
    a: answers[key] ?? t(`${key}.a`, { price: f.fromPrice })
  }));
  return <FaqAccordion faq={faq} className={props.className} />;
}
