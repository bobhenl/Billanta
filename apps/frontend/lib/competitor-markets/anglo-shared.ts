/**
 * Shared pieces of the English-speaking markets (GB, IE, US, CA, AU, NZ).
 * Billanta's cells here hold for a company registered in any of these
 * country packs: no live bank feed, no registry lookup, nothing filed for
 * you, UBL download only. Where a pack differs (tax rows, rate source,
 * payment QR) the country file says so itself.
 */
import { PROPOSED_PLAN_PRICES } from '../plan-currencies';
import { PLANS } from '../plans';
import type { MarketRow, MarketText } from './types';

export const t = (en: string, cs: string, sk: string): MarketText => ({ en, cs, sk });

/** Not stated on the vendor's page. */
export const NS: MarketText = t('–', '–', '–');
export const YES = t('Yes', 'Ano', 'Áno');
export const NO = t('No', 'Ne', 'Nie');

export type AngloCurrency = 'GBP' | 'EUR' | 'USD' | 'CAD' | 'AUD' | 'NZD';

const SYMBOL: Record<AngloCurrency, string> = { GBP: '£', EUR: '€', USD: 'US$', CAD: 'CA$', AUD: 'A$', NZD: 'NZ$' };

const amount = (value: number, decimalComma: boolean) => {
  const s = Number.isInteger(value) ? String(value) : value.toFixed(2);
  return decimalComma ? s.replace('.', ',') : s;
};

/** "£18" / "18 £" in each language. */
export const money = (currency: AngloCurrency, value: number): MarketText => {
  const sym = SYMBOL[currency];
  return t(`${sym}${amount(value, false)}`, `${amount(value, true)} ${sym}`, `${amount(value, true)} ${sym}`);
};

/** "£18/mo". */
export const perMonth = (currency: AngloCurrency, value: number): MarketText => {
  const m = money(currency, value);
  return t(`${m.en}/mo`, `${m.cs}/měs.`, `${m.sk}/mes.`);
};

/** "£190/yr". */
export const perYear = (currency: AngloCurrency, value: number): MarketText => {
  const m = money(currency, value);
  return t(`${m.en}/yr`, `${m.cs}/rok`, `${m.sk}/rok`);
};

/** Joins texts language by language. */
export const join = (sep: string, ...parts: MarketText[]): MarketText =>
  t(parts.map((p) => p.en).join(sep), parts.map((p) => p.cs).join(sep), parts.map((p) => p.sk).join(sep));

/**
 * Billanta's cheapest paid plan (Start, yearly billing) on the base price
 * list. Countries with a higher price tier (US, CA, AU) pay more once
 * PLAN_COUNTRY_TIERS is switched on; the page can then override this cell
 * with the runtime price.
 */
export function billantaEntry(currency: AngloCurrency): MarketText {
  const start =
    currency === 'EUR'
      ? PLANS.find((p) => p.key === 'start')!.price.EUR.yearly
      : PROPOSED_PLAN_PRICES.start[currency].yearly;
  return perMonth(currency, start);
}

export const LABELS = {
  free: t('Free plan', 'Tarif zdarma', 'Tarif zadarmo'),
  entry: t('Cheapest paid plan', 'Nejlevnější placený tarif', 'Najlacnejší platený tarif'),
  bank: t('Bank connection', 'Napojení na banku', 'Prepojenie s bankou'),
  recurring: t('Recurring invoices', 'Opakované faktury', 'Opakované faktúry'),
  reminders: t('Automatic reminders', 'Automatické upomínky', 'Automatické upomienky'),
  currencies: t('Foreign currencies', 'Cizí měny', 'Cudzie meny'),
  payroll: t('Payroll', 'Mzdy', 'Mzdy'),
  ai: t('AI document reading', 'AI čtení dokladů', 'AI čítanie dokladov'),
  voice: t('Invoice by voice', 'Faktura hlasem', 'Faktúra hlasom'),
  api: t('API', 'API', 'API'),
  import: t('Import from another app', 'Import z jiné aplikace', 'Import z inej aplikácie'),
  einvoice: t('E-invoice', 'E-faktura', 'E-faktúra'),
  mobile: t('Mobile', 'Mobil', 'Mobil'),
  history: t('Change history', 'Historie změn', 'História zmien')
} as const;

/** Billanta's cells that read the same in every pack of this group. */
export const BILLANTA = {
  free: t('10 docs/mo, then €2 per 10 more', '10 dokladů/měs., dalších 10 za 2 €', '10 dokladov/mes., ďalších 10 za 2 €'),
  bank: t(
    'Statement upload and PayPal/Stripe sync on paid plans, no live bank feed',
    'Nahrání výpisu a PayPal/Stripe v placených tarifech, bez živého napojení banky',
    'Nahratie výpisu a PayPal/Stripe v platených tarifoch, bez živého prepojenia s bankou'
  ),
  recurring: t('Yes, 2 even free', 'Ano, 2 i zdarma', 'Áno, 2 aj zadarmo'),
  reminders: t('Paid plans', 'Placené tarify', 'Platené tarify'),
  payroll: NO,
  ai: t('Yes, even free', 'Ano, i zdarma', 'Áno, aj zadarmo'),
  voice: t(
    'Dictate in the app, AI makes a draft you issue',
    'Nadiktujete v aplikaci, AI připraví koncept, vystavíte vy',
    'Nadiktujete v aplikácii, AI pripraví koncept, vystavíte vy'
  ),
  api: t('Paid plans', 'Placené tarify', 'Platené tarify'),
  import: t(
    'Any CSV or Excel file, columns matched in a preview',
    'Jakékoli CSV nebo Excel, sloupce přiřadíte v náhledu',
    'Akékoľvek CSV alebo Excel, stĺpce priradíte v náhľade'
  ),
  einvoice: t(
    'UBL file download, no Peppol sending',
    'Stažení souboru UBL, bez odesílání přes Peppol',
    'Stiahnutie súboru UBL, bez odosielania cez Peppol'
  ),
  mobile: t('Installable web app', 'Webová aplikace k instalaci', 'Webová aplikácia na inštaláciu'),
  history: YES
} as const;

/** "Yes, HMRC rate filled in". */
export const billantaCurrencies = (source: string): MarketText =>
  t(`Yes, ${source} rate filled in`, `Ano, kurz ${source} se doplní sám`, `Áno, kurz ${source} sa doplní sám`);

/** A row from a label and cells; `good` lists the brands that come out best. */
export const row = (key: string, label: MarketText, cells: Record<string, MarketText>, good: string[]): MarketRow => ({
  key,
  label,
  cells,
  good
});

/** Reasons that hold against most apps in this group. */
export const US_REASONS = {
  aiFree: t(
    'AI reads receipts and invoices from a photo, even on the free plan.',
    'AI přečte účtenku nebo fakturu z fotky, i v tarifu zdarma.',
    'AI prečíta bloček alebo faktúru z fotky, aj v tarife zadarmo.'
  ),
  voice: t(
    'You can dictate an invoice in the app. AI prepares a draft and you issue it with one click.',
    'Fakturu můžete nadiktovat v aplikaci. AI připraví koncept a vy ho jedním kliknutím vystavíte.',
    'Faktúru môžete nadiktovať v aplikácii. AI pripraví koncept a vy ho jedným kliknutím vystavíte.'
  ),
  history: t(
    'Every change to a document is logged, so you can see who changed what and when.',
    'Každá změna dokladu se zapisuje, takže vidíte, kdo co a kdy změnil.',
    'Každá zmena dokladu sa zapisuje, takže vidíte, kto čo a kedy zmenil.'
  ),
  apiCheap: t(
    'API and webhooks come with the cheapest paid plan.',
    'API a webhooky jsou už v nejlevnějším placeném tarifu.',
    'API a webhooky sú už v najlacnejšom platenom tarife.'
  ),
  unlimited: t(
    'Every paid plan has unlimited invoices and clients.',
    'Každý placený tarif má neomezeně faktur i klientů.',
    'Každý platený tarif má neobmedzene faktúr aj klientov.'
  ),
  cheaper: (theirs: MarketText, ours: MarketText) =>
    t(
      `The cheapest paid plan costs ${ours.en} a month with yearly billing, against ${theirs.en}.`,
      `Nejlevnější placený tarif stojí ${ours.cs} měsíčně při roční platbě, oproti ${theirs.cs}.`,
      `Najlacnejší platený tarif stojí ${ours.sk} mesačne pri ročnej platbe, oproti ${theirs.sk}.`
    )
} as const;

/** Honest reasons a competitor may suit a reader better. */
export const THEM_REASONS = {
  bankFeed: (name: string) =>
    t(
      `${name} connects to your bank and pulls transactions in by itself. In Billanta you upload a statement file.`,
      `${name} se napojí na banku a pohyby si stahuje sám. V Billantě nahráváte soubor s výpisem.`,
      `${name} sa prepojí s bankou a pohyby si sťahuje sám. V Billante nahrávate súbor s výpisom.`
    ),
  accounting: (name: string) =>
    t(
      `${name} is full accounting software with bookkeeping and reports for your accountant. Billanta covers invoicing and receipts.`,
      `${name} je plnohodnotné účetnictví s evidencí a výkazy pro účetní. Billanta pokrývá fakturaci a doklady.`,
      `${name} je plnohodnotné účtovníctvo s evidenciou a výkazmi pre účtovníka. Billanta pokrýva fakturáciu a doklady.`
    ),
  payroll: (name: string) =>
    t(
      `${name} can run payroll. Billanta has no payroll.`,
      `${name} umí mzdy. Billanta mzdy nemá.`,
      `${name} vie robiť mzdy. Billanta mzdy nemá.`
    ),
  mobile: (name: string) =>
    t(
      `${name} has native phone apps. Billanta is a web app you can install on the phone.`,
      `${name} má nativní mobilní aplikace. Billanta je webová aplikace, kterou si nainstalujete do telefonu.`,
      `${name} má natívne mobilné aplikácie. Billanta je webová aplikácia, ktorú si nainštalujete do telefónu.`
    ),
  freeBigger: (name: string, limit: MarketText) =>
    t(
      `${name} is free for up to ${limit.en}. Billanta's free plan stops at 10 documents a month.`,
      `${name} je zdarma až do ${limit.cs}. Tarif zdarma v Billantě končí na 10 dokladech měsíčně.`,
      `${name} je zadarmo až do ${limit.sk}. Tarif zadarmo v Billante končí na 10 dokladoch mesačne.`
    )
} as const;

/** Moving data over: every app here lets you download lists as CSV or Excel, and our import maps the columns. */
export const switchSteps = (name: string): MarketText[] => [
  t(
    `In ${name}, export your clients and invoices to a CSV or Excel file.`,
    `V ${name} si vyexportujte klienty a faktury do CSV nebo Excelu.`,
    `V ${name} si vyexportujte klientov a faktúry do CSV alebo Excelu.`
  ),
  t(
    'In Billanta, open Settings → Import from another system and upload the file.',
    'V Billantě otevřete Nastavení → Import z jiného systému a nahrajte soubor.',
    'V Billante otvorte Nastavenia → Import z iného systému a nahrajte súbor.'
  ),
  t(
    'Check the column matching in the preview and confirm. Nothing is issued or sent during the import.',
    'V náhledu zkontrolujte přiřazení sloupců a potvrďte. Při importu se nic nevystaví ani neodešle.',
    'V náhľade skontrolujte priradenie stĺpcov a potvrďte. Pri importe sa nič nevystaví ani neodošle.'
  )
];

/** Notes every market of this group shows. */
export const COMMON_NOTES: MarketText[] = [
  t(
    'Monthly prices as listed, regular price after any intro discount. Billanta: monthly price with yearly billing, without tax.',
    'Měsíční ceny podle ceníku, běžná cena po skončení úvodní slevy. Billanta: měsíční cena při roční platbě, bez daně.',
    'Mesačné ceny podľa cenníka, bežná cena po skončení úvodnej zľavy. Billanta: mesačná cena pri ročnej platbe, bez dane.'
  ),
  t(
    '– = not stated on the vendor’s price page (does not mean it is missing).',
    '– = v ceníku neuvedeno (neznamená, že to chybí).',
    '– = v cenníku neuvedené (neznamená, že to chýba).'
  )
];
