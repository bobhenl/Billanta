import { ArrowRight, ChevronDown, ExternalLink, Info, type LucideIcon } from 'lucide-react';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { CreateInvoiceLink } from '@/components/marketing-account-links';
import { ByVisitorMarket, CountryResourcesBox } from '@/components/country-resources';
import { calculatorIsHomeMarket, guideIsHomeMarket } from '@/lib/market-hubs';
import { CALCULATORS, GUIDES, isPublishedIn, type Calculator, type Guide } from '@/lib/public-tools';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

/**
 * Building blocks shared by the public calculators (/calculators/…) and
 * guides (/guides/…), so every page carries the same disclaimer, the same
 * sign-up CTA and the same related links.
 */

/**
 * Visible breadcrumb (hub / page) plus the heading. It has two rungs, so the
 * pages deliberately emit no BreadcrumbList: a two-rung trail shows only
 * the domain in results, which the result prints anyway. If a third level
 * is ever added here, add the BreadcrumbList in the page at the same time.
 */
export function ToolHeader({
  hubHref,
  hubLabel,
  name,
  title,
  lead,
  icon: Icon,
  badge
}: {
  hubHref: string;
  hubLabel: string;
  name: string;
  title: string;
  lead: React.ReactNode;
  icon: LucideIcon;
  /** Which country's rules the page is about (CountryBadge), above the heading. */
  badge?: React.ReactNode;
}) {
  return (
    <>
      <nav aria-label="Breadcrumb" className="truncate text-sm text-muted-foreground">
        <Link href={hubHref} className="hover:text-foreground">
          {hubLabel}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">{name}</span>
      </nav>
      {/* Compact on a phone: the tool under it should start above the fold. */}
      <div className="mt-3 flex items-start gap-4 sm:mt-4">
        <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary sm:flex">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          {badge}
          <h1 className="max-w-3xl text-2xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-2 max-w-2xl text-muted-foreground sm:mt-3 sm:text-lg">{lead}</p>
        </div>
      </div>
    </>
  );
}

/** "Orientační výpočet" box with the year the constants apply to; `text` replaces the generic caveat. */
export async function ToolDisclaimer({ validity, text }: { validity?: string; text?: string }) {
  const t = await getTranslations('tools.common');
  return (
    // The caveat stays in the DOM but folded: the title and the year are what a reader needs at a glance.
    <details className="group rounded-xl border border-warning/30 bg-warning/10 text-sm">
      <summary className="flex cursor-pointer list-none items-start gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        <span className="flex-1">
          <span className="font-semibold">{t('disclaimerTitle')}</span>
          {validity && <span className="mt-0.5 block font-medium text-muted-foreground">{validity}</span>}
        </span>
        <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <p className="px-4 pb-4 pl-11 leading-relaxed text-muted-foreground">
        {text ?? t('disclaimer')} {t('noLiability')}
      </p>
    </details>
  );
}

/** One-line caveat for tools that compute nothing tax-related (QR, IBAN, due date, company lookup). */
export async function ToolNote() {
  const t = await getTranslations('tools.common');
  return (
    <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {t('noWarranty')}
    </p>
  );
}

/** Guide footer: what the info is based on, when it was last checked, and the official source. */
export async function GuideSources({
  checked,
  officialUrl,
  extra,
  officialLabel,
  disclaimer
}: {
  checked: string;
  officialUrl: string;
  extra?: string;
  /** Replace the Czech wording ("Finanční správa") for a guide about other rules. */
  officialLabel?: string;
  disclaimer?: string;
}) {
  const t = await getTranslations('tools.common');
  const format = await getFormatter();
  const date = format.dateTime(new Date(`${checked}T12:00:00Z`), { dateStyle: 'long', timeZone: 'Europe/Prague' });
  return (
    <aside className="flex gap-3 rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
      <div className="space-y-1">
        <p className="font-semibold">{t('lastChecked', { date })}</p>
        {extra && <p className="text-muted-foreground">{extra}</p>}
        <p className="leading-relaxed text-muted-foreground">{disclaimer ?? t('guideDisclaimer')}</p>
        <p>
          <a href={officialUrl} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
            {officialLabel ?? t('officialSource')}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </p>
      </div>
    </aside>
  );
}

/** `title` / `text` replace the generic copy where a tool has its own (what Billanta does with it automatically). */
export async function SignupCta({ title, text }: { title?: string; text?: string } = {}) {
  const t = await getTranslations('tools.common');
  return (
    <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5 sm:p-6">
      <h2 className="text-lg font-semibold">{title ?? t('ctaTitle')}</h2>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{text ?? t('ctaText')}</p>
      <Link href="/signup" className={cn(buttonClass.primary, 'mt-4 px-5 py-2.5')}>
        {t('ctaButton')}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
      <p className="mt-2 text-xs text-muted-foreground">{t('ctaNote')}</p>
    </div>
  );
}

/**
 * CTA of the invoice tools: the guest invoice is the one button, the
 * account (or, with `templates`, the filled-in samples for tools that
 * answer "what goes on an invoice") a plain link next to it, so nothing
 * competes with the main step.
 */
export async function InvoiceCta({ title, text, templates = false }: { title?: string; text?: string; templates?: boolean } = {}) {
  const t = await getTranslations('tools.common');
  return (
    <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5 sm:p-6">
      <h2 className="text-lg font-semibold">{title ?? t('invoiceCtaTitle')}</h2>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{text ?? <ByVisitorMarket home={t('invoiceCtaText')} abroad={t('invoiceCtaTextAbroad')} />}</p>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <CreateInvoiceLink className={cn(buttonClass.primary, 'px-5 py-2.5')}>
          {t('invoiceCtaButton')}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </CreateInvoiceLink>
        {templates ? (
          <Link href="/invoice-templates" className="text-sm font-semibold text-primary hover:underline">
            {t('invoiceCtaTemplates')}
          </Link>
        ) : (
          <Link href="/signup" className="text-sm font-semibold text-primary hover:underline">
            {t('ctaButton')}
          </Link>
        )}
      </div>
    </div>
  );
}

/**
 * Links to the other calculators and guides published in this language.
 * A visitor from outside Czechia and Slovakia gets the ones for anywhere
 * and the pages about their own country instead of the Czech and Slovak
 * tools (lib/market-hubs.ts), which the hubs still link.
 */
export async function RelatedTools({ current }: { current: string }) {
  const locale = await getLocale();
  const calculators = CALCULATORS.filter((c) => c.slug !== current && isPublishedIn(c, locale));
  const guides = GUIDES.filter((g) => g.slug !== current && isPublishedIn(g, locale));
  return (
    <ByVisitorMarket
      home={<RelatedToolsList calculators={calculators} guides={guides} />}
      abroad={
        <RelatedToolsList
          calculators={calculators.filter((c) => !calculatorIsHomeMarket(c))}
          guides={guides.filter((g) => !guideIsHomeMarket(g))}
          abroad
        />
      }
    />
  );
}

async function RelatedToolsList({ calculators, guides, abroad = false }: { calculators: Calculator[]; guides: Guide[]; abroad?: boolean }) {
  const t = await getTranslations('tools');
  const pill = 'text-sm font-medium hover:text-primary hover:underline';
  const name = (c: Calculator) => (abroad && t.has(`calculators.items.${c.key}.nameAbroad`) ? t(`calculators.items.${c.key}.nameAbroad`) : t(`calculators.items.${c.key}.name`));
  return (
    <nav aria-label={t('common.related')} className="border-t border-border pt-8">
      {abroad && <CountryResourcesBox className="mb-8" />}
      <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('common.related')}</h2>
      <ul className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
        {calculators.map((c) => (
          <li key={c.slug}>
            <Link href={`/calculators/${c.slug}`} className={pill}>
              {name(c)}
            </Link>
          </li>
        ))}
        <li>
          <Link href="/calculators" className="text-sm font-semibold text-primary hover:underline">
            {t('common.allCalculators')} →
          </Link>
        </li>
      </ul>
      {guides.length > 0 && (
        <>
          <h2 className="mt-6 text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('common.relatedGuides')}</h2>
          <ul className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            {guides.map((g) => (
              <li key={g.slug}>
                <Link href={`/guides/${g.slug}`} className={pill}>
                  {t(`guides.items.${g.key}.name`)}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </nav>
  );
}

/** Ordered "how it is calculated" list; `link` marks up glossary terms (see glossaryLinker). */
export function HowList({ title, items, link }: { title: string; items: string[]; link?: (text: string) => React.ReactNode }) {
  return (
    <div>
      <h2 className="text-xl font-semibold">{title}</h2>
      <ul className="mt-4 space-y-3">
        {items.map((item) => (
          <li key={item} className="flex gap-3 text-sm leading-relaxed">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
            <span>{link ? link(item) : item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * What the sk URL of a Czech-rules page shows instead of a Slovak
 * translation (the page itself is noindex,follow, see toolPageMetadata).
 */
/**
 * `skAlternative` is a page about the same thing under Slovak rules: then
 * the notice says so and links there as well.
 */
/**
 * Shown in a language a guide is not written in, when the guide is not about
 * Czech rules (CzOnlyNotice says that). The page is noindex there (see
 * toolPageMetadata) and points to the English version instead of showing an
 * English text under another language's URL.
 */
export async function GuideLanguageNotice({ name, path }: { name: string; path: string }) {
  const t = await getTranslations('tools.common');
  return (
    <section className="container max-w-2xl py-16">
      <div className="rounded-2xl border border-border bg-card p-6">
        <h1 className="text-2xl font-extrabold tracking-tight">{t('langOnlyTitle')}</h1>
        <p className="mt-3 text-muted-foreground">{t('langOnlyText', { name })}</p>
        <div className="mt-6">
          <Link href={path} locale="en" hrefLang="en" className={buttonClass.primary}>
            {t('langOnlyEn')}
          </Link>
        </div>
      </div>
    </section>
  );
}

export async function CzOnlyNotice({ name, path, skAlternative }: { name: string; path: string; skAlternative?: { href: string; name: string } }) {
  const t = await getTranslations('tools.common');
  return (
    <section className="container max-w-2xl py-16">
      <div className="rounded-2xl border border-border bg-card p-6">
        <h1 className="text-2xl font-extrabold tracking-tight">{t('czOnlyTitle')}</h1>
        <p className="mt-3 text-muted-foreground">{t(skAlternative ? 'czOnlyTextAlt' : 'czOnlyText', { name })}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href={path}
            locale="cs"
            hrefLang="cs"
            className={buttonClass.primary}
          >
            {t('czOnlyCs')}
          </Link>
          {skAlternative && (
            <Link
              href={skAlternative.href}
              className={buttonClass.secondary}
            >
              {skAlternative.name}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          <a
            href="https://www.financnasprava.sk/"
            target="_blank"
            rel="noopener"
            className={buttonClass.secondary}
          >
            {t('czOnlySk')}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
