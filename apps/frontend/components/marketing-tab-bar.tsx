'use client';

import { BadgePercent, BellRing, BookA, BookOpenCheck, Calculator, CircleHelp, FileText, Handshake, History, Home, LayoutDashboard, Lightbulb, LogIn, Mail, MapPin, Megaphone, Newspaper, Plus, Sparkles, SquarePercent, Store, UserRound, Users, UserSearch } from 'lucide-react';
import { useSession } from 'next-auth/react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useCreateInvoiceHref } from '@/components/marketing-account-links';
import { useAbroadCountry, useCountryResources } from '@/components/country-resources';
import { MobileTabBar } from '@/components/mobile-tab-bar';
import { GUIDES_HUB_LOCALES } from '@/lib/public-tools';
import { buttonClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';

/**
 * Phone tab bar for the public site, in VoxelRank's order: home, a
 * destination, the one accent CTA in the middle, the account slot and
 * "More". The account slot is VoxelRank's "Profile": log in for a visitor,
 * the app for someone signed in; "More" also carries sign-up and log-in
 * buttons so neither is ever more than one tap away. Language and theme stay
 * in the phone header, as on VoxelRank. "More" also carries the pages of
 * the header's Resources dropdown (invoice templates, reminder templates, calculators, guides where published).
 */
export function MarketingTabBar() {
  const t = useTranslations('marketing.nav');
  const tMobile = useTranslations('mobile');
  const tMenu = useTranslations('tools.menu');
  const tTemplates = useTranslations('invoiceTemplates');
  const tLegal = useTranslations('marketing.footer.legal');
  const tCompany = useTranslations('marketing.footer.company');
  const locale = useLocale();
  const { status } = useSession();
  const signedIn = status === 'authenticated';
  const createInvoiceHref = useCreateInvoiceHref();
  const abroad = useAbroadCountry() != null;
  const own = useCountryResources()?.links[0];

  return (
    <MobileTabBar
      label={t('label')}
      items={[
        { key: 'home', href: '/', label: t('home'), icon: Home, exact: true },
        { key: 'pricing', href: '/pricing', label: t('pricing'), icon: BadgePercent },
        { key: 'invoice', href: createInvoiceHref, label: t('createInvoiceShort'), icon: Plus, cta: true },
        signedIn
          ? { key: 'app', href: '/dashboard', label: t('app'), icon: LayoutDashboard }
          : { key: 'login', href: '/login', label: t('account'), icon: UserRound }
      ]}
      moreLabel={tMobile('more')}
      panelTitle={tMobile('explore')}
      links={[
        ...[
          { key: 'features', href: '/features', label: t('features'), icon: Sparkles },
          { key: 'first-invoice', href: '/your-first-invoice', label: t('firstInvoice'), icon: FileText },
          { key: 'team-roles', href: '/team-roles', label: t('teamRoles'), icon: Users }
        ].map((link) => ({ ...link, group: 'product', groupLabel: tMobile('groupProduct') })),
        ...[
          // A visitor from outside CZ / SK: their country's overview first, no glossary or blog (both Czech and Slovak only).
          ...(abroad && own ? [{ key: 'own-country', href: own.href, label: own.label, icon: MapPin }] : []),
          { key: 'templates', href: '/invoice-templates', label: tTemplates('menu'), icon: FileText },
          { key: 'reminders', href: '/payment-reminder-templates', label: tMenu('reminders'), icon: BellRing },
          // Calculator is taken by the accountants link, so the calculators get a percent sign.
          { key: 'calculators', href: '/calculators', label: tMenu('calculators'), icon: SquarePercent },
          ...(GUIDES_HUB_LOCALES.includes(locale) ? [{ key: 'guides', href: '/guides', label: tMenu('guides'), icon: BookOpenCheck }] : []),
          ...(abroad
            ? []
            : [
                { key: 'glossary', href: '/glossary', label: tMenu('glossary'), icon: BookA },
                { key: 'blog', href: '/blog', label: tMenu('blog'), icon: Newspaper }
              ])
        ].map((link) => ({ ...link, group: 'resources', groupLabel: tMobile('groupResources') })),
        ...[
          { key: 'find-accountant', href: '/accountants', label: tMenu('findAccountant'), icon: UserSearch },
          { key: 'directory', href: '/directory', label: tMenu('businessDirectory'), icon: Store },
          { key: 'accountants', href: '/for-accountants', label: t('accountants'), icon: Calculator },
          { key: 'for-partners', href: '/for-partners', label: t('forPartners'), icon: Megaphone },
          { key: 'partners', href: '/partners', label: t('partners'), icon: Handshake }
        ].map((link) => ({ ...link, group: 'partners', groupLabel: tMobile('groupPartners') })),
        ...[
          { key: 'faq', href: '/#faq', label: t('faq'), icon: CircleHelp },
          { key: 'changelog', href: '/changelog', label: tCompany('changelog'), icon: History },
          { key: 'feedback', href: '/feedback', label: tCompany('feedback'), icon: Lightbulb },
          { key: 'contact', href: '/contact', label: tLegal('contact'), icon: Mail }
        ].map((link) => ({ ...link, group: 'help', groupLabel: tMobile('groupHelp') }))
      ]}
      panelFooter={
        signedIn ? undefined : (
          <div className="flex gap-2">
            <Link
              href="/signup"
              className={cn(buttonClass.primary, 'flex-1 py-2.5')}
            >
              {t('signup')}
            </Link>
            <Link
              href="/login"
              className={cn(buttonClass.secondary, 'flex-1 py-2.5')}
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              {t('login')}
            </Link>
          </div>
        )
      }
    />
  );
}
