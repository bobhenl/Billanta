import 'server-only';
import { cookies, headers } from 'next/headers';
import { defaultCountryFor } from '@faktur/cz-compliance';
import { regionHeaders } from './consent-region';
import { COUNTRY_COOKIE, resolveMarketingCountry } from './marketing-country';
import { selectableCountries } from './open-countries';

/** The visitor's country before there is a company: saved pick, then the CDN guess, then the language's country. */
export async function visitorCountry(locale: string): Promise<string> {
  const active = selectableCountries();
  const [jar, head] = await Promise.all([cookies(), headers()]);
  return resolveMarketingCountry({
    cookie: jar.get(COUNTRY_COOKIE)?.value,
    header: regionHeaders(head).country,
    localeDefault: defaultCountryFor(locale, active),
    supported: active
  }).country;
}
