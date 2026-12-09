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

const QUICKBOOKS = 'https://quickbooks.intuit.com/pricing/';
const FRESHBOOKS = 'https://www.freshbooks.com/pricing';
const WAVE = 'https://www.waveapps.com/pricing';
const ZOHO = 'https://www.zoho.com/us/invoice/pricing/';
const INVOICENINJA = 'https://invoiceninja.com/pricing-plans/';

const entry = billantaEntry('USD');
const allPlans = t('All plans', 'Všechny tarify', 'Všetky tarify');
const freeToo = t('Yes, even free', 'Ano, i zdarma', 'Áno, aj zadarmo');
const fromSimpleStart = t('From Simple Start', 'Od Simple Start', 'Od Simple Start');
const onPro = t('Pro plan', 'Tarif Pro', 'Tarif Pro');

/** Billanta's biggest gap in the US: no sales tax on invoice lines. */
const noSalesTax: MarketText = t(
  'Billanta cannot add sales tax to a US invoice yet (0 % only) and gives no nexus advice. If you charge sales tax, this app does it and Billanta does not.',
  'Billanta zatím neumí na americkou fakturu přidat sales tax (jen 0 %) a neradí s nexem. Pokud sales tax účtujete, tahle aplikace to umí a Billanta ne.',
  'Billanta zatiaľ nevie na americkú faktúru pridať sales tax (len 0 %) a neradí s nexom. Ak sales tax účtujete, táto aplikácia to vie a Billanta nie.'
);

export const market: CompetitorMarket = {
  country: 'US',
  comparedAt: '2026-12',
  currency: 'USD',
  brands: [
    {
      key: 'quickbooks',
      name: 'QuickBooks',
      pricingUrl: QUICKBOOKS,
      sources: [QUICKBOOKS],
      page: {
        lead: t(
          'QuickBooks Online from Intuit is the default accounting choice for many US small businesses. The free plan allows 2 invoices a month.',
          'QuickBooks Online od Intuitu je pro mnoho malých amerických firem výchozí volba účetnictví. Tarif zdarma dovolí 2 faktury měsíčně.',
          'QuickBooks Online od Intuitu je pre mnoho malých amerických firiem predvolená voľba účtovníctva. Tarif zadarmo dovolí 2 faktúry mesačne.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('USD', 38), entry),
          t(
            'The free plan has 10 documents a month and 2 recurring invoices. QuickBooks Free allows 2 invoices a month.',
            'Tarif zdarma má 10 dokladů měsíčně a 2 opakované faktury. QuickBooks Free dovolí 2 faktury měsíčně.',
            'Tarif zadarmo má 10 dokladov mesačne a 2 opakované faktúry. QuickBooks Free dovolí 2 faktúry mesačne.'
          ),
          US_REASONS.aiFree,
          US_REASONS.voice
        ],
        suitsThem: [
          t(
            'QuickBooks works out sales tax for you and tracks what you owe from Simple Start.',
            'QuickBooks od Simple Start sám spočítá sales tax a hlídá, kolik dlužíte.',
            'QuickBooks od Simple Start sám vypočíta sales tax a stráži, koľko dlhujete.'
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
          'FreshBooks is invoicing and accounting software for freelancers and service firms. Plans are limited by how many clients you bill.',
          'FreshBooks je fakturační a účetní software pro freelancery a firmy se službami. Tarify omezuje počet klientů, kterým fakturujete.',
          'FreshBooks je fakturačný a účtovný softvér pre freelancerov a firmy so službami. Tarify obmedzuje počet klientov, ktorým fakturujete.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('USD', 23), entry),
          t(
            'No limit on clients. FreshBooks Lite allows 5 billable clients, Plus 50.',
            'Bez limitu klientů. FreshBooks Lite povolí 5 fakturovaných klientů, Plus 50.',
            'Bez limitu klientov. FreshBooks Lite povolí 5 fakturovaných klientov, Plus 50.'
          ),
          US_REASONS.apiCheap,
          US_REASONS.aiFree
        ],
        suitsThem: [noSalesTax, THEM_REASONS.payroll('FreshBooks'), THEM_REASONS.mobile('FreshBooks')],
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
          'Wave offers free invoicing and bookkeeping and earns on card payments. Bank import, receipt capture and automatic reminders sit in its Pro plan.',
          'Wave nabízí fakturaci a evidenci zdarma a vydělává na platbách kartou. Import z banky, čtení účtenek a automatické upomínky jsou v tarifu Pro.',
          'Wave ponúka fakturáciu a evidenciu zadarmo a zarába na platbách kartou. Import z banky, čítanie bločkov a automatické upomienky sú v tarife Pro.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('USD', 19), entry),
          US_REASONS.aiFree,
          US_REASONS.apiCheap,
          US_REASONS.history
        ],
        suitsThem: [
          THEM_REASONS.freeBigger('Wave', t('unlimited invoices', 'neomezeného počtu faktur', 'neobmedzeného počtu faktúr')),
          THEM_REASONS.payroll('Wave')
        ],
        switchSteps: switchSteps('Wave')
      }
    },
    {
      key: 'zoho-invoice',
      name: 'Zoho Invoice',
      pricingUrl: ZOHO,
      sources: [ZOHO],
      page: {
        lead: t(
          'Zoho Invoice is a free invoicing app from Zoho, with 500 invoices a year and Zoho branding on your documents.',
          'Zoho Invoice je bezplatná fakturační aplikace od Zoho s 500 fakturami ročně a značkou Zoho na dokladech.',
          'Zoho Invoice je bezplatná fakturačná aplikácia od Zoho s 500 faktúrami ročne a značkou Zoho na dokladoch.'
        ),
        suitsUs: [
          t(
            'Paid plans remove the Billanta footer. Zoho Invoice puts "Powered by Zoho Invoice" on your documents.',
            'Placené tarify odstraní patičku Billanty. Zoho Invoice dává na doklady „Powered by Zoho Invoice“.',
            'Platené tarify odstránia pätičku Billanty. Zoho Invoice dáva na doklady „Powered by Zoho Invoice“.'
          ),
          US_REASONS.aiFree,
          US_REASONS.voice,
          US_REASONS.history
        ],
        suitsThem: [
          THEM_REASONS.freeBigger('Zoho Invoice', t('500 invoices a year and 2 users', '500 faktur ročně a 2 uživatelů', '500 faktúr ročne a 2 používateľov')),
          THEM_REASONS.mobile('Zoho Invoice')
        ],
        switchSteps: switchSteps('Zoho Invoice')
      }
    },
    {
      key: 'invoice-ninja',
      name: 'Invoice Ninja',
      pricingUrl: INVOICENINJA,
      sources: [INVOICENINJA],
      page: {
        lead: t(
          'Invoice Ninja is open-source invoicing you can use hosted or run yourself. The free plan covers up to 5 clients.',
          'Invoice Ninja je open-source fakturace, kterou můžete používat v cloudu nebo provozovat sami. Tarif zdarma pokryje až 5 klientů.',
          'Invoice Ninja je open-source fakturácia, ktorú môžete používať v cloude alebo prevádzkovať sami. Tarif zadarmo pokryje až 5 klientov.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('USD', 14), entry),
          t(
            'No client limit on the free plan. Invoice Ninja Free stops at 5 clients.',
            'Tarif zdarma nemá limit klientů. Invoice Ninja Free končí na 5 klientech.',
            'Tarif zadarmo nemá limit klientov. Invoice Ninja Free končí na 5 klientoch.'
          ),
          US_REASONS.aiFree,
          US_REASONS.voice
        ],
        suitsThem: [
          noSalesTax,
          t(
            'Invoice Ninja is open source, so you can host it on your own server.',
            'Invoice Ninja je open source, takže ho můžete provozovat na vlastním serveru.',
            'Invoice Ninja je open source, takže ho môžete prevádzkovať na vlastnom serveri.'
          ),
          THEM_REASONS.mobile('Invoice Ninja')
        ],
        switchSteps: switchSteps('Invoice Ninja')
      }
    }
  ],
  rows: [
    row(
      'free',
      LABELS.free,
      {
        billanta: BILLANTA.free,
        quickbooks: t('2 invoices/mo, 1 user', '2 faktury/měs., 1 uživatel', '2 faktúry/mes., 1 používateľ'),
        freshbooks: t('No, 30-day trial', 'Ne, 30 dní na zkoušku', 'Nie, 30 dní na skúšku'),
        wave: t('Yes, unlimited invoices', 'Ano, neomezeně faktur', 'Áno, neobmedzene faktúr'),
        'zoho-invoice': t('Yes, 500 invoices/yr, 2 users', 'Ano, 500 faktur/rok, 2 uživatelé', 'Áno, 500 faktúr/rok, 2 používatelia'),
        'invoice-ninja': t('Up to 5 clients', 'Až 5 klientů', 'Až 5 klientov')
      },
      ['wave', 'zoho-invoice']
    ),
    row(
      'entry',
      LABELS.entry,
      {
        billanta: entry,
        quickbooks: perMonth('USD', 38),
        freshbooks: join(', ', perMonth('USD', 23), t('5 clients', '5 klientů', '5 klientov')),
        wave: join(' ', t('Pro', 'Pro', 'Pro'), perMonth('USD', 19), t('or', 'nebo', 'alebo'), perYear('USD', 190)),
        'zoho-invoice': t('Free', 'Zdarma', 'Zadarmo'),
        'invoice-ninja': join(' ', t('Pro', 'Pro', 'Pro'), perMonth('USD', 14), t('or', 'nebo', 'alebo'), perYear('USD', 140))
      },
      ['billanta', 'zoho-invoice']
    ),
    row(
      'bank',
      LABELS.bank,
      {
        billanta: BILLANTA.bank,
        quickbooks: t('Bank feeds; Free plan 1 bank', 'Napojení banky; ve Free 1 banka', 'Prepojenie s bankou; vo Free 1 banka'),
        freshbooks: t('Reconciliation from Plus', 'Párování od Plus', 'Párovanie od Plus'),
        wave: t('Bank import on Pro', 'Import z banky v Pro', 'Import z banky v Pro'),
        'zoho-invoice': NS,
        'invoice-ninja': t('Bank sync on Enterprise', 'Napojení banky v Enterprise', 'Prepojenie s bankou v Enterprise')
      },
      ['quickbooks']
    ),
    row(
      'recurring',
      LABELS.recurring,
      {
        billanta: BILLANTA.recurring,
        quickbooks: fromSimpleStart,
        freshbooks: allPlans,
        wave: NS,
        'zoho-invoice': freeToo,
        'invoice-ninja': freeToo
      },
      ['billanta', 'freshbooks', 'zoho-invoice', 'invoice-ninja']
    ),
    row(
      'reminders',
      LABELS.reminders,
      {
        billanta: BILLANTA.reminders,
        quickbooks: fromSimpleStart,
        freshbooks: allPlans,
        wave: onPro,
        'zoho-invoice': freeToo,
        'invoice-ninja': onPro
      },
      ['freshbooks', 'zoho-invoice']
    ),
    row(
      'salesTax',
      t('Sales tax', 'Sales tax (daň z obratu)', 'Sales tax (daň z obratu)'),
      {
        billanta: t(
          'Not on invoices yet (0 % only); sales by rate summary',
          'Na fakturách zatím ne (jen 0 %); přehled prodejů podle sazeb',
          'Na faktúrach zatiaľ nie (len 0 %); prehľad predajov podľa sadzieb'
        ),
        quickbooks: t('Automatic, from Simple Start', 'Automaticky, od Simple Start', 'Automaticky, od Simple Start'),
        freshbooks: t('Sales tax summary report', 'Přehled sales tax', 'Prehľad sales tax'),
        wave: NS,
        'zoho-invoice': NS,
        'invoice-ninja': t('Automatic state sales tax on Pro', 'Automatická státní sales tax v Pro', 'Automatická štátna sales tax v Pro')
      },
      ['quickbooks', 'invoice-ninja']
    ),
    row(
      'currencies',
      LABELS.currencies,
      {
        billanta: billantaCurrencies('US Treasury'),
        quickbooks: t('From Essentials', 'Od Essentials', 'Od Essentials'),
        freshbooks: NS,
        wave: NS,
        'zoho-invoice': NS,
        'invoice-ninja': t('Currency conversion, even free', 'Převod měn, i zdarma', 'Prevod mien, aj zadarmo')
      },
      ['billanta', 'invoice-ninja']
    ),
    row(
      'payroll',
      LABELS.payroll,
      {
        billanta: BILLANTA.payroll,
        quickbooks: NS,
        freshbooks: t('Add-on, US$40/mo + US$6 per person', 'Doplněk, 40 US$/měs. + 6 US$ za osobu', 'Doplnok, 40 US$/mes. + 6 US$ za osobu'),
        wave: t('Add-on', 'Doplněk', 'Doplnok'),
        'zoho-invoice': NS,
        'invoice-ninja': NS
      },
      ['freshbooks', 'wave']
    ),
    row(
      'ai',
      LABELS.ai,
      {
        billanta: BILLANTA.ai,
        quickbooks: NS,
        freshbooks: NS,
        wave: t('Receipt capture on Pro', 'Čtení účtenek v Pro', 'Čítanie bločkov v Pro'),
        'zoho-invoice': NS,
        'invoice-ninja': NS
      },
      ['billanta']
    ),
    row(
      'voice',
      LABELS.voice,
      { billanta: BILLANTA.voice, quickbooks: NS, freshbooks: NS, wave: NS, 'zoho-invoice': NS, 'invoice-ninja': NS },
      ['billanta']
    ),
    row(
      'api',
      LABELS.api,
      {
        billanta: BILLANTA.api,
        quickbooks: NS,
        freshbooks: NS,
        wave: NS,
        'zoho-invoice': NS,
        'invoice-ninja': t('REST API on Pro', 'REST API v Pro', 'REST API v Pro')
      },
      ['billanta', 'invoice-ninja']
    ),
    row(
      'import',
      LABELS.import,
      { billanta: BILLANTA.import, quickbooks: NS, freshbooks: NS, wave: NS, 'zoho-invoice': NS, 'invoice-ninja': NS },
      ['billanta']
    ),
    row(
      'mobile',
      LABELS.mobile,
      {
        billanta: BILLANTA.mobile,
        quickbooks: t('Mobile app from Simple Start', 'Mobilní aplikace od Simple Start', 'Mobilná aplikácia od Simple Start'),
        freshbooks: t('iOS, Android', 'iOS, Android', 'iOS, Android'),
        wave: t('Mobile invoicing, even free', 'Fakturace z mobilu, i zdarma', 'Fakturácia z mobilu, aj zadarmo'),
        'zoho-invoice': t('iOS, Android', 'iOS, Android', 'iOS, Android'),
        'invoice-ninja': t('iOS, Android, desktop apps', 'iOS, Android, desktopové aplikace', 'iOS, Android, desktopové aplikácie')
      },
      ['quickbooks', 'freshbooks', 'wave', 'zoho-invoice', 'invoice-ninja']
    ),
    row(
      'history',
      LABELS.history,
      { billanta: BILLANTA.history, quickbooks: NS, freshbooks: NS, wave: NS, 'zoho-invoice': NS, 'invoice-ninja': NS },
      ['billanta']
    )
  ],
  notes: [
    ...COMMON_NOTES,
    t(
      'Billanta cannot add sales tax to US invoices yet. If you collect sales tax, it is not the right fit for now.',
      'Billanta zatím neumí přidat sales tax na americké faktury. Pokud sales tax vybíráte, zatím pro vás není vhodná.',
      'Billanta zatiaľ nevie pridať sales tax na americké faktúry. Ak sales tax vyberáte, zatiaľ pre vás nie je vhodná.'
    )
  ]
};
