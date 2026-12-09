/**
 * Singapore. Small firms mostly choose between Xero, QuickBooks and Zoho
 * Books, which all have a Singapore edition with SGD prices, GST F5 support
 * and InvoiceNow (Peppol PINT SG). Billanta has no InvoiceNow, which rules
 * it out for a company that must send invoice data to IRAS through it (new
 * voluntary GST registrants, per the SG pack); the rows say so.
 */
import { BILLANTA, LABELS, SUITS_US, SWITCH_TAIL, notStated, pick, t, entry } from './north-shared';
import type { CompetitorMarket, MarketText } from './types';

const NS = notStated();
const tail = SWITCH_TAIL.map((x) => pick(x));

const INVOICENOW_THEM: MarketText = t(
  'You are a new voluntary GST registrant, or your customers want InvoiceNow e-invoices: Billanta cannot send over InvoiceNow yet.',
  'Jste nově dobrovolně registrovaný plátce GST nebo vaši zákazníci chtějí e-faktury přes InvoiceNow: Billanta přes InvoiceNow zatím posílat neumí.',
  'Ste novo dobrovoľne registrovaný platiteľ GST alebo vaši zákazníci chcú e-faktúry cez InvoiceNow: Billanta cez InvoiceNow zatiaľ posielať nevie.'
);

export const market: CompetitorMarket = {
  country: 'SG',
  comparedAt: '2026-12',
  currency: 'SGD',
  brands: [
    {
      key: 'xero',
      name: 'Xero',
      pricingUrl: 'https://www.xero.com/sg/pricing-plans/',
      sources: [
        'https://www.xero.com/sg/pricing-plans/',
        'https://www.xero.com/sg/accounting-software/',
        'https://www.xero.com/sg/accounting-software/send-invoices/',
        'https://www.xero.com/sg/accounting-software/submit-gst-returns/',
        'https://www.xero.com/sg/guides/singapore-invoicenow-gst/',
        'https://apps.xero.com/sg/app/hitpay',
        'https://central.xero.com/0/article/Export-invoices-and-bills',
        'https://developer.xero.com/'
      ],
      page: {
        lead: t(
          'Xero is full accounting software with a Singapore edition: direct feeds from DBS, OCBC and UOB, InvoiceNow, and a GST F5 return you can submit to IRAS from the app. There is no free plan, Starter sends 20 invoices, and foreign currencies need Premium.',
          'Xero je plnohodnotný účetní software se singapurskou edicí: přímé napojení na DBS, OCBC a UOB, InvoiceNow a přiznání GST F5, které odešlete na IRAS přímo z aplikace. Bezplatný tarif nemá, Starter pošle 20 faktur a cizí měny vyžadují Premium.',
          'Xero je plnohodnotný účtovný softvér so singapurskou edíciou: priame napojenie na DBS, OCBC a UOB, InvoiceNow a priznanie GST F5, ktoré odošlete na IRAS priamo z aplikácie. Bezplatný plán nemá, Starter pošle 20 faktúr a cudzie meny si vyžadujú Premium.'
        ),
        suitsUs: [
          pick(SUITS_US.freeNoCustomerLimit),
          pick(SUITS_US.aiAndVoice),
          t(
            'You bill clients abroad: Billanta invoices in foreign currencies on every plan, Xero only on Premium (S$99 a month).',
            'Fakturujete klientům v zahraničí: Billanta vystaví fakturu v cizí měně v každém tarifu, Xero až v tarifu Premium (99 SGD měsíčně).',
            'Fakturujete klientom v zahraničí: Billanta vystaví faktúru v cudzej mene v každom pláne, Xero až v pláne Premium (99 SGD mesačne).'
          )
        ],
        suitsThem: [
          INVOICENOW_THEM,
          t(
            'You want full bookkeeping and payroll, and to submit the GST F5 return to IRAS straight from the app.',
            'Chcete kompletní účetnictví a mzdy a odesílat přiznání GST F5 na IRAS přímo z aplikace.',
            'Chcete kompletné účtovníctvo a mzdy a odosielať priznanie GST F5 na IRAS priamo z aplikácie.'
          ),
          t(
            'You bank with DBS, OCBC or UOB and want a direct bank feed and a native phone app.',
            'Máte účet u DBS, OCBC nebo UOB a chcete přímé napojení na banku a nativní mobilní aplikaci.',
            'Máte účet v DBS, OCBC alebo UOB a chcete priame napojenie na banku a natívnu mobilnú aplikáciu.'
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
      pricingUrl: 'https://quickbooks.intuit.com/sg/pricing/',
      sources: [
        'https://quickbooks.intuit.com/sg/pricing/',
        'https://quickbooks.intuit.com/sg/online-compare',
        'https://quickbooks.intuit.com/sg/e-invoicing/',
        'https://quickbooks.intuit.com/sg/gst-tracking/',
        'https://quickbooks.intuit.com/learn-support/en-sg/manage-customers-and-income/can-i-put-in-qr-code-for-paynow-on-my-invoices/00/1604697',
        'https://quickbooks.intuit.com/learn-support/en-global/help-article/list-management/export-data-reports-lists-quickbooks-online/L1xleDrLp_ROW_en',
        'https://developer.intuit.com/'
      ],
      page: {
        lead: t(
          'QuickBooks Online is accounting software from Intuit with SGD prices, bank feeds on every plan and IMDA-accredited InvoiceNow that reports each invoice to IRAS. Recurring invoices and foreign currencies start at Essentials, and there is no free plan.',
          'QuickBooks Online je účetní software od Intuitu s cenami v SGD, napojením na banku v každém tarifu a InvoiceNow s akreditací IMDA, který každou fakturu nahlásí IRAS. Pravidelné faktury a cizí měny začínají až u tarifu Essentials a bezplatný tarif chybí.',
          'QuickBooks Online je účtovný softvér od Intuitu s cenami v SGD, napojením na banku v každom pláne a InvoiceNow s akreditáciou IMDA, ktorý každú faktúru nahlási IRAS. Pravidelné faktúry a cudzie meny začínajú až pri pláne Essentials a bezplatný plán chýba.'
        ),
        suitsUs: [
          pick(SUITS_US.freeNoCustomerLimit),
          pick(SUITS_US.aiAndVoice),
          t(
            'You want recurring invoices and foreign currencies without paying for a higher plan: QuickBooks has both from Essentials (S$62.99 a month).',
            'Chcete pravidelné faktury a cizí měny bez placení vyššího tarifu: QuickBooks je má až od tarifu Essentials (62,99 SGD měsíčně).',
            'Chcete pravidelné faktúry a cudzie meny bez platenia vyššieho plánu: QuickBooks ich má až od plánu Essentials (62,99 SGD mesačne).'
          )
        ],
        suitsThem: [
          INVOICENOW_THEM,
          t(
            'You want full bookkeeping with automatic bank feeds and GST figures prepared for your return.',
            'Chcete kompletní účetnictví s automatickým napojením na banku a podklady GST připravené pro přiznání.',
            'Chcete kompletné účtovníctvo s automatickým napojením na banku a podklady GST pripravené na priznanie.'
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
      key: 'zoho-books',
      name: 'Zoho Books',
      pricingUrl: 'https://www.zoho.com/en-sg/books/pricing/',
      sources: [
        'https://www.zoho.com/en-sg/books/pricing/',
        'https://www.zoho.com/en-sg/books/pricing/pricing-comparison.html',
        'https://www.zoho.com/en-sg/books/e-invoicing',
        'https://www.zoho.com/en-sg/books/help/gst/f5-return.html',
        'https://www.zoho.com/blog/books/streamline-payment-collections-singapore-paynow-grabpay.html'
      ],
      page: {
        lead: t(
          'Zoho Books has a Singapore edition with a free plan for up to 1,000 invoices a year while revenue stays under US$50,000. The free plan already has recurring invoices, reminders, a customer portal and the GST F5 return; bank feeds and foreign currencies start at Standard.',
          'Zoho Books má singapurskou edici s bezplatným tarifem až na 1 000 faktur ročně, dokud obrat nepřesáhne 50 000 USD. Už bezplatný tarif má pravidelné faktury, upomínky, klientský portál a přiznání GST F5; napojení na banku a cizí měny začínají u tarifu Standard.',
          'Zoho Books má singapurskú edíciu s bezplatným plánom až na 1 000 faktúr ročne, kým obrat neprekročí 50 000 USD. Už bezplatný plán má pravidelné faktúry, upomienky, klientsky portál a priznanie GST F5; napojenie na banku a cudzie meny začínajú pri pláne Standard.'
        ),
        suitsUs: [
          pick(SUITS_US.aiAndVoice),
          t(
            'You invoice in foreign currencies and want to stay free: Zoho Books needs Standard (S$15 a month) for that, Billanta does it on the free plan.',
            'Fakturujete v cizích měnách a chcete zůstat zdarma: Zoho Books k tomu potřebuje tarif Standard (15 SGD měsíčně), Billanta to umí i v bezplatném.',
            'Fakturujete v cudzích menách a chcete zostať zadarmo: Zoho Books na to potrebuje plán Standard (15 SGD mesačne), Billanta to vie aj v bezplatnom.'
          ),
          t(
            'Your revenue is above US$50,000 a year: Zoho Books\' free plan stops there, Billanta\'s free plan counts documents, not revenue.',
            'Váš obrat je vyšší než 50 000 USD ročně: bezplatný tarif Zoho Books tam končí, bezplatný tarif Billanty počítá doklady, ne obrat.',
            'Váš obrat je vyšší ako 50 000 USD ročne: bezplatný plán Zoho Books tam končí, bezplatný plán Billanty počíta doklady, nie obrat.'
          )
        ],
        suitsThem: [
          INVOICENOW_THEM,
          t(
            'You want bookkeeping and a GST F5 return on a free plan, with up to 1,000 invoices a year.',
            'Chcete účetnictví a přiznání GST F5 v bezplatném tarifu, až s 1 000 fakturami ročně.',
            'Chcete účtovníctvo a priznanie GST F5 v bezplatnom pláne, až s 1 000 faktúrami ročne.'
          ),
          t(
            'You want automatic reminders, recurring invoices and a customer portal free of charge, plus native phone apps.',
            'Chcete automatické upomínky, pravidelné faktury a klientský portál zdarma a k tomu nativní mobilní aplikace.',
            'Chcete automatické upomienky, pravidelné faktúry a klientsky portál zadarmo a k tomu natívne mobilné aplikácie.'
          )
        ],
        switchSteps: [
          t(
            'Export your invoices and customers to CSV or Excel, if your plan allows it.',
            'Vyexportujte faktury a zákazníky do CSV nebo Excelu, pokud to váš tarif dovoluje.',
            'Vyexportujte faktúry a zákazníkov do CSV alebo Excelu, ak to váš plán dovoľuje.'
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
        'zoho-books': t(
          'Up to 1,000 invoices/yr while revenue is under US$50,000; 1 user + accountant',
          'Až 1 000 faktur ročně, dokud je obrat pod 50 000 USD; 1 uživatel + účetní',
          'Až 1 000 faktúr ročne, kým je obrat pod 50 000 USD; 1 používateľ + účtovník'
        )
      },
      good: ['zoho-books']
    },
    {
      key: 'entry',
      label: pick(LABELS.entry),
      cells: {
        billanta: pick(entry('SGD')),
        xero: t(
          'S$42/mo incl. GST, Starter (20 invoices, 5 bills); monthly billing',
          '42 SGD/měs. vč. GST, Starter (20 faktur, 5 přijatých); měsíční platba',
          '42 SGD/mes. vrát. GST, Starter (20 faktúr, 5 prijatých); mesačná platba'
        ),
        quickbooks: t(
          'S$34/mo, or S$366.99/yr (Simple Start, 1 user)',
          '34 SGD/měs., nebo 366,99 SGD/rok (Simple Start, 1 uživatel)',
          '34 SGD/mes. alebo 366,99 SGD/rok (Simple Start, 1 používateľ)'
        ),
        'zoho-books': t(
          'S$15/mo yearly, S$18 monthly (Standard), excl. GST',
          '15 SGD/měs. při roční platbě, 18 SGD měsíčně (Standard), bez GST',
          '15 SGD/mes. pri ročnej platbe, 18 SGD mesačne (Standard), bez GST'
        )
      },
      good: ['billanta']
    },
    {
      key: 'bank',
      label: pick(LABELS.bank),
      cells: {
        billanta: pick(BILLANTA.bank),
        xero: t(
          'Direct feeds from DBS, OCBC, UOB; auto-reconcile from Standard or S$8/mo add-on',
          'Přímé napojení na DBS, OCBC, UOB; automatické párování od Standard nebo za 8 SGD/měs.',
          'Priame napojenie na DBS, OCBC, UOB; automatické párovanie od Standard alebo za 8 SGD/mes.'
        ),
        quickbooks: t('Automated bank feeds on all plans', 'Automatické napojení na banku ve všech tarifech', 'Automatické napojenie na banku vo všetkých plánoch'),
        'zoho-books': t(
          'Reconciliation on Free; bank feeds from Standard',
          'Párování v bezplatném tarifu; napojení na banku od Standard',
          'Párovanie v bezplatnom pláne; napojenie na banku od Standard'
        )
      },
      good: ['xero', 'quickbooks', 'zoho-books']
    },
    {
      key: 'ai',
      label: pick(LABELS.ai),
      cells: {
        billanta: pick(BILLANTA.ai),
        xero: t('Hubdoc document capture included', 'Součástí je Hubdoc pro načítání dokladů', 'Súčasťou je Hubdoc na načítanie dokladov'),
        quickbooks: t(
          'Intuit Intelligence AI on all plans, limited per month',
          'AI Intuit Intelligence ve všech tarifech, s měsíčním limitem',
          'AI Intuit Intelligence vo všetkých plánoch, s mesačným limitom'
        ),
        'zoho-books': t(
          'Document autoscans, also on Free; more for S$12 per 50/mo',
          'Automatické čtení dokladů, i zdarma; další za 12 SGD za 50/měs.',
          'Automatické čítanie dokladov, aj zadarmo; ďalšie za 12 SGD za 50/mes.'
        )
      },
      good: ['billanta', 'zoho-books']
    },
    {
      key: 'voice',
      label: pick(LABELS.voice),
      cells: { billanta: pick(BILLANTA.voice), xero: NS, quickbooks: NS, 'zoho-books': NS },
      good: ['billanta']
    },
    {
      key: 'recurring',
      label: pick(LABELS.recurring),
      cells: {
        billanta: pick(BILLANTA.recurring),
        xero: t('Yes, sent automatically if you want', 'Ano, i s automatickým odesláním', 'Áno, aj s automatickým odoslaním'),
        quickbooks: t('From Essentials (S$62.99/mo)', 'Od tarifu Essentials (62,99 SGD/měs.)', 'Od plánu Essentials (62,99 SGD/mes.)'),
        'zoho-books': t('Yes, also on Free', 'Ano, i zdarma', 'Áno, aj zadarmo')
      },
      good: ['zoho-books']
    },
    {
      key: 'reminders',
      label: pick(LABELS.reminders),
      cells: {
        billanta: pick(BILLANTA.paidPlans),
        xero: t('Yes', 'Ano', 'Áno'),
        quickbooks: t('Yes, all plans', 'Ano, všechny tarify', 'Áno, všetky plány'),
        'zoho-books': t('Yes, also on Free', 'Ano, i zdarma', 'Áno, aj zadarmo')
      },
      good: ['zoho-books']
    },
    {
      key: 'currencies',
      label: pick(LABELS.currencies),
      cells: {
        billanta: pick(BILLANTA.currenciesEcbCross),
        xero: t('Premium only (S$99/mo)', 'Jen Premium (99 SGD/měs.)', 'Len Premium (99 SGD/mes.)'),
        quickbooks: t('From Essentials (S$62.99/mo)', 'Od tarifu Essentials (62,99 SGD/měs.)', 'Od plánu Essentials (62,99 SGD/mes.)'),
        'zoho-books': t('From Standard (S$15/mo)', 'Od tarifu Standard (15 SGD/měs.)', 'Od plánu Standard (15 SGD/mes.)')
      },
      good: ['billanta']
    },
    {
      key: 'invoicenow',
      label: t('InvoiceNow (Peppol)', 'InvoiceNow (Peppol)', 'InvoiceNow (Peppol)'),
      cells: {
        billanta: t(
          'No; Peppol BIS 3.0 file to download only, no PINT SG, nothing sent to IRAS',
          'Ne; jen soubor Peppol BIS 3.0 ke stažení, bez PINT SG, nic se neodesílá na IRAS',
          'Nie; len súbor Peppol BIS 3.0 na stiahnutie, bez PINT SG, nič sa neodosiela na IRAS'
        ),
        xero: t(
          'Yes, send and receive; invoice data passes to IRAS once set up',
          'Ano, odesílání i příjem; po nastavení jdou data faktur na IRAS',
          'Áno, odosielanie aj príjem; po nastavení idú údaje faktúr na IRAS'
        ),
        quickbooks: t(
          'Yes, IMDA-accredited (with Fonoa); each invoice reported to IRAS',
          'Ano, s akreditací IMDA (s Fonoa); každá faktura se hlásí IRAS',
          'Áno, s akreditáciou IMDA (s Fonoa); každá faktúra sa hlási IRAS'
        ),
        'zoho-books': t(
          'Yes, send and receive through an accredited access point',
          'Ano, odesílání i příjem přes akreditovaný přístupový bod',
          'Áno, odosielanie aj príjem cez akreditovaný prístupový bod'
        )
      },
      good: ['xero', 'quickbooks', 'zoho-books']
    },
    {
      key: 'gst',
      label: t('GST F5 return', 'Přiznání GST F5', 'Priznanie GST F5'),
      cells: {
        billanta: t(
          'F5 box figures to copy into myTax Portal; no filing',
          'Hodnoty řádků F5 k přepsání do myTax Portal; samo nepodává',
          'Hodnoty riadkov F5 na prepísanie do myTax Portal; samo nepodáva'
        ),
        xero: t('Filled in and submitted to IRAS from Xero', 'Vyplní a odešle na IRAS přímo z Xero', 'Vyplní a odošle na IRAS priamo z Xero'),
        quickbooks: t(
          'GST worked out and summarised for your return; you file in myTax',
          'Spočítá GST a připraví přehled pro přiznání; podáváte v myTax',
          'Vypočíta GST a pripraví prehľad na priznanie; podávate v myTax'
        ),
        'zoho-books': t(
          'F5 generated, also on Free; exported and submitted by you',
          'Vygeneruje F5, i zdarma; exportujete a podáte sami',
          'Vygeneruje F5, aj zadarmo; exportujete a podáte sami'
        )
      },
      good: ['xero']
    },
    {
      key: 'accounting',
      label: t('Bookkeeping', 'Účetnictví', 'Účtovníctvo'),
      cells: {
        billanta: pick(BILLANTA.accountingNone),
        xero: t('Yes, full accounting and payroll', 'Ano, kompletní účetnictví a mzdy', 'Áno, kompletné účtovníctvo a mzdy'),
        quickbooks: t('Yes, full accounting', 'Ano, kompletní účetnictví', 'Áno, kompletné účtovníctvo'),
        'zoho-books': t('Yes, also on Free', 'Ano, i zdarma', 'Áno, aj zadarmo')
      },
      good: ['xero', 'quickbooks', 'zoho-books']
    },
    {
      key: 'paynow',
      label: t('PayNow payment', 'Platba přes PayNow', 'Platba cez PayNow'),
      cells: {
        billanta: t('PayNow QR not printed yet', 'QR PayNow se zatím netiskne', 'QR PayNow sa zatiaľ netlačí'),
        xero: t('Through third-party apps (e.g. HitPay)', 'Přes doplňky třetích stran (např. HitPay)', 'Cez doplnky tretích strán (napr. HitPay)'),
        quickbooks: t(
          'No built-in QR; a static QR image can be attached',
          'Vestavěný QR nemá; lze přiložit statický obrázek QR',
          'Zabudovaný QR nemá; dá sa priložiť statický obrázok QR'
        ),
        'zoho-books': t('Via Stripe on the online payment page', 'Přes Stripe na stránce online platby', 'Cez Stripe na stránke online platby')
      },
      good: ['zoho-books']
    },
    {
      key: 'mobile',
      label: pick(LABELS.mobile),
      cells: {
        billanta: pick(BILLANTA.mobile),
        xero: t('Free iOS and Android app', 'Bezplatná aplikace pro iOS a Android', 'Bezplatná aplikácia pre iOS a Android'),
        quickbooks: t('Free iPhone and Android apps', 'Bezplatné aplikace pro iPhone a Android', 'Bezplatné aplikácie pre iPhone a Android'),
        'zoho-books': t('Mobile and desktop apps', 'Mobilní a desktopové aplikace', 'Mobilné a desktopové aplikácie')
      },
      good: ['xero', 'quickbooks', 'zoho-books']
    },
    {
      key: 'api',
      label: pick(LABELS.api),
      cells: {
        billanta: pick(BILLANTA.paidPlans),
        xero: t('Yes', 'Ano', 'Áno'),
        quickbooks: t('Yes', 'Ano', 'Áno'),
        'zoho-books': t('Yes, 1,000 requests/day even on Free', 'Ano, 1 000 požadavků/den i zdarma', 'Áno, 1 000 požiadaviek/deň aj zadarmo')
      },
      good: ['zoho-books']
    }
  ],
  notes: [
    t(
      'Prices per month, read 2026-12. Xero: incl. GST, monthly billing only. Zoho Books: excl. GST, yearly billing (monthly in brackets). QuickBooks: monthly or yearly, GST not stated. Introductory discounts are not shown.',
      'Ceny za měsíc, zjištěno 2026-12. Xero: vč. GST, jen měsíční platba. Zoho Books: bez GST, roční platba (měsíční v závorce). QuickBooks: měsíčně nebo ročně, GST neuvádí. Úvodní slevy neuvádíme.',
      'Ceny za mesiac, zistené 2026-12. Xero: vrát. GST, len mesačná platba. Zoho Books: bez GST, ročná platba (mesačná v zátvorke). QuickBooks: mesačne alebo ročne, GST neuvádza. Úvodné zľavy neuvádzame.'
    ),
    t(
      'Since 2025-11 new companies that register for GST voluntarily, and since 2026-04 all new voluntary GST registrants, must send invoice data to IRAS through InvoiceNow. Billanta does not support InvoiceNow yet. "–" means the vendor\'s pages do not say.',
      'Od 2025-11 musí nové firmy, které se dobrovolně registrují k GST, a od 2026-04 všichni noví dobrovolně registrovaní plátci GST posílat data faktur na IRAS přes InvoiceNow. Billanta InvoiceNow zatím nepodporuje. „–“ znamená, že to stránky dodavatele neuvádějí.',
      'Od 2025-11 musia nové firmy, ktoré sa dobrovoľne registrujú na GST, a od 2026-04 všetci noví dobrovoľne registrovaní platitelia GST posielať údaje faktúr na IRAS cez InvoiceNow. Billanta InvoiceNow zatiaľ nepodporuje. „–“ znamená, že to stránky dodávateľa neuvádzajú.'
    )
  ]
};
