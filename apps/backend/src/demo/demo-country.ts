import { isEnabledCountry, isLegacyCountry, type CountryList } from "@faktur/cz-compliance";
import { isPackDemoKind, type AnyDemoKind } from "./dataset";

/**
 * The country of a demo start request. CZ / SK kinds carry their country in
 * the kind and ignore it. A pack kind needs a pack country this
 * deployment opened (EXTRA_COUNTRIES), the same switch as onboarding, so
 * /demo never shows a country the app does not serve yet.
 */
export function demoCountry(kind: AnyDemoKind, raw: unknown, extra: CountryList): { ok: true; country?: string } | { ok: false } {
  if (!isPackDemoKind(kind)) return { ok: true };
  const code = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (!code || isLegacyCountry(code) || !isEnabledCountry(code, extra)) return { ok: false };
  return { ok: true, country: code };
}
