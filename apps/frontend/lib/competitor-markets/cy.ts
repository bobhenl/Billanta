/**
 * Cyprus. Few invoicing apps are built for Cyprus: Epsilon Smart (Epsilon
 * Net, Greek) is the one with a public price list. Cypriot freelancers and
 * small firms otherwise pick from the international apps sold there, so
 * those make up the rest of the table. Xero quotes its Global plans in US
 * dollars; QuickBooks shows euro prices to Cypriot visitors.
 */
import type { CompetitorMarket, MarketText } from './types';
import { BILLANTA, LABELS, SUITS_US, SWITCH_TAIL, notStated, pick, t, entry } from './north-shared';

const NS = notStated();
const tail = SWITCH_TAIL.map((x) => pick(x));

const EPC_QR = t(
  'You want an EPC QR code on every euro invoice, so customers pay by scanning it in their banking app.',
  'Chcete na každé faktuře v eurech QR kód EPC, aby ji odběratel zaplatil naskenováním v bankovní aplikaci.',
  'Chcete na každej faktúre v eurách QR kód EPC, aby ju odberateľ zaplatil naskenovaním v bankovej aplikácii.'
);

const UBL = t(
  'You need a Peppol BIS 3.0 (UBL) file of the invoice, for example for a public-sector customer.',
  'Potřebujete fakturu jako soubor Peppol BIS 3.0 (UBL), třeba pro odběratele z veřejného sektoru.',
  'Potrebujete faktúru ako súbor Peppol BIS 3.0 (UBL), napríklad pre odberateľa z verejného sektora.'
);

const GREEK = t(
  'Your customers expect invoices in Greek.',
  'Vaši odběratelé čekají faktury v řečtině.',
  'Vaši odberatelia očakávajú faktúry v gréčtine.'
);

const suits = (x: (typeof SUITS_US)[keyof typeof SUITS_US]): MarketText => pick(x);

export const market: CompetitorMarket = {
  country: 'CY',
  comparedAt: '2026-12',
  currency: 'EUR',
  brands: [
    {
      key: 'epsilon-smart',
      name: 'Epsilon Smart',
      pricingUrl: 'https://epsilonsmart.cy/en/subscriptions',
      sources: ['https://epsilonsmart.cy/en/subscriptions', 'https://epsilonsmart.cy/en/features', 'https://epsilonsmart.cy/en/faq'],
      page: {
        lead: t(
          'Epsilon Smart is the Cypriot edition of a Greek web app for issuing invoices and receipts, made by Epsilon Net. It links to the accountant’s Epsilon software and adds customers, expenses, a calendar and, in higher editions, stock. Billanta is an invoicing app with AI receipt reading, invoices by voice or message and a free plan.',
          'Epsilon Smart je kyperská verze řecké webové aplikace na vystavování faktur a účtenek od Epsilon Net. Propojí se s účetním programem Epsilon u vaší účetní a přidává evidenci odběratelů, výdajů, kalendář a ve vyšších verzích i sklad. Billanta je fakturační aplikace s AI čtením účtenek, fakturou hlasem nebo zprávou a bezplatným tarifem.',
          'Epsilon Smart je cyperská verzia gréckej webovej aplikácie na vystavovanie faktúr a pokladničných dokladov od Epsilon Net. Prepojí sa s účtovným programom Epsilon u vášho účtovníka a pridáva evidenciu odberateľov, výdavkov, kalendár a vo vyšších verziách aj sklad. Billanta je fakturačná aplikácia s AI čítaním bločkov, faktúrou hlasom alebo správou a bezplatným plánom.'
        ),
        suitsUs: [
          suits(SUITS_US.freeNoCustomerLimit),
          t(
            'You invoice in foreign currencies. Epsilon Smart’s FAQ says it does not cover them; Billanta fills in the ECB rate.',
            'Fakturujete v cizích měnách. Podle FAQ Epsilon Smart cizí měny nepodporuje; Billanta doplní kurz ECB.',
            'Fakturujete v cudzích menách. Podľa FAQ Epsilon Smart cudzie meny nepodporuje; Billanta doplní kurz ECB.'
          ),
          EPC_QR,
          suits(SUITS_US.aiAndVoice)
        ],
        suitsThem: [
          GREEK,
          t(
            'Your accountant uses Epsilon software and you want your invoices to flow into it automatically.',
            'Vaše účetní pracuje v programu Epsilon a chcete, aby do něj faktury proudily samy.',
            'Váš účtovník pracuje v programe Epsilon a chcete, aby doň faktúry prúdili samy.'
          ),
          t(
            'You want a native iOS and Android app, or you run a shop and need quick sales and stock in the same app.',
            'Chcete nativní aplikaci pro iOS a Android, nebo máte obchod a potřebujete rychlý prodej a sklad v jedné aplikaci.',
            'Chcete natívnu aplikáciu pre iOS a Android, alebo máte obchod a potrebujete rýchly predaj a sklad v jednej aplikácii.'
          )
        ],
        switchSteps: [
          t(
            'Export your customers and invoices to CSV or Excel, if your plan allows it. Epsilon Smart also offers an export file of items, services and transactions for your accountant.',
            'Vyexportujte odběratele a faktury do CSV nebo Excelu, pokud to váš tarif umožňuje. Epsilon Smart nabízí i exportní soubor položek, služeb a pohybů pro účetní.',
            'Vyexportujte odberateľov a faktúry do CSV alebo Excelu, ak to váš plán umožňuje. Epsilon Smart ponúka aj exportný súbor položiek, služieb a pohybov pre účtovníka.'
          ),
          ...tail
        ]
      }
    },
    {
      key: 'xero',
      name: 'Xero',
      pricingUrl: 'https://www.xero.com/pricing-plans/',
      sources: [
        'https://www.xero.com/pricing-plans/',
        'https://www.xero.com/accounting-software/send-invoices/',
        'https://developer.xero.com/',
        'https://central.xero.com/0/article/Export-invoices-and-bills'
      ],
      page: {
        lead: t(
          'Xero is full accounting software from New Zealand. Cyprus gets its Global plans, priced in US dollars and billed monthly. It reconciles bank transactions and reads documents on every plan, but the cheaper plans cap the number of invoices. Billanta does invoicing only, with a free plan and prices in euro.',
          'Xero je kompletní účetní software z Nového Zélandu. Na Kypru platí jeho plány Global v amerických dolarech s měsíční platbou. Ve všech plánech páruje bankovní pohyby a čte doklady, levnější plány ale omezují počet faktur. Billanta umí jen fakturaci, zato s bezplatným tarifem a cenami v eurech.',
          'Xero je kompletný účtovný softvér z Nového Zélandu. Na Cypre platia jeho plány Global v amerických dolároch s mesačnou platbou. Vo všetkých plánoch páruje bankové pohyby a číta doklady, lacnejšie plány však obmedzujú počet faktúr. Billanta robí len fakturáciu, zato s bezplatným plánom a cenami v eurách.'
        ),
        suitsUs: [
          suits(SUITS_US.freeNoCustomerLimit),
          t(
            'You invoice in foreign currencies and do not want to pay for Xero Premium (US$82/mo), the only Global plan that lists them.',
            'Fakturujete v cizích měnách a nechcete platit Xero Premium (82 USD/měs.), jediný plán Global, který je uvádí.',
            'Fakturujete v cudzích menách a nechcete platiť Xero Premium (82 USD/mes.), jediný plán Global, ktorý ich uvádza.'
          ),
          suits(SUITS_US.aiAndVoice),
          EPC_QR
        ],
        suitsThem: [
          t(
            'You want full bookkeeping and bank reconciliation in one place, not just invoices.',
            'Chcete kompletní účetnictví a párování s bankou na jednom místě, ne jen faktury.',
            'Chcete kompletné účtovníctvo a párovanie s bankou na jednom mieste, nie len faktúry.'
          ),
          t(
            'You want a native mobile app and a large marketplace of connected apps (Xero lists over 1,000).',
            'Chcete nativní mobilní aplikaci a velký obchod s propojenými aplikacemi (Xero jich uvádí přes 1 000).',
            'Chcete natívnu mobilnú aplikáciu a veľký obchod s prepojenými aplikáciami (Xero ich uvádza vyše 1 000).'
          ),
          t(
            'Your accountant already works in Xero.',
            'Vaše účetní už v Xero pracuje.',
            'Váš účtovník už v Xero pracuje.'
          )
        ],
        switchSteps: [
          t(
            'In Xero, export your invoices as a CSV file (Xero’s help describes how), and your contacts too if your plan allows it.',
            'V Xero vyexportujte faktury do souboru CSV (postup popisuje nápověda Xero) a kontakty také, pokud to váš plán umožňuje.',
            'V Xero vyexportujte faktúry do súboru CSV (postup opisuje pomocník Xero) a kontakty tiež, ak to váš plán umožňuje.'
          ),
          ...tail
        ]
      }
    },
    {
      key: 'quickbooks',
      name: 'QuickBooks Online',
      pricingUrl: 'https://quickbooks.intuit.com/global/pricing/',
      sources: [
        'https://quickbooks.intuit.com/global/pricing/',
        'https://developer.intuit.com/app/developer/qbo/docs/get-started',
        'https://quickbooks.intuit.com/learn-support/en-global/help-article/list-management/export-data-reports-lists-quickbooks-online/L1xleDrLp_ROW_en'
      ],
      page: {
        lead: t(
          'QuickBooks Online is Intuit’s accounting software. Cyprus gets the Global edition with euro prices. Every plan has automated bank feeds and a free mobile app; recurring invoices and foreign currencies start above Simple Start. Billanta does invoicing only, with a free plan.',
          'QuickBooks Online je účetní software od Intuitu. Na Kypru se prodává verze Global s cenami v eurech. Každý plán má automatické bankovní napojení a mobilní aplikaci zdarma; pravidelné faktury a cizí měny jsou až nad plánem Simple Start. Billanta umí jen fakturaci, zato s bezplatným tarifem.',
          'QuickBooks Online je účtovný softvér od Intuitu. Na Cypre sa predáva verzia Global s cenami v eurách. Každý plán má automatické bankové napojenie a mobilnú aplikáciu zadarmo; pravidelné faktúry a cudzie meny sú až nad plánom Simple Start. Billanta robí len fakturáciu, zato s bezplatným plánom.'
        ),
        suitsUs: [
          suits(SUITS_US.freeNoCustomerLimit),
          t(
            'You want recurring invoices and foreign currencies on a cheap plan; QuickBooks Simple Start (€23/mo) lists neither.',
            'Chcete pravidelné faktury a cizí měny i v levném tarifu; QuickBooks Simple Start (23 €/měs.) neuvádí ani jedno.',
            'Chcete pravidelné faktúry a cudzie meny aj v lacnom pláne; QuickBooks Simple Start (23 €/mes.) neuvádza ani jedno.'
          ),
          suits(SUITS_US.aiAndVoice),
          EPC_QR
        ],
        suitsThem: [
          t(
            'You want bookkeeping with automated bank feeds on every plan.',
            'Chcete účetnictví s automatickým napojením na banku v každém plánu.',
            'Chcete účtovníctvo s automatickým napojením na banku v každom pláne.'
          ),
          t(
            'You want a native mobile app, included at no extra cost.',
            'Chcete nativní mobilní aplikaci bez příplatku.',
            'Chcete natívnu mobilnú aplikáciu bez príplatku.'
          ),
          t(
            'Your accountant should work in the same books; every plan includes accountant access.',
            'Vaše účetní má pracovat ve stejném účetnictví; přístup pro účetní je v každém plánu.',
            'Váš účtovník má pracovať v tom istom účtovníctve; prístup pre účtovníka je v každom pláne.'
          )
        ],
        switchSteps: [
          t(
            'In QuickBooks, run the invoice list report and export it to Excel, then export your customer list the same way (QuickBooks’ help describes both).',
            'V QuickBooks spusťte přehled faktur a vyexportujte ho do Excelu, stejně tak seznam odběratelů (oba postupy popisuje nápověda QuickBooks).',
            'V QuickBooks spustite prehľad faktúr a vyexportujte ho do Excelu, rovnako aj zoznam odberateľov (oba postupy opisuje pomocník QuickBooks).'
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
        'https://www.zoho.com/invoice/kb/general/invoices-creation-free.html',
        'https://www.zoho.com/invoice/help/settings/currencies.html',
        'https://www.zoho.com/invoice/whats-new.html',
        'https://www.zoho.com/invoice/mobile-apps/',
        'https://www.zoho.com/invoice/api/v3/introduction/',
        'https://www.zoho.com/invoice/kb/invoices/inv-impexp.html'
      ],
      page: {
        lead: t(
          'Zoho Invoice is a free invoicing app from Zoho. It has recurring invoices, reminders, foreign currencies, a client portal and mobile apps, and since 2026 it can work in Greek. The number of invoices is capped by a yearly limit that Zoho does not publish on its price page. Billanta adds AI receipt reading, invoices by voice or message and bank statement matching.',
          'Zoho Invoice je bezplatná fakturační aplikace od Zoho. Má pravidelné faktury, upomínky, cizí měny, klientský portál i mobilní aplikace a od roku 2026 umí řecky. Počet faktur hlídá roční limit, který Zoho na stránce s cenami neuvádí. Billanta k tomu přidává AI čtení účtenek, fakturu hlasem nebo zprávou a párování bankovních výpisů.',
          'Zoho Invoice je bezplatná fakturačná aplikácia od Zoho. Má pravidelné faktúry, upomienky, cudzie meny, klientsky portál aj mobilné aplikácie a od roku 2026 vie po grécky. Počet faktúr stráži ročný limit, ktorý Zoho na stránke s cenami neuvádza. Billanta k tomu pridáva AI čítanie bločkov, faktúru hlasom alebo správou a párovanie bankových výpisov.'
        ),
        suitsUs: [
          suits(SUITS_US.aiAndVoice),
          t(
            'You want payments matched from your bank statement (camt.053, MT940, OFX or CSV) on a paid plan.',
            'Chcete párovat platby z bankovního výpisu (camt.053, MT940, OFX nebo CSV) v placeném tarifu.',
            'Chcete párovať platby z bankového výpisu (camt.053, MT940, OFX alebo CSV) v platenom pláne.'
          ),
          EPC_QR,
          UBL
        ],
        suitsThem: [
          t(
            'You want everything free, with no paid tier to grow into.',
            'Chcete mít všechno zdarma a žádný placený tarif neřešit.',
            'Chcete mať všetko zadarmo a žiadny platený plán neriešiť.'
          ),
          GREEK,
          t(
            'You want native apps for iOS, Android and Windows.',
            'Chcete nativní aplikace pro iOS, Android a Windows.',
            'Chcete natívne aplikácie pre iOS, Android a Windows.'
          )
        ],
        switchSteps: [
          t(
            'In Zoho Invoice, open Invoices and then Customers and choose More → Export; save each as CSV or XLS.',
            'V Zoho Invoice otevřete Faktury a pak Zákazníky a zvolte Více → Export; obojí uložte jako CSV nebo XLS.',
            'V Zoho Invoice otvorte Faktúry a potom Zákazníkov a zvoľte Viac → Export; oboje uložte ako CSV alebo XLS.'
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
        'epsilon-smart': t('No, 1 month free', 'Ne, 1 měsíc zdarma', 'Nie, 1 mesiac zadarmo'),
        xero: t('No, 30-day trial', 'Ne, 30denní zkušební verze', 'Nie, 30-dňová skúšobná verzia'),
        quickbooks: t('No, 30-day trial', 'Ne, 30denní zkušební verze', 'Nie, 30-dňová skúšobná verzia'),
        'zoho-invoice': t(
          'Yes, all of it; yearly invoice limit not published',
          'Ano, celé; roční limit faktur není zveřejněný',
          'Áno, celé; ročný limit faktúr nie je zverejnený'
        )
      },
      good: ['billanta', 'zoho-invoice']
    },
    {
      key: 'entry',
      label: pick(LABELS.entry),
      cells: {
        billanta: pick(entry('EUR')),
        'epsilon-smart': t(
          '€12/mo (Retail); €15/mo for services (Standard)',
          '12 €/měs. (Retail); 15 €/měs. pro služby (Standard)',
          '12 €/mes. (Retail); 15 €/mes. pre služby (Standard)'
        ),
        xero: t(
          'US$7/mo (Lite, 5 invoices and quotes); Starter US$32/mo',
          '7 USD/měs. (Lite, 5 faktur a nabídek); Starter 32 USD/měs.',
          '7 USD/mes. (Lite, 5 faktúr a ponúk); Starter 32 USD/mes.'
        ),
        quickbooks: t('€23/mo (Simple Start)', '23 €/měs. (Simple Start)', '23 €/mes. (Simple Start)'),
        'zoho-invoice': t('Free', 'Zdarma', 'Zadarmo')
      },
      good: ['zoho-invoice']
    },
    {
      key: 'language',
      label: t('Invoices in Greek', 'Faktury v řečtině', 'Faktúry v gréčtine'),
      cells: {
        billanta: t(
          'No; English and 17 other languages, not Greek',
          'Ne; angličtina a 17 dalších jazyků, řečtina ne',
          'Nie; angličtina a 17 ďalších jazykov, gréčtina nie'
        ),
        'epsilon-smart': t('Yes, English form too', 'Ano, i anglický formulář', 'Áno, aj anglický formulár'),
        xero: NS,
        quickbooks: NS,
        'zoho-invoice': t('Yes, since 2026', 'Ano, od roku 2026', 'Áno, od roku 2026')
      },
      good: ['epsilon-smart', 'zoho-invoice']
    },
    {
      key: 'bank',
      label: pick(LABELS.bank),
      cells: {
        billanta: pick(BILLANTA.bank),
        'epsilon-smart': NS,
        xero: t('Bank reconciliation on every plan', 'Párování s bankou v každém plánu', 'Párovanie s bankou v každom pláne'),
        quickbooks: t('Automated bank feeds on every plan', 'Automatické napojení na banku v každém plánu', 'Automatické napojenie na banku v každom pláne'),
        'zoho-invoice': NS
      },
      good: ['xero', 'quickbooks']
    },
    {
      key: 'ai',
      label: pick(LABELS.ai),
      cells: {
        billanta: pick(BILLANTA.ai),
        'epsilon-smart': NS,
        xero: t('Smart Document Capture, every plan', 'Smart Document Capture v každém plánu', 'Smart Document Capture v každom pláne'),
        quickbooks: NS,
        'zoho-invoice': NS
      },
      good: ['billanta', 'xero']
    },
    {
      key: 'voice',
      label: pick(LABELS.voice),
      cells: { billanta: pick(BILLANTA.voice), 'epsilon-smart': NS, xero: NS, quickbooks: NS, 'zoho-invoice': NS },
      good: ['billanta']
    },
    {
      key: 'recurring',
      label: pick(LABELS.recurring),
      cells: {
        billanta: pick(BILLANTA.recurring),
        'epsilon-smart': NS,
        xero: t('Yes', 'Ano', 'Áno'),
        quickbooks: t('From Essentials, not in Simple Start', 'Od Essentials, v Simple Start ne', 'Od Essentials, v Simple Start nie'),
        'zoho-invoice': t('Yes, free', 'Ano, zdarma', 'Áno, zadarmo')
      },
      good: ['billanta', 'zoho-invoice']
    },
    {
      key: 'reminders',
      label: pick(LABELS.reminders),
      cells: {
        billanta: pick(BILLANTA.paidPlans),
        'epsilon-smart': NS,
        xero: t('Yes', 'Ano', 'Áno'),
        quickbooks: t('Yes', 'Ano', 'Áno'),
        'zoho-invoice': t('Yes, free', 'Ano, zdarma', 'Áno, zadarmo')
      },
      good: ['zoho-invoice']
    },
    {
      key: 'currencies',
      label: pick(LABELS.currencies),
      cells: {
        billanta: pick(BILLANTA.currenciesEcb),
        'epsilon-smart': t('No (per its FAQ)', 'Ne (podle FAQ)', 'Nie (podľa FAQ)'),
        xero: t('Premium only (US$82/mo)', 'Jen Premium (82 USD/měs.)', 'Len Premium (82 USD/mes.)'),
        quickbooks: t('From Essentials, not in Simple Start', 'Od Essentials, v Simple Start ne', 'Od Essentials, v Simple Start nie'),
        'zoho-invoice': t('Yes, rates can be fetched automatically', 'Ano, kurzy umí stáhnout samo', 'Áno, kurzy vie stiahnuť samo')
      },
      good: ['billanta', 'zoho-invoice']
    },
    {
      key: 'qr',
      label: pick(LABELS.qr),
      cells: { billanta: pick(BILLANTA.qrEpc), 'epsilon-smart': NS, xero: NS, quickbooks: NS, 'zoho-invoice': NS },
      good: ['billanta']
    },
    {
      key: 'einvoice',
      label: pick(LABELS.einvoice),
      cells: { billanta: pick(BILLANTA.einvoiceFile), 'epsilon-smart': NS, xero: NS, quickbooks: NS, 'zoho-invoice': NS },
      good: []
    },
    {
      key: 'accounting',
      label: pick(LABELS.accounting),
      cells: {
        billanta: pick(BILLANTA.accountingNone),
        'epsilon-smart': t(
          'Income and expenses; data goes to your accountant’s Epsilon software',
          'Příjmy a výdaje; data jdou do programu Epsilon u účetní',
          'Príjmy a výdavky; dáta idú do programu Epsilon u účtovníka'
        ),
        xero: t('Full bookkeeping', 'Kompletní účetnictví', 'Kompletné účtovníctvo'),
        quickbooks: t('Full bookkeeping', 'Kompletní účetnictví', 'Kompletné účtovníctvo'),
        'zoho-invoice': t('No, invoicing and expenses only', 'Ne, jen faktury a výdaje', 'Nie, len faktúry a výdavky')
      },
      good: ['xero', 'quickbooks']
    },
    {
      key: 'api',
      label: pick(LABELS.api),
      cells: {
        billanta: pick(BILLANTA.paidPlans),
        'epsilon-smart': NS,
        xero: t('Yes', 'Ano', 'Áno'),
        quickbooks: t('Yes', 'Ano', 'Áno'),
        'zoho-invoice': t('Yes, free', 'Ano, zdarma', 'Áno, zadarmo')
      },
      good: ['zoho-invoice']
    },
    {
      key: 'mobile',
      label: pick(LABELS.mobile),
      cells: {
        billanta: pick(BILLANTA.mobile),
        'epsilon-smart': t('iOS and Android app', 'Aplikace pro iOS a Android', 'Aplikácia pre iOS a Android'),
        xero: t('Xero Accounting app', 'Aplikace Xero Accounting', 'Aplikácia Xero Accounting'),
        quickbooks: t('Free mobile app', 'Mobilní aplikace zdarma', 'Mobilná aplikácia zadarmo'),
        'zoho-invoice': t('iOS, Android and Windows apps', 'Aplikace pro iOS, Android a Windows', 'Aplikácie pre iOS, Android a Windows')
      },
      good: ['epsilon-smart', 'xero', 'quickbooks', 'zoho-invoice']
    },
    {
      key: 'history',
      label: pick(LABELS.history),
      cells: { billanta: pick(BILLANTA.yes), 'epsilon-smart': NS, xero: NS, quickbooks: NS, 'zoho-invoice': NS },
      good: ['billanta']
    }
  ],
  notes: [
    t(
      'Prices per month, read 2026-12. Epsilon Smart: yearly billing, excl. VAT. QuickBooks: monthly billing (yearly billing is a little cheaper). Xero bills monthly and quotes its Global plans in US dollars. Neither Xero nor QuickBooks says whether VAT is included. Introductory discounts are left out.',
      'Ceny za měsíc, zjištěno 2026-12. Epsilon Smart: roční platba, bez DPH. QuickBooks: měsíční platba (roční vyjde o něco levněji). Xero účtuje měsíčně a plány Global uvádí v amerických dolarech. Xero ani QuickBooks neuvádějí, zda je v ceně DPH. Úvodní slevy nezapočítáváme.',
      'Ceny za mesiac, zistené 2026-12. Epsilon Smart: ročná platba, bez DPH. QuickBooks: mesačná platba (ročná vyjde o niečo lacnejšie). Xero účtuje mesačne a plány Global uvádza v amerických dolároch. Xero ani QuickBooks neuvádzajú, či je v cene DPH. Úvodné zľavy nezapočítavame.'
    ),
    t(
      'Few invoicing apps are built for Cyprus. Epsilon Smart is the one we found with a public price list, so the other columns are international apps sold in Cyprus.',
      'Fakturačních aplikací přímo pro Kypr je málo. Epsilon Smart je jediná, kterou jsme našli s veřejným ceníkem, ostatní sloupce jsou proto mezinárodní aplikace prodávané na Kypru.',
      'Fakturačných aplikácií priamo pre Cyprus je málo. Epsilon Smart je jediná, ktorú sme našli s verejným cenníkom, ostatné stĺpce sú preto medzinárodné aplikácie predávané na Cypre.'
    ),
    t(
      '“–” means the vendor’s pages do not say.',
      '„–“ znamená, že to stránky dodavatele neuvádějí.',
      '„–“ znamená, že to stránky dodávateľa neuvádzajú.'
    )
  ]
};
