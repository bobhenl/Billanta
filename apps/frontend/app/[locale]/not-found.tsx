import { ArrowRight, FileQuestion } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { MarketingFooter } from '@/components/marketing-footer';
import { MarketingNavbar } from '@/components/marketing-navbar';
import { MarketingTabBar } from '@/components/marketing-tab-bar';
import { buttonClass } from '@/lib/ui-classes';

/**
 * 404 for every URL under a locale: unknown paths land here through
 * `[...rest]/page.tsx`, and pages that call `notFound()` bubble up to it.
 * It sits outside the [marketCountry]/(marketing) group, so it draws the public header,
 * footer and tab bar itself instead of Next's bare English default.
 */
export default async function NotFound() {
  const t = await getTranslations('marketing.notFound');
  const tNav = await getTranslations('marketing.nav');

  return (
    <div className="flex min-h-screen flex-col">
      <MarketingNavbar />
      <main className="flex-1">
        <div className="container max-w-xl py-16 text-center sm:py-24">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">
            <FileQuestion className="h-6 w-6" aria-hidden />
          </span>
          <p className="mt-4 text-sm font-semibold text-primary">404</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{t('title')}</h1>
          <p className="mt-3 text-muted-foreground">{t('body')}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-2">
            <Link href="/create-invoice" className={buttonClass.primary}>
              {tNav('createInvoice')}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link href="/features" className={buttonClass.secondary}>
              {tNav('features')}
            </Link>
            <Link href="/" className={buttonClass.secondary}>
              {tNav('home')}
            </Link>
          </div>
        </div>
      </main>
      <div className="pb-tabbar">
        <MarketingFooter />
      </div>
      <MarketingTabBar />
    </div>
  );
}
