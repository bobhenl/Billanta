'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { CountryPrefs } from '@faktur/cz-compliance';

// null = no provider (public pages, the welcome setup before a company exists): the country pack decides.
const CountryPrefsContext = createContext<CountryPrefs | null>(null);

/**
 * Settings → Country and documents for client components, set once by the
 * dashboard layout, so a deep form (the customer search in the invoice and
 * contact editors) reads the company's choice without threading props.
 */
export function CountryPrefsProvider({ prefs, children }: { prefs: CountryPrefs | null; children: ReactNode }) {
  return <CountryPrefsContext.Provider value={prefs}>{children}</CountryPrefsContext.Provider>;
}

export function useCountryPrefs(): CountryPrefs | null {
  return useContext(CountryPrefsContext);
}
