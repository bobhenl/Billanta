'use client';

import { useState, useTransition } from 'react';
import { Loader2, Save } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { CountryPrefs, EInvoiceFormat } from '@faktur/cz-compliance';
import { COMPANY_REGISTRIES } from '@/components/registry-picker';
import { toast } from '@/components/toaster';
import { Link, useRouter } from '@/i18n/navigation';
import { buttonClass, inputClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { updateCountryPrefs } from '../actions';

export type QrKind = 'spayd' | 'payBySquare' | 'epc' | 'swiss';
type Choice = 'default' | 'on' | 'off';

const choiceOf = (v: boolean | null | undefined): Choice => (v === true ? 'on' : v === false ? 'off' : 'default');
const valueOf = (c: Choice): boolean | null => (c === 'on' ? true : c === 'off' ? false : null);
const FORMAT_NAME: Record<EInvoiceFormat, string> = { isdoc: 'ISDOC', ubl: 'UBL (Peppol BIS 3.0)', xrechnung: 'XRechnung' };

export function CountrySettings({
  country,
  prefs,
  readOnly,
  paymentQr,
  taxStatusNote,
  einvoice,
  czSkAppsDefault,
  finnishReference = false
}: {
  country: string;
  prefs: CountryPrefs;
  readOnly: boolean;
  /** Null where no payment code can be printed (JP, AU…), so the row is left out. */
  paymentQr: { default: boolean; kind: QrKind } | null;
  /** Whether the VAT status line is optional here (a legal note like § 19 UStG is not). */
  taxStatusNote: boolean;
  einvoice: { formats: EInvoiceFormat[]; default: EInvoiceFormat | null };
  czSkAppsDefault: boolean;
  /** A Finnish company picks the reference type its invoices carry. */
  finnishReference?: boolean;
}) {
  const t = useTranslations('settings.country');
  const tRegistry = useTranslations('registry');
  const router = useRouter();
  const [saving, startSave] = useTransition();
  const [qr, setQr] = useState(choiceOf(prefs.paymentQr));
  const [note, setNote] = useState(choiceOf(prefs.taxStatusNote));
  const [format, setFormat] = useState<string>(prefs.einvoiceFormat ?? 'default');
  const [apps, setApps] = useState(choiceOf(prefs.czSkApps));
  const [registry, setRegistry] = useState<string>(prefs.customerRegistry ?? 'auto');
  const [fiReference, setFiReference] = useState<string>(prefs.fiReference ?? 'auto');

  const save = () =>
    startSave(async () => {
      const result = await updateCountryPrefs({
        payment_qr: valueOf(qr),
        tax_status_note: valueOf(note),
        einvoice_format: format === 'default' ? null : (format as EInvoiceFormat | 'none'),
        cz_sk_apps: valueOf(apps),
        customer_registry: registry === 'auto' ? null : registry,
        fi_reference: fiReference === 'national' || fiReference === 'rf' ? fiReference : null
      });
      toast(result.ok ? { text: t('saved'), tone: 'ok' } : { text: `${t('saveFailed')}: ${result.error}`, tone: 'err' });
      if (result.ok) router.refresh();
    });

  const card = 'rounded-xl border border-border bg-card p-4 sm:p-5';
  const select = cn(inputClass, 'mt-2 sm:w-72');

  const row = (id: string, title: string, hint: React.ReactNode, control: React.ReactNode) => (
    <section className={card} aria-labelledby={`${id}-title`}>
      <label id={`${id}-title`} htmlFor={id} className="block text-sm font-bold">
        {title}
      </label>
      <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
      {control}
    </section>
  );
  const tri = (id: string, value: Choice, set: (c: Choice) => void, fallback: boolean, labels = { on: t('on'), off: t('off') }) => (
    <select id={id} className={select} value={value} disabled={readOnly} onChange={(e) => set(e.target.value as Choice)}>
      <option value="default">{t('countryDefault', { value: fallback ? labels.on : labels.off })}</option>
      <option value="on">{labels.on}</option>
      <option value="off">{labels.off}</option>
    </select>
  );

  return (
    <form
      className="mt-6 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="text-sm text-muted-foreground">{t('intro', { country: country.toUpperCase() })}</p>

      {paymentQr &&
        row(
          'payment-qr',
          t('paymentQr.title'),
          <>
            {t(`paymentQr.hint.${paymentQr.kind}`)} {t.rich('paymentQr.qrMode', { link: (c) => <Link href="/settings/invoices" className="text-primary underline">{c}</Link> })}
          </>,
          tri('payment-qr', qr, setQr, paymentQr.default)
        )}

      {taxStatusNote && row('tax-note', t('taxStatusNote.title'), t('taxStatusNote.hint'), tri('tax-note', note, setNote, true))}

      {row(
        'einvoice',
        t('einvoice.title'),
        t.rich('einvoice.hint', { link: (c) => <Link href="/settings/emails" className="text-primary underline">{c}</Link> }),
        <select id="einvoice" className={select} value={format} disabled={readOnly} onChange={(e) => setFormat(e.target.value)}>
          <option value="default">{t('countryDefault', { value: einvoice.default ? FORMAT_NAME[einvoice.default] : t('einvoice.none') })}</option>
          {einvoice.formats.map((f) => (
            <option key={f} value={f}>
              {FORMAT_NAME[f]}
            </option>
          ))}
          <option value="none">{t('einvoice.none')}</option>
        </select>
      )}

      {row(
        'cz-sk-apps',
        t('czSkApps.title'),
        t('czSkApps.hint'),
        tri('cz-sk-apps', apps, setApps, czSkAppsDefault, { on: t('czSkApps.show'), off: t('czSkApps.hide') })
      )}

      {row(
        'registry',
        t('registry.title'),
        t('registry.hint'),
        <select id="registry" className={select} value={registry} disabled={readOnly} onChange={(e) => setRegistry(e.target.value)}>
          {COMPANY_REGISTRIES.map((r) => (
            <option key={r} value={r}>
              {r === 'auto' ? t('registry.auto') : tRegistry(`options.${r}`)}
            </option>
          ))}
        </select>
      )}

      {finnishReference &&
        row(
          'fi-reference',
          t('fiReference.title'),
          t('fiReference.hint'),
          <select id="fi-reference" className={select} value={fiReference} disabled={readOnly} onChange={(e) => setFiReference(e.target.value)}>
            {(['auto', 'national', 'rf'] as const).map((k) => (
              <option key={k} value={k}>
                {t(`fiReference.${k}`)}
              </option>
            ))}
          </select>
        )}

      <p className="text-xs text-muted-foreground">{t('newDocumentsOnly')}</p>
      {!readOnly && (
        <button type="submit" className={buttonClass.primary} disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
          {t('save')}
        </button>
      )}
    </form>
  );
}
