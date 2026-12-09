'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Loader2, ShieldCheck, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Modal } from '@/components/modal';
import { toast } from '@/components/toaster';
import { buttonClass, inputClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { saveAssistantPrefs } from './actions';
import { ASSISTANT_ABILITIES, NEVER, SAFE_CAN, type AssistantAbility, type AssistantPrefs } from './abilities';

const KNOWN_ERRORS = ['two_factor_required', 'owner_or_admin_required', 'assistant_ack_required', 'assistant_webhooks_ack_required'];

/**
 * What the assistant may do: the safe default, the extra switches that are on,
 * and what no switch allows. Owners and admins change it in a dialog that
 * names every switch, warns about the risk and needs "I understand".
 */
export function AssistantAbilities({ initial, contacts, canEdit }: { initial: AssistantPrefs; contacts: { id: string; name: string }[]; canEdit: boolean }) {
  const t = useTranslations('settings.integrationsHub.assistant.abilities');
  const [prefs, setPrefs] = useState(initial);
  const [open, setOpen] = useState(false);

  const extra = prefs.abilities;
  const on = extra.length > 0;

  async function switchAllOff() {
    // Taking abilities back never asks for anything: it has to work at once.
    const result = await saveAssistantPrefs({ abilities: [], contact_ids: prefs.contactIds, acknowledged: false, webhooks_acknowledged: false });
    if (!result.ok) return toast({ text: KNOWN_ERRORS.includes(result.error) ? t(`errors.${result.error}`) : t('errors.generic'), tone: 'err' });
    setPrefs(result.data);
    toast({ text: t('switchedOff'), tone: 'ok' });
  }

  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-bold">{t('title')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{on ? t('stateOn', { n: extra.length }) : t('stateOff')}</p>
          {prefs.contactIds && <p className="mt-1 text-sm text-muted-foreground">{t('contactsLimited', { n: prefs.contactIds.length })}</p>}
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {on && (
              <button type="button" className={buttonClass.secondary} onClick={switchAllOff}>
                {t('switchOff')}
              </button>
            )}
            <button type="button" className={buttonClass.primary} onClick={() => setOpen(true)}>
              <ShieldCheck className="h-4 w-4" />
              {on ? t('change') : t('open')}
            </button>
          </div>
        )}
      </div>
      {!canEdit && <p className="mt-2 text-xs text-muted-foreground">{t('ownerOnly')}</p>}

      <h3 className="mt-5 text-sm font-semibold">{t('canTitle')}</h3>
      <ul className="mt-2 space-y-1.5 text-sm">
        {SAFE_CAN.map((k) => (
          <li key={k} className="flex gap-2">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>{t(`safe.${k}`)}</span>
          </li>
        ))}
        {ASSISTANT_ABILITIES.map((k) => {
          const allowed = extra.includes(k);
          return (
            <li key={k} className={cn('flex gap-2', !allowed && 'text-muted-foreground')}>
              {allowed ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> : <X className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
              <span>
                {t(`items.${k}.label`)}{' '}
                <span className="text-xs">({allowed ? t('allowed') : t('offByDefault')})</span>
              </span>
            </li>
          );
        })}
      </ul>

      <h3 className="mt-5 text-sm font-semibold">{t('neverTitle')}</h3>
      <ul className="mt-2 space-y-1.5 text-sm">
        {NEVER.map((k) => (
          <li key={k} className="flex gap-2">
            <X className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>{t(`never.${k}`)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">{t('auditNote')}</p>

      {open && <AbilitiesDialog prefs={prefs} contacts={contacts} onClose={() => setOpen(false)} onSaved={(next) => { setPrefs(next); setOpen(false); }} />}
    </section>
  );
}

function AbilitiesDialog({ prefs, contacts, onClose, onSaved }: { prefs: AssistantPrefs; contacts: { id: string; name: string }[]; onClose: () => void; onSaved: (next: AssistantPrefs) => void }) {
  const t = useTranslations('settings.integrationsHub.assistant.abilities');
  const [abilities, setAbilities] = useState<AssistantAbility[]>(prefs.abilities);
  const [limit, setLimit] = useState(prefs.contactIds !== null);
  const [picked, setPicked] = useState<string[]>(prefs.contactIds ?? []);
  const [query, setQuery] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [webhooksUnderstood, setWebhooksUnderstood] = useState(false);
  const [saving, setSaving] = useState(false);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (q ? contacts.filter((c) => c.name.toLowerCase().includes(q)) : contacts).slice(0, 100);
  }, [contacts, query]);

  const toggle = (a: AssistantAbility) => setAbilities((list) => (list.includes(a) ? list.filter((x) => x !== a) : [...list, a]));
  const webhooks = abilities.includes('webhooks');
  const ready = (abilities.length === 0 || understood) && (!webhooks || webhooksUnderstood) && (!limit || picked.length > 0);

  async function save() {
    setSaving(true);
    const result = await saveAssistantPrefs({ abilities, contact_ids: limit ? picked : null, acknowledged: understood, webhooks_acknowledged: webhooksUnderstood });
    setSaving(false);
    if (!result.ok) return toast({ text: KNOWN_ERRORS.includes(result.error) ? t(`errors.${result.error}`) : t('errors.generic'), tone: 'err' });
    toast({ text: t('saved'), tone: 'ok' });
    onSaved(result.data);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('dialog.title')}
      className="w-[min(40rem,calc(100vw-2rem))]"
      footer={
        <>
          <button type="button" className={buttonClass.secondary} onClick={onClose}>
            {t('dialog.cancel')}
          </button>
          <button type="button" className={buttonClass.primary} onClick={save} disabled={!ready || saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {t('dialog.save')}
          </button>
        </>
      }
    >
      <p className="flex gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <span>{t('dialog.risk')}</span>
      </p>

      <fieldset className="mt-4">
        <legend className="text-sm font-semibold">{t('dialog.abilities')}</legend>
        <div className="mt-2 space-y-2">
          {ASSISTANT_ABILITIES.map((a) => (
            <label key={a} className={cn('flex cursor-pointer gap-3 rounded-lg border px-3 py-2', abilities.includes(a) ? 'border-primary bg-primary/5' : 'border-border')}>
              <input type="checkbox" checked={abilities.includes(a)} onChange={() => toggle(a)} className="mt-1 h-4 w-4 shrink-0 accent-primary" />
              <span className="min-w-0">
                <span className="block font-medium">{t(`items.${a}.label`)}</span>
                <span className="block text-xs text-muted-foreground">{t(`items.${a}.hint`)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {webhooks && (
        <div className="mt-3 rounded-lg border border-border bg-muted/40 p-3">
          <p className="flex gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>{t('dialog.webhooksRisk')}</span>
          </p>
          <label className="mt-2 flex cursor-pointer items-start gap-2">
            <input type="checkbox" checked={webhooksUnderstood} onChange={(e) => setWebhooksUnderstood(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-primary" />
            <span className="font-medium">{t('dialog.webhooksUnderstand')}</span>
          </label>
        </div>
      )}

      <fieldset className="mt-4">
        <legend className="text-sm font-semibold">{t('dialog.contactsTitle')}</legend>
        <label className="mt-2 flex cursor-pointer items-start gap-2">
          <input type="checkbox" checked={limit} onChange={(e) => setLimit(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-primary" />
          <span>
            <span className="block font-medium">{t('dialog.contactsLimit')}</span>
            <span className="block text-xs text-muted-foreground">{t('dialog.contactsHint')}</span>
          </span>
        </label>
        {limit && (
          <div className="mt-2">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('dialog.contactsSearch')} className={inputClass} />
            <p className="mt-1 text-xs text-muted-foreground">{t('dialog.contactsPicked', { n: picked.length })}</p>
            <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
              {shown.length === 0 && <li className="text-xs text-muted-foreground">{t('dialog.contactsEmpty')}</li>}
              {shown.map((c) => (
                <li key={c.id}>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={picked.includes(c.id)}
                      onChange={(e) => setPicked((list) => (e.target.checked ? [...list, c.id] : list.filter((id) => id !== c.id)))}
                      className="h-4 w-4 shrink-0 accent-primary"
                    />
                    <span className="truncate">{c.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}
      </fieldset>

      <div className="mt-4">
        <p className="text-sm font-semibold">{t('neverTitle')}</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
          {NEVER.map((k) => (
            <li key={k}>{t(`never.${k}`)}</li>
          ))}
        </ul>
      </div>

      {abilities.length > 0 && (
        <label className="mt-4 flex cursor-pointer items-start gap-2 rounded-lg border border-border p-3">
          <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-primary" />
          <span className="font-medium">{t('dialog.understand')}</span>
        </label>
      )}
    </Modal>
  );
}
