import { getLocale, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { BrandMark } from '@/components/brand-mark';
import { CookieSettingsButton } from '@/components/cookie-settings-button';
import { InstallAppButton } from '@/components/install-app-button';
import { FooterAccountLinks } from '@/components/marketing-account-links';
import { fetchPartners, partnerHref } from '@/lib/partners';
import { DISCORD_INVITE_URL } from '@/lib/site';
import { GUIDES_HUB_LOCALES } from '@/lib/public-tools';

/**
 * Public-site footer, modelled on VoxelRank's: no column headings, five
 * columns of at most five links each, small type and tight rows, so the
 * whole footer fits in about the height of one link column of the old one.
 * Every entry is still a real, crawlable `<a>`. Pages that dropped out of
 * the footer (calculators one by one, beginners/advanced, team roles, the
 * town pages…) are linked from their hubs and the feature pages, so none of
 * them is orphaned. Account links and "install app" sit under the tagline,
 * where VoxelRank keeps its social icons. Partners marked `show_in_footer`
 * get a strip under the grid, linked through the counting redirect.
 *
 * No accordion on phones: 25 short links in two columns are shorter than
 * five collapsed headings plus the one a visitor opens.
 */
export async function MarketingFooter() {
  const t = await getTranslations('marketing.footer');
  const tApp = await getTranslations('app');
  const tTools = await getTranslations('tools');
  const tTemplates = await getTranslations('invoiceTemplates');
  const [locale, partners] = await Promise.all([getLocale(), fetchPartners({ footer: true })]);

  // One style for every entry, none coloured like a call to action. min-h-6
  // gives each link a 24 px touch target (WCAG 2.5.8); the lists drop their
  // row gap for it, so the columns stay about as tall as before.
  const linkClass =
    'inline-flex min-h-6 items-center text-left text-muted-foreground transition-colors hover:text-foreground hover:underline underline-offset-4';

  const columns: { href: string; label: string; external?: boolean }[][] = [
    [
      { href: '/features', label: t('product.features') },
      { href: '/pricing', label: t('product.pricing') },
      { href: '/create-invoice', label: t('product.guestInvoice') },
      { href: '/compare', label: t('product.compare') },
      { href: '/developers', label: t('product.developers') }
    ],
    [
      { href: '/calculators', label: tTools('common.allCalculators') },
      GUIDES_HUB_LOCALES.includes(locale)
        ? { href: '/guides', label: tTools('common.allGuides') }
        : { href: '/glossary', label: tTools('menu.glossary') },
      { href: '/invoice-templates', label: tTemplates('menu') },
      { href: '/accountants', label: tTools('menu.findAccountant') },
      { href: '/directory', label: tTools('menu.businessDirectory') }
    ],
    [
      { href: '/for-accountants', label: t('company.accountants') },
      { href: '/for-creators', label: t('company.creators') },
      { href: '/for-schools', label: t('company.schools') },
      { href: '/for-hosting', label: t('company.hosting') },
      { href: '/for-partners', label: t('company.forPartners') }
    ],
    [
      { href: '/about', label: t('company.about') },
      { href: '/blog', label: t('company.blog') },
      { href: '/changelog', label: t('company.changelog') },
      { href: '/feedback', label: t('company.feedback') },
      // Only with NEXT_PUBLIC_DISCORD_INVITE_URL set (lib/site.ts).
      DISCORD_INVITE_URL
        ? { href: DISCORD_INVITE_URL, label: t('company.community'), external: true }
        : { href: '/contact', label: t('legal.contact') }
    ],
    [
      { href: '/legal/terms', label: t('legal.terms') },
      { href: '/legal/privacy', label: t('legal.privacy') },
      { href: '/legal/refunds', label: t('legal.refunds') },
      { href: '/legal/dpa', label: t('legal.dpa') },
      { href: '/legal/cookies', label: t('legal.cookies') },
      ...(DISCORD_INVITE_URL ? [{ href: '/contact', label: t('legal.contact') }] : [])
    ]
  ];

  return (
    <footer className="border-t border-border bg-card/40 text-[13px]">
      <div className="container py-7">
        <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <div>
            <p className="flex items-center gap-2 text-sm font-bold tracking-tight">
              <BrandMark />
              {tApp('name')}
            </p>
            <p className="mt-1.5 leading-snug text-muted-foreground">{t('tagline')}</p>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
              <FooterAccountLinks className={linkClass} />
              <li>
                <InstallAppButton className={`inline-flex items-center gap-1.5 ${linkClass}`} />
              </li>
            </ul>
          </div>

          {/* Two columns on phones, three on a tablet, all five from lg. Each column is its own list, so a long label only lengthens its own column. */}
          <nav aria-label={t('navLabel')} className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
            {columns.map((links, i) => (
              <ul key={i}>
                {links.map((link) => (
                  <li key={link.href}>
                    {link.external ? (
                      <a href={link.href} target="_blank" rel="noopener" className={linkClass}>
                        {link.label}
                      </a>
                    ) : (
                      <Link href={link.href} className={linkClass}>
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
                {i === columns.length - 1 && (
                  <li>
                    <CookieSettingsButton label={t('legal.cookieSettings')} className={linkClass} />
                  </li>
                )}
              </ul>
            ))}
          </nav>
        </div>

        {partners.length > 0 && (
          <nav aria-label={t('partners.title')} className="mt-6 border-t border-border pt-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('partners.title')}</span>
              {partners.map((p) => (
                <a key={p.slug} href={partnerHref(locale, p.slug)} target="_blank" rel="sponsored noopener" className={linkClass}>
                  {p.name}
                </a>
              ))}
              <Link href="/partners" className={linkClass}>
                {t('partners.all')}
              </Link>
            </div>
          </nav>
        )}
      </div>
    </footer>
  );
}
