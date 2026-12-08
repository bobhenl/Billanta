import 'server-only';
import { getTranslations } from 'next-intl/server';

interface RefusalIssue {
  field?: unknown;
  code?: unknown;
  rule?: unknown;
}

const FIELDS = new Set(['supplier', 'customer', 'lines']);

/**
 * The translated reason the backend refused to issue a country-pack
 * company's document (invoice_requirements_missing, exchange_rate_unavailable),
 * or null when the refusal is something else.
 */
export async function issueRefusalText(body: string): Promise<string | null> {
  let parsed: { error?: unknown; issues?: unknown };
  try {
    parsed = JSON.parse(body || '{}');
  } catch {
    return null;
  }
  if (parsed.error === 'exchange_rate_unavailable') return (await getTranslations('doc.requirements'))('rateMissing');
  if (parsed.error !== 'invoice_requirements_missing' || !Array.isArray(parsed.issues)) return null;
  const t = await getTranslations('doc');
  const items = (parsed.issues as RefusalIssue[]).map((i) => {
    const code = typeof i.code === 'string' && t.has(`requirements.code.${i.code}`) ? t(`requirements.code.${i.code}`) : String(i.code);
    const field = typeof i.field === 'string' && FIELDS.has(i.field) ? `${t(`peppol.field.${i.field}`)}: ` : '';
    const rule = typeof i.rule === 'string' && i.rule ? ` (${i.rule})` : '';
    return `${field}${code}${rule}`;
  });
  return `${t('requirements.title')}: ${items.join('; ')}`;
}
