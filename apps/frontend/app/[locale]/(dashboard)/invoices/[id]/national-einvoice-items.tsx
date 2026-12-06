'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { FileCode2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { buttonClass, Modal } from '@/components/modal';
import { toast } from '@/components/toaster';
import { saveDocument } from '@/lib/vault/documents';

/** The national e-invoice a company of this tax country can download (backend national-einvoice.ts). */
const FORMAT_BY_COUNTRY: Record<string, 'fatturapa' | 'ro-efactura'> = { IT: 'fatturapa', RO: 'ro-efactura' };

export function nationalEInvoiceFormat(taxCountry: string | null | undefined) {
  return FORMAT_BY_COUNTRY[(taxCountry ?? '').toUpperCase()] ?? null;
}

/**
 * "More" menu items for the FatturaPA / RO e-Factura file. The company
 * uploads it to the authority's portal itself. A refusal comes back as a
 * code and is shown translated, rather than as the proxy's JSON page.
 * FatturaPA for a supply abroad without Italian VAT needs to know whether
 * it is services or goods (the Natura code), so it asks once on that answer.
 */
export function NationalEInvoiceItems({ id, taxCountry, className }: { id: string; taxCountry: string | null | undefined; className: string }) {
  const t = useTranslations('nationalEInvoice');
  const format = nationalEInvoiceFormat(taxCountry);
  const [askSupply, setAskSupply] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!format) return null;

  async function download(supply?: 'services' | 'goods') {
    setBusy(true);
    try {
      const res = await fetch(`/api/files/invoices/${id}/${format}${supply ? `?supply=${supply}` : ''}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: unknown } | null;
        const code = typeof body?.message === 'string' ? body.message : '';
        if (code === 'fatturapa_supply_kind_required') {
          setAskSupply(true);
          return;
        }
        toast({ text: errorText(code), tone: 'err' });
        return;
      }
      const filename = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? `${format}.xml`;
      saveDocument({ blob: await res.blob(), filename });
      setAskSupply(false);
    } catch {
      toast({ text: t('errors.generic'), tone: 'err' });
    } finally {
      setBusy(false);
    }
  }

  // "fatturapa_customer_street_missing" reads as "party_street_missing" with the party named.
  function errorText(code: string): string {
    const role = /^(?:fatturapa|ro)_(supplier|customer)_(.+)$/.exec(code);
    if (role && t.has(`errors.party_${role[2]}`)) return t(`errors.party_${role[2]}`, { party: t(`party.${role[1]}`) });
    const key = code.replace(/^(?:fatturapa|ro)_/, '');
    return key && t.has(`errors.${key}`) ? t(`errors.${key}`) : t('errors.generic');
  }

  const name = format === 'fatturapa' ? 'fatturapa' : 'roEfactura';
  return (
    <>
      <button type="button" className={className} disabled={busy} title={t(`${name}Hint`)} onClick={() => download()}>
        <FileCode2 className="h-4 w-4" />
        {t(name)}
      </button>
      {/* Outside the menu: a dialog inside its closed <details> would not show. */}
      {askSupply &&
        createPortal(
          <Modal
            open
            onClose={() => setAskSupply(false)}
            title={t('supplyQuestion')}
            footer={(['services', 'goods'] as const).map((supply) => (
              <button key={supply} type="button" className={buttonClass.primary} disabled={busy} onClick={() => download(supply)}>
                {t(supply)}
              </button>
            ))}
          >
            <p className="text-sm text-muted-foreground">{t('supplyHint')}</p>
          </Modal>,
          document.body
        )}
    </>
  );
}
