'use client';

import type { ReactNode } from 'react';
import { useMarketingCountry } from '@/components/marketing-country';

/**
 * Server-rendered parts of a public page that are true for some countries
 * only (Czech law, IČO, ISDOC, CZK). The server renders `defaultCountry`'s
 * version, so crawlers and the structured data get the page the metadata
 * describes; once the browser knows the visitor's country (the header pick,
 * else the CDN guess) a visitor from elsewhere gets `otherwise` instead of
 * content that is not true for them.
 */
export function CountryOnly({
  countries,
  defaultCountry,
  children,
  otherwise = null
}: {
  countries: readonly string[];
  defaultCountry: string;
  children: ReactNode;
  otherwise?: ReactNode;
}) {
  const { country } = useMarketingCountry(defaultCountry);
  return <>{countries.includes(country) ? children : otherwise}</>;
}

/**
 * One of several server-rendered variants by the visitor's country:
 * `variantOf` maps a country to its variant's key, any other country gets
 * `fallback`. For copy that differs by more than in/out, e.g. the pricing
 * FAQ, whose answers depend on what the country's plan includes.
 */
export function CountryVariants({
  defaultCountry,
  variantOf,
  fallback,
  variants
}: {
  defaultCountry: string;
  variantOf: Readonly<Record<string, string>>;
  fallback: string;
  variants: Readonly<Record<string, ReactNode>>;
}) {
  const { country } = useMarketingCountry(defaultCountry);
  return <>{variants[variantOf[country] ?? fallback] ?? null}</>;
}
