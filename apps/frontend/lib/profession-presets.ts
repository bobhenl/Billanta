/**
 * Professions of the "invoicing by profession" guide
 * (`/guides/invoicing-by-profession`). Each one opens the guest invoice
 * form with its typical items (`/create-invoice?profession=<slug>`); the
 * visitor fills in the prices. Pure data, safe for the browser bundle.
 *
 * The item texts are in the three languages an invoice can be written in
 * (cs, sk, en), since they end up on the invoice. The guide page prints the
 * same items from the messages in every page language; a test keeps the
 * cs, sk and en messages equal to these.
 *
 * `notes` are the legal remarks the guide shows next to the profession,
 * keyed as in `tools.guides.items.professions.notes`. Which country's text
 * a note has (or none) is decided by the messages: a note with no text for
 * the visitor's country is left out rather than told in another country's
 * terms.
 */

export type InvoiceLanguage = 'cs' | 'sk' | 'en';
export type UnitKey = 'hour' | 'piece' | 'm2' | 'km' | 'month' | 'page';
export type NoteKey = 'reverseCharge' | 'education' | 'cash' | 'license' | 'euServices' | 'oss';

export const UNITS: Readonly<Record<InvoiceLanguage, Readonly<Record<UnitKey, string>>>> = {
  cs: { hour: 'hod', piece: 'ks', m2: 'm²', km: 'km', month: 'měs.', page: 'NS' },
  sk: { hour: 'hod', piece: 'ks', m2: 'm²', km: 'km', month: 'mes.', page: 'NS' },
  en: { hour: 'h', piece: 'pcs', m2: 'm²', km: 'km', month: 'month', page: 'page' }
};

type Item = { unit: UnitKey; text: Readonly<Record<InvoiceLanguage, string>> };
export interface Profession {
  slug: string;
  items: readonly Item[];
  notes: readonly NoteKey[];
}

const item = (unit: UnitKey, cs: string, sk: string, en: string): Item => ({ unit, text: { cs, sk, en } });

export const PROFESSIONS: readonly Profession[] = [
  {
    slug: 'it-developer',
    items: [
      item('hour', 'Programování a vývoj', 'Programovanie a vývoj', 'Software development'),
      item('hour', 'Konzultace', 'Konzultácie', 'Consulting'),
      item('month', 'Správa a hosting webu', 'Správa a hosting webu', 'Website maintenance and hosting')
    ],
    notes: ['license', 'euServices']
  },
  {
    slug: 'graphic-designer',
    items: [
      item('piece', 'Návrh loga', 'Návrh loga', 'Logo design'),
      item('hour', 'Grafické práce', 'Grafické práce', 'Design work'),
      item('piece', 'Licence k užití díla', 'Licencia na použitie diela', 'Licence to use the work')
    ],
    notes: ['license', 'euServices']
  },
  {
    slug: 'carpenter',
    items: [
      item('piece', 'Výroba nábytku na míru', 'Výroba nábytku na mieru', 'Custom-made furniture'),
      item('hour', 'Montáž', 'Montáž', 'Installation'),
      item('km', 'Doprava', 'Doprava', 'Travel')
    ],
    notes: ['reverseCharge', 'cash']
  },
  {
    slug: 'electrician',
    items: [
      item('hour', 'Elektroinstalační práce', 'Elektroinštalačné práce', 'Electrical work'),
      item('piece', 'Materiál', 'Materiál', 'Materials'),
      item('piece', 'Revize elektroinstalace', 'Revízia elektroinštalácie', 'Electrical inspection'),
      item('km', 'Doprava', 'Doprava', 'Travel')
    ],
    notes: ['reverseCharge', 'cash']
  },
  {
    slug: 'plumber',
    items: [
      item('hour', 'Instalatérské práce', 'Inštalatérske práce', 'Plumbing work'),
      item('piece', 'Materiál', 'Materiál', 'Materials'),
      item('km', 'Doprava', 'Doprava', 'Travel')
    ],
    notes: ['reverseCharge', 'cash']
  },
  {
    slug: 'builder',
    items: [
      item('m2', 'Zednické práce', 'Murárske práce', 'Masonry work'),
      item('m2', 'Obklady a dlažby', 'Obklady a dlažby', 'Tiling'),
      item('hour', 'Pomocné práce', 'Pomocné práce', 'Labour'),
      item('piece', 'Materiál', 'Materiál', 'Materials')
    ],
    notes: ['reverseCharge']
  },
  {
    slug: 'accountant',
    items: [
      item('month', 'Vedení účetnictví', 'Vedenie účtovníctva', 'Bookkeeping'),
      item('piece', 'Zpracování daňového přiznání', 'Spracovanie daňového priznania', 'Tax return'),
      item('piece', 'Zpracování mezd', 'Spracovanie miezd', 'Payroll')
    ],
    notes: ['euServices']
  },
  {
    slug: 'photographer',
    items: [
      item('hour', 'Fotografování', 'Fotografovanie', 'Photo shoot'),
      item('piece', 'Úprava fotografií', 'Úprava fotografií', 'Photo editing'),
      item('piece', 'Licence k užití fotografií', 'Licencia na použitie fotografií', 'Photo usage licence')
    ],
    notes: ['license', 'euServices']
  },
  {
    slug: 'translator',
    items: [
      item('page', 'Překlad', 'Preklad', 'Translation'),
      item('hour', 'Tlumočení', 'Tlmočenie', 'Interpreting'),
      item('page', 'Korektura', 'Korektúra', 'Proofreading')
    ],
    notes: ['euServices']
  },
  {
    slug: 'hairdresser-beautician',
    items: [
      item('piece', 'Střih a foukaná', 'Strih a fúkaná', 'Haircut and blow-dry'),
      item('piece', 'Kosmetické ošetření', 'Kozmetické ošetrenie', 'Facial treatment'),
      item('piece', 'Prodej kosmetiky', 'Predaj kozmetiky', 'Hair and skin care products')
    ],
    notes: ['cash']
  },
  {
    slug: 'tutor-coach',
    items: [
      item('hour', 'Lekce', 'Lekcia', 'Lesson'),
      item('hour', 'Koučovací sezení', 'Koučovacie sedenie', 'Coaching session'),
      item('piece', 'Studijní materiály', 'Študijné materiály', 'Course materials')
    ],
    notes: ['education', 'cash']
  },
  {
    slug: 'copywriter',
    items: [
      item('piece', 'Článek', 'Článok', 'Article'),
      item('month', 'Správa sociálních sítí', 'Správa sociálnych sietí', 'Social media management'),
      item('hour', 'Konzultace', 'Konzultácie', 'Consulting')
    ],
    notes: ['license', 'euServices']
  },
  {
    slug: 'transport',
    items: [
      item('km', 'Přeprava', 'Preprava', 'Transport'),
      item('hour', 'Nakládka a vykládka', 'Nakládka a vykládka', 'Loading and unloading'),
      item('piece', 'Odvoz odpadu', 'Odvoz odpadu', 'Waste removal')
    ],
    notes: ['cash']
  },
  {
    slug: 'cleaning',
    items: [
      item('hour', 'Úklid kanceláří', 'Upratovanie kancelárií', 'Office cleaning'),
      item('m2', 'Mytí oken', 'Umývanie okien', 'Window cleaning'),
      item('month', 'Pravidelný úklid', 'Pravidelné upratovanie', 'Regular cleaning')
    ],
    notes: ['cash']
  },
  {
    slug: 'online-shop',
    items: [
      item('piece', 'Zboží', 'Tovar', 'Goods'),
      item('piece', 'Poštovné a balné', 'Poštovné a balné', 'Shipping and packaging'),
      item('piece', 'Dárkové balení', 'Darčekové balenie', 'Gift wrapping')
    ],
    notes: ['oss']
  }
];

export const NOTE_KEYS: readonly NoteKey[] = ['reverseCharge', 'education', 'cash', 'license', 'euServices', 'oss'];

export function getProfession(slug: string | null | undefined): Profession | undefined {
  return PROFESSIONS.find((p) => p.slug === slug);
}

export interface ProfessionItem {
  description: string;
  quantity: string;
  unit: string;
}

/** The form's first items for `?profession=<slug>` in the invoice's language, or null for an unknown slug. */
export function professionPrefill(slug: string | null | undefined, language: string): ProfessionItem[] | null {
  const p = getProfession(slug);
  if (!p) return null;
  const lang: InvoiceLanguage = language === 'cs' || language === 'sk' ? language : 'en';
  return p.items.map((i) => ({ description: i.text[lang], quantity: '1', unit: UNITS[lang][i.unit] }));
}
