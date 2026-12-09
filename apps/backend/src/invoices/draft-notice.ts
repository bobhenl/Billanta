import type { EmailLocale } from "../email/email-render";

/**
 * The "new draft to review" notification (bell, e-mail, webhook) in the
 * company's language: Czech, Slovak or English, the same three the e-mails
 * exist in (emailLocaleOf sends every other locale to English).
 */
const TEXTS: Record<EmailLocale, { review: string; paypal: string; customer: (name: string) => string }> = {
  cs: { review: "Nový návrh faktury ke kontrole", paypal: "Nový návrh faktury z platby PayPal", customer: (n) => `Odběratel: ${n}` },
  sk: { review: "Nový návrh faktúry na kontrolu", paypal: "Nový návrh faktúry z platby PayPal", customer: (n) => `Odberateľ: ${n}` },
  en: { review: "New invoice draft to review", paypal: "New invoice draft from a PayPal payment", customer: (n) => `Customer: ${n}` },
};

export function draftNotice(locale: EmailLocale, kind: "review" | "paypal", customer?: string | null): { title: string; body?: string } {
  const t = TEXTS[locale] ?? TEXTS.en;
  const name = customer?.trim();
  return { title: t[kind], ...(name && { body: t.customer(name) }) };
}
