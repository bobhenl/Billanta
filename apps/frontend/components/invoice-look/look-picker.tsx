'use client';

import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { inputClass } from '@/lib/ui-classes';
import { cn } from '@/lib/utils';
import { PDF_ACCENTS, PDF_FONT_FAMILIES, PDF_TEMPLATES, parseHexInput, printedAccent, type InvoiceLook } from '@/lib/invoice-look';
import type { PdfTemplate } from '@faktur/cz-compliance';

/** The page font of each family, close enough for the sample next to its name. */
const FONT_CLASS = { sans: 'font-sans', serif: 'font-serif', mono: 'font-mono' } as const;

/**
 * Template, accent colour and font of the invoice PDF. Only the preset
 * layouts and the bundled fonts: every legal field and the QR code keep the
 * place each layout gives them. Colours are the person's own data, so they
 * are inline styles, not theme tokens.
 */
export function LookPicker({ value, onChange, disabled, idPrefix }: { value: InvoiceLook; onChange: (look: InvoiceLook) => void; disabled?: boolean; idPrefix: string }) {
  const t = useTranslations('invoiceLook');
  const set = (patch: Partial<InvoiceLook>) => onChange({ ...value, ...patch });
  const printed = printedAccent(value.accent);
  const custom = !(PDF_ACCENTS as readonly string[]).includes(value.accent);
  const [hex, setHex] = useState(value.accent);
  // The field follows a swatch click or a restored draft, not just typing.
  useEffect(() => setHex(value.accent), [value.accent]);

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="text-sm font-semibold">{t('template')}</legend>
        <div role="radiogroup" aria-label={t('template')} className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {PDF_TEMPLATES.map((template) => (
            <button
              key={template}
              type="button"
              role="radio"
              aria-checked={value.template === template}
              disabled={disabled}
              onClick={() => set({ template })}
              title={t(`templates.${template}.hint`)}
              className={cn(
                'flex flex-col items-center gap-1 rounded-lg border p-1.5 text-xs transition-colors disabled:opacity-60',
                value.template === template ? 'border-primary bg-accent/60 font-semibold' : 'border-border hover:bg-secondary'
              )}
            >
              <TemplateThumb template={template} accent={printed.color} />
              <span>{t(`templates.${template}.name`)}</span>
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{t(`templates.${value.template}.hint`)}</p>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold">{t('accent')}</legend>
        <div role="radiogroup" aria-label={t('accent')} className="mt-2 flex flex-wrap items-center gap-2">
          {PDF_ACCENTS.map((color) => (
            <button
              key={color}
              type="button"
              role="radio"
              aria-checked={value.accent === color}
              aria-label={color}
              title={color}
              disabled={disabled}
              onClick={() => set({ accent: color })}
              style={{ backgroundColor: color }}
              className={cn(
                'inline-flex h-8 w-8 items-center justify-center rounded-full text-white ring-offset-2 ring-offset-card transition-shadow disabled:opacity-60',
                value.accent === color ? 'ring-2 ring-foreground' : 'hover:ring-2 hover:ring-border'
              )}
            >
              {value.accent === color && <Check className="h-4 w-4" aria-hidden="true" />}
            </button>
          ))}
          <label
            className={cn(
              'relative inline-flex h-8 w-8 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-border ring-offset-2 ring-offset-card',
              custom ? 'ring-2 ring-foreground' : 'hover:ring-2 hover:ring-border'
            )}
            style={custom ? { backgroundColor: value.accent } : { background: 'conic-gradient(#e11d48, #ea580c, #16a34a, #0d9488, #2563eb, #7c3aed, #e11d48)' }}
            title={t('customAccent')}
          >
            <span className="sr-only">{t('customAccent')}</span>
            {custom && <Check className="h-4 w-4 text-white" aria-hidden="true" />}
            <input
              type="color"
              value={value.accent}
              disabled={disabled}
              onChange={(e) => set({ accent: e.target.value.toLowerCase() })}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
          <input
            id={`${idPrefix}-accent-hex`}
            aria-label={t('hex')}
            value={hex}
            disabled={disabled}
            spellCheck={false}
            autoCapitalize="off"
            onChange={(e) => {
              setHex(e.target.value);
              const parsed = parseHexInput(e.target.value);
              if (parsed) set({ accent: parsed });
            }}
            onBlur={() => setHex(value.accent)}
            className={cn(inputClass, 'w-28 font-mono')}
          />
        </div>
        {printed.adjusted && (
          <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground" role="status">
            <span className="inline-block h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: printed.color }} aria-hidden="true" />
            {t('adjusted', { color: printed.color })}
          </p>
        )}
      </fieldset>

      <fieldset>
        <legend className="text-sm font-semibold">{t('font')}</legend>
        <div role="radiogroup" aria-label={t('font')} className="mt-2 grid gap-2 sm:grid-cols-3">
          {PDF_FONT_FAMILIES.map((font) => (
            <button
              key={font}
              type="button"
              role="radio"
              aria-checked={value.font === font}
              disabled={disabled}
              onClick={() => set({ font })}
              className={cn(
                'rounded-lg border px-3 py-2 text-left transition-colors disabled:opacity-60',
                value.font === font ? 'border-primary bg-accent/60' : 'border-border hover:bg-secondary'
              )}
            >
              <span className="block text-xs text-muted-foreground">{t(`fonts.${font}`)}</span>
              <span className={cn('block text-sm font-semibold', FONT_CLASS[font])}>{t('fontSample')}</span>
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

/** A schematic page: where each layout puts its colour, not a rendering of it. */
function TemplateThumb({ template, accent }: { template: PdfTemplate; accent: string }) {
  const line = 'h-[3px] rounded-full bg-muted-foreground/30';
  return (
    <span className="relative block h-16 w-12 overflow-hidden rounded-sm border border-border bg-white" aria-hidden="true">
      {template === 'modern' && <span className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: accent }} />}
      {template === 'bold' && <span className="absolute inset-x-0 top-0 h-4" style={{ backgroundColor: accent }} />}
      <span className={cn('absolute inset-x-2 space-y-1', template === 'bold' ? 'top-5' : 'top-2', template === 'compact' && 'space-y-0.5')}>
        {template !== 'bold' && (
          <span className="block h-[4px] w-6 rounded-full" style={{ backgroundColor: template === 'minimal' ? '#111827' : accent }} />
        )}
        {template === 'elegant' && <span className="block h-px w-full" style={{ backgroundColor: accent }} />}
        <span className={cn('block w-full', line)} />
        <span className={cn('block w-3/4', line)} />
        <span className="block h-[3px] w-full rounded-full" style={{ backgroundColor: template === 'minimal' || template === 'elegant' ? 'transparent' : accent, opacity: 0.35 }} />
        <span className={cn('block w-full', line)} />
        <span className={cn('block w-full', line)} />
        {template === 'compact' && <span className={cn('block w-full', line)} />}
      </span>
      <span
        className="absolute bottom-2 right-2 h-2 w-5 rounded-sm"
        style={
          template === 'minimal'
            ? { borderTop: `1px solid ${accent}` }
            : template === 'elegant'
              ? { border: `1px solid ${accent}` }
              : { backgroundColor: accent, opacity: template === 'classic' || template === 'compact' ? 0.25 : 1 }
        }
      />
    </span>
  );
}
