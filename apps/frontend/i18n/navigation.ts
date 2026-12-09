import { createNavigation } from 'next-intl/navigation';
import { stripMarketSegment } from '@/lib/market-variant';
import { routing } from './routing';

// Locale-aware wrappers around Next.js navigation primitives — always
// import these instead of `next/link` / `next/navigation` so links and
// redirects stay under the current /:locale prefix.
const navigation = createNavigation(routing);
export const { Link, redirect, permanentRedirect, useRouter, getPathname } = navigation;

/**
 * The path without the locale and without the public pages' internal
 * country segment (lib/market-variant.ts): the server renders a rewritten
 * page from `/en/US/pricing`, the browser shows `/en/pricing`, and both
 * must agree on `/pricing`, or the language switcher's links fail hydration.
 */
export function usePathname(): string {
  return stripMarketSegment(navigation.usePathname());
}
