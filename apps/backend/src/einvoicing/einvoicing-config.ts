import type { EInvoiceProvider } from "./einvoice-provider";
import { FakeEInvoiceProvider } from "./fake-einvoice-provider";
import { RecommandEInvoiceProvider } from "./recommand-einvoice-provider";

/** Off unless EINVOICING_ENABLED=true: nothing is sent or received before a provider is contracted. */
export const einvoicingEnabled = (env: NodeJS.ProcessEnv = process.env) => env.EINVOICING_ENABLED === "true";

/** The configured provider adapter (docs/peppol.md). Keys and secrets come from the environment only. */
export function createEInvoiceProvider(env: NodeJS.ProcessEnv = process.env): EInvoiceProvider {
  const key = env.EINVOICING_PROVIDER ?? "fake";
  switch (key) {
    case "fake":
      // In production the fake would report invoices as sent that never left the building.
      if (env.NODE_ENV === "production") throw new Error("einvoicing_fake_provider_in_production");
      return new FakeEInvoiceProvider(env.EINVOICE_FAKE_WEBHOOK_SECRET);
    case "recommand":
      // Fail at boot rather than on the first customer's click.
      if (!env.RECOMMAND_API_KEY || !env.RECOMMAND_API_SECRET) throw new Error("einvoicing_recommand_credentials_missing");
      return new RecommandEInvoiceProvider({
        apiKey: env.RECOMMAND_API_KEY,
        apiSecret: env.RECOMMAND_API_SECRET,
        baseUrl: env.RECOMMAND_BASE_URL || "https://app.recommand.eu",
        webhookSecret: env.RECOMMAND_WEBHOOK_SECRET || undefined,
      });
    default:
      throw new Error(`einvoicing_unknown_provider: ${key}`);
  }
}
