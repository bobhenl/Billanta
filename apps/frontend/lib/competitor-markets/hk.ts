/**
 * Hong Kong. There is no local invoicing app with a public price list that
 * freelancers and small firms widely pick; they choose between the
 * international ones, so those are compared. Xero lists its Hong Kong prices
 * in US dollars, QuickBooks in Hong Kong dollars, Zoho Invoice is free.
 * Hong Kong has no VAT or GST, so there is no tax return row.
 */
import { BILLANTA, LABELS, SUITS_US, SWITCH_TAIL, notStated, pick, t, entry } from './north-shared';
import type { CompetitorMarket } from './types';

const NS = notStated();
const tail = SWITCH_TAIL.map((x) => pick(x));

export const market: CompetitorMarket = {
  country: 'HK',
  comparedAt: '2026-12',
  currency: 'HKD',
  brands: [
    {
      key: 'xero',
      name: 'Xero',
      pricingUrl: 'https://www.xero.com/hk/pricing-plans/',
      sources: [
        'https://www.xero.com/hk/pricing-plans/',
        'https://www.xero.com/hk/accounting-software/send-invoices/',
        'https://help.xero.com/HSBCHongKong',
        'https://central.xero.com/0/article/Hang-Seng-direct-feeds',
        'https://apps.xero.com/hk/search/app/fps-payment-collection',
        'https://central.xero.com/0/article/Export-invoices-and-bills',
        'https://developer.xero.com/'
      ],
      page: {
        lead: t(
          'Xero is full accounting software that many Hong Kong accountants work in. It has direct feeds from HSBC and Hang Seng, but its plans are priced in US dollars, the cheapest one sends only 5 invoices and quotes, and foreign currencies need the top plan.',
          'Xero je plnohodnotný účetní software, ve kterém pracuje řada hongkongských účetních. Má přímé napojení na HSBC a Hang Seng, ale tarify se platí v amerických dolarech, nejlevnější pošle jen 5 faktur a nabídek a cizí měny vyžadují nejvyšší tarif.',
          'Xero je plnohodnotný účtovný softvér, v ktorom pracuje veľa hongkonských účtovníkov. Má priame napojenie na HSBC a Hang Seng, ale plány sa platia v amerických dolároch, najlacnejší pošle len 5 faktúr a ponúk a cudzie meny si vyžadujú najvyšší plán.'
        ),
        suitsUs: [
          pick(SUITS_US.freeNoCustomerLimit),
          pick(SUITS_US.aiAndVoice),
          t(
            'You bill clients abroad: Billanta invoices in foreign currencies on every plan, Xero only on Premium (US$82 a month).',
            'Fakturujete klientům v zahraničí: Billanta vystaví fakturu v cizí měně v každém tarifu, Xero až v tarifu Premium (82 USD měsíčně).',
            'Fakturujete klientom v zahraničí: Billanta vystaví faktúru v cudzej mene v každom pláne, Xero až v pláne Premium (82 USD mesačne).'
          )
        ],
        suitsThem: [
          t(
            'You want full bookkeeping, not just invoicing, in the app your accountant already uses.',
            'Chcete kompletní účetnictví, ne jen fakturaci, v aplikaci, kterou už používá váš účetní.',
            'Chcete kompletné účtovníctvo, nielen fakturáciu, v aplikácii, ktorú už používa váš účtovník.'
          ),
          t(
            'You bank with HSBC or Hang Seng and want transactions to arrive by themselves through a direct bank feed.',
            'Máte účet u HSBC nebo Hang Seng a chcete, aby pohyby chodily samy přes přímé napojení na banku.',
            'Máte účet v HSBC alebo Hang Seng a chcete, aby pohyby chodili samy cez priame napojenie na banku.'
          ),
          t(
            'You want a native phone app for sending invoices.',
            'Chcete nativní mobilní aplikaci pro posílání faktur.',
            'Chcete natívnu mobilnú aplikáciu na posielanie faktúr.'
          )
        ],
        switchSteps: [
          t(
            'In Xero, export your invoices to CSV from the invoices list, and your contacts from the Contacts screen.',
            'V Xero vyexportujte faktury do CSV ze seznamu faktur a kontakty z obrazovky Contacts.',
            'V Xero vyexportujte faktúry do CSV zo zoznamu faktúr a kontakty z obrazovky Contacts.'
          ),
          ...tail
        ]
      }
    },
    {
      key: 'quickbooks',
      name: 'QuickBooks',
      pricingUrl: 'https://quickbooks.intuit.com/hk/pricing/',
      sources: [
        'https://quickbooks.intuit.com/hk/pricing/',
        'https://quickbooks.intuit.com/hk/online-compare',
        'https://quickbooks.intuit.com/learn-support/en-global/help-article/list-management/export-data-reports-lists-quickbooks-online/L1xleDrLp_ROW_en',
        'https://developer.intuit.com/'
      ],
      page: {
        lead: t(
          'QuickBooks Online is accounting software from Intuit, priced in Hong Kong dollars. Bank feeds are on every plan, but recurring invoices and foreign currencies start at Essentials, and there is no free plan.',
          'QuickBooks Online je účetní software od Intuitu s cenami v hongkongských dolarech. Napojení na banku má každý tarif, ale pravidelné faktury a cizí měny začínají až u tarifu Essentials a bezplatný tarif chybí.',
          'QuickBooks Online je účtovný softvér od Intuitu s cenami v hongkonských dolároch. Napojenie na banku má každý plán, ale pravidelné faktúry a cudzie meny začínajú až pri pláne Essentials a bezplatný plán chýba.'
        ),
        suitsUs: [
          pick(SUITS_US.freeNoCustomerLimit),
          pick(SUITS_US.aiAndVoice),
          t(
            'You want recurring invoices and foreign currencies without paying for a higher plan: QuickBooks has both from Essentials (HK$334 a month).',
            'Chcete pravidelné faktury a cizí měny bez placení vyššího tarifu: QuickBooks je má až od tarifu Essentials (334 HKD měsíčně).',
            'Chcete pravidelné faktúry a cudzie meny bez platenia vyššieho plánu: QuickBooks ich má až od plánu Essentials (334 HKD mesačne).'
          )
        ],
        suitsThem: [
          t(
            'You want full bookkeeping with automatic bank feeds on every plan.',
            'Chcete kompletní účetnictví s automatickým napojením na banku v každém tarifu.',
            'Chcete kompletné účtovníctvo s automatickým napojením na banku v každom pláne.'
          ),
          t(
            'You want free iPhone and Android apps.',
            'Chcete bezplatné aplikace pro iPhone a Android.',
            'Chcete bezplatné aplikácie pre iPhone a Android.'
          )
        ],
        switchSteps: [
          t(
            'In QuickBooks, export the customer list to Excel from Sales → Customers, and run the invoice list report and export it to Excel.',
            'V QuickBooks vyexportujte seznam zákazníků do Excelu v Sales → Customers a sestavu seznamu faktur vyexportujte do Excelu.',
            'V QuickBooks vyexportujte zoznam zákazníkov do Excelu v Sales → Customers a zostavu zoznamu faktúr vyexportujte do Excelu.'
          ),
          ...tail
        ]
      }
    },
    {
      key: 'zoho-invoice',
      name: 'Zoho Invoice',
      pricingUrl: 'https://www.zoho.com/invoice/pricing/',
      sources: [
        'https://www.zoho.com/invoice/pricing/',
        'https://www.zoho.com/invoice/features/',
        'https://www.zoho.com/us/invoice/kb/general/invoices-creation-free.html',
        'https://www.zoho.com/us/invoice/kb/general/multi-currency.html',
        'https://www.zoho.com/invoice/api/v3/invoices/',
        'https://www.zoho.com/us/invoice/help/import-export/'
      ],
      page: {
        lead: t(
          'Zoho Invoice is a free invoicing app with recurring invoices, reminders, a customer portal and phone apps. It invoices only in your base currency and has no bookkeeping; Zoho sells that separately as Zoho Books.',
          'Zoho Invoice je bezplatná fakturační aplikace s pravidelnými fakturami, upomínkami, klientským portálem a mobilními aplikacemi. Fakturuje jen v základní měně a nevede účetnictví; to Zoho prodává zvlášť jako Zoho Books.',
          'Zoho Invoice je bezplatná fakturačná aplikácia s pravidelnými faktúrami, upomienkami, klientskym portálom a mobilnými aplikáciami. Fakturuje len v základnej mene a nevedie účtovníctvo; to Zoho predáva zvlášť ako Zoho Books.'
        ),
        suitsUs: [
          pick(SUITS_US.aiAndVoice),
          t(
            'You bill clients in other currencies: Zoho Invoice issues invoices only in your base currency, Billanta in foreign currencies with the rate filled in.',
            'Fakturujete v jiných měnách: Zoho Invoice vystavuje faktury jen v základní měně, Billanta i v cizích měnách s doplněným kurzem.',
            'Fakturujete v iných menách: Zoho Invoice vystavuje faktúry len v základnej mene, Billanta aj v cudzích menách s doplneným kurzom.'
          ),
          pick(SUITS_US.history)
        ],
        suitsThem: [
          t(
            'You want automatic reminders, recurring invoices and a customer portal free of charge.',
            'Chcete automatické upomínky, pravidelné faktury a klientský portál zdarma.',
            'Chcete automatické upomienky, pravidelné faktúry a klientsky portál zadarmo.'
          ),
          t(
            'You want native apps for iPhone, Android, Windows and Mac.',
            'Chcete nativní aplikace pro iPhone, Android, Windows a Mac.',
            'Chcete natívne aplikácie pre iPhone, Android, Windows a Mac.'
          )
        ],
        switchSteps: [
          t(
            'In Zoho Invoice, export your invoices and customers as CSV or XLS (More → Export in each list).',
            'V Zoho Invoice vyexportujte faktury a zákazníky jako CSV nebo XLS (More → Export v každém seznamu).',
            'V Zoho Invoice vyexportujte faktúry a zákazníkov ako CSV alebo XLS (More → Export v každom zozname).'
          ),
          ...tail
        ]
      }
    }
  ],
  rows: [
    {
      key: 'free',
      label: pick(LABELS.free),
      cells: {
        billanta: pick(BILLANTA.free),
        xero: t('No, 30-day trial', 'Ne, 30denní zkušební verze', 'Nie, 30-dňová skúšobná verzia'),
        quickbooks: t('No, 30-day trial', 'Ne, 30denní zkušební verze', 'Nie, 30-dňová skúšobná verzia'),
        'zoho-invoice': t(
          'Yes, free; yearly invoice quota shown in the app, not published',
          'Ano, zdarma; roční limit faktur se ukáže v aplikaci, zveřejněný není',
          'Áno, zadarmo; ročný limit faktúr sa ukáže v aplikácii, zverejnený nie je'
        )
      },
      good: ['billanta', 'zoho-invoice']
    },
    {
      key: 'entry',
      label: pick(LABELS.entry),
      cells: {
        billanta: pick(entry('EUR')),
        xero: t(
          'US$7/mo Lite (5 invoices and quotes), US$32 Starter (20 invoices)',
          'Lite 7 USD/měs. (5 faktur a nabídek), Starter 32 USD (20 faktur)',
          'Lite 7 USD/mes. (5 faktúr a ponúk), Starter 32 USD (20 faktúr)'
        ),
        quickbooks: t(
          'HK$226/mo, or HK$2,440/yr (Simple Start, 1 user)',
          '226 HKD/měs., nebo 2 440 HKD/rok (Simple Start, 1 uživatel)',
          '226 HKD/mes. alebo 2 440 HKD/rok (Simple Start, 1 používateľ)'
        ),
        'zoho-invoice': t('Free, no paid plan', 'Zdarma, placený tarif nemá', 'Zadarmo, platený plán nemá')
      },
      good: ['zoho-invoice']
    },
    {
      key: 'bank',
      label: pick(LABELS.bank),
      cells: {
        billanta: pick(BILLANTA.bank),
        xero: t(
          'Reconciliation on all plans; direct feeds from HSBC and Hang Seng',
          'Párování ve všech tarifech; přímé napojení na HSBC a Hang Seng',
          'Párovanie vo všetkých plánoch; priame napojenie na HSBC a Hang Seng'
        ),
        quickbooks: t('Automated bank feeds on all plans', 'Automatické napojení na banku ve všech tarifech', 'Automatické napojenie na banku vo všetkých plánoch'),
        'zoho-invoice': NS
      },
      good: ['xero', 'quickbooks']
    },
    {
      key: 'ai',
      label: pick(LABELS.ai),
      cells: {
        billanta: pick(BILLANTA.ai),
        xero: NS,
        quickbooks: t(
          'Intuit Intelligence AI on all plans, limited per month',
          'AI Intuit Intelligence ve všech tarifech, s měsíčním limitem',
          'AI Intuit Intelligence vo všetkých plánoch, s mesačným limitom'
        ),
        'zoho-invoice': NS
      },
      good: ['billanta']
    },
    {
      key: 'voice',
      label: pick(LABELS.voice),
      cells: { billanta: pick(BILLANTA.voice), xero: NS, quickbooks: NS, 'zoho-invoice': NS },
      good: ['billanta']
    },
    {
      key: 'recurring',
      label: pick(LABELS.recurring),
      cells: {
        billanta: pick(BILLANTA.recurring),
        xero: t('Yes, sent automatically if you want', 'Ano, i s automatickým odesláním', 'Áno, aj s automatickým odoslaním'),
        quickbooks: t('From Essentials (HK$334/mo)', 'Od tarifu Essentials (334 HKD/měs.)', 'Od plánu Essentials (334 HKD/mes.)'),
        'zoho-invoice': t('Yes, free', 'Ano, zdarma', 'Áno, zadarmo')
      },
      good: ['zoho-invoice']
    },
    {
      key: 'reminders',
      label: pick(LABELS.reminders),
      cells: {
        billanta: pick(BILLANTA.paidPlans),
        xero: t('Yes, all plans', 'Ano, všechny tarify', 'Áno, všetky plány'),
        quickbooks: t('Yes, all plans', 'Ano, všechny tarify', 'Áno, všetky plány'),
        'zoho-invoice': t('Yes, free', 'Ano, zdarma', 'Áno, zadarmo')
      },
      good: ['zoho-invoice']
    },
    {
      key: 'currencies',
      label: pick(LABELS.currencies),
      cells: {
        billanta: pick(BILLANTA.currenciesEcbCross),
        xero: t('Premium only (US$82/mo)', 'Jen Premium (82 USD/měs.)', 'Len Premium (82 USD/mes.)'),
        quickbooks: t('From Essentials (HK$334/mo)', 'Od tarifu Essentials (334 HKD/měs.)', 'Od plánu Essentials (334 HKD/mes.)'),
        'zoho-invoice': t('No, base currency only', 'Ne, jen základní měna', 'Nie, len základná mena')
      },
      good: ['billanta']
    },
    {
      key: 'fps',
      label: t('FPS QR on the invoice', 'QR kód FPS na faktuře', 'QR kód FPS na faktúre'),
      cells: {
        billanta: t('Not printed yet', 'Zatím se netiskne', 'Zatiaľ sa netlačí'),
        xero: t(
          'Through a third-party app (FPS Payment Collection, with HSBC)',
          'Přes doplněk třetí strany (FPS Payment Collection, s HSBC)',
          'Cez doplnok tretej strany (FPS Payment Collection, s HSBC)'
        ),
        quickbooks: NS,
        'zoho-invoice': NS
      },
      good: ['xero']
    },
    {
      key: 'language',
      label: t('Invoices in Chinese', 'Faktury v čínštině', 'Faktúry v čínštine'),
      cells: {
        billanta: t(
          'No; English and 17 other languages, no Chinese yet',
          'Ne; angličtina a 17 dalších jazyků, čínština zatím ne',
          'Nie; angličtina a 17 ďalších jazykov, čínština zatiaľ nie'
        ),
        xero: NS,
        quickbooks: NS,
        'zoho-invoice': NS
      },
      good: []
    },
    {
      key: 'accounting',
      label: t('Bookkeeping', 'Účetnictví', 'Účtovníctvo'),
      cells: {
        billanta: pick(BILLANTA.accountingNone),
        xero: t('Yes, full accounting', 'Ano, kompletní účetnictví', 'Áno, kompletné účtovníctvo'),
        quickbooks: t('Yes, full accounting', 'Ano, kompletní účetnictví', 'Áno, kompletné účtovníctvo'),
        'zoho-invoice': t('No, invoicing only (Zoho Books is separate)', 'Ne, jen fakturace (Zoho Books je zvlášť)', 'Nie, len fakturácia (Zoho Books je zvlášť)')
      },
      good: ['xero', 'quickbooks']
    },
    {
      key: 'mobile',
      label: pick(LABELS.mobile),
      cells: {
        billanta: pick(BILLANTA.mobile),
        xero: t('Native app', 'Nativní aplikace', 'Natívna aplikácia'),
        quickbooks: t('Free iPhone and Android apps', 'Bezplatné aplikace pro iPhone a Android', 'Bezplatné aplikácie pre iPhone a Android'),
        'zoho-invoice': t('iOS, Android, Windows and Mac apps', 'Aplikace pro iOS, Android, Windows a Mac', 'Aplikácie pre iOS, Android, Windows a Mac')
      },
      good: ['xero', 'quickbooks', 'zoho-invoice']
    },
    {
      key: 'api',
      label: pick(LABELS.api),
      cells: {
        billanta: pick(BILLANTA.paidPlans),
        xero: t('Yes', 'Ano', 'Áno'),
        quickbooks: t('Yes', 'Ano', 'Áno'),
        'zoho-invoice': t('Yes', 'Ano', 'Áno')
      },
      good: []
    }
  ],
  notes: [
    t(
      'Prices per month, read 2026-12. Xero lists its Hong Kong prices in US dollars and bills monthly; QuickBooks in Hong Kong dollars, monthly or yearly. Both run introductory discounts, not shown here. Hong Kong has no VAT.',
      'Ceny za měsíc, zjištěno 2026-12. Xero uvádí ceny pro Hongkong v amerických dolarech a účtuje měsíčně; QuickBooks v hongkongských dolarech, měsíčně nebo ročně. Oba nabízejí úvodní slevy, které zde neuvádíme. Hongkong nemá DPH.',
      'Ceny za mesiac, zistené 2026-12. Xero uvádza ceny pre Hongkong v amerických dolároch a účtuje mesačne; QuickBooks v hongkonských dolároch, mesačne alebo ročne. Obaja ponúkajú úvodné zľavy, ktoré tu neuvádzame. Hongkong nemá DPH.'
    ),
    t(
      'Hong Kong has no local invoicing app that small firms widely choose, so we compare the international apps used there. "–" means the vendor\'s pages do not say.',
      'Hongkong nemá místní fakturační aplikaci, kterou by malé firmy běžně volily, proto srovnáváme mezinárodní aplikace, které se tam používají. „–“ znamená, že to stránky dodavatele neuvádějí.',
      'Hongkong nemá miestnu fakturačnú aplikáciu, ktorú by malé firmy bežne volili, preto porovnávame medzinárodné aplikácie, ktoré sa tam používajú. „–“ znamená, že to stránky dodávateľa neuvádzajú.'
    )
  ]
};
