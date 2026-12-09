'use client';

import { ArrowRight, MapPin } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locales';
import { normalizeDashes } from '@/components/blog-markdown';
import { useMarketingCountry } from '@/components/marketing-country';
import { blogCountryPath, postCountry, splitBlogPosts } from '@/lib/blog-country';
import { formatBlogDate, type BlogListItem } from '@/lib/blog';
import { isHomeMarket } from '@/lib/resource-scope';
import { countryInText, countryName } from '@/lib/tool-countries';
import { cn } from '@/lib/utils';

export function BlogPostCards({ posts, className }: { posts: readonly BlogListItem[]; className?: string }) {
  const locale = useLocale();
  return (
    <ul className={cn('space-y-3', className)}>
      {posts.map((p) => (
        <li key={p.slug}>
          <Link href={`/blog/${p.slug}`} className="group block rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/40">
            <time dateTime={p.publishedAt} className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {formatBlogDate(locale, p.publishedAt)}
            </time>
            <h2 className="mt-1 flex items-start justify-between gap-2 text-lg font-bold leading-snug group-hover:text-primary">
              {normalizeDashes(p.title)}
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" aria-hidden="true" />
            </h2>
            <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">{normalizeDashes(p.description)}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Plain links to the per-country lists: server-rendered, so crawlers reach every post. */
export function BlogCountryLinks({ countries, className }: { countries: readonly { country: string; count: number }[]; className?: string }) {
  const t = useTranslations('blog.countries');
  const locale = useLocale();
  if (!countries.length) return null;
  return (
    <nav aria-label={t('other')} className={cn('rounded-xl border border-border bg-card p-4 sm:p-5', className)}>
      <h2 className="font-bold">{t('other')}</h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {countries.map(({ country, count }) => (
          <li key={country}>
            <Link
              href={blogCountryPath(country)}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-sm font-medium transition-colors hover:border-primary/40 hover:text-primary"
            >
              {countryName(country, intlLocale(locale))}
              <span className="text-muted-foreground">{count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * /blog: the posts about the visitor's country and those that hold
 * everywhere, then links to the countries with other posts. The visitor's
 * country comes from the marketing layout, so the first HTML already has it.
 */
export function BlogIndexList({ posts, defaultCountry }: { posts: readonly BlogListItem[]; defaultCountry: string }) {
  const t = useTranslations('blog');
  const locale = useLocale();
  const { country } = useMarketingCountry(defaultCountry);
  const { own, others } = splitBlogPosts(posts, country, locale);
  return (
    <>
      {own.length ? (
        <BlogPostCards posts={own} className="mt-8" />
      ) : (
        <p className="mt-8 flex gap-2 rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {t('countries.noneForYou', { country: countryInText(country, locale, countryName(country, intlLocale(locale))) })}
        </p>
      )}
      <BlogCountryLinks countries={others} className="mt-8" />
    </>
  );
}

/**
 * Above a post about one country, for a reader from another: which rules it
 * describes. Czech and Slovak posts keep the note with the reader's own
 * country pages; a general post needs no note.
 */
export function BlogPostCountryNote({ post, defaultCountry, homeNote, className }: { post: BlogListItem; defaultCountry: string; homeNote: React.ReactNode; className?: string }) {
  const t = useTranslations('blog');
  const locale = useLocale();
  const { country: visitor } = useMarketingCountry(defaultCountry);
  const country = postCountry(post, locale);
  if (country === null || country === visitor || (isHomeMarket(country) && isHomeMarket(visitor))) return null;
  if (isHomeMarket(country)) return <>{homeNote}</>;
  return (
    <p role="note" className={cn('flex gap-2.5 rounded-xl border border-primary/30 bg-primary/5 p-3.5 text-sm leading-relaxed', className)}>
      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <span>{t('postCountryNote', { country: countryInText(country, locale, countryName(country, intlLocale(locale))) })}</span>
    </p>
  );
}
