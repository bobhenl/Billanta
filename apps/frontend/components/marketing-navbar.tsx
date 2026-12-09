import { getLocale, getTranslations } from 'next-intl/server';
import { Plus } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { BrandMark } from '@/components/brand-mark';
import { LanguageSwitcher } from '@/components/language-switcher';
import { CountryPicker } from '@/components/marketing-country';
import { CreateInvoiceLink, HeaderAccountLink } from '@/components/marketing-account-links';
import { MarketingNavMenu, type NavMenuItem } from '@/components/marketing-nav-menu';
import { MarketingSearch } from '@/components/marketing-search';
import { ThemeToggle } from '@/components/theme-toggle';
import { GUIDES_HUB_LOCALES } from '@/lib/public-tools';

/**
 * Header for the public site. Separate from the dashboard shell – the two
 * audiences need different links. Only the pages a visitor is here for sit
 * in the header; the secondary ones (calculators, guides, FAQ, comparison)
 * share one "Resources" dropdown in the third slot, so the row stays at three
 * items. The rest (about, cities, legal) live in the footer. On phones it
 * shrinks to brand + search + language + country + theme; navigation moves to
 * `MarketingTabBar` at the bottom.
 *
 * As on VoxelRank ("Log in" + "+ Add server"), the one accent button is the
 * thing people come to do, issuing an invoice (no account needed), not
 * "Sign up"; sign-up is linked from the login page, the guest invoice and
 * the footer. A signed-in visitor gets "App" in place of "Log in"
 * (`HeaderAccountLink`, client-side so the page stays static).
 */
export async function MarketingNavbar() {
  const t = await getTranslations('marketing.nav');
  const tApp = await getTranslations('app');
  const tMenu = await getTranslations('tools.menu');
  const tTemplates = await getTranslations('invoiceTemplates');
  const tCountry = await getTranslations('countryResources');
  const locale = await getLocale();

  const links = [
    { href: '/features', label: t('features') },
    { href: '/pricing', label: t('pricing') }
  ];
  // A visitor from outside CZ / SK gets their country's overview on top and no glossary or blog (both Czech and Slovak only).
  const resources: NavMenuItem[] = [
    { href: '/invoice-templates', label: tTemplates('menu'), hint: tMenu('templatesHint') },
    { href: '/calculators', label: tMenu('calculators'), hint: tMenu('calculatorsHint'), abroadHint: tCountry('calculatorsHint') },
    ...(GUIDES_HUB_LOCALES.includes(locale) ? [{ href: '/guides', label: tMenu('guides'), hint: tMenu('guidesHint'), abroadHint: tCountry('guidesHint'), ownHintUnder: '/guides/' }] : []),
    { href: '/glossary', label: tMenu('glossary'), hint: tMenu('glossaryHint'), homeOnly: true },
    { href: '/accountants', label: tMenu('findAccountant'), hint: tMenu('findAccountantHint') },
    { href: '/directory', label: tMenu('businessDirectory'), hint: tMenu('businessDirectoryHint') },
    { href: '/blog', label: tMenu('blog'), hint: tMenu('blogHint'), homeOnly: true },
    { href: '/compare', label: tMenu('compare') }
  ];

  return (
    <header className="site-header sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md">
      <div className="container flex h-14 items-center justify-between gap-3">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-base font-bold tracking-tight">
          <BrandMark />
          {tApp('name')}
        </Link>

        <nav aria-label={t('label')} className="hidden items-center gap-1 md:flex">
          {links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="rounded-full px-3 py-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
            >
              {label}
            </Link>
          ))}
          <MarketingNavMenu label={tMenu('resources')} items={resources} countryItem />
        </nav>

        <div className="flex items-center gap-1.5">
          <MarketingSearch />
          <LanguageSwitcher />
          <CountryPicker />
          <ThemeToggle />
          <HeaderAccountLink />
          <CreateInvoiceLink className="hidden items-center gap-1 rounded-full bg-primary px-4 py-1.5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 md:inline-flex">
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('createInvoice')}
          </CreateInvoiceLink>
        </div>
      </div>
    </header>
  );
}
