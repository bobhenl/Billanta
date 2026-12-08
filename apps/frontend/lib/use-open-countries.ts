'use client';

import { useEffect, useState } from 'react';

export type OpenCountries = { open: string[]; soon: string[] };

const EMPTY: OpenCountries = { open: [], soon: [] };
let cached: Promise<OpenCountries> | null = null;

/**
 * The pack countries this deployment opened (EXTRA_COUNTRIES), for the
 * static public pages. Empty until it loads, and on any error, so the page
 * falls back to the CZ / SK content it always had. `initial`: the list a
 * revalidated page already rendered with on the server, so the first paint
 * matches what the fetch brings and nothing moves when it lands.
 */
export function useOpenCountries(initial?: string[]): OpenCountries & { loaded: boolean } {
  const [state, setState] = useState<OpenCountries & { loaded: boolean }>({ ...EMPTY, open: initial ?? [], loaded: false });
  useEffect(() => {
    cached ??= fetch('/api/public/countries')
      .then((r) => (r.ok ? (r.json() as Promise<OpenCountries>) : EMPTY))
      .then((d) => ({ open: Array.isArray(d.open) ? d.open : [], soon: Array.isArray(d.soon) ? d.soon : [] }))
      .catch(() => EMPTY);
    let live = true;
    void cached.then((d) => live && setState({ ...d, loaded: true }));
    return () => {
      live = false;
    };
  }, []);
  return state;
}
