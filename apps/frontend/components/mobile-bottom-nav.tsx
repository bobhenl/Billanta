'use client';

import { useTranslations } from 'next-intl';
import { clearVaultKeys } from '@/lib/vault/session';
import { clearAllDrafts } from '@/lib/persisted-draft';
import { signOut } from 'next-auth/react';
import { Globe, LogOut } from 'lucide-react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { MobileTabBar, type PanelLink } from '@/components/mobile-tab-bar';
import { ThemeSegment } from '@/components/theme-toggle';
import { ACTIONS } from '@/lib/palette-index';
import { useLeaveOffline } from '@/components/offline-sync';
import { DASHBOARD_NAV_ITEMS } from '@/lib/dashboard-nav-items';

/** Create actions of the "+" panel (the palette's, minus the less everyday ones). */
const QUICK_ACTIONS = ['newInvoice', 'newExpense', 'newContact', 'newProforma', 'newQuote'];

/**
 * The dashboard's phone tab bar: the four everyday sections, then "More",
 * a panel with the remaining sections plus language, appearance and
 * sign-out (the dashboard's phone header carries only brand + account).
 * See `mobile-tab-bar.tsx` for the bar itself.
 */
export function MobileBottomNav({ hidden = [], actionsHidden = hidden }: { hidden?: string[]; actionsHidden?: string[] }) {
  const t = useTranslations('nav');
  const tRoot = useTranslations();
  const tMobile = useTranslations('mobile');
  const tCommon = useTranslations('common');

  const tabs = DASHBOARD_NAV_ITEMS.filter((item) => item.mobileTab && !hidden.includes(item.key)).map(({ key, href, icon }) => ({
    key,
    href,
    icon,
    label: t(key)
  }));
  // Work sections first, then the account ones (history, billing, settings), each under its heading.
  const links: PanelLink[] = DASHBOARD_NAV_ITEMS.filter((item) => !item.mobileTab && !hidden.includes(item.key)).map(({ key, href, icon, accountMenu }) => ({
    key,
    href,
    icon,
    label: t(key),
    group: accountMenu ? 'account' : 'work',
    groupLabel: tMobile(accountMenu ? 'groupAccount' : 'groupWork')
  }));
  // The logo leads to the dashboard; the public site (pricing, calculators, guides) stays one tap away, as in the account menu.
  links.push({ key: 'website', href: '/', icon: Globe, label: tRoot('common.userMenu.website'), group: 'account', groupLabel: tMobile('groupAccount') });

  const actions = ACTIONS.filter((a) => QUICK_ACTIONS.includes(a.key) && ![a.section ?? []].flat().some((s) => actionsHidden.includes(s)))
    .sort((a, b) => QUICK_ACTIONS.indexOf(a.key) - QUICK_ACTIONS.indexOf(b.key))
    .map(({ key, href, icon, label }) => ({ key, href, icon, label: tRoot(label) }));

  return (
    <MobileTabBar
      label={t('primaryNavigation')}
      items={tabs}
      moreLabel={tMobile('more')}
      links={links}
      panelFooter={<PanelSettings logOutLabel={tCommon('logOut')} />}
      actions={actions}
      actionsLabel={tMobile('create')}
    />
  );
}

export function PanelSettings({ logOutLabel }: { logOutLabel?: string }) {
  const tMobile = useTranslations('mobile');
  const leaveOffline = useLeaveOffline();
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-semibold">{tMobile('language')}</span>
        <LanguageSwitcher variant="inline" />
      </div>
      <div className="space-y-2">
        <span className="text-sm font-semibold">{tMobile('appearance')}</span>
        <ThemeSegment />
      </div>
      {logOutLabel && (
        <button
          type="button"
          onClick={async () => (await leaveOffline()) && (await clearVaultKeys(), clearAllDrafts(), signOut({ callbackUrl: '/' }))}
          className="flex w-full items-center justify-center gap-2 rounded-full border border-border py-2.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
        >
          <LogOut className="h-4 w-4" />
          {logOutLabel}
        </button>
      )}
    </>
  );
}
