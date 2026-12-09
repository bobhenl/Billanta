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

const XERO = 'https://www.xero.com/uk/pricing-plans/';
const QUICKBOOKS = 'https://quickbooks.intuit.com/uk/pricing/';
const FREEAGENT = 'https://www.freeagent.com/pricing/';
const FRESHBOOKS = 'https://www.freshbooks.com/en-gb/pricing';
const ZOHO = 'https://www.zoho.com/uk/invoice/pricing/';

const entry = billantaEntry('GBP');
const allPlans = t('All plans', 'Všechny tarify', 'Všetky tarify');
const trial30 = t('No, 30-day trial', 'Ne, 30 dní na zkoušku', 'Nie, 30 dní na skúšku');

export const market: CompetitorMarket = {
  country: 'GB',
  comparedAt: '2026-12',
  currency: 'GBP',
  brands: [
    {
      key: 'xero',
      name: 'Xero',
      pricingUrl: XERO,
      sources: [XERO],
      page: {
        lead: t(
          'Xero is online accounting software used by many UK small firms and their accountants. Its cheapest plan caps you at 20 invoices a month.',
          'Xero je online účetní software, který v Británii používá řada malých firem a jejich účetních. Nejlevnější tarif má strop 20 faktur měsíčně.',
          'Xero je online účtovný softvér, ktorý v Británii používa množstvo malých firiem a ich účtovníkov. Najlacnejší tarif má strop 20 faktúr mesačne.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('GBP', 18), entry),
          US_REASONS.unlimited,
          US_REASONS.aiFree,
          US_REASONS.voice
        ],
        suitsThem: [
          THEM_REASONS.bankFeed('Xero'),
          t(
            'Xero submits your VAT return to HMRC under Making Tax Digital. Billanta prepares the VAT100 figures, but you send them from MTD software.',
            'Xero odešle přiznání k DPH na HMRC v rámci Making Tax Digital. Billanta připraví čísla pro VAT100, odeslat je ale musíte z MTD softwaru.',
            'Xero odošle priznanie k DPH na HMRC v rámci Making Tax Digital. Billanta pripraví čísla pre VAT100, odoslať ich však musíte z MTD softvéru.'
          ),
          THEM_REASONS.accounting('Xero')
        ],
        switchSteps: switchSteps('Xero')
      }
    },
    {
      key: 'quickbooks',
      name: 'QuickBooks',
      pricingUrl: QUICKBOOKS,
      sources: [QUICKBOOKS],
      page: {
        lead: t(
          'QuickBooks Online from Intuit is full accounting software. In the UK it has separate plans for VAT-registered and non-VAT businesses.',
          'QuickBooks Online od Intuitu je plnohodnotné účetnictví. V Británii má zvlášť tarify pro plátce a neplátce DPH.',
          'QuickBooks Online od Intuitu je plnohodnotné účtovníctvo. V Británii má osobitné tarify pre platiteľov a neplatiteľov DPH.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('GBP', 18), entry),
          t(
            'Recurring invoices come even with the free plan (2 schedules). QuickBooks lists them from Essentials.',
            'Opakované faktury jsou i v tarifu zdarma (2 rozpisy). QuickBooks je uvádí od tarifu Essentials.',
            'Opakované faktúry sú aj v tarife zadarmo (2 rozpisy). QuickBooks ich uvádza od tarifu Essentials.'
          ),
          US_REASONS.aiFree,
          US_REASONS.history
        ],
        suitsThem: [
          THEM_REASONS.bankFeed('QuickBooks'),
          t(
            'QuickBooks submits VAT returns under Making Tax Digital and is ready for MTD for Income Tax. Billanta files nothing.',
            'QuickBooks odesílá přiznání k DPH v rámci Making Tax Digital a je připravený na MTD pro daň z příjmů. Billanta nic nepodává.',
            'QuickBooks odosiela priznania k DPH v rámci Making Tax Digital a je pripravený na MTD pre daň z príjmov. Billanta nič nepodáva.'
          ),
          THEM_REASONS.mobile('QuickBooks')
        ],
        switchSteps: switchSteps('QuickBooks')
      }
    },
    {
      key: 'freeagent',
      name: 'FreeAgent',
      pricingUrl: FREEAGENT,
      sources: [FREEAGENT],
      page: {
        lead: t(
          'FreeAgent is UK accounting software for sole traders, partnerships and small limited companies. Customers of NatWest, RBS, Ulster Bank and Mettle get it free.',
          'FreeAgent je britské účetnictví pro živnostníky, partnerství a malé s.r.o. Klienti NatWest, RBS, Ulster Bank a Mettle ho mají zdarma.',
          'FreeAgent je britské účtovníctvo pre živnostníkov, partnerstvá a malé s.r.o. Klienti NatWest, RBS, Ulster Bank a Mettle ho majú zadarmo.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('GBP', 19), entry),
          t(
            'Foreign-currency invoices get the HMRC exchange rate filled in for you.',
            'Na fakturách v cizí měně se kurz HMRC doplní sám.',
            'Na faktúrach v cudzej mene sa kurz HMRC doplní sám.'
          ),
          US_REASONS.aiFree,
          US_REASONS.voice
        ],
        suitsThem: [
          t(
            'FreeAgent includes bank feeds, MTD VAT filing, Self Assessment and payroll in every plan. Billanta has none of these.',
            'FreeAgent má v každém tarifu napojení banky, podání DPH přes MTD, daňové přiznání (Self Assessment) i mzdy. Billanta nic z toho nemá.',
            'FreeAgent má v každom tarife prepojenie s bankou, podanie DPH cez MTD, daňové priznanie (Self Assessment) aj mzdy. Billanta nič z toho nemá.'
          ),
          t(
            'If you bank with NatWest, RBS, Ulster Bank or Mettle, FreeAgent costs you nothing.',
            'Pokud máte účet u NatWest, RBS, Ulster Bank nebo Mettle, FreeAgent vás nestojí nic.',
            'Ak máte účet v NatWest, RBS, Ulster Bank alebo Mettle, FreeAgent vás nestojí nič.'
          ),
          THEM_REASONS.mobile('FreeAgent')
        ],
        switchSteps: switchSteps('FreeAgent')
      }
    },
    {
      key: 'freshbooks',
      name: 'FreshBooks',
      pricingUrl: FRESHBOOKS,
      sources: [FRESHBOOKS],
      page: {
        lead: t(
          'FreshBooks is invoicing and accounting software for freelancers and service firms. Its plans are limited by the number of clients you bill.',
          'FreshBooks je fakturační a účetní software pro freelancery a firmy se službami. Tarify omezuje počet klientů, kterým fakturujete.',
          'FreshBooks je fakturačný a účtovný softvér pre freelancerov a firmy so službami. Tarify obmedzuje počet klientov, ktorým fakturujete.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('GBP', 16), entry),
          t(
            'No limit on clients. FreshBooks Lite allows 5 billable clients, Plus 50.',
            'Bez limitu klientů. FreshBooks Lite povolí 5 fakturovaných klientů, Plus 50.',
            'Bez limitu klientov. FreshBooks Lite povolí 5 fakturovaných klientov, Plus 50.'
          ),
          US_REASONS.apiCheap,
          US_REASONS.aiFree
        ],
        suitsThem: [
          THEM_REASONS.bankFeed('FreshBooks'),
          t(
            'FreshBooks lists MTD VAT in all plans. Billanta only prepares the figures for you to submit elsewhere.',
            'FreshBooks uvádí MTD pro DPH ve všech tarifech. Billanta jen připraví čísla, odeslat je musíte jinde.',
            'FreshBooks uvádza MTD pre DPH vo všetkých tarifoch. Billanta len pripraví čísla, odoslať ich musíte inde.'
          )
        ],
        switchSteps: switchSteps('FreshBooks')
      }
    },
    {
      key: 'zoho-invoice',
      name: 'Zoho Invoice',
      pricingUrl: ZOHO,
      sources: [ZOHO],
      page: {
        lead: t(
          'Zoho Invoice is a free invoicing app from Zoho. VAT returns and accounting sit in a separate paid product, Zoho Books.',
          'Zoho Invoice je bezplatná fakturační aplikace od Zoho. Přiznání k DPH a účetnictví jsou v samostatném placeném produktu Zoho Books.',
          'Zoho Invoice je bezplatná fakturačná aplikácia od Zoho. Priznanie k DPH a účtovníctvo sú v samostatnom platenom produkte Zoho Books.'
        ),
        suitsUs: [
          t(
            'Billanta prepares your VAT100 figures. Zoho Invoice leaves VAT returns to Zoho Books.',
            'Billanta připraví čísla pro VAT100. Zoho Invoice přiznání k DPH nechává na Zoho Books.',
            'Billanta pripraví čísla pre VAT100. Zoho Invoice priznanie k DPH necháva na Zoho Books.'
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
    }
  ],
  rows: [
    row(
      'free',
      LABELS.free,
      {
        billanta: BILLANTA.free,
        xero: NO,
        quickbooks: trial30,
        freeagent: t(
          'Free with NatWest, RBS, Ulster Bank or Mettle',
          'Zdarma s účtem u NatWest, RBS, Ulster Bank nebo Mettle',
          'Zadarmo s účtom v NatWest, RBS, Ulster Bank alebo Mettle'
        ),
        freshbooks: trial30,
        'zoho-invoice': t('Yes, 500 invoices/yr, 2 users', 'Ano, 500 faktur/rok, 2 uživatelé', 'Áno, 500 faktúr/rok, 2 používatelia')
      },
      ['zoho-invoice', 'freeagent']
    ),
    row(
      'entry',
      LABELS.entry,
      {
        billanta: entry,
        xero: join(', ', perMonth('GBP', 18), t('20 invoices', '20 faktur', '20 faktúr')),
        quickbooks: join(
          '; ',
          join(' ', perMonth('GBP', 10), t('without VAT filing', 'bez podání DPH', 'bez podania DPH')),
          join(' ', perMonth('GBP', 18), t('with VAT', 's DPH', 's DPH'))
        ),
        freeagent: join(' ', perMonth('GBP', 19), t('(sole trader)', '(živnostník)', '(živnostník)')),
        freshbooks: join(', ', perMonth('GBP', 16), t('5 clients', '5 klientů', '5 klientov')),
        'zoho-invoice': t('Free', 'Zdarma', 'Zadarmo')
      },
      ['billanta', 'zoho-invoice']
    ),
    row(
      'bank',
      LABELS.bank,
      {
        billanta: BILLANTA.bank,
        xero: t('Bank feeds, all plans', 'Napojení banky, všechny tarify', 'Prepojenie s bankou, všetky tarify'),
        quickbooks: t('Bank feeds, all plans', 'Napojení banky, všechny tarify', 'Prepojenie s bankou, všetky tarify'),
        freeagent: t('Bank feeds, all plans', 'Napojení banky, všechny tarify', 'Prepojenie s bankou, všetky tarify'),
        freshbooks: t(
          'Bank import all plans, reconciliation from Plus',
          'Import z banky všude, párování od Plus',
          'Import z banky všade, párovanie od Plus'
        ),
        'zoho-invoice': NS
      },
      ['xero', 'quickbooks', 'freeagent']
    ),
    row(
      'recurring',
      LABELS.recurring,
      {
        billanta: BILLANTA.recurring,
        xero: NS,
        quickbooks: t('From Essentials', 'Od Essentials', 'Od Essentials'),
        freeagent: allPlans,
        freshbooks: allPlans,
        'zoho-invoice': t('Yes, free', 'Ano, zdarma', 'Áno, zadarmo')
      },
      ['billanta', 'freeagent', 'freshbooks', 'zoho-invoice']
    ),
    row(
      'reminders',
      LABELS.reminders,
      {
        billanta: BILLANTA.reminders,
        xero: NS,
        quickbooks: NS,
        freeagent: allPlans,
        freshbooks: allPlans,
        'zoho-invoice': t('Yes, free', 'Ano, zdarma', 'Áno, zadarmo')
      },
      ['freeagent', 'freshbooks', 'zoho-invoice']
    ),
    row(
      'mtd',
      t('Making Tax Digital (VAT)', 'Making Tax Digital (DPH)', 'Making Tax Digital (DPH)'),
      {
        billanta: t(
          'Prepares VAT100 figures, you submit from MTD software',
          'Připraví čísla pro VAT100, odešlete z MTD softwaru',
          'Pripraví čísla pre VAT100, odošlete z MTD softvéru'
        ),
        xero: t('Submits VAT returns, all plans', 'Odesílá DPH, všechny tarify', 'Odosiela DPH, všetky tarify'),
        quickbooks: t(
          'Submits VAT returns on VAT plans, MTD Income Tax ready',
          'Odesílá DPH v tarifech pro plátce, připraven na MTD pro daň z příjmů',
          'Odosiela DPH v tarifoch pre platiteľov, pripravený na MTD pre daň z príjmov'
        ),
        freeagent: t(
          'Submits VAT returns, all plans; MTD Income Tax for sole traders',
          'Odesílá DPH, všechny tarify; MTD pro daň z příjmů u živnostníků',
          'Odosiela DPH, všetky tarify; MTD pre daň z príjmov u živnostníkov'
        ),
        freshbooks: t('MTD VAT, all plans', 'MTD pro DPH, všechny tarify', 'MTD pre DPH, všetky tarify'),
        'zoho-invoice': t('Not in Zoho Invoice (Zoho Books)', 'Není v Zoho Invoice (Zoho Books)', 'Nie je v Zoho Invoice (Zoho Books)')
      },
      ['xero', 'quickbooks', 'freeagent', 'freshbooks']
    ),
    row(
      'currencies',
      LABELS.currencies,
      {
        billanta: billantaCurrencies('HMRC'),
        xero: join(' ', t('From Comprehensive', 'Od Comprehensive', 'Od Comprehensive'), t('(£55/mo)', '(55 £/měs.)', '(55 £/mes.)')),
        quickbooks: t('From Essentials', 'Od Essentials', 'Od Essentials'),
        freeagent: NS,
        freshbooks: NS,
        'zoho-invoice': NS
      },
      ['billanta']
    ),
    row(
      'payroll',
      LABELS.payroll,
      {
        billanta: BILLANTA.payroll,
        xero: t('£1.50 per person', '1,50 £ za osobu', '1,50 £ za osobu'),
        quickbooks: t('Add-on', 'Doplněk', 'Doplnok'),
        freeagent: t('Included', 'V ceně', 'V cene'),
        freshbooks: NS,
        'zoho-invoice': NS
      },
      ['freeagent']
    ),
    row(
      'ai',
      LABELS.ai,
      {
        billanta: BILLANTA.ai,
        xero: NS,
        quickbooks: NS,
        freeagent: join(' ', t('Smart Capture add-on', 'Doplněk Smart Capture', 'Doplnok Smart Capture'), perMonth('GBP', 5)),
        freshbooks: NS,
        'zoho-invoice': NS
      },
      ['billanta']
    ),
    row(
      'voice',
      LABELS.voice,
      { billanta: BILLANTA.voice, xero: NS, quickbooks: NS, freeagent: NS, freshbooks: NS, 'zoho-invoice': NS },
      ['billanta']
    ),
    row(
      'api',
      LABELS.api,
      { billanta: BILLANTA.api, xero: NS, quickbooks: NS, freeagent: NS, freshbooks: NS, 'zoho-invoice': NS },
      ['billanta']
    ),
    row(
      'import',
      LABELS.import,
      { billanta: BILLANTA.import, xero: NS, quickbooks: NS, freeagent: NS, freshbooks: NS, 'zoho-invoice': NS },
      ['billanta']
    ),
    row(
      'mobile',
      LABELS.mobile,
      {
        billanta: BILLANTA.mobile,
        xero: NS,
        quickbooks: t('Mobile app', 'Mobilní aplikace', 'Mobilná aplikácia'),
        freeagent: t('Mobile app, all plans', 'Mobilní aplikace, všechny tarify', 'Mobilná aplikácia, všetky tarify'),
        freshbooks: NS,
        'zoho-invoice': t('iOS, Android, Windows, Mac', 'iOS, Android, Windows, Mac', 'iOS, Android, Windows, Mac')
      },
      ['quickbooks', 'freeagent', 'zoho-invoice']
    ),
    row(
      'history',
      LABELS.history,
      { billanta: BILLANTA.history, xero: NS, quickbooks: NS, freeagent: NS, freshbooks: NS, 'zoho-invoice': NS },
      ['billanta']
    )
  ],
  notes: [
    ...COMMON_NOTES,
    t(
      'Xero, QuickBooks and FreeAgent list prices without VAT. FreshBooks does not say.',
      'Xero, QuickBooks a FreeAgent uvádějí ceny bez DPH. FreshBooks to neuvádí.',
      'Xero, QuickBooks a FreeAgent uvádzajú ceny bez DPH. FreshBooks to neuvádza.'
    )
  ]
};
