import {
  BILLANTA,
  COMMON_NOTES,
  LABELS,
  NS,
  THEM_REASONS,
  US_REASONS,
  billantaCurrencies,
  billantaEntry,
  join,
  perMonth,
  perYear,
  row,
  switchSteps,
  t
} from './anglo-shared';
import type { CompetitorMarket, MarketText } from './types';

const QUICKBOOKS = 'https://quickbooks.intuit.com/ca/pricing/';
const FRESHBOOKS = 'https://www.freshbooks.com/en-ca/pricing';
const WAVE = 'https://www.waveapps.com/pricing';
const XERO = 'https://www.xero.com/ca/pricing-plans/';
const ZOHO = 'https://www.zoho.com/ca/invoice/pricing/';

const entry = billantaEntry('CAD');
const allPlans = t('All plans', 'Všechny tarify', 'Všetky tarify');
const freeToo = t('Yes, even free', 'Ano, i zdarma', 'Áno, aj zadarmo');

/** Billanta's gap in Canada: only 5 % GST and 0 % on invoice lines. */
const gstOnly: MarketText = t(
  'Billanta only offers 5 % GST and 0 % on invoice lines. HST, PST and QST cannot be picked yet, so it does not fit if you charge them.',
  'Billanta nabízí na řádcích faktury jen 5 % GST a 0 %. HST, PST ani QST zatím vybrat nejde, takže pokud je účtujete, nehodí se.',
  'Billanta ponúka na riadkoch faktúry len 5 % GST a 0 %. HST, PST ani QST zatiaľ vybrať nejde, takže ak ich účtujete, nehodí sa.'
);

export const market: CompetitorMarket = {
  country: 'CA',
  comparedAt: '2026-12',
  currency: 'CAD',
  brands: [
    {
      key: 'quickbooks',
      name: 'QuickBooks',
      pricingUrl: QUICKBOOKS,
      sources: [QUICKBOOKS],
      page: {
        lead: t(
          'QuickBooks Online from Intuit is widely used by Canadian small businesses and their accountants. Its Lite plan is for one user with no accountant access.',
          'QuickBooks Online od Intuitu používá mnoho malých kanadských firem i jejich účetních. Tarif Lite je pro jednoho uživatele bez přístupu účetního.',
          'QuickBooks Online od Intuitu používa mnoho malých kanadských firiem aj ich účtovníkov. Tarif Lite je pre jedného používateľa bez prístupu účtovníka.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('CAD', 20), entry),
          t(
            'Your accountant gets access on every plan, the free one included. QuickBooks Lite has no accountant access.',
            'Účetní má přístup v každém tarifu, i ve free. QuickBooks Lite přístup účetního nemá.',
            'Účtovník má prístup v každom tarife, aj vo free. QuickBooks Lite prístup účtovníka nemá.'
          ),
          t(
            'Foreign-currency invoices with the Bank of Canada rate on every plan. QuickBooks has multi-currency from Plus.',
            'Faktury v cizí měně s kurzem Bank of Canada v každém tarifu. QuickBooks má více měn až od Plus.',
            'Faktúry v cudzej mene s kurzom Bank of Canada v každom tarife. QuickBooks má viac mien až od Plus.'
          ),
          US_REASONS.voice
        ],
        suitsThem: [
          t(
            'QuickBooks calculates sales tax on every plan. Billanta only offers 5 % GST on invoice lines.',
            'QuickBooks počítá daň z prodeje v každém tarifu. Billanta nabízí na řádcích faktury jen 5 % GST.',
            'QuickBooks počíta daň z predaja v každom tarife. Billanta ponúka na riadkoch faktúry len 5 % GST.'
          ),
          THEM_REASONS.bankFeed('QuickBooks'),
          THEM_REASONS.accounting('QuickBooks')
        ],
        switchSteps: switchSteps('QuickBooks')
      }
    },
    {
      key: 'freshbooks',
      name: 'FreshBooks',
      pricingUrl: FRESHBOOKS,
      sources: [FRESHBOOKS],
      page: {
        lead: t(
          'FreshBooks, founded in Toronto, is invoicing and accounting software for freelancers and service firms. Plans are limited by how many clients you bill.',
          'FreshBooks, založený v Torontu, je fakturační a účetní software pro freelancery a firmy se službami. Tarify omezuje počet klientů, kterým fakturujete.',
          'FreshBooks, založený v Toronte, je fakturačný a účtovný softvér pre freelancerov a firmy so službami. Tarify obmedzuje počet klientov, ktorým fakturujete.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('CAD', 26), entry),
          t(
            'No limit on clients. FreshBooks counts active and archived clients: 5 on Lite, 50 on Plus.',
            'Bez limitu klientů. FreshBooks počítá aktivní i archivované klienty: 5 v Lite, 50 v Plus.',
            'Bez limitu klientov. FreshBooks počíta aktívnych aj archivovaných klientov: 5 v Lite, 50 v Plus.'
          ),
          US_REASONS.apiCheap,
          US_REASONS.aiFree
        ],
        suitsThem: [gstOnly, THEM_REASONS.mobile('FreshBooks')],
        switchSteps: switchSteps('FreshBooks')
      }
    },
    {
      key: 'wave',
      name: 'Wave',
      pricingUrl: WAVE,
      sources: [WAVE],
      page: {
        lead: t(
          'Wave, from Toronto, offers free invoicing and bookkeeping and earns on card payments. Bank import, receipt capture and automatic reminders sit in its Pro plan.',
          'Wave z Toronta nabízí fakturaci a evidenci zdarma a vydělává na platbách kartou. Import z banky, čtení účtenek a automatické upomínky jsou v tarifu Pro.',
          'Wave z Toronta ponúka fakturáciu a evidenciu zadarmo a zarába na platbách kartou. Import z banky, čítanie bločkov a automatické upomienky sú v tarife Pro.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('CAD', 25), entry),
          US_REASONS.aiFree,
          US_REASONS.apiCheap,
          US_REASONS.history
        ],
        suitsThem: [
          THEM_REASONS.freeBigger('Wave', t('unlimited invoices', 'neomezeného počtu faktur', 'neobmedzeného počtu faktúr')),
          gstOnly
        ],
        switchSteps: switchSteps('Wave')
      }
    },
    {
      key: 'xero',
      name: 'Xero',
      pricingUrl: XERO,
      sources: [XERO],
      page: {
        lead: t(
          'Xero is online accounting software. Its cheapest Canadian plan caps you at 20 invoices and 5 bills a month.',
          'Xero je online účetní software. Nejlevnější kanadský tarif má strop 20 faktur a 5 přijatých faktur měsíčně.',
          'Xero je online účtovný softvér. Najlacnejší kanadský tarif má strop 20 faktúr a 5 prijatých faktúr mesačne.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('CAD', 25), entry),
          US_REASONS.unlimited,
          t(
            'Foreign currencies on every plan. Xero has multi-currency on Premium only.',
            'Cizí měny v každém tarifu. Xero má více měn jen v Premium.',
            'Cudzie meny v každom tarife. Xero má viac mien len v Premium.'
          ),
          US_REASONS.aiFree
        ],
        suitsThem: [THEM_REASONS.bankFeed('Xero'), THEM_REASONS.accounting('Xero')],
        switchSteps: switchSteps('Xero')
      }
    },
    {
      key: 'zoho-invoice',
      name: 'Zoho Invoice',
      pricingUrl: ZOHO,
      sources: [ZOHO],
      page: {
        lead: t(
          'Zoho Invoice is free for Canadian businesses, with 500 invoices a year, 2 users and sales tax on invoices.',
          'Zoho Invoice je pro kanadské firmy zdarma, s 500 fakturami ročně, 2 uživateli a daní z prodeje na fakturách.',
          'Zoho Invoice je pre kanadské firmy zadarmo, s 500 faktúrami ročne, 2 používateľmi a daňou z predaja na faktúrach.'
        ),
        suitsUs: [
          t(
            'Billanta prepares your GST34 return figures from the invoices you issue.',
            'Billanta z vystavených faktur připraví čísla pro přiznání GST34.',
            'Billanta z vystavených faktúr pripraví čísla pre priznanie GST34.'
          ),
          US_REASONS.aiFree,
          US_REASONS.voice,
          US_REASONS.history
        ],
        suitsThem: [
          THEM_REASONS.freeBigger('Zoho Invoice', t('500 invoices a year and 2 users', '500 faktur ročně a 2 uživatelů', '500 faktúr ročne a 2 používateľov')),
          t(
            'Zoho Invoice lets you apply sales tax on invoices. Billanta only offers 5 % GST.',
            'Zoho Invoice umí na fakturu dát daň z prodeje. Billanta nabízí jen 5 % GST.',
            'Zoho Invoice vie na faktúru dať daň z predaja. Billanta ponúka len 5 % GST.'
          ),
          THEM_REASONS.mobile('Zoho Invoice')
        ],
        switchSteps: switchSteps('Zoho Invoice')
      }
    }
  ],
  rows: [
    row(
      'free',
      LABELS.free,
      {
        billanta: BILLANTA.free,
        quickbooks: t('No, 30-day trial', 'Ne, 30 dní na zkoušku', 'Nie, 30 dní na skúšku'),
        freshbooks: t('No, 30-day trial', 'Ne, 30 dní na zkoušku', 'Nie, 30 dní na skúšku'),
        wave: t('Yes, unlimited invoices', 'Ano, neomezeně faktur', 'Áno, neobmedzene faktúr'),
        xero: t('No, first month free', 'Ne, první měsíc zdarma', 'Nie, prvý mesiac zadarmo'),
        'zoho-invoice': t('Yes, 500 invoices/yr, 2 users', 'Ano, 500 faktur/rok, 2 uživatelé', 'Áno, 500 faktúr/rok, 2 používatelia')
      },
      ['wave', 'zoho-invoice']
    ),
    row(
      'entry',
      LABELS.entry,
      {
        billanta: entry,
        quickbooks: join(', ', perMonth('CAD', 20), t('1 user, no accountant', '1 uživatel, bez účetního', '1 používateľ, bez účtovníka')),
        freshbooks: join(', ', perMonth('CAD', 26), t('5 clients', '5 klientů', '5 klientov')),
        wave: join(' ', t('Pro', 'Pro', 'Pro'), perMonth('CAD', 25), t('or', 'nebo', 'alebo'), perYear('CAD', 250)),
        xero: join(', ', perMonth('CAD', 25), t('20 invoices', '20 faktur', '20 faktúr')),
        'zoho-invoice': t('Free', 'Zdarma', 'Zadarmo')
      },
      ['billanta', 'zoho-invoice']
    ),
    row(
      'bank',
      LABELS.bank,
      {
        billanta: BILLANTA.bank,
        quickbooks: t('Unlimited bank connections from EasyStart', 'Neomezeně bank od EasyStart', 'Neobmedzene bánk od EasyStart'),
        freshbooks: t('Reconciliation from Plus', 'Párování od Plus', 'Párovanie od Plus'),
        wave: t('Bank import on Pro', 'Import z banky v Pro', 'Import z banky v Pro'),
        xero: t(
          'Reconcile on all plans, auto-reconcile from Standard',
          'Párování ve všech tarifech, automatické od Standard',
          'Párovanie vo všetkých tarifoch, automatické od Standard'
        ),
        'zoho-invoice': NS
      },
      ['quickbooks', 'xero']
    ),
    row(
      'recurring',
      LABELS.recurring,
      { billanta: BILLANTA.recurring, quickbooks: NS, freshbooks: allPlans, wave: NS, xero: NS, 'zoho-invoice': freeToo },
      ['billanta', 'freshbooks', 'zoho-invoice']
    ),
    row(
      'reminders',
      LABELS.reminders,
      {
        billanta: BILLANTA.reminders,
        quickbooks: NS,
        freshbooks: allPlans,
        wave: t('Pro plan', 'Tarif Pro', 'Tarif Pro'),
        xero: NS,
        'zoho-invoice': freeToo
      },
      ['freshbooks', 'zoho-invoice']
    ),
    row(
      'gstHst',
      t('GST/HST and provincial tax', 'GST/HST a provinční daň', 'GST/HST a provinčná daň'),
      {
        billanta: t(
          '5 % GST only, no HST/PST/QST; GST34 figures prepared',
          'Jen 5 % GST, bez HST/PST/QST; připraví čísla pro GST34',
          'Len 5 % GST, bez HST/PST/QST; pripraví čísla pre GST34'
        ),
        quickbooks: t('Sales tax calculations, all plans', 'Výpočet daně z prodeje, všechny tarify', 'Výpočet dane z predaja, všetky tarify'),
        freshbooks: NS,
        wave: NS,
        xero: NS,
        'zoho-invoice': t('Sales tax on invoices, free', 'Daň z prodeje na fakturách, zdarma', 'Daň z predaja na faktúrach, zadarmo')
      },
      ['quickbooks', 'zoho-invoice']
    ),
    row(
      'currencies',
      LABELS.currencies,
      {
        billanta: billantaCurrencies('Bank of Canada'),
        quickbooks: t('From Plus', 'Od Plus', 'Od Plus'),
        freshbooks: NS,
        wave: NS,
        xero: t('Premium only', 'Jen Premium', 'Len Premium'),
        'zoho-invoice': NS
      },
      ['billanta']
    ),
    row(
      'payroll',
      LABELS.payroll,
      {
        billanta: BILLANTA.payroll,
        quickbooks: t('Add-on, not on Lite', 'Doplněk, ne v Lite', 'Doplnok, nie v Lite'),
        freshbooks: t('Add-on (PaymentEvolution)', 'Doplněk (PaymentEvolution)', 'Doplnok (PaymentEvolution)'),
        wave: NS,
        xero: NS,
        'zoho-invoice': NS
      },
      ['quickbooks', 'freshbooks']
    ),
    row(
      'ai',
      LABELS.ai,
      {
        billanta: BILLANTA.ai,
        quickbooks: t('Receipt capture, all plans', 'Čtení účtenek, všechny tarify', 'Čítanie bločkov, všetky tarify'),
        freshbooks: NS,
        wave: t('Receipt capture on Pro', 'Čtení účtenek v Pro', 'Čítanie bločkov v Pro'),
        xero: NS,
        'zoho-invoice': NS
      },
      ['billanta', 'quickbooks']
    ),
    row(
      'voice',
      LABELS.voice,
      { billanta: BILLANTA.voice, quickbooks: NS, freshbooks: NS, wave: NS, xero: NS, 'zoho-invoice': NS },
      ['billanta']
    ),
    row(
      'api',
      LABELS.api,
      { billanta: BILLANTA.api, quickbooks: NS, freshbooks: NS, wave: NS, xero: NS, 'zoho-invoice': NS },
      ['billanta']
    ),
    row(
      'import',
      LABELS.import,
      { billanta: BILLANTA.import, quickbooks: NS, freshbooks: NS, wave: NS, xero: NS, 'zoho-invoice': NS },
      ['billanta']
    ),
    row(
      'mobile',
      LABELS.mobile,
      {
        billanta: BILLANTA.mobile,
        quickbooks: t('Free mobile apps', 'Mobilní aplikace zdarma', 'Mobilné aplikácie zadarmo'),
        freshbooks: t('iOS, Android', 'iOS, Android', 'iOS, Android'),
        wave: NS,
        xero: NS,
        'zoho-invoice': t('iOS, Android, free', 'iOS, Android, zdarma', 'iOS, Android, zadarmo')
      },
      ['quickbooks', 'freshbooks', 'zoho-invoice']
    ),
    row(
      'history',
      LABELS.history,
      { billanta: BILLANTA.history, quickbooks: NS, freshbooks: NS, wave: NS, xero: NS, 'zoho-invoice': NS },
      ['billanta']
    )
  ],
  notes: [
    ...COMMON_NOTES,
    t(
      'Xero lists Canadian prices without taxes. The other vendors do not say.',
      'Xero uvádí kanadské ceny bez daní. Ostatní to neuvádějí.',
      'Xero uvádza kanadské ceny bez daní. Ostatní to neuvádzajú.'
    ),
    t(
      'Billanta’s paid plans are not available to businesses registered in Québec.',
      'Placené tarify Billanty nejsou dostupné pro firmy registrované v Québecu.',
      'Platené tarify Billanty nie sú dostupné pre firmy registrované v Québecu.'
    )
  ]
};
