import { z } from "zod";
import { EINVOICE_FORMATS, countryPrefsOf, type CountryPrefs } from "@faktur/cz-compliance";
import { COMPANY_REGISTRIES } from "../contacts/contacts.service";

/**
 * Settings → Country and documents, stored as `tenants.country_prefs`
 * (jsonb). Every key is optional and null means "as the country pack says",
 * so a company that never opens the page keeps today's behaviour. What each
 * key does is in `country-prefs.ts` of @faktur/cz-compliance; the renderers
 * read it through `countryPrefsOf`.
 */
export const countryPrefsSchema = z
  .object({
    payment_qr: z.boolean().nullish(),
    tax_status_note: z.boolean().nullish(),
    einvoice_format: z.enum([...EINVOICE_FORMATS, "none"]).nullish(),
    cz_sk_apps: z.boolean().nullish(),
    // "auto" is the picker's own default, so it is stored as null.
    customer_registry: z.enum(COMPANY_REGISTRIES).nullish(),
    // FI only: the reference type on every invoice; "auto" (national at home in EUR, RF otherwise) is stored as null.
    fi_reference: z.enum(["auto", "national", "rf"]).nullish(),
  })
  .transform(
    (p): CountryPrefs => ({
      paymentQr: p.payment_qr ?? null,
      taxStatusNote: p.tax_status_note ?? null,
      einvoiceFormat: p.einvoice_format ?? null,
      czSkApps: p.cz_sk_apps ?? null,
      customerRegistry: p.customer_registry && p.customer_registry !== "auto" ? p.customer_registry : null,
      fiReference: p.fi_reference && p.fi_reference !== "auto" ? p.fi_reference : null,
    }),
  );

export { countryPrefsOf };
