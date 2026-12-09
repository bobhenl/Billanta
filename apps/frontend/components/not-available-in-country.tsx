import { getLocale, getTranslations } from 'next-intl/server';
import { Banner } from '@/components/banner';
import { SettingsHeader } from '@/components/settings-header';

/**
 * A page opened by URL (bookmark, old link, search) from a company whose
 * country has no such feature: the hub and the menus hide it, this says why
 * instead of showing a form that would only fail. `settings` adds the
 * back-to-settings link of a settings sub-page.
 */
export async function NotAvailableInCountry({ title, country, settings = true }: { title: string; country: string; settings?: boolean }) {
  const t = await getTranslations('settings');
  const locale = await getLocale();
  const name = new Intl.DisplayNames([locale], { type: 'region' }).of(country) ?? country;
  return (
    <div className="mx-auto max-w-3xl">
      {settings ? <SettingsHeader title={title} /> : <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>}
      <Banner tone="info" className="mt-6">
        {t('notAvailableIn', { country: name })}
      </Banner>
    </div>
  );
}
