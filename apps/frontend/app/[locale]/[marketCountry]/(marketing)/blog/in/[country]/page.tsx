import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { intlLocale } from '@/i18n/locales';
import { BlogCountryLinks, BlogPostCards } from '@/components/blog-list';
import { NewsletterSignup } from '@/components/newsletter-signup';
import { fetchBlogPosts, fetchBlogSitemap } from '@/lib/blog';
import { blogCountryPages, blogCountryParam, blogCountryPath, postsForCountry, splitBlogPosts } from '@/lib/blog-country';
import { breadcrumbLd, jsonLd, publicPageMetadata } from '@/lib/seo';
import { SITE_NAME } from '@/lib/site';
import { countryInText, countryName } from '@/lib/tool-countries';

type Params = { locale: string; country: string };

/**
 * /blog/in/<cc>: the posts about one country, then the general ones. The
 * index lists only the visitor's posts and links here for the rest, so every
 * post stays one plain link away from /blog for readers and crawlers. A
 * country without a post in this language is a 404, never a thin page.
 *
 * Metadata follows the URL's country, never the visitor's (the marketing
 * layout's marketCountry is not read here).
 */
async function load(locale: string, param: string) {
  const code = blogCountryParam(param);
  if (!code) return null;
  const posts = await fetchBlogPosts(locale);
  const lists = postsForCountry(posts, code, locale);
  if (!lists.country.length) return null;
  return { code, posts, ...lists };
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale, country: param } = await params;
  const data = await load(locale, param);
  if (!data) return {};
  const t = await getTranslations({ locale, namespace: 'blog.countries' });
  const name = countryName(data.code, intlLocale(locale));
  // hreflang only to the languages that have a page for this country (the sitemap lists the same).
  const locales = blogCountryPages(await fetchBlogSitemap())
    .filter((p) => p.country === data.code)
    .map((p) => p.locale);
  return publicPageMetadata({
    locale,
    path: blogCountryPath(data.code),
    title: t('pageTitle', { country: name }),
    description: t('pageLead', { country: countryInText(data.code, locale, name) }),
    locales: locales.includes(locale) ? locales : [...locales, locale]
  });
}

export default async function BlogCountryPage({ params }: { params: Promise<Params> }) {
  const { locale, country: param } = await params;
  const data = await load(locale, param);
  if (!data) notFound();
  const t = await getTranslations('blog');
  const name = countryName(data.code, intlLocale(locale));
  const title = t('countries.pageTitle', { country: name });
  // Every other country with posts, Slovakia on the Czech page too (no visitor, so no country counts as own).
  const others = splitBlogPosts(data.posts, '', locale).others.filter((o) => o.country !== data.code);

  return (
    <section className="container max-w-3xl py-12 sm:py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLd(
          breadcrumbLd(locale, [
            [SITE_NAME, '/'],
            [t('title'), '/blog'],
            [title, blogCountryPath(data.code)]
          ])
        )}
      />
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link href="/blog" className="hover:text-foreground">
          {t('title')}
        </Link>
      </nav>
      <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
      <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('countries.pageLead', { country: countryInText(data.code, locale, name) })}</p>

      <BlogPostCards posts={data.country} className="mt-8" />
      {data.general.length > 0 && (
        <>
          <h2 className="mt-10 text-xl font-bold">{t('countries.general')}</h2>
          <BlogPostCards posts={data.general} className="mt-4" />
        </>
      )}
      <BlogCountryLinks countries={others} className="mt-10" />

      <NewsletterSignup source="blog" className="mt-10" />
    </section>
  );
}
