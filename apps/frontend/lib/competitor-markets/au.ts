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
  perYear,
  row,
  switchSteps,
  t
} from './anglo-shared';
import type { CompetitorMarket, MarketText } from './types';

const XERO = 'https://www.xero.com/au/pricing-plans/';
const MYOB = 'https://www.myob.com/au/pricing';
const QUICKBOOKS = 'https://quickbooks.intuit.com/au/pricing/';
const ZOHO = 'https://www.zoho.com/au/invoice/pricing/';

const entry = billantaEntry('AUD');

const basLodge = (name: string): MarketText =>
  t(
    `${name} lodges your BAS with the ATO. Billanta prepares the BAS figures, but you lodge them yourself.`,
    `${name} podá BAS na ATO za vás. Billanta čísla pro BAS připraví, podat je ale musíte sami.`,
    `${name} podá BAS na ATO za vás. Billanta čísla pre BAS pripraví, podať ich však musíte sami.`
  );

export const market: CompetitorMarket = {
  country: 'AU',
  comparedAt: '2026-12',
  currency: 'AUD',
  brands: [
    {
      key: 'xero',
      name: 'Xero',
      pricingUrl: XERO,
      sources: [XERO],
      page: {
        lead: t(
          'Xero is online accounting software with a large share of Australian small businesses. Its Ignite plan lets you approve 20 invoices a month.',
          'Xero je online účetní software, který používá velká část malých australských firem. Tarif Ignite dovolí schválit 20 faktur měsíčně.',
          'Xero je online účtovný softvér, ktorý používa veľká časť malých austrálskych firiem. Tarif Ignite dovolí schváliť 20 faktúr mesačne.'
        ),
        suitsUs: [
          t(
            `The cheapest paid plan costs ${entry.en} a month plus GST with yearly billing. Xero Ignite is A$37 a month including GST.`,
            `Nejlevnější placený tarif stojí ${entry.cs} měsíčně plus GST při roční platbě. Xero Ignite stojí 37 A$ měsíčně včetně GST.`,
            `Najlacnejší platený tarif stojí ${entry.sk} mesačne plus GST pri ročnej platbe. Xero Ignite stojí 37 A$ mesačne vrátane GST.`
          ),
          US_REASONS.unlimited,
          t(
            'Foreign currencies with the RBA rate on every plan. Xero has multiple currencies from Comprehensive.',
            'Cizí měny s kurzem RBA v každém tarifu. Xero má více měn až od Comprehensive.',
            'Cudzie meny s kurzom RBA v každom tarife. Xero má viac mien až od Comprehensive.'
          ),
          US_REASONS.voice
        ],
        suitsThem: [basLodge('Xero'), THEM_REASONS.bankFeed('Xero'), THEM_REASONS.payroll('Xero')],
        switchSteps: switchSteps('Xero')
      }
    },
    {
      key: 'myob',
      name: 'MYOB',
      pricingUrl: MYOB,
      sources: [MYOB],
      page: {
        lead: t(
          'MYOB is Australian accounting and payroll software. Besides MYOB Business it sells Solo, a phone app for sole traders.',
          'MYOB je australský software na účetnictví a mzdy. Kromě MYOB Business prodává Solo, mobilní aplikaci pro živnostníky.',
          'MYOB je austrálsky softvér na účtovníctvo a mzdy. Okrem MYOB Business predáva Solo, mobilnú aplikáciu pre živnostníkov.'
        ),
        suitsUs: [
          t(
            'Foreign currencies on every plan. MYOB has multiple currencies in AccountRight Premier only.',
            'Cizí měny v každém tarifu. MYOB má více měn jen v AccountRight Premier.',
            'Cudzie meny v každom tarife. MYOB má viac mien len v AccountRight Premier.'
          ),
          US_REASONS.apiCheap,
          US_REASONS.aiFree,
          US_REASONS.history
        ],
        suitsThem: [
          basLodge('MYOB'),
          t(
            'MYOB runs payroll with Single Touch Payroll reporting. Billanta has no payroll.',
            'MYOB zvládne mzdy včetně hlášení Single Touch Payroll. Billanta mzdy nemá.',
            'MYOB zvládne mzdy vrátane hlásenia Single Touch Payroll. Billanta mzdy nemá.'
          ),
          t(
            'MYOB Solo costs A$99 a year and is built for invoicing from the phone.',
            'MYOB Solo stojí 99 A$ ročně a je stavěné na fakturaci z telefonu.',
            'MYOB Solo stojí 99 A$ ročne a je stavané na fakturáciu z telefónu.'
          )
        ],
        switchSteps: switchSteps('MYOB')
      }
    },
    {
      key: 'quickbooks',
      name: 'QuickBooks',
      pricingUrl: QUICKBOOKS,
      sources: [QUICKBOOKS],
      page: {
        lead: t(
          'QuickBooks Online from Intuit is full accounting software with bank feeds and BAS lodgement in every Australian plan.',
          'QuickBooks Online od Intuitu je plnohodnotné účetnictví s napojením banky a podáním BAS v každém australském tarifu.',
          'QuickBooks Online od Intuitu je plnohodnotné účtovníctvo s prepojením s bankou a podaním BAS v každom austrálskom tarife.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('AUD', 35.99), entry),
          t(
            'Foreign currencies on every plan. QuickBooks has multiple currencies from Essentials.',
            'Cizí měny v každém tarifu. QuickBooks má více měn až od Essentials.',
            'Cudzie meny v každom tarife. QuickBooks má viac mien až od Essentials.'
          ),
          US_REASONS.aiFree,
          US_REASONS.voice
        ],
        suitsThem: [basLodge('QuickBooks'), THEM_REASONS.bankFeed('QuickBooks'), THEM_REASONS.accounting('QuickBooks')],
        switchSteps: switchSteps('QuickBooks')
      }
    },
    {
      key: 'zoho-invoice',
      name: 'Zoho Invoice',
      pricingUrl: ZOHO,
      sources: [ZOHO],
      page: {
        lead: t(
          'Zoho Invoice is free for Australian businesses, with 500 invoices a year and Zoho branding on your documents.',
          'Zoho Invoice je pro australské firmy zdarma, s 500 fakturami ročně a značkou Zoho na dokladech.',
          'Zoho Invoice je pre austrálske firmy zadarmo, s 500 faktúrami ročne a značkou Zoho na dokladoch.'
        ),
        suitsUs: [
          t(
            'Billanta prepares your BAS figures from the invoices you issue.',
            'Billanta z vystavených faktur připraví čísla pro BAS.',
            'Billanta z vystavených faktúr pripraví čísla pre BAS.'
          ),
          t(
            'Paid plans remove the Billanta footer. Zoho Invoice puts "Powered by Zoho Invoice" on your documents.',
            'Placené tarify odstraní patičku Billanty. Zoho Invoice dává na doklady „Powered by Zoho Invoice“.',
            'Platené tarify odstránia pätičku Billanty. Zoho Invoice dáva na doklady „Powered by Zoho Invoice“.'
          ),
          US_REASONS.aiFree,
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
        xero: t('No, first month free', 'Ne, první měsíc zdarma', 'Nie, prvý mesiac zadarmo'),
        myob: NO,
        quickbooks: t('No, 30-day trial', 'Ne, 30 dní na zkoušku', 'Nie, 30 dní na skúšku'),
        'zoho-invoice': t('Yes, 500 invoices/yr, 2 users', 'Ano, 500 faktur/rok, 2 uživatelé', 'Áno, 500 faktúr/rok, 2 používatelia')
      },
      ['zoho-invoice']
    ),
    row(
      'entry',
      LABELS.entry,
      {
        billanta: entry,
        xero: join(', ', perMonth('AUD', 37), t('incl. GST, 20 invoices', 'vč. GST, 20 faktur', 'vr. GST, 20 faktúr')),
        myob: join(
          '; ',
          join(' ', t('Solo', 'Solo', 'Solo'), perYear('AUD', 99)),
          join(' ', t('Lite', 'Lite', 'Lite'), perYear('AUD', 315))
        ),
        quickbooks: perMonth('AUD', 35.99),
        'zoho-invoice': t('Free', 'Zdarma', 'Zadarmo')
      },
      ['billanta', 'zoho-invoice']
    ),
    row(
      'bank',
      LABELS.bank,
      {
        billanta: BILLANTA.bank,
        xero: t('Reconcile on all plans', 'Párování ve všech tarifech', 'Párovanie vo všetkých tarifoch'),
        myob: t('2 accounts on Lite, unlimited from Pro', '2 účty v Lite, neomezeně od Pro', '2 účty v Lite, neobmedzene od Pro'),
        quickbooks: t('Bank feeds, all plans', 'Napojení banky, všechny tarify', 'Prepojenie s bankou, všetky tarify'),
        'zoho-invoice': NS
      },
      ['xero', 'myob', 'quickbooks']
    ),
    row(
      'recurring',
      LABELS.recurring,
      {
        billanta: BILLANTA.recurring,
        xero: NS,
        myob: NS,
        quickbooks: NS,
        'zoho-invoice': t('Yes, free', 'Ano, zdarma', 'Áno, zadarmo')
      },
      ['billanta', 'zoho-invoice']
    ),
    row(
      'reminders',
      LABELS.reminders,
      {
        billanta: BILLANTA.reminders,
        xero: NS,
        myob: NS,
        quickbooks: NS,
        'zoho-invoice': t('Yes, free', 'Ano, zdarma', 'Áno, zadarmo')
      },
      ['zoho-invoice']
    ),
    row(
      'gstBas',
      t('GST and BAS', 'GST a BAS', 'GST a BAS'),
      {
        billanta: t(
          'Prepares BAS figures, you lodge with the ATO',
          'Připraví čísla pro BAS, podáte na ATO sami',
          'Pripraví čísla pre BAS, podáte na ATO sami'
        ),
        xero: t('Lodges BAS, all plans', 'Podá BAS, všechny tarify', 'Podá BAS, všetky tarify'),
        myob: t('Lodges BAS from Lite; Solo tracks GST only', 'Podá BAS od Lite; Solo jen sleduje GST', 'Podá BAS od Lite; Solo len sleduje GST'),
        quickbooks: t('E-lodges BAS, all plans', 'Elektronicky podá BAS, všechny tarify', 'Elektronicky podá BAS, všetky tarify'),
        'zoho-invoice': NS
      },
      ['xero', 'myob', 'quickbooks']
    ),
    row(
      'currencies',
      LABELS.currencies,
      {
        billanta: billantaCurrencies('RBA'),
        xero: t('From Comprehensive', 'Od Comprehensive', 'Od Comprehensive'),
        myob: t('AccountRight Premier only', 'Jen AccountRight Premier', 'Len AccountRight Premier'),
        quickbooks: t('From Essentials', 'Od Essentials', 'Od Essentials'),
        'zoho-invoice': NS
      },
      ['billanta']
    ),
    row(
      'payroll',
      LABELS.payroll,
      {
        billanta: BILLANTA.payroll,
        xero: t('1 person on Ignite, more on higher plans', '1 osoba v Ignite, víc ve vyšších tarifech', '1 osoba v Ignite, viac vo vyšších tarifoch'),
        myob: t(
          'A$5/mo per employee; included in AccountRight Plus',
          '5 A$/měs. za zaměstnance; v AccountRight Plus v ceně',
          '5 A$/mes. za zamestnanca; v AccountRight Plus v cene'
        ),
        quickbooks: t('Optional', 'Volitelně', 'Voliteľne'),
        'zoho-invoice': NS
      },
      ['xero', 'myob']
    ),
    row(
      'ai',
      LABELS.ai,
      {
        billanta: BILLANTA.ai,
        xero: t('Basic document capture on Ignite', 'Základní čtení dokladů v Ignite', 'Základné čítanie dokladov v Ignite'),
        myob: NS,
        quickbooks: NS,
        'zoho-invoice': NS
      },
      ['billanta']
    ),
    row(
      'voice',
      LABELS.voice,
      { billanta: BILLANTA.voice, xero: NS, myob: NS, quickbooks: NS, 'zoho-invoice': NS },
      ['billanta']
    ),
    row('api', LABELS.api, { billanta: BILLANTA.api, xero: NS, myob: NS, quickbooks: NS, 'zoho-invoice': NS }, ['billanta']),
    row(
      'import',
      LABELS.import,
      { billanta: BILLANTA.import, xero: NS, myob: NS, quickbooks: NS, 'zoho-invoice': NS },
      ['billanta']
    ),
    row(
      'einvoice',
      LABELS.einvoice,
      {
        billanta: t(
          'UBL file (PINT A-NZ) download, no Peppol sending',
          'Stažení UBL (PINT A-NZ), bez odesílání přes Peppol',
          'Stiahnutie UBL (PINT A-NZ), bez odosielania cez Peppol'
        ),
        xero: NS,
        myob: NS,
        quickbooks: NS,
        'zoho-invoice': NS
      },
      ['billanta']
    ),
    row(
      'mobile',
      LABELS.mobile,
      {
        billanta: BILLANTA.mobile,
        xero: NS,
        myob: t('Solo app; MYOB Assist app', 'Aplikace Solo; aplikace MYOB Assist', 'Aplikácia Solo; aplikácia MYOB Assist'),
        quickbooks: t('Mobile apps', 'Mobilní aplikace', 'Mobilné aplikácie'),
        'zoho-invoice': t('iOS, Android, Windows, Mac', 'iOS, Android, Windows, Mac', 'iOS, Android, Windows, Mac')
      },
      ['myob', 'quickbooks', 'zoho-invoice']
    ),
    row('history', LABELS.history, { billanta: BILLANTA.history, xero: NS, myob: NS, quickbooks: NS, 'zoho-invoice': NS }, ['billanta'])
  ],
  notes: [
    ...COMMON_NOTES,
    t(
      'Xero lists Australian prices including GST. MYOB and QuickBooks do not say. Billanta’s price is without GST.',
      'Xero uvádí australské ceny včetně GST. MYOB a QuickBooks to neuvádějí. Cena Billanty je bez GST.',
      'Xero uvádza austrálske ceny vrátane GST. MYOB a QuickBooks to neuvádzajú. Cena Billanty je bez GST.'
    )
  ]
};
