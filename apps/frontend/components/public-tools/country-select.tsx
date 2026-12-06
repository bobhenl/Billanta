'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Segmented, SelectField } from '@/components/public-tools/fields';
import type { CountryOption } from '@/lib/tool-countries';

/**
 * "Where is your business based?" above a tool. With no pack country live it
 * is the old CZ / SK toggle; otherwise a select where CZ / SK switch the
 * widget in place and every other country opens its own page (the options
 * and their URLs come from lib/tool-countries.ts on the server).
 */
export function CountryField<T extends string>({
  value,
  onChange,
  options,
  fallback
}: {
  value: string;
  /** In-place switch, for the options without an href. */
  onChange?: (code: T) => void;
  options: CountryOption[];
  /** The CZ / SK toggle shown while no other country is live. */
  fallback?: { label: string; options: { value: T; label: string }[] };
}) {
  const t = useTranslations('tools.countryTools');
  const router = useRouter();
  if (options.length === 0) {
    return fallback && onChange ? <Segmented label={fallback.label} value={value as T} onChange={onChange} options={fallback.options} /> : null;
  }
  return (
    <SelectField
      label={t('picker')}
      value={value}
      onChange={(code) => {
        const o = options.find((x) => x.code === code);
        if (o?.href) router.push(o.href);
        else onChange?.(code as T);
      }}
      options={options.map((o) => ({ value: o.code, label: o.label }))}
    />
  );
}

/**
 * `?country=sk` from a country page's picker: the original page then opens
 * on Slovakia. Read after mount so the page itself stays static.
 */
export function useCountryParam<T extends string>(allowed: readonly T[], set: (c: T) => void) {
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('country')?.toUpperCase();
    if (q && (allowed as readonly string[]).includes(q)) set(q as T);
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
