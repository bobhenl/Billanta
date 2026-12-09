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

const XERO = 'https://www.xero.com/nz/pricing-plans/';
const MYOB = 'https://www.myob.com/nz/pricing';
const HNRY = 'https://hnry.co.nz/pricing/';

const entry = billantaEntry('NZD');

const gstFile = (name: string): MarketText =>
  t(
    `${name} files your GST return with Inland Revenue. Billanta prepares the GST101A figures, but you file them yourself.`,
    `${name} podá přiznání k GST na Inland Revenue za vás. Billanta čísla pro GST101A připraví, podat je ale musíte sami.`,
    `${name} podá priznanie k GST na Inland Revenue za vás. Billanta čísla pre GST101A pripraví, podať ich však musíte sami.`
  );

export const market: CompetitorMarket = {
  country: 'NZ',
  comparedAt: '2026-12',
  currency: 'NZD',
  brands: [
    {
      key: 'xero',
      name: 'Xero',
      pricingUrl: XERO,
      sources: [XERO],
      page: {
        lead: t(
          'Xero started in New Zealand and is the accounting software many Kiwi small businesses and accountants use. Its Ignite plan caps you at 20 invoices a month.',
          'Xero vzniklo na Novém Zélandu a používá ho řada tamních malých firem i účetních. Tarif Ignite má strop 20 faktur měsíčně.',
          'Xero vzniklo na Novom Zélande a používa ho množstvo tamojších malých firiem aj účtovníkov. Tarif Ignite má strop 20 faktúr mesačne.'
        ),
        suitsUs: [
          US_REASONS.cheaper(perMonth('NZD', 37), entry),
          US_REASONS.unlimited,
          t(
            'Foreign currencies on every plan. Xero has multi-currency from Comprehensive.',
            'Cizí měny v každém tarifu. Xero má více měn až od Comprehensive.',
            'Cudzie meny v každom tarife. Xero má viac mien až od Comprehensive.'
          ),
          US_REASONS.aiFree
        ],
        suitsThem: [gstFile('Xero'), THEM_REASONS.bankFeed('Xero'), THEM_REASONS.payroll('Xero')],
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
          'MYOB is accounting and payroll software from Australia and New Zealand. Its cheapest plan, Lite, is billed yearly.',
          'MYOB je software na účetnictví a mzdy z Austrálie a Nového Zélandu. Nejlevnější tarif Lite se platí ročně.',
          'MYOB je softvér na účtovníctvo a mzdy z Austrálie a Nového Zélandu. Najlacnejší tarif Lite sa platí ročne.'
        ),
        suitsUs: [
          t(
            'A free plan to start with. MYOB has a 14-day trial, then Lite at NZ$315 a year.',
            'Tarif zdarma na začátek. MYOB má 14 dní na zkoušku a pak Lite za 315 NZ$ ročně.',
            'Tarif zadarmo na začiatok. MYOB má 14 dní na skúšku a potom Lite za 315 NZ$ ročne.'
          ),
          t(
            'Foreign currencies on every plan. MYOB has multi-currency in AccountRight Premier only.',
            'Cizí měny v každém tarifu. MYOB má více měn jen v AccountRight Premier.',
            'Cudzie meny v každom tarife. MYOB má viac mien len v AccountRight Premier.'
          ),
          US_REASONS.apiCheap,
          US_REASONS.voice
        ],
        suitsThem: [gstFile('MYOB'), THEM_REASONS.bankFeed('MYOB'), THEM_REASONS.payroll('MYOB')],
        switchSteps: switchSteps('MYOB')
      }
    },
    {
      key: 'hnry',
      name: 'Hnry',
      pricingUrl: HNRY,
      sources: [HNRY],
      page: {
        lead: t(
          'Hnry is a New Zealand service for sole traders. It takes 1 % of the money paid into your Hnry account and handles your tax for you.',
          'Hnry je novozélandská služba pro živnostníky. Bere 1 % z peněz, které přijdou na váš účet Hnry, a za to vyřídí vaše daně.',
          'Hnry je novozélandská služba pre živnostníkov. Berie 1 % z peňazí, ktoré prídu na váš účet Hnry, a za to vybaví vaše dane.'
        ),
        suitsUs: [
          t(
            'A flat monthly price, not a share of your income. Hnry charges 1 % plus GST on every payment, up to NZ$1,500 plus GST a year.',
            'Pevná měsíční cena místo podílu z příjmů. Hnry si bere 1 % plus GST z každé platby, až 1 500 NZ$ plus GST ročně.',
            'Pevná mesačná cena namiesto podielu z príjmov. Hnry si berie 1 % plus GST z každej platby, až 1 500 NZ$ plus GST ročne.'
          ),
          t(
            'Clients pay into your own bank account. With Hnry, payments go through a Hnry account first.',
            'Klienti platí na váš vlastní bankovní účet. U Hnry jdou platby nejdřív přes účet Hnry.',
            'Klienti platia na váš vlastný bankový účet. Pri Hnry idú platby najskôr cez účet Hnry.'
          ),
          t(
            'Billanta also works for companies and teams, with up to 10 users on Business.',
            'Billanta se hodí i pro firmy a týmy, v tarifu Business až pro 10 uživatelů.',
            'Billanta sa hodí aj pre firmy a tímy, v tarife Business až pre 10 používateľov.'
          ),
          US_REASONS.aiFree
        ],
        suitsThem: [
          t(
            'Hnry works out, pays and files your income tax for you. Billanta does not touch income tax in New Zealand.',
            'Hnry za vás spočítá, zaplatí a podá daň z příjmů. Billanta daň z příjmů na Novém Zélandu neřeší.',
            'Hnry za vás vypočíta, zaplatí a podá daň z príjmov. Billanta daň z príjmov na Novom Zélande nerieši.'
          ),
          t(
            'Hnry includes local tax experts and a business Mastercard in the fee.',
            'V poplatku Hnry jsou místní daňoví odborníci i firemní Mastercard.',
            'V poplatku Hnry sú miestni daňoví odborníci aj firemný Mastercard.'
          ),
          THEM_REASONS.mobile('Hnry')
        ],
        switchSteps: switchSteps('Hnry')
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
        myob: t('No, 14-day trial', 'Ne, 14 dní na zkoušku', 'Nie, 14 dní na skúšku'),
        hnry: NO
      },
      ['billanta']
    ),
    row(
      'entry',
      LABELS.entry,
      {
        billanta: entry,
        xero: join(', ', perMonth('NZD', 37), t('20 invoices', '20 faktur', '20 faktúr')),
        myob: join(' ', t('Lite', 'Lite', 'Lite'), perYear('NZD', 315)),
        hnry: t(
          '1 % of payments + GST, max NZ$1,500/yr',
          '1 % z plateb + GST, max. 1 500 NZ$/rok',
          '1 % z platieb + GST, max. 1 500 NZ$/rok'
        )
      },
      ['billanta']
    ),
    row(
      'bank',
      LABELS.bank,
      {
        billanta: BILLANTA.bank,
        xero: t(
          'Reconcile on all plans, auto-reconcile NZ$8 add-on on Ignite',
          'Párování ve všech tarifech, automatické v Ignite za 8 NZ$',
          'Párovanie vo všetkých tarifoch, automatické v Ignite za 8 NZ$'
        ),
        myob: t('Bank feeds: 2 accounts on Lite, unlimited from Pro', 'Napojení: 2 účty v Lite, neomezeně od Pro', 'Prepojenie: 2 účty v Lite, neobmedzene od Pro'),
        hnry: t('Own Hnry account', 'Vlastní účet Hnry', 'Vlastný účet Hnry')
      },
      ['xero', 'myob']
    ),
    row('recurring', LABELS.recurring, { billanta: BILLANTA.recurring, xero: NS, myob: NS, hnry: NS }, ['billanta']),
    row('reminders', LABELS.reminders, { billanta: BILLANTA.reminders, xero: NS, myob: NS, hnry: NS }, ['billanta']),
    row(
      'gstReturn',
      t('GST return', 'Přiznání k GST', 'Priznanie k GST'),
      {
        billanta: t(
          'Prepares GST101A figures, you file with IR',
          'Připraví čísla pro GST101A, podáte na IR sami',
          'Pripraví čísla pre GST101A, podáte na IR sami'
        ),
        xero: t('Files GST returns, all plans', 'Podá GST, všechny tarify', 'Podá GST, všetky tarify'),
        myob: t('Files GST returns with IR, all plans', 'Podá GST na IR, všechny tarify', 'Podá GST na IR, všetky tarify'),
        hnry: NS
      },
      ['xero', 'myob']
    ),
    row(
      'incomeTax',
      t('Income tax', 'Daň z příjmů', 'Daň z príjmov'),
      {
        billanta: NO,
        xero: NS,
        myob: NS,
        hnry: t('Worked out, paid and filed for you', 'Spočítá, zaplatí a podá za vás', 'Vypočíta, zaplatí a podá za vás')
      },
      ['hnry']
    ),
    row(
      'currencies',
      LABELS.currencies,
      {
        billanta: billantaCurrencies('ECB'),
        xero: t('From Comprehensive', 'Od Comprehensive', 'Od Comprehensive'),
        myob: t('AccountRight Premier only', 'Jen AccountRight Premier', 'Len AccountRight Premier'),
        hnry: NS
      },
      ['billanta']
    ),
    row(
      'payroll',
      LABELS.payroll,
      {
        billanta: BILLANTA.payroll,
        xero: t('NZ$4 per person on Ignite, included from Grow', '4 NZ$ za osobu v Ignite, od Grow v ceně', '4 NZ$ za osobu v Ignite, od Grow v cene'),
        myob: t('NZ$3/mo per employee', '3 NZ$/měs. za zaměstnance', '3 NZ$/mes. za zamestnanca'),
        hnry: NS
      },
      ['xero', 'myob']
    ),
    row('ai', LABELS.ai, { billanta: BILLANTA.ai, xero: NS, myob: NS, hnry: NS }, ['billanta']),
    row('voice', LABELS.voice, { billanta: BILLANTA.voice, xero: NS, myob: NS, hnry: NS }, ['billanta']),
    row('api', LABELS.api, { billanta: BILLANTA.api, xero: NS, myob: NS, hnry: NS }, ['billanta']),
    row('import', LABELS.import, { billanta: BILLANTA.import, xero: NS, myob: NS, hnry: NS }, ['billanta']),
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
        hnry: NS
      },
      ['billanta']
    ),
    row(
      'mobile',
      LABELS.mobile,
      {
        billanta: BILLANTA.mobile,
        xero: NS,
        myob: t('MYOB Assist app', 'Aplikace MYOB Assist', 'Aplikácia MYOB Assist'),
        hnry: t('Hnry app, iOS and Android', 'Aplikace Hnry, iOS a Android', 'Aplikácia Hnry, iOS a Android')
      },
      ['myob', 'hnry']
    ),
    row('history', LABELS.history, { billanta: BILLANTA.history, xero: NS, myob: NS, hnry: NS }, ['billanta'])
  ],
  notes: [
    ...COMMON_NOTES,
    t(
      'Xero, MYOB and Hnry list New Zealand prices without GST. MYOB sells Lite and Pro yearly only.',
      'Xero, MYOB i Hnry uvádějí novozélandské ceny bez GST. MYOB prodává Lite a Pro jen na rok.',
      'Xero, MYOB aj Hnry uvádzajú novozélandské ceny bez GST. MYOB predáva Lite a Pro len na rok.'
    )
  ]
};
