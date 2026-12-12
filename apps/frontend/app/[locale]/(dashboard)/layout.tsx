import { Suspense } from 'react';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { unstable_rethrow } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages, getTranslations } from 'next-intl/server';
import { auth } from '@/auth';
import { Link, redirect } from '@/i18n/navigation';
import { BrandMark } from '@/components/brand-mark';
import { CommandPalette } from '@/components/command-palette';
import { UpdateNotice } from '@/components/update-notice';
import { ClassroomBanner } from '@/components/classroom/classroom-banner';
import { AccessProvider } from '@/components/access-provider';
import { DemoBanner } from '@/components/demo/demo-banner';
import { DemoTransferClaim } from '@/components/demo/demo-transfer-claim';
import { DashboardNav } from '@/components/dashboard-nav';
import { EmailVerifyBanner } from '@/components/email-verify-banner';
import { VERIFY_BANNER_DISMISSED_COOKIE } from '@/lib/email-verify-banner';
import { GuestInvoiceClaim } from '@/components/guest/guest-invoice-claim';
import { KeyboardShortcuts } from '@/components/keyboard-shortcuts';
import { LanguageSwitcher } from '@/components/language-switcher';
import { MobileBottomNav } from '@/components/mobile-bottom-nav';
import { NavProgress } from '@/components/nav-progress';
import { NotificationBell } from '@/components/notification-bell';
import { WhatsNew } from '@/components/whats-new';
import { SiteBanner } from '@/components/site-banner';
import { OfflineIndicator, OfflineProvider } from '@/components/offline-sync';
import { PromoClaim } from '@/components/promo-claim';
import { ReferralClaim } from '@/components/referral-claim';
import { ThemeToggle } from '@/components/theme-toggle';
import { AmountsToggle, HIDE_AMOUNTS_SCRIPT } from '@/components/amounts-toggle';
import { TrialBanner } from '@/components/trial-banner';
import { UserMenu } from '@/components/user-menu';
import { VaultProvider } from '@/components/vault/vault-provider';
import { DraftScopeProvider } from '@/components/draft-scope';
import { VaultEmailOutbox } from '@/components/vault/vault-email-outbox';
import { VaultCardPayments } from '@/components/vault/vault-card-payments';
import type { VaultStatus } from '@/lib/vault/types';
import { NOINDEX } from '@/lib/seo';
import { isPlatformAdminEmail } from '@/lib/platform-admin';
import { canDo, canManage, canWrite, fetchMyAccess, fetchTenant, forbiddenSettings, hiddenSections, taxCountryOf, type TenantSettings } from '@/lib/tenant';
import { isLegalEntityName } from '@/lib/tax-deadlines';
import { countryFeatures, countryPrefsOf, homeCurrencyForCountry } from '@faktur/cz-compliance';
import { CountryPrefsProvider } from '@/components/country-prefs-provider';
import { apiFetch, fetchMyCompanies, isStudentCompanyOfOthers } from '@/lib/api-client';
import { classroomEnabled, type StudentCompany } from '@/lib/classroom';
import { PROMO_COOKIE } from '@/lib/promo';
import { REFERRAL_COOKIE } from '@/lib/referral';
import { DEMO_TRANSFER_COOKIE } from '@/lib/demo-session';
import { DEMO_VIEW_ROLES } from '@/lib/demo';
import { dashboardClientMessages } from '@/lib/client-messages';
import { chatBotsLive } from '@/lib/chat-bots';

// The signed-in app is never a search result (robots.ts also disallows it).
export const metadata: Metadata = { robots: NOINDEX };

/**
 * Shell for the signed-in dashboard (a route group, so no URL segment).
 *
 * Desktop: one compact 56px bar: brand, section links, language, theme,
 * account. Phones: the bar keeps only brand + account (Spotify-style), and
 * the sections move to the fixed tab bar at the bottom (`MobileBottomNav`),
 * whose "More" sheet also carries language and theme. `.pb-tabbar` keeps
 * content clear of that bar.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Signed-in area: no session, no dashboard. (Each page's backend calls are
  // independently authorised by the backend JWT; this is the UI gate.)
  const session = await auth();
  if (!session?.user) {
    return redirect({ href: '/login', locale: await getLocale() });
  }
  if (session.twoFactor === 'pending') {
    redirect({ href: '/two-factor', locale: await getLocale() });
  }

  const tApp = await getTranslations('app');
  const locale = await getLocale();
  // A demo company shows its countdown. Fetched without a blanket catch so an
  // expired demo's redirect (lib/api-client.ts) is not swallowed here.
  let demo: TenantSettings | null = null;
  if (session.isDemo) {
    try {
      demo = await fetchTenant();
    } catch (error) {
      unstable_rethrow(error);
    }
  }
  // The backend enforces access (RoleAccessGuard); the shell just leaves out
  // what this member can't open or the company switched off, and tells a
  // viewer up front that they can only look.
  const [access, companies, vault, tenant] = await Promise.all([
    fetchMyAccess().catch(() => null),
    fetchMyCompanies().catch(() => null),
    // "Důvěrný režim": only wrapped keys come back; the browser unlocks them (components/vault).
    apiFetch<VaultStatus>('/api/v1/vault/me').catch(() => null),
    demo ? Promise.resolve(demo) : fetchTenant().catch(() => null)
  ]);
  const role = access?.role ?? null;
  // A practice company of a class shows the class strip instead of the demo countdown.
  const classroom = companies?.active.classroom ? await apiFetch<StudentCompany>('/api/v1/classroom/student').catch(() => null) : null;
  // A teacher's students' companies are opened from the class page, not listed in the menu.
  const menuCompanies = (companies?.tenants ?? []).filter((c) => c.id === companies?.active.id || !isStudentCompanyOfOthers(c));
  const hidden = hiddenSections(access);
  // Arrived via someone's invite link: the owner of the (new) company claims it.
  const jar = await cookies();
  const claimReferral = role === 'owner' && jar.has(REFERRAL_COOKIE);
  // Signed up through a `?promo=` link: whoever may manage billing redeems it (never into a demo).
  const claimPromo = !session.isDemo && (role === 'owner' || role === 'admin') && jar.has(PROMO_COOKIE);
  // Came from a demo with "take my work along": the owner of the new company decides whether it comes in.
  const claimDemo = !session.isDemo && (role === 'owner' || role === 'admin') && jar.has(DEMO_TRANSFER_COOKIE);
  // Invoices made on /create-invoice before logging in: only someone who may import can take them in.
  const claimGuest = !session.isDemo && !classroom && (role === 'owner' || role === 'admin');
  // Never confirmed the signup address: a reminder with "send again", closable for a week. Demo and class accounts have no inbox to confirm.
  const verifyEmail = !session.isDemo && !classroom && !session.emailVerified && Boolean(session.user.email) && !jar.has(VERIFY_BANNER_DISMISSED_COOKIE);
  const demoRole = DEMO_VIEW_ROLES.find((r) => r === role) ?? 'owner';
  // The Ctrl+K palette also drops create actions the member can't perform and switched-off modules.
  const paletteHidden = [...hidden];
  if (access) {
    const p = access.permissions;
    if (!canDo(access, 'invoices.create')) paletteHidden.push('createInvoices');
    if (!canDo(access, 'expenses.create') || !access.modules.expenses) paletteHidden.push('createExpenses');
    if (p.contacts !== 'write') paletteHidden.push('createContacts');
    if (!access.modules.quotes || !canDo(access, 'invoices.create')) paletteHidden.push('quotes');
    if (!access.modules.reports || !canDo(access, 'reports.export')) paletteHidden.push('exports');
    if (!access.modules.ai) paletteHidden.push('ai');
    if (!access.modules.ai || !canManage(access.role)) paletteHidden.push('aiSettings');
    // Settings pages the role can't save (the same list the settings hub leaves out).
    if (!canManage(access.role)) paletteHidden.push('manage');
    if (forbiddenSettings(access).has('integrations')) paletteHidden.push('integrations');
  }
  // Paušální daň is for Czech self-employed only, as on the calculator page itself.
  if (tenant && (taxCountryOf(tenant) !== 'CZ' || isLegalEntityName(tenant.legalName))) paletteHidden.push('czFlatTax');
  // Czech-only pages (EPO guide, after-tax model in CZK) and the CZ / SK tax-return basis.
  if (tenant) {
    const country = taxCountryOf(tenant);
    if (country !== 'CZ') paletteHidden.push('czFilings');
    if (homeCurrencyForCountry(country) !== 'CZK') paletteHidden.push('czNetIncome');
    if (!countryFeatures(country).selfEmployedTaxTools) paletteHidden.push('taxReturn');
    // The accountant directory lists Czech and Slovak accountants only.
    if (!countryFeatures(country).accountantDirectory) paletteHidden.push('czSkDirectory');
    // EET is a Czech register (hidden on the settings hub elsewhere too).
    if (!countryFeatures(country).eet) paletteHidden.push('czEet');
  }
  // Linked chats need the bots, which are off until CHAT_BOTS_LIVE (as on the settings hub).
  if (!chatBotsLive()) paletteHidden.push('chatBots');
  // The account menu's shortcuts follow the settings hub.
  const menuHidden: string[] = [...forbiddenSettings(access)];
  if (paletteHidden.includes('exports')) menuHidden.push('exports');

  // The root layout sends the browser only the public namespaces; the app
  // needs its own as well (lib/client-messages.ts).
  const messages = dashboardClientMessages(await getMessages());
  // Who offline drafts belong to; a different value on this device wipes the queue (docs/offline-drafts-plan.md).
  const offlineScope = companies ? `${session.user.id}:${companies.active.id}` : null;

  return (
    <NextIntlClientProvider messages={messages}>
      <AccessProvider access={access}>
      <CountryPrefsProvider prefs={tenant ? countryPrefsOf(tenant.countryPrefs) : null}>
      <OfflineProvider scope={offlineScope}>
      <VaultProvider tenantId={companies?.active.id ?? null} status={vault}>
      {/* Unsaved form drafts: per member and company, none while the vault status is unknown or on. */}
      <DraftScopeProvider scope={{ tenantId: companies?.active.id ?? null, userId: session.user.id ?? null, confidential: vault ? vault.enabled : null }}>
        <script dangerouslySetInnerHTML={{ __html: HIDE_AMOUNTS_SCRIPT }} />
        <div className="flex min-h-screen flex-col">
          <header className="site-header sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md">
            <div className="container flex h-14 items-center justify-between gap-3">
              <Link href="/dashboard" className="flex shrink-0 items-center gap-2 text-base font-bold tracking-tight">
                <BrandMark />
                {tApp('name')}
              </Link>

              <DashboardNav hidden={hidden} />

              <div className="flex items-center gap-1.5">
                <OfflineIndicator />
                <CommandPalette hidden={paletteHidden} country={tenant ? taxCountryOf(tenant) : undefined} />
                <AmountsToggle />
                <WhatsNew />
                <NotificationBell />
                <LanguageSwitcher className="hidden md:inline-flex" />
                <ThemeToggle className="hidden md:inline-flex" />
                <UserMenu
                  companies={menuCompanies.map((c) => ({ id: c.id, companyName: c.companyName }))}
                  activeId={companies?.active.id ?? null}
                  hidden={menuHidden}
                  classroom={classroomEnabled() && !session.isDemo}
                  admin={isPlatformAdminEmail(session.user?.email)}
                />
              </div>
            </div>
          </header>

          <main className="container pb-tabbar flex-1 overflow-x-auto py-6 md:py-8">
            <SiteBanner className="mb-4" />
            {role === 'viewer' && (
              <p className="mb-4 rounded-lg border border-border bg-secondary/60 px-3 py-2 text-sm text-muted-foreground">{tApp('readOnlyRole')}</p>
            )}
            {classroom ? (
              <ClassroomBanner info={classroom} />
            ) : demo?.isDemo && demo.demoExpiresAt ? (
              <DemoBanner
                expiresAt={demo.demoExpiresAt}
                aiLeft={demo.demoAiCallsLeft ?? null}
                locale={locale}
                kind={demo.demoKind ?? null}
                country={demo.country ?? null}
                role={demoRole}
              />
            ) : (
              <TrialBanner plan={access?.plan} />
            )}
            {verifyEmail && <EmailVerifyBanner email={session.user.email!} />}
            {claimDemo && <DemoTransferClaim />}
            {claimGuest && <GuestInvoiceClaim />}
            {/* "Důvěrný režim": e-mails of encrypted documents waiting for a browser with the key to add the PDF. */}
            {vault?.enabled && <VaultEmailOutbox canSend={canDo(access, 'invoices.send') && canWrite(access, 'invoices')} />}
            {/* Card payments of sealed documents wait in plain until a browser with the key seals them. */}
            {vault?.enabled && <VaultCardPayments canEdit={canDo(access, 'invoices.create') && canWrite(access, 'invoices')} />}
            {children}
          </main>

          <MobileBottomNav hidden={hidden} actionsHidden={paletteHidden} />
          <UpdateNotice />
          <Suspense fallback={null}>
            <NavProgress />
          </Suspense>
          <KeyboardShortcuts hidden={paletteHidden} />
          {claimReferral && <ReferralClaim />}
          {claimPromo && <PromoClaim />}
        </div>
      </DraftScopeProvider>
      </VaultProvider>
      </OfflineProvider>
      </CountryPrefsProvider>
      </AccessProvider>
    </NextIntlClientProvider>
  );
}
