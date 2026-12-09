import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { BlogIndexList } from '@/components/blog-list';
import { ByVisitorMarket, CountryResourcesBox } from '@/components/country-resources';
import { NewsletterSignup } from '@/components/newsletter-signup';
import { fetchBlogPosts } from '@/lib/blog';
import { breadcrumbLd, jsonLd, NOINDEX, publicPageMetadata } from '@/lib/seo';
import { SITE_NAME } from '@/lib/site';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'blog' });
  const posts = await fetchBlogPosts(locale);
  const meta = publicPageMetadata({ locale, path: '/blog', title: t('seoTitle'), description: t('lead') });
  // An empty list is a thin page; it becomes indexable with its first post.
  return posts.length ? meta : { ...meta, robots: NOINDEX };
}

/**
 * Billanta's blog: tax deadlines, legislation and how-tos. Posts live in the
 * backend (`blog_posts`) so a staff member can publish without a deploy.
 */
export default async function BlogIndexPage({ params }: { params: Promise<{ locale: string; marketCountry: string }> }) {
  const { locale, marketCountry } = await params;
  const t = await getTranslations('blog');
  const posts = await fetchBlogPosts(locale);

  return (
    <section className="container max-w-3xl py-12 sm:py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLd(
          breadcrumbLd(locale, [
            [SITE_NAME, '/'],
            [t('title'), '/blog']
          ])
        )}
      />
      <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('title')}</h1>
      <ByVisitorMarket
        home={<p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('lead')}</p>}
        abroad={<p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">{t('abroad.lead')}</p>}
      />
      <CountryResourcesBox className="mt-8" />

      {posts.length === 0 ? (
        <p className="mt-8 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        // The visitor's country and general posts; other countries as links to their own lists.
        <BlogIndexList posts={posts} defaultCountry={marketCountry} />
      )}

      <NewsletterSignup source="blog" className="mt-10" />
    </section>
  );
}
