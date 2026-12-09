import {
  BILLANTA,
  COMMON_NOTES,
  LABELS,
  NO,
  NS,
  THEM_REASONS,
  US_REASONS,
  billantaCurrencies,
  billantaEntry,
  join,
  perMonth,
  row,
  switchSteps,
  t
} from './anglo-shared';
import type { CompetitorMarket } from './types';

const SAGE = 'https://www.sage.com/en-ie/sage-business-cloud/accounting/pricing/';
const QUICKBOOKS = 'https://quickbooks.intuit.com/ie/pricing/';
const XERO = 'https://www.xero.com/ie/pricing-plans/';
const BIGREDCLOUD = 'https://www.bigredcloud.com/pricing/';

const entry = billantaEntry('EUR');

export const market: CompetitorMarket = {
  country: 'IE',
  comparedAt: '2026-12',
  currency: 'EUR',
  brands: [
    {
      key: 'sage',
      name: 'Sage Accounting',
      pricingUrl: SAGE,
      sources: [SAGE],
      page: {
        lead: t(
          'Sage Accounting is cloud bookkeeping from Sage, a long-standing name with Irish accountants. The entry plan is for a single user.',
          'Sage Accounting je cloudové účetnictví od Sage, značky, kterou irští účetní znají léta. Základní tarif je pro jednoho uživatele.',
          'Sage Accounting je cloudové účtovníctvo od Sage, značky, ktorú írski účtovníci poznajú roky. Základný tarif je pre jedného používateľa.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('EUR', 19), entry),
          t(
            'Foreign-currency invoices with the ECB rate filled in on every plan. Sage lists multi-currency from its €37 plan.',
            'Faktury v cizí měně s automatickým kurzem ECB v každém tarifu. Sage uvádí více měn až od tarifu za 37 €.',
            'Faktúry v cudzej mene s automatickým kurzom ECB v každom tarife. Sage uvádza viac mien až od tarifu za 37 €.'
          ),
          t(
            'Euro invoices carry an EPC payment QR code, so a client pays by scanning it in the banking app.',
            'Faktury v eurech mají platební QR kód EPC, klient zaplatí naskenováním v bankovní aplikaci.',
            'Faktúry v eurách majú platobný QR kód EPC, klient zaplatí naskenovaním v bankovej aplikácii.'
          ),
          US_REASONS.aiFree
        ],
        suitsThem: [
          THEM_REASONS.bankFeed('Sage'),
          THEM_REASONS.accounting('Sage'),
          THEM_REASONS.payroll('Sage')
        ],
        switchSteps: switchSteps('Sage')
      }
    },
    {
      key: 'quickbooks',
      name: 'QuickBooks',
      pricingUrl: QUICKBOOKS,
      sources: [QUICKBOOKS],
      page: {
        lead: t(
          'QuickBooks Online from Intuit is full accounting software with bank feeds in every plan. The cheapest Irish plan has one user.',
          'QuickBooks Online od Intuitu je plnohodnotné účetnictví s napojením banky v každém tarifu. Nejlevnější irský tarif má jednoho uživatele.',
          'QuickBooks Online od Intuitu je plnohodnotné účtovníctvo s prepojením s bankou v každom tarife. Najlacnejší írsky tarif má jedného používateľa.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('EUR', 23), entry),
          t(
            'Billanta prepares your VAT3 figures from the invoices you issue.',
            'Billanta z vystavených faktur připraví čísla pro VAT3.',
            'Billanta z vystavených faktúr pripraví čísla pre VAT3.'
          ),
          US_REASONS.aiFree,
          US_REASONS.voice
        ],
        suitsThem: [THEM_REASONS.bankFeed('QuickBooks'), THEM_REASONS.accounting('QuickBooks')],
        switchSteps: switchSteps('QuickBooks')
      }
    },
    {
      key: 'xero',
      name: 'Xero',
      pricingUrl: XERO,
      sources: [XERO],
      page: {
        lead: t(
          'Xero is online accounting software. Its Irish price list is in US dollars, and the cheapest plan caps you at 20 invoices a month.',
          'Xero je online účetní software. Irský ceník má v amerických dolarech a nejlevnější tarif má strop 20 faktur měsíčně.',
          'Xero je online účtovný softvér. Írsky cenník má v amerických dolároch a najlacnejší tarif má strop 20 faktúr mesačne.'
        ),
        suitsUs: [
          t(
            'Billanta bills in euro, from €4.99 a month with yearly billing. Xero lists Irish prices in US dollars, from US$32 a month.',
            'Billanta účtuje v eurech, od 4,99 € měsíčně při roční platbě. Xero uvádí irské ceny v dolarech, od 32 US$ měsíčně.',
            'Billanta účtuje v eurách, od 4,99 € mesačne pri ročnej platbe. Xero uvádza írske ceny v dolároch, od 32 US$ mesačne.'
          ),
          US_REASONS.unlimited,
          US_REASONS.aiFree,
          US_REASONS.history
        ],
        suitsThem: [THEM_REASONS.bankFeed('Xero'), THEM_REASONS.accounting('Xero')],
        switchSteps: switchSteps('Xero')
      }
    },
    {
      key: 'bigredcloud',
      name: 'Big Red Cloud',
      pricingUrl: BIGREDCLOUD,
      sources: [BIGREDCLOUD],
      page: {
        lead: t(
          'Big Red Cloud is Irish accounting software with one plan, unlimited users and bank feeds from Irish banks.',
          'Big Red Cloud je irské účetnictví s jedním tarifem, neomezeným počtem uživatelů a napojením na irské banky.',
          'Big Red Cloud je írske účtovníctvo s jedným tarifom, neobmedzeným počtom používateľov a prepojením s írskymi bankami.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('EUR', 60), entry),
          t(
            'A free plan for getting started. Big Red Cloud has one paid plan and a 30-day trial.',
            'Tarif zdarma pro začátek. Big Red Cloud má jeden placený tarif a 30 dní na zkoušku.',
            'Tarif zadarmo na začiatok. Big Red Cloud má jeden platený tarif a 30 dní na skúšku.'
          ),
          US_REASONS.aiFree,
          US_REASONS.apiCheap
        ],
        suitsThem: [
          t(
            'Big Red Cloud connects to Revolut, Bank of Ireland, AIB and PTSB. In Billanta you upload a statement file.',
            'Big Red Cloud se napojí na Revolut, Bank of Ireland, AIB a PTSB. V Billantě nahráváte soubor s výpisem.',
            'Big Red Cloud sa prepojí s Revolut, Bank of Ireland, AIB a PTSB. V Billante nahrávate súbor s výpisom.'
          ),
          THEM_REASONS.accounting('Big Red Cloud')
        ],
        switchSteps: switchSteps('Big Red Cloud')
      }
    }
  ],
  rows: [
    row(
      'free',
      LABELS.free,
      { billanta: BILLANTA.free, sage: NO, quickbooks: NO, xero: NO, bigredcloud: NO },
      ['billanta']
    ),
    row(
      'entry',
      LABELS.entry,
      {
        billanta: entry,
        sage: join(', ', perMonth('EUR', 19), t('1 user', '1 uživatel', '1 používateľ')),
        quickbooks: join(', ', perMonth('EUR', 23), t('1 user', '1 uživatel', '1 používateľ')),
        xero: join(', ', perMonth('USD', 32), t('20 invoices', '20 faktur', '20 faktúr')),
        bigredcloud: join(', ', perMonth('EUR', 60), t('unlimited users', 'neomezeně uživatelů', 'neobmedzene používateľov'))
      },
      ['billanta']
    ),
    row(
      'bank',
      LABELS.bank,
      {
        billanta: BILLANTA.bank,
        sage: t('Automatic bank reconciliation, all plans', 'Automatické párování z banky, všechny tarify', 'Automatické párovanie z banky, všetky tarify'),
        quickbooks: t('Bank feeds, all plans', 'Napojení banky, všechny tarify', 'Prepojenie s bankou, všetky tarify'),
        xero: t(
          'Reconcile on all plans, auto-reconcile from Standard',
          'Párování ve všech tarifech, automatické od Standard',
          'Párovanie vo všetkých tarifoch, automatické od Standard'
        ),
        bigredcloud: t('Bank feeds: Revolut, BOI, AIB, PTSB', 'Napojení: Revolut, BOI, AIB, PTSB', 'Prepojenie: Revolut, BOI, AIB, PTSB')
      },
      ['sage', 'quickbooks', 'xero', 'bigredcloud']
    ),
    row(
      'recurring',
      LABELS.recurring,
      { billanta: BILLANTA.recurring, sage: NS, quickbooks: NS, xero: NS, bigredcloud: NS },
      ['billanta']
    ),
    row(
      'reminders',
      LABELS.reminders,
      { billanta: BILLANTA.reminders, sage: NS, quickbooks: NS, xero: NS, bigredcloud: NS },
      ['billanta']
    ),
    row(
      'vatReturn',
      t('VAT return (VAT3)', 'Přiznání k DPH (VAT3)', 'Priznanie k DPH (VAT3)'),
      {
        billanta: t('Prepares VAT3 figures, you file on ROS', 'Připraví čísla pro VAT3, podáte přes ROS', 'Pripraví čísla pre VAT3, podáte cez ROS'),
        sage: t('Calculates and creates VAT returns, all plans', 'Spočítá a sestaví přiznání k DPH, všechny tarify', 'Vypočíta a zostaví priznanie k DPH, všetky tarify'),
        quickbooks: NS,
        xero: NS,
        bigredcloud: t('VAT returns', 'Přiznání k DPH', 'Priznanie k DPH')
      },
      ['sage', 'bigredcloud']
    ),
    row(
      'currencies',
      LABELS.currencies,
      {
        billanta: billantaCurrencies('ECB'),
        sage: join(' ', t('From Accounting', 'Od tarifu Accounting', 'Od tarifu Accounting'), t('(€37/mo)', '(37 €/měs.)', '(37 €/mes.)')),
        quickbooks: t('From Plus', 'Od Plus', 'Od Plus'),
        xero: t('Premium only', 'Jen Premium', 'Len Premium'),
        bigredcloud: NS
      },
      ['billanta']
    ),
    row(
      'qr',
      t('Payment QR code', 'Platební QR kód', 'Platobný QR kód'),
      {
        billanta: t('EPC QR on euro invoices', 'EPC QR na fakturách v eurech', 'EPC QR na faktúrach v eurách'),
        sage: NS,
        quickbooks: NS,
        xero: NS,
        bigredcloud: NS
      },
      ['billanta']
    ),
    row(
      'payroll',
      LABELS.payroll,
      {
        billanta: BILLANTA.payroll,
        sage: join(' ', t('Add-on from', 'Doplněk od', 'Doplnok od'), perMonth('EUR', 14)),
        quickbooks: NS,
        xero: NS,
        bigredcloud: NS
      },
      ['sage']
    ),
    row(
      'ai',
      LABELS.ai,
      {
        billanta: BILLANTA.ai,
        sage: t('Receipt capture from Accounting', 'Čtení účtenek od tarifu Accounting', 'Čítanie bločkov od tarifu Accounting'),
        quickbooks: NS,
        xero: NS,
        bigredcloud: NS
      },
      ['billanta']
    ),
    row('voice', LABELS.voice, { billanta: BILLANTA.voice, sage: NS, quickbooks: NS, xero: NS, bigredcloud: NS }, ['billanta']),
    row('api', LABELS.api, { billanta: BILLANTA.api, sage: NS, quickbooks: NS, xero: NS, bigredcloud: NS }, ['billanta']),
    row('import', LABELS.import, { billanta: BILLANTA.import, sage: NS, quickbooks: NS, xero: NS, bigredcloud: NS }, ['billanta']),
    row('einvoice', LABELS.einvoice, { billanta: BILLANTA.einvoice, sage: NS, quickbooks: NS, xero: NS, bigredcloud: NS }, ['billanta']),
    row(
      'mobile',
      LABELS.mobile,
      {
        billanta: BILLANTA.mobile,
        sage: NS,
        quickbooks: NS,
        xero: NS,
        bigredcloud: t('App for invoicing', 'Aplikace na fakturaci', 'Aplikácia na fakturáciu')
      },
      ['bigredcloud']
    ),
    row('history', LABELS.history, { billanta: BILLANTA.history, sage: NS, quickbooks: NS, xero: NS, bigredcloud: NS }, ['billanta'])
  ],
  notes: [
    ...COMMON_NOTES,
    t(
      'Sage lists prices without VAT. QuickBooks, Xero and Big Red Cloud do not say. Xero lists its Irish prices in US dollars.',
      'Sage uvádí ceny bez DPH. QuickBooks, Xero a Big Red Cloud to neuvádějí. Xero má irské ceny v amerických dolarech.',
      'Sage uvádza ceny bez DPH. QuickBooks, Xero a Big Red Cloud to neuvádzajú. Xero má írske ceny v amerických dolároch.'
    )
  ]
};
