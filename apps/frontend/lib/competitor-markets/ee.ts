/**
 * Estonia: Merit Aktiva (the most common small-company accounting program),
 * SimplBooks (its MINI package is invoicing only) and SmartAccounts. All
 * three are bookkeeping programs with invoicing inside; there is no popular
 * invoicing-only app to compare instead. Read 2026-12, prices without VAT.
 */
import type { CompetitorMarket } from './types';
import { BILLANTA, LABELS, SUITS_US, SWITCH_TAIL, notStated, pick, t, entry } from './north-shared';

const LOCAL = 'et' as const;
const NS = notStated(LOCAL);
const tail = SWITCH_TAIL.map((x) => pick(x, LOCAL));

const exportGeneric = (name: string) =>
  t(
    `Export your invoices and customers from ${name} to CSV or Excel, if your plan allows it.`,
    `Exportujte faktury a odběratele z ${name} do CSV nebo Excelu, pokud to váš tarif umožňuje.`,
    `Exportujte faktúry a odberateľov z ${name} do CSV alebo Excelu, ak to váš plán umožňuje.`,
    `Ekspordi arved ja kliendid programmist ${name} CSV- või Exceli faili, kui sinu pakett seda lubab.`
  );

const notEstonian = t(
  'You need invoices in Estonian. Billanta does not print Estonian invoices yet.',
  'Potřebujete faktury v estonštině. Billanta je zatím netiskne.',
  'Potrebujete faktúry v estónčine. Billanta ich zatiaľ netlačí.',
  'Vajad eestikeelseid arveid. Billanta neid veel ei koosta.'
);

export const market: CompetitorMarket = {
  country: 'EE',
  comparedAt: '2026-12',
  currency: 'EUR',
  brands: [
    {
      key: 'merit-aktiva',
      name: 'Merit Aktiva',
      pricingUrl: 'https://www.merit.ee/merit-aktiva/hinnad/',
      sources: [
        'https://www.merit.ee/merit-aktiva/hinnad/',
        'https://www.merit.ee/wp-content/uploads/2026/10/hinnakirja-muudatused-2026.docx.pdf',
        'https://www.merit.ee/en/merit-aktiva/pricing/',
        'https://www.merit.ee/en/merit-aktiva/for-entrepreneurs/',
        'https://www.merit.ee/juhend/muud/Sales_invoices.pdf',
        'https://www.merit.ee/juhend/muud/Aktiva_earve_operaatorite_kokkuvottev_tabel.pdf',
        'https://api.merit.ee/'
      ],
      page: {
        lead: t(
          'Merit Aktiva is a full Estonian accounting program: sales and purchase invoices, bank, general ledger and VAT, with payroll as a separate product. It sends Estonian e-invoices (e-arve), prints Estonian, English, Finnish and Russian invoices and fills in the reference number. Billanta does invoicing only, and it is free to start.',
          'Merit Aktiva je plnohodnotný estonský účetní program: vydané i přijaté faktury, banka, hlavní kniha a DPH, mzdy jako samostatný produkt. Posílá estonské e-faktury (e-arve), tiskne faktury v estonštině, angličtině, finštině a ruštině a doplní referenční číslo. Billanta umí jen fakturaci, zato začít můžete zdarma.',
          'Merit Aktiva je plnohodnotný estónsky účtovný program: vydané aj prijaté faktúry, banka, hlavná kniha a DPH, mzdy ako samostatný produkt. Posiela estónske e-faktúry (e-arve), tlačí faktúry v estónčine, angličtine, fínčine a ruštine a doplní referenčné číslo. Billanta vie len fakturáciu, zato začať môžete zadarmo.',
          'Merit Aktiva on täismahus Eesti raamatupidamisprogramm: müügi- ja ostuarved, pank, pearaamat ja käibemaks, palk eraldi tootena. See saadab e-arveid, koostab arveid eesti, inglise, soome ja vene keeles ning lisab viitenumbri. Billanta teeb ainult arveldust, aga alustada saab tasuta.'
        ),
        suitsUs: [
          t(
            'You only need invoicing and do not want to pay €19 a month for a bookkeeping program you leave to your accountant.',
            'Potřebujete jen fakturaci a nechcete platit 19 € měsíčně za účetní program, který stejně necháte na účetní.',
            'Potrebujete len fakturáciu a nechcete platiť 19 € mesačne za účtovný program, ktorý aj tak necháte na účtovníka.',
            'Vajad ainult arveid ega taha maksta 19 € kuus raamatupidamisprogrammi eest, mida niikuinii raamatupidaja kasutab.'
          ),
          pick(SUITS_US.freeNoCustomerLimit, LOCAL),
          pick(SUITS_US.aiAndVoice, LOCAL),
          t(
            'You want the API on the cheapest paid plan; Merit opens its API only in Pro and Premium.',
            'Chcete API už v nejlevnějším placeném tarifu; Merit ho zpřístupňuje až v Pro a Premium.',
            'Chcete API už v najlacnejšom platenom pláne; Merit ho sprístupňuje až v Pro a Premium.',
            'Tahad API-t juba odavaimas tasulises paketis; Merit avab API ainult Pro ja Premium paketis.'
          )
        ],
        suitsThem: [
          t(
            'You want invoicing, bookkeeping and the VAT return in one program, and your accountant already works in Merit.',
            'Chcete fakturaci, účetnictví i přiznání k DPH v jednom programu a vaše účetní už v Meritu pracuje.',
            'Chcete fakturáciu, účtovníctvo aj daňové priznanie k DPH v jednom programe a váš účtovník už v Merite pracuje.',
            'Tahad arveid, raamatupidamist ja käibedeklaratsiooni ühes programmis ning sinu raamatupidaja juba kasutab Meritit.'
          ),
          t(
            'You send e-invoices (e-arve) to Estonian companies or to banks as standing-order invoices; Billanta only gives you a Peppol file.',
            'Posíláte e-faktury (e-arve) estonským firmám nebo do banky jako faktury pro trvalý příkaz; Billanta vám dá jen soubor Peppol.',
            'Posielate e-faktúry (e-arve) estónskym firmám alebo do banky ako faktúry pre trvalý príkaz; Billanta vám dá len súbor Peppol.',
            'Saadad e-arveid Eesti ettevõtetele või e-arve püsimaksena panka; Billanta annab sulle ainult Peppoli faili.'
          ),
          notEstonian
        ],
        switchSteps: [
          t(
            'In Merit Aktiva, open Sales → Invoices and export the list with the XLS button; export your customers the same way, if your package allows it.',
            'V Merit Aktiva otevřete Prodej → Faktury a seznam exportujte tlačítkem XLS; odběratele exportujte stejně, pokud to váš balíček umožňuje.',
            'V Merit Aktiva otvorte Predaj → Faktúry a zoznam exportujte tlačidlom XLS; odberateľov exportujte rovnako, ak to váš balík umožňuje.',
            'Ava Merit Aktivas Müük → Arved ja ekspordi nimekiri XLS-nupuga; kliendid ekspordi samamoodi, kui sinu pakett seda lubab.'
          ),
          ...tail
        ]
      }
    },
    {
      key: 'simplbooks',
      name: 'SimplBooks',
      pricingUrl: 'https://www.simplbooks.ee/hinnad',
      sources: ['https://www.simplbooks.ee/hinnad', 'https://www.simplbooks.com/en'],
      page: {
        lead: t(
          'SimplBooks is an Estonian accounting program whose MINI package covers only sales invoices and quotes, for €9.90 a month. E-invoices are free in every package and invoices come in several languages. The bank connection, ledger and VAT return start with Start, recurring invoices and the API only with Premium.',
          'SimplBooks je estonský účetní program, jehož balíček MINI pokrývá jen vydané faktury a nabídky, za 9,90 € měsíčně. E-faktury jsou zdarma ve všech balíčcích a faktury jsou ve více jazycích. Napojení na banku, hlavní kniha a přiznání k DPH začínají v balíčku Start, pravidelné faktury a API až v Premium.',
          'SimplBooks je estónsky účtovný program, ktorého balík MINI pokrýva len vydané faktúry a ponuky, za 9,90 € mesačne. E-faktúry sú zadarmo vo všetkých balíkoch a faktúry sú vo viacerých jazykoch. Napojenie na banku, hlavná kniha a daňové priznanie k DPH začínajú v balíku Start, pravidelné faktúry a API až v Premium.',
          'SimplBooks on Eesti raamatupidamisprogramm, mille MINI pakett katab ainult müügiarved ja pakkumised hinnaga 9,90 € kuus. E-arved on tasuta igas paketis ja arveid saab koostada mitmes keeles. Pangaliidesed, pearaamat ja KMD algavad Start paketist, perioodilised arved ja API alles Premiumist.'
        ),
        suitsUs: [
          pick(SUITS_US.freeNoCustomerLimit, LOCAL),
          t(
            'You want recurring invoices without paying for the top package: SimplBooks has them only in Premium (€29.90 a month), Billanta has two even free.',
            'Chcete pravidelné faktury bez placení nejvyššího balíčku: SimplBooks je má jen v Premium (29,90 € měsíčně), Billanta má dvě i zdarma.',
            'Chcete pravidelné faktúry bez platenia najvyššieho balíka: SimplBooks ich má len v Premium (29,90 € mesačne), Billanta má dve aj zadarmo.',
            'Tahad perioodilisi arveid ilma kõige kallima paketita: SimplBooksis on need ainult Premiumis (29,90 € kuus), Billantas kaks ka tasuta.'
          ),
          t(
            'You want AI receipt reading included rather than as a paid add-on (SimplBooks charges €5–15 a month for its AI assistant).',
            'Chcete AI čtení účtenek v ceně, ne jako placený doplněk (SimplBooks si za AI asistenta účtuje 5–15 € měsíčně).',
            'Chcete AI čítanie bločkov v cene, nie ako platený doplnok (SimplBooks si za AI asistenta účtuje 5–15 € mesačne).',
            'Tahad, et tšekkide lugemine tehisintellektiga oleks hinnas, mitte tasulise lisana (SimplBooksi AI-assistent maksab 5–15 € kuus).'
          ),
          pick(SUITS_US.history, LOCAL)
        ],
        suitsThem: [
          t(
            'You send e-invoices (e-arve) to Estonian companies: SimplBooks sends them free in every package, Billanta only gives you a Peppol file.',
            'Posíláte e-faktury (e-arve) estonským firmám: SimplBooks je posílá zdarma v každém balíčku, Billanta vám dá jen soubor Peppol.',
            'Posielate e-faktúry (e-arve) estónskym firmám: SimplBooks ich posiela zadarmo v každom balíku, Billanta vám dá len súbor Peppol.',
            'Saadad e-arveid Eesti ettevõtetele: SimplBooks saadab need tasuta igas paketis, Billanta annab ainult Peppoli faili.'
          ),
          t(
            'You may later want bookkeeping, the VAT return and payroll in the same program; SimplBooks adds them from the Start package.',
            'Později možná budete chtít účetnictví, přiznání k DPH a mzdy ve stejném programu; SimplBooks je přidává od balíčku Start.',
            'Neskôr možno budete chcieť účtovníctvo, daňové priznanie k DPH a mzdy v tom istom programe; SimplBooks ich pridáva od balíka Start.',
            'Hiljem võid tahta raamatupidamist, KMD-d ja palka samas programmis; SimplBooks lisab need Start paketist alates.'
          ),
          notEstonian
        ],
        switchSteps: [exportGeneric('SimplBooks'), ...tail]
      }
    },
    {
      key: 'smartaccounts',
      name: 'SmartAccounts',
      pricingUrl: 'https://www.smartaccounts.eu/et/hind/',
      sources: ['https://www.smartaccounts.eu/et/hind/', 'https://www.smartaccounts.eu/'],
      page: {
        lead: t(
          'SmartAccounts is an Estonian cloud accounting program with two models: Starter, where you buy packs of entries, and Pro for a flat monthly fee. It connects to LHV, SEB, Swedbank and Coop, files the VAT return and runs payroll. It suits a company that wants its books in one place; Billanta suits one that only needs to send invoices.',
          'SmartAccounts je estonský cloudový účetní program se dvěma modely: Starter, kde kupujete balíčky zápisů, a Pro za pevný měsíční poplatek. Napojí se na LHV, SEB, Swedbank a Coop, řeší přiznání k DPH i mzdy. Hodí se firmě, která chce celé účetnictví na jednom místě; Billanta té, která potřebuje jen vystavovat faktury.',
          'SmartAccounts je estónsky cloudový účtovný program s dvoma modelmi: Starter, kde kupujete balíky zápisov, a Pro za pevný mesačný poplatok. Napojí sa na LHV, SEB, Swedbank a Coop, rieši daňové priznanie k DPH aj mzdy. Hodí sa firme, ktorá chce celé účtovníctvo na jednom mieste; Billanta tej, ktorá potrebuje len vystavovať faktúry.',
          'SmartAccounts on Eesti pilvepõhine raamatupidamisprogramm kahe mudeliga: Starter, kus ostad kandepakette, ja Pro kindla kuutasuga. See ühendub LHV, SEB, Swedbanki ja Coopiga, koostab KMD ja arvestab palka. Sobib ettevõttele, kes tahab kogu raamatupidamist ühes kohas; Billanta sobib sellele, kes vajab ainult arveid.'
        ),
        suitsUs: [
          t(
            'You want a free plan for invoicing instead of paying per entry (from €0.16) or €20.75 a month for Pro.',
            'Chcete bezplatný tarif na fakturaci místo placení za zápis (od 0,16 €) nebo 20,75 € měsíčně za Pro.',
            'Chcete bezplatný plán na fakturáciu namiesto platenia za zápis (od 0,16 €) alebo 20,75 € mesačne za Pro.',
            'Tahad arvete jaoks tasuta paketti, mitte maksta kande eest (alates 0,16 €) või 20,75 € kuus Pro eest.'
          ),
          pick(SUITS_US.aiAndVoice, LOCAL),
          pick(SUITS_US.history, LOCAL)
        ],
        suitsThem: [
          t(
            'You want bank payments imported automatically from LHV, SEB, Swedbank or Coop rather than uploading a statement file.',
            'Chcete platby z LHV, SEB, Swedbank nebo Coop načítat automaticky, ne nahrávat soubor s výpisem.',
            'Chcete platby z LHV, SEB, Swedbank alebo Coop načítavať automaticky, nie nahrávať súbor s výpisom.',
            'Tahad, et LHV, SEB, Swedbanki või Coopi maksed tuleksid sisse automaatselt, mitte väljavõtte failina.'
          ),
          t(
            'You want bookkeeping, the VAT return (KMD) and payroll in the same program as your invoices.',
            'Chcete účetnictví, přiznání k DPH (KMD) a mzdy ve stejném programu jako faktury.',
            'Chcete účtovníctvo, daňové priznanie k DPH (KMD) a mzdy v tom istom programe ako faktúry.',
            'Tahad raamatupidamist, KMD-d ja palka samas programmis kui arveid.'
          ),
          t(
            'You send e-invoices (e-arve) to Estonian companies; Pro sends them free, Billanta only gives you a Peppol file.',
            'Posíláte e-faktury (e-arve) estonským firmám; Pro je posílá zdarma, Billanta vám dá jen soubor Peppol.',
            'Posielate e-faktúry (e-arve) estónskym firmám; Pro ich posiela zadarmo, Billanta vám dá len súbor Peppol.',
            'Saadad e-arveid Eesti ettevõtetele; Pro saadab need tasuta, Billanta annab ainult Peppoli faili.'
          )
        ],
        switchSteps: [exportGeneric('SmartAccounts'), ...tail]
      }
    }
  ],
  rows: [
    {
      key: 'free',
      label: pick(LABELS.free, LOCAL),
      cells: {
        billanta: pick(BILLANTA.free, LOCAL),
        'merit-aktiva': t(
          'Up to 6 months free, max 100 sales invoices',
          'Až 6 měsíců zdarma, max. 100 vydaných faktur',
          'Až 6 mesiacov zadarmo, max. 100 vydaných faktúr',
          'Kuni 6 kuud tasuta, kuni 100 müügiarvet'
        ),
        simplbooks: t('30-day trial', 'Zkušební doba 30 dní', 'Skúšobná doba 30 dní', '30 päeva prooviaega'),
        smartaccounts: t('30-day trial', 'Zkušební doba 30 dní', 'Skúšobná doba 30 dní', '30 päeva prooviaega')
      },
      good: ['billanta']
    },
    {
      key: 'entry',
      label: pick(LABELS.entry, LOCAL),
      cells: {
        billanta: pick(entry('EUR'), LOCAL),
        'merit-aktiva': t('Standard €19/mo', 'Standard 19 €/měs.', 'Standard 19 €/mes.', 'Standard 19 €/kuus'),
        simplbooks: t(
          'MINI €8.25/mo yearly (€9.90 monthly)',
          'MINI 8,25 €/měs. ročně (9,90 € měsíčně)',
          'MINI 8,25 €/mes. ročne (9,90 € mesačne)',
          'MINI 8,25 €/kuus aastamaksega (9,90 € kuumaksega)'
        ),
        smartaccounts: t(
          'Starter: 25 entries for €9; Pro €20.75/mo yearly (€27 monthly)',
          'Starter: 25 zápisů za 9 €; Pro 20,75 €/měs. ročně (27 € měsíčně)',
          'Starter: 25 zápisov za 9 €; Pro 20,75 €/mes. ročne (27 € mesačne)',
          'Starter: 25 kannet 9 €; Pro 20,75 €/kuus aastamaksega (27 € kuumaksega)'
        )
      },
      good: []
    },
    {
      key: 'einvoice',
      label: pick(LABELS.einvoice, LOCAL),
      cells: {
        billanta: t(
          'Peppol BIS 3.0 (UBL) file to download; no Estonian e-arve operator',
          'Soubor Peppol BIS 3.0 (UBL) ke stažení; bez estonského operátora e-arve',
          'Súbor Peppol BIS 3.0 (UBL) na stiahnutie; bez estónskeho operátora e-arve',
          'Peppol BIS 3.0 fail (UBL) allalaadimiseks; Eesti e-arve operaatorit pole'
        ),
        'merit-aktiva': t(
          'Yes, via an operator you activate; fee depends on the operator, free between Merit users',
          'Ano, přes operátora, kterého si aktivujete; poplatek dle operátora, mezi uživateli Meritu zdarma',
          'Áno, cez operátora, ktorého si aktivujete; poplatok podľa operátora, medzi používateľmi Meritu zadarmo',
          'Jah, aktiveeritud operaatori kaudu; tasu sõltub operaatorist, Meriti kasutajate vahel tasuta'
        ),
        simplbooks: t('Yes, free in every package', 'Ano, zdarma v každém balíčku', 'Áno, zadarmo v každom balíku', 'Jah, tasuta igas paketis'),
        smartaccounts: t(
          'Starter: one entry per e-invoice; Pro: free',
          'Starter: jeden zápis za e-fakturu; Pro: zdarma',
          'Starter: jeden zápis za e-faktúru; Pro: zadarmo',
          'Starter: üks kanne e-arve kohta; Pro: tasuta'
        )
      },
      good: ['merit-aktiva', 'simplbooks', 'smartaccounts']
    },
    {
      key: 'reference',
      label: t('Estonian reference number', 'Estonské referenční číslo', 'Estónske referenčné číslo', 'Viitenumber'),
      cells: {
        billanta: t('No', 'Ne', 'Nie', 'Ei'),
        'merit-aktiva': t(
          'Yes, per invoice or fixed per customer',
          'Ano, pro každou fakturu nebo pevné pro odběratele',
          'Áno, pre každú faktúru alebo pevné pre odberateľa',
          'Jah, arvepõhine või kliendi püsiviitenumber'
        ),
        simplbooks: NS,
        smartaccounts: NS
      },
      good: ['merit-aktiva']
    },
    {
      key: 'language',
      label: t('Invoices in Estonian', 'Faktury v estonštině', 'Faktúry v estónčine', 'Eestikeelsed arved'),
      cells: {
        billanta: t(
          'No; English and other EU languages',
          'Ne; angličtina a další jazyky EU',
          'Nie; angličtina a ďalšie jazyky EÚ',
          'Ei; inglise ja muud EL-i keeled'
        ),
        'merit-aktiva': t(
          'Yes; also English, Finnish, Russian',
          'Ano; také angličtina, finština, ruština',
          'Áno; aj angličtina, fínčina, ruština',
          'Jah; ka inglise, soome, vene keel'
        ),
        simplbooks: t(
          'Invoices in several languages (list not stated)',
          'Faktury ve více jazycích (seznam neuveden)',
          'Faktúry vo viacerých jazykoch (zoznam neuvedený)',
          'Arved mitmes keeles (loetelu pole toodud)'
        ),
        smartaccounts: NS
      },
      good: ['merit-aktiva']
    },
    {
      key: 'bank',
      label: pick(LABELS.bank, LOCAL),
      cells: {
        billanta: pick(BILLANTA.bank, LOCAL),
        'merit-aktiva': t(
          'Bank sync; statement payments matched by reference number',
          'Napojení na banku; platby z výpisu párované podle reference',
          'Napojenie na banku; platby z výpisu párované podľa referencie',
          'Pangaühendus; väljavõtte laekumised seotakse viitenumbriga'
        ),
        simplbooks: t(
          'LHV, SEB, Swedbank, Coop from Start; not in MINI',
          'LHV, SEB, Swedbank, Coop od Start; v MINI ne',
          'LHV, SEB, Swedbank, Coop od Start; v MINI nie',
          'LHV, SEB, Swedbank, Coop alates Startist; MINI-s mitte'
        ),
        smartaccounts: t(
          'Starter: file import; Pro: automatic (LHV, SEB, Swedbank, Coop)',
          'Starter: import souboru; Pro: automaticky (LHV, SEB, Swedbank, Coop)',
          'Starter: import súboru; Pro: automaticky (LHV, SEB, Swedbank, Coop)',
          'Starter: failist import; Pro: automaatne (LHV, SEB, Swedbank, Coop)'
        )
      },
      good: ['merit-aktiva', 'simplbooks', 'smartaccounts']
    },
    {
      key: 'ai',
      label: pick(LABELS.ai, LOCAL),
      cells: {
        billanta: pick(BILLANTA.ai, LOCAL),
        'merit-aktiva': NS,
        simplbooks: t(
          'AI assistant as a paid add-on, €5–15/mo',
          'AI asistent jako placený doplněk, 5–15 €/měs.',
          'AI asistent ako platený doplnok, 5–15 €/mes.',
          'AI-assistent tasulise lisana, 5–15 €/kuus'
        ),
        smartaccounts: NS
      },
      good: ['billanta']
    },
    {
      key: 'voice',
      label: pick(LABELS.voice, LOCAL),
      cells: { billanta: pick(BILLANTA.voice, LOCAL), 'merit-aktiva': NS, simplbooks: NS, smartaccounts: NS },
      good: ['billanta']
    },
    {
      key: 'recurring',
      label: pick(LABELS.recurring, LOCAL),
      cells: {
        billanta: pick(BILLANTA.recurring, LOCAL),
        'merit-aktiva': t('Yes', 'Ano', 'Áno', 'Jah'),
        simplbooks: t('Premium only', 'Jen Premium', 'Len Premium', 'Ainult Premium'),
        smartaccounts: t('Yes (package not stated)', 'Ano (balíček neuveden)', 'Áno (balík neuvedený)', 'Jah (pakett pole märgitud)')
      },
      good: ['billanta']
    },
    {
      key: 'reminders',
      label: pick(LABELS.reminders, LOCAL),
      cells: {
        billanta: pick(BILLANTA.paidPlans, LOCAL),
        'merit-aktiva': NS,
        simplbooks: NS,
        smartaccounts: t('Pro', 'Pro', 'Pro', 'Pro')
      },
      good: ['billanta', 'smartaccounts']
    },
    {
      key: 'currencies',
      label: pick(LABELS.currencies, LOCAL),
      cells: {
        billanta: pick(BILLANTA.currenciesEcb, LOCAL),
        'merit-aktiva': t('Yes', 'Ano', 'Áno', 'Jah'),
        simplbooks: t('Yes, ECB rates', 'Ano, kurzy ECB', 'Áno, kurzy ECB', 'Jah, EKP kursid'),
        smartaccounts: t('Yes, ECB rates', 'Ano, kurzy ECB', 'Áno, kurzy ECB', 'Jah, EKP kursid')
      },
      good: ['billanta', 'merit-aktiva', 'simplbooks', 'smartaccounts']
    },
    {
      key: 'accounting',
      label: pick(LABELS.accounting, LOCAL),
      cells: {
        billanta: pick(BILLANTA.accountingNone, LOCAL),
        'merit-aktiva': t(
          'Yes, full bookkeeping and VAT data; payroll (Merit Palk) from €9/mo',
          'Ano, plné účetnictví a podklady k DPH; mzdy (Merit Palk) od 9 €/měs.',
          'Áno, plné účtovníctvo a podklady k DPH; mzdy (Merit Palk) od 9 €/mes.',
          'Jah, täismahus raamatupidamine ja käibemaksu andmed; palk (Merit Palk) alates 9 €/kuus'
        ),
        simplbooks: t(
          'Ledger and KMD from Start; MINI is invoicing only',
          'Hlavní kniha a KMD od Start; MINI je jen fakturace',
          'Hlavná kniha a KMD od Start; MINI je len fakturácia',
          'Pearaamat ja KMD alates Startist; MINI on ainult arveldus'
        ),
        smartaccounts: t(
          'Yes, KMD, financial reports and payroll',
          'Ano, KMD, finanční výkazy a mzdy',
          'Áno, KMD, finančné výkazy a mzdy',
          'Jah, KMD, finantsaruanded ja palk'
        )
      },
      good: ['merit-aktiva', 'simplbooks', 'smartaccounts']
    },
    {
      key: 'api',
      label: pick(LABELS.api, LOCAL),
      cells: {
        billanta: pick(BILLANTA.paidPlans, LOCAL),
        'merit-aktiva': t('Pro and Premium', 'Pro a Premium', 'Pro a Premium', 'Pro ja Premium'),
        simplbooks: t('Premium only', 'Jen Premium', 'Len Premium', 'Ainult Premium'),
        smartaccounts: t('Pro', 'Pro', 'Pro', 'Pro')
      },
      good: ['billanta']
    },
    {
      key: 'mobile',
      label: pick(LABELS.mobile, LOCAL),
      cells: {
        billanta: pick(BILLANTA.mobile, LOCAL),
        'merit-aktiva': t('In the browser on any device', 'V prohlížeči na jakémkoli zařízení', 'V prehliadači na akomkoľvek zariadení', 'Brauseris igas seadmes'),
        simplbooks: NS,
        smartaccounts: NS
      },
      good: []
    },
    {
      key: 'history',
      label: pick(LABELS.history, LOCAL),
      cells: { billanta: pick(BILLANTA.yes, LOCAL), 'merit-aktiva': NS, simplbooks: NS, smartaccounts: NS },
      good: ['billanta']
    }
  ],
  notes: [
    t(
      'Prices per month without VAT, read 2026-12 on each vendor’s Estonian price list. SimplBooks and SmartAccounts: yearly billing where offered; Merit Aktiva is billed monthly (price list valid from 2026-12-01).',
      'Ceny za měsíc bez DPH, čteno 2026-12 z estonského ceníku každého dodavatele. SimplBooks a SmartAccounts: při roční platbě, kde je nabízena; Merit Aktiva se platí měsíčně (ceník platný od 1. 12. 2026).',
      'Ceny za mesiac bez DPH, čítané 2026-12 z estónskeho cenníka každého dodávateľa. SimplBooks a SmartAccounts: pri ročnej platbe, kde sa ponúka; Merit Aktiva sa platí mesačne (cenník platný od 1. 12. 2026).',
      'Hinnad kuus ilma käibemaksuta, loetud 2026-12 iga teenuse Eesti hinnakirjast. SimplBooks ja SmartAccounts: aastamaksega, kui see on võimalik; Merit Aktiva makstakse kuu kaupa (hinnakiri kehtib alates 01.12.2026).'
    ),
    t(
      'All three are full accounting programs; there is no widely used invoicing-only app in Estonia to compare. “–” means the vendor’s pages do not say.',
      'Všechny tři jsou plnohodnotné účetní programy; čistě fakturační aplikace, která by se v Estonsku běžně používala, k porovnání není. „–“ znamená, že to stránky dodavatele neuvádějí.',
      'Všetky tri sú plnohodnotné účtovné programy; čisto fakturačná aplikácia, ktorá by sa v Estónsku bežne používala, na porovnanie nie je. „–“ znamená, že to stránky dodávateľa neuvádzajú.',
      'Kõik kolm on täismahus raamatupidamisprogrammid; laialt kasutatavat ainult arveldusele mõeldud rakendust Eestis võrdluseks pole. „–“ tähendab, et teenuse lehtedel seda ei öelda.'
    )
  ]
};
