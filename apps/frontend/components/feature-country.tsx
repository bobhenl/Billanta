'use client';

import type { ReactNode } from 'react';
import { ArrowRight, Check, MapPin } from 'lucide-react';
import { useLocale } from 'next-intl';
import { useMarketingCountry } from '@/components/marketing-country';
import { Link } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locales';
import { featureVariant, fillExample, isHomeCountry, type FeatureVariant } from '@/lib/marketing-copy';
import type { MarketingCountryFacts } from '@/lib/marketing-facts';

/**
 * Country-aware parts of /features, its pages and the audience pages. The
 * server resolves every copy a page can show (messages `featurePages` and
 * `featureCountry` stay server-only) and renders the one for the locale's
 * default country, which is what crawlers and the structured data get. In
 * the browser the visitor's country (header picker, else the CDN guess)
 * picks its own copy, so an Irish visitor never reads about Fio or ARES and
 * never sees a card for a feature Ireland does not get.
 */

export type FeatureCopy = {
  name: string;
  title: string;
  description: string;
  lead: string;
  points: string[];
  steps: string[];
  faq: { q: string; a: string }[];
  details: { title: string; text: string[] }[];
};

type Facts = Record<string, MarketingCountryFacts>;

/** The visitor's country and its facts; a country the server sent no facts for falls back to the default. */
function useCountryFacts(facts: Facts, defaultCountry: string): { country: string; f: MarketingCountryFacts } {
  const { country } = useMarketingCountry(defaultCountry);
  return facts[country] ? { country, f: facts[country] } : { country: defaultCountry, f: facts[defaultCountry]! };
}

function useCountryName() {
  const locale = useLocale();
  const names = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' });
  return (code: string) => names.of(code) ?? code;
}

/** `home` for Czech and Slovak visitors, `abroad` (or nothing) for everyone else. */
export function ByCountry({ defaultCountry, home, abroad }: { defaultCountry: string; home: ReactNode; abroad?: ReactNode }) {
  const { country } = useMarketingCountry(defaultCountry);
  return <>{isHomeCountry(country) ? home : (abroad ?? null)}</>;
}

export type FeatureCardCopy = { slug: string; key: string; copies: Partial<Record<FeatureVariant, { name: string; description: string }>> };

/** The /features grid: only the features the visitor's country gets, each in that country's words. */
export function FeatureCardList({ cards, facts, defaultCountry }: { cards: FeatureCardCopy[]; facts: Facts; defaultCountry: string }) {
  const { country, f } = useCountryFacts(facts, defaultCountry);
  return (
    <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map(({ slug, key, copies }) => {
        const variant = featureVariant(key, country, f);
        const picked = variant ? (copies[variant] ?? copies.home) : null;
        if (!picked) return null;
        const copy = fillExample(picked, f.labelPair);
        return (
          <li key={slug}>
            <Link
              href={`/features/${slug}`}
              className="group flex h-full flex-col rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
            >
              <h2 className="flex items-center justify-between gap-2 text-base font-bold">
                {copy.name}
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden="true" />
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{copy.description}</p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export type FeatureUnavailable = {
  /** `{country}` is filled in here; `{form}` from the country's return summary when `textForm` is set. */
  text: string;
  textForm?: string;
  link: { href: string; label: string };
};

type PageProps = {
  featureKey: string;
  facts: Facts;
  defaultCountry: string;
  copies: Partial<Record<FeatureVariant, FeatureCopy>>;
  labels: { breadcrumb: string; pointsTitle: string; stepsTitle: string; faqTitle: string };
  /** For a country that does not get the feature: the page keeps its own copy and says what the country gets instead. */
  unavailable?: FeatureUnavailable;
  /** A line for one home country whose own scheme differs from the page's (PAY by square on the Czech QR page). */
  countryNotes?: Record<string, string>;
  /** The CTA and demo block between the write-up and the FAQ, rendered by the server. */
  middle?: ReactNode;
};

function Note({ children }: { children: ReactNode }) {
  return (
    <div className="mt-4 flex max-w-2xl gap-2.5 rounded-xl border border-primary/30 bg-primary/5 p-3.5 text-sm leading-relaxed" role="note">
      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** A feature page from the breadcrumb to the FAQ, in the copy of the visitor's country. */
export function FeaturePageBody({ featureKey, facts, defaultCountry, copies, labels, unavailable, countryNotes, middle }: PageProps) {
  const { country, f } = useCountryFacts(facts, defaultCountry);
  const name = useCountryName();
  const variant = featureVariant(featureKey, country, f);
  const copy = fillExample((variant && copies[variant]) || copies.home!, f.labelPair);
  const form = f.vat?.kind === 'pack' ? f.vat.form : null;
  const noteText =
    !variant && unavailable
      ? (form && unavailable.textForm ? unavailable.textForm.replace('{form}', form) : unavailable.text).replace('{country}', name(country))
      : null;
  const countryNote = countryNotes?.[country];

  return (
    <>
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/features" className="hover:text-foreground">
          {labels.breadcrumb}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">{copy.name}</span>
      </nav>

      <div className="mt-4">
        <h1 className="max-w-3xl text-3xl font-extrabold tracking-tight sm:text-4xl">{copy.title}</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{copy.lead}</p>
        {noteText && unavailable && (
          <Note>
            {noteText}{' '}
            <Link href={unavailable.link.href} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
              {unavailable.link.label}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Note>
        )}
        {countryNote && <Note>{countryNote}</Note>}
      </div>

      <div className="mt-10 grid gap-8 lg:grid-cols-2">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{labels.pointsTitle}</h2>
          <ul className="mt-4 space-y-3">
            {copy.points.map((p) => (
              <li key={p} className="flex gap-3 text-sm leading-relaxed">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{labels.stepsTitle}</h2>
          <ol className="mt-4 space-y-3">
            {copy.steps.map((s, i) => (
              <li key={s} className="flex gap-3 text-sm leading-relaxed">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                  {i + 1}
                </span>
                {s}
              </li>
            ))}
          </ol>
        </div>
      </div>

      {copy.details.length > 0 && (
        <div className="mt-12 max-w-3xl space-y-8">
          {copy.details.map((d) => (
            <div key={d.title}>
              <h2 className="text-xl font-bold tracking-tight">{d.title}</h2>
              {d.text.map((p) => (
                <p key={p} className="mt-3 leading-relaxed text-muted-foreground">
                  {p}
                </p>
              ))}
            </div>
          ))}
        </div>
      )}

      {middle}

      <div className="mt-14 max-w-3xl border-t border-border pt-8">
        <h2 className="text-xl font-bold tracking-tight">{labels.faqTitle}</h2>
        <dl className="mt-4 divide-y divide-border">
          {copy.faq.map(({ q, a }) => (
            <div key={q} className="py-4">
              <dt className="font-medium">{q}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">{a}</dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  );
}
