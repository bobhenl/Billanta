import { entryPrice } from './north-shared';
import type { CompetitorMarket, MarketText } from './types';

const t = (en: string, cs: string, sk: string, local: string): MarketText => ({ en, cs, sk, local });

/** Shown wherever a vendor's page does not state the fact. */
const NS = t('–', '–', '–', '–');

const importSteps = (vendor: string, format: string): MarketText[] => [
  t(
    `Export your contacts and invoices from ${vendor} as ${format}.`,
    `Z ${vendor} si vyexportujte kontakty a faktury do ${format}.`,
    `Z ${vendor} si vyexportujte kontakty a faktúry do ${format}.`,
    `Exportieren Sie Kontakte und Rechnungen aus ${vendor} als ${format}.`
  ),
  t(
    'In Billanta, open Import, upload the file and match the columns once.',
    'V Billantě otevřete Import, nahrajte soubor a jednou přiřaďte sloupce.',
    'V Billante otvorte Import, nahrajte súbor a raz priraďte stĺpce.',
    'Öffnen Sie in Billanta den Import, laden Sie die Datei hoch und ordnen Sie die Spalten einmal zu.'
  )
];

/**
 * Switzerland. bexio, smallinvoice and AbaNinja are the Swiss apps small firms
 * and freelancers compare most. KLARA was left out: its prices only render in
 * the browser and could not be read reliably. Cells read in 2026-12 from the
 * German-language Swiss pages (bexio also from its plan comparison PDF).
 */
export const market: CompetitorMarket = {
  country: 'CH',
  comparedAt: '2026-12',
  currency: 'CHF',
  brands: [
    {
      key: 'bexio',
      name: 'bexio',
      pricingUrl: 'https://www.bexio.com/de-CH/pakete-preise',
      sources: [
        'https://www.bexio.com/de-CH/pakete-preise',
        'https://cdn.www.bexio.com/assets/content_craft/documents/bexio/compare-packages-de.pdf'
      ],
      page: {
        lead: t(
          'bexio is the best-known Swiss business software, with invoices, bookkeeping and the VAT statement in one. QR-bills, recurring orders and dunning runs are on every plan. Automatic bank matching starts on Advanced. There is no free plan, only a 30-day trial.',
          'bexio je nejznámější švýcarský firemní software s fakturami, účetnictvím i přehledem DPH. QR faktury, opakované zakázky a upomínky má každý tarif. Automatické párování z banky začíná v Advanced. Bezplatný tarif nemá, jen 30denní zkušební verzi.',
          'bexio je najznámejší švajčiarsky firemný softvér s faktúrami, účtovníctvom aj prehľadom DPH. QR faktúry, opakované zákazky a upomienky má každý tarif. Automatické párovanie z banky začína v Advanced. Bezplatný tarif nemá, iba 30-dňovú skúšobnú verziu.',
          'bexio ist die bekannteste Schweizer KMU-Software mit Rechnungen, Buchhaltung und MWST-Abrechnung. QR-Rechnungen, wiederkehrende Aufträge und Mahnläufe gibt es in jedem Paket. Der automatische Bankabgleich beginnt bei Advanced. Kostenlos gibt es nur 30 Tage zum Testen.'
        ),
        suitsUs: [
          t('You write a few invoices a month and do not need full bookkeeping. Billanta has a free plan and a much lower paid price.', 'Píšete pár faktur měsíčně a nepotřebujete celé účetnictví. Billanta má bezplatný tarif a výrazně nižší cenu placeného.', 'Píšete pár faktúr mesačne a nepotrebujete celé účtovníctvo. Billanta má bezplatný tarif a výrazne nižšiu cenu plateného.', 'Sie schreiben wenige Rechnungen im Monat und brauchen keine ganze Buchhaltung. Billanta hat einen kostenlosen Tarif und einen deutlich tieferen Preis.'),
          t('You want to dictate an invoice draft in the app.', 'Chcete nadiktovat návrh faktury přímo v aplikaci.', 'Chcete nadiktovať návrh faktúry priamo v aplikácii.', 'Sie wollen einen Rechnungsentwurf direkt in der App diktieren.'),
          t('You also invoice in other countries and want UBL e-invoices next to the QR-bill.', 'Fakturujete i do jiných zemí a chcete vedle QR faktury i e-faktury v UBL.', 'Fakturujete aj do iných krajín a chcete popri QR faktúre aj e-faktúry v UBL.', 'Sie verrechnen auch ins Ausland und wollen neben der QR-Rechnung E-Rechnungen als UBL.')
        ],
        suitsThem: [
          t('You want bookkeeping and the VAT statement for the ESTV in the same app. Billanta has neither.', 'Chcete účetnictví a přehled DPH pro ESTV ve stejné aplikaci. Billanta nemá ani jedno.', 'Chcete účtovníctvo a prehľad DPH pre ESTV v tej istej aplikácii. Billanta nemá ani jedno.', 'Sie wollen Buchhaltung und MWST-Abrechnung für die ESTV in derselben App. Billanta hat beides nicht.'),
          t('You want a live e-banking connection and a native app (bexio Go).', 'Chcete živé napojení na e-banking a nativní aplikaci (bexio Go).', 'Chcete živé napojenie na e-banking a natívnu aplikáciu (bexio Go).', 'Sie wollen eine E-Banking-Schnittstelle und eine native App (bexio Go).')
        ],
        switchSteps: importSteps('bexio', 'CSV')
      }
    },
    {
      key: 'smallinvoice',
      name: 'smallinvoice',
      pricingUrl: 'https://www.smallinvoice.ch/de/preise',
      sources: ['https://www.smallinvoice.ch/de/preise'],
      page: {
        lead: t(
          'smallinvoice is a Swiss invoicing app. The free plan has no time limit but ends once your documents add up to 70,000 and it has no QR-bills. QR-bills, the API and payment file import start on STARTER, automatic dunning on PROFESSIONAL. It is billed monthly in arrears.',
          'smallinvoice je švýcarská fakturační aplikace. Bezplatný tarif nemá časový limit, ale končí, jakmile doklady dosáhnou součtu 70 000, a QR faktury neumí. QR faktury, API a import platebních souborů začínají v STARTER, automatické upomínky v PROFESSIONAL. Platí se měsíčně zpětně.',
          'smallinvoice je švajčiarska fakturačná aplikácia. Bezplatný tarif nemá časový limit, ale končí, keď doklady dosiahnu súčet 70 000, a QR faktúry nevie. QR faktúry, API a import platobných súborov začínajú v STARTER, automatické upomienky v PROFESSIONAL. Platí sa mesačne spätne.',
          'smallinvoice ist eine Schweizer Rechnungs-App. Der Gratis-Tarif ist zeitlich unbegrenzt, endet aber bei einer Belegsumme von 70 000 und hat keine QR-Rechnung. QR-Rechnungen, API und Zahlungsdatei-Import gibt es ab STARTER, automatisches Mahnwesen ab PROFESSIONAL. Abgerechnet wird monatlich im Nachhinein.'
        ),
        suitsUs: [
          t('You want QR-bills on the free plan.', 'Chcete QR faktury i v bezplatném tarifu.', 'Chcete QR faktúry aj v bezplatnom tarife.', 'Sie wollen QR-Rechnungen schon im kostenlosen Tarif.'),
          t('You want automatic reminders on the cheapest paid plan. smallinvoice has them from the second.', 'Chcete automatické upomínky už v nejlevnějším placeném tarifu. smallinvoice je má až od druhého.', 'Chcete automatické upomienky už v najlacnejšom platenom tarife. smallinvoice ich má až od druhého.', 'Sie wollen automatische Erinnerungen schon im günstigsten bezahlten Tarif. smallinvoice hat sie erst ab dem zweiten.'),
          t('You want recurring invoices. smallinvoice\'s price page does not mention them.', 'Chcete opakované faktury. Ceník smallinvoice je nezmiňuje.', 'Chcete opakované faktúry. Cenník smallinvoice ich nespomína.', 'Sie wollen wiederkehrende Rechnungen. Die Preisseite von smallinvoice erwähnt sie nicht.')
        ],
        suitsThem: [
          t('You bank with PostFinance and want incoming payments matched automatically.', 'Máte účet u PostFinance a chcete automaticky párovat příchozí platby.', 'Máte účet v PostFinance a chcete automaticky párovať prichádzajúce platby.', 'Sie sind bei PostFinance und wollen Zahlungseingänge automatisch abgleichen.'),
          t('You want exports ready for your accountant.', 'Chcete exporty připravené pro účetního.', 'Chcete exporty pripravené pre účtovníka.', 'Sie wollen Exporte, die Ihre Treuhand direkt übernehmen kann.')
        ],
        switchSteps: importSteps('smallinvoice', 'CSV')
      }
    },
    {
      key: 'abaninja',
      name: 'AbaNinja',
      pricingUrl: 'https://www.abaninja.ch/de/',
      sources: ['https://www.abaninja.ch/de/'],
      page: {
        lead: t(
          'AbaNinja comes from Abacus, a large Swiss business software maker. The free Starter plan allows 1,000 documents a year with QR-bills and bookkeeping, but without VAT. Basic adds a permanent connection to over 70 Swiss banks, eBill, the API and VAT, with 21 invoices a month included.',
          'AbaNinja pochází od Abacus, velkého švýcarského výrobce firemního softwaru. Bezplatný Starter dovolí 1 000 dokladů ročně s QR fakturami a účetnictvím, ale bez DPH. Basic přidá trvalé napojení na víc než 70 švýcarských bank, eBill, API a DPH, s 21 fakturami měsíčně v ceně.',
          'AbaNinja pochádza od Abacus, veľkého švajčiarskeho výrobcu firemného softvéru. Bezplatný Starter dovolí 1 000 dokladov ročne s QR faktúrami a účtovníctvom, ale bez DPH. Basic pridá trvalé napojenie na viac ako 70 švajčiarskych bánk, eBill, API a DPH, s 21 faktúrami mesačne v cene.',
          'AbaNinja kommt von Abacus, einem grossen Schweizer Softwarehaus. Der Gratis-Tarif Starter erlaubt 1000 Belege im Jahr mit QR-Rechnung und Buchhaltung, aber ohne MWST. Basic bringt eine feste Anbindung an über 70 Schweizer Banken, eBill, API und MWST, mit 21 Rechnungen pro Monat inklusive.'
        ),
        suitsUs: [
          t('You are VAT-registered and want VAT on invoices without a paid plan.', 'Jste plátce DPH a chcete DPH na fakturách bez placeného tarifu.', 'Ste platiteľ DPH a chcete DPH na faktúrach bez plateného tarifu.', 'Sie sind MWST-pflichtig und wollen MWST auf Rechnungen ohne bezahlten Tarif.'),
          t('You want a fixed monthly price without a fee per extra invoice.', 'Chcete pevnou měsíční cenu bez poplatku za každou fakturu navíc.', 'Chcete pevnú mesačnú cenu bez poplatku za každú faktúru navyše.', 'Sie wollen einen festen Monatspreis ohne Gebühr pro zusätzliche Rechnung.'),
          t('You want to dictate an invoice draft in the app.', 'Chcete nadiktovat návrh faktury přímo v aplikaci.', 'Chcete nadiktovať návrh faktúry priamo v aplikácii.', 'Sie wollen einen Rechnungsentwurf direkt in der App diktieren.')
        ],
        suitsThem: [
          t('You want a live bank connection with a Swiss bank and eBill. Billanta only reads uploaded statements and has no eBill.', 'Chcete živé napojení na švýcarskou banku a eBill. Billanta jen načte nahraný výpis a eBill nemá.', 'Chcete živé napojenie na švajčiarsku banku a eBill. Billanta len načíta nahraný výpis a eBill nemá.', 'Sie wollen eine feste Anbindung an Ihre Schweizer Bank und eBill. Billanta liest nur hochgeladene Kontoauszüge und hat kein eBill.'),
          t('You want bookkeeping in the same app, free up to 1,000 documents a year.', 'Chcete účetnictví ve stejné aplikaci, zdarma až do 1 000 dokladů ročně.', 'Chcete účtovníctvo v tej istej aplikácii, zadarmo až do 1 000 dokladov ročne.', 'Sie wollen die Buchhaltung in derselben App, gratis bis 1000 Belege im Jahr.')
        ],
        switchSteps: importSteps('AbaNinja', 'CSV')
      }
    }
  ],
  rows: [
    {
      key: 'free',
      label: t('Free plan', 'Zdarma', 'Zadarmo', 'Kostenloser Tarif'),
      cells: {
        billanta: t('10 docs/mo, then packs of 10', '10 dokladů/měs., pak balíčky po 10', '10 dokladov/mes., potom balíčky po 10', '10 Dokumente/Monat, dann 10er-Pakete'),
        bexio: t('No, 30-day trial', 'Ne, 30 dní na zkoušku', 'Nie, 30 dní na skúšku', 'Nein, 30 Tage Test'),
        smallinvoice: t('Until documents total 70,000', 'Do součtu dokladů 70 000', 'Do súčtu dokladov 70 000', 'Bis Belegsumme 70 000'),
        abaninja: t('1,000 docs/year, no VAT', '1 000 dokladů/rok, bez DPH', '1 000 dokladov/rok, bez DPH', '1000 Belege/Jahr, ohne MWST')
      },
      good: ['billanta', 'abaninja']
    },
    {
      key: 'entry',
      label: t('Cheapest plan', 'Nejlevnější tarif', 'Najlacnejší tarif', 'Günstigster Tarif'),
      cells: {
        // Filled at runtime with the visitor's Start price.
        billanta: t(`${entryPrice('CHF', 'en-IE')}/mo`, `${entryPrice('CHF', 'cs-CZ')}/měs.`, `${entryPrice('CHF', 'sk-SK')}/mes.`, `${entryPrice('CHF', 'de-CH')}/Monat`),
        bexio: t('CHF 35/mo', '35 CHF/měs.', '35 CHF/mes.', 'CHF 35/Monat'),
        smallinvoice: t('CHF 15/mo', '15 CHF/měs.', '15 CHF/mes.', 'CHF 15/Monat'),
        abaninja: t('CHF 21/mo, 21 invoices, then CHF 0.39 each', '21 CHF/měs., 21 faktur, pak 0,39 CHF za kus', '21 CHF/mes., 21 faktúr, potom 0,39 CHF za kus', 'CHF 21/Monat, 21 Rechnungen, dann CHF 0.39 pro Stück')
      },
      good: ['billanta']
    },
    {
      key: 'qrbill',
      label: t('Swiss QR-bill', 'Švýcarská QR faktura', 'Švajčiarska QR faktúra', 'QR-Rechnung'),
      cells: {
        billanta: t('Yes, even free', 'Ano, i zdarma', 'Áno, aj zadarmo', 'Ja, auch kostenlos'),
        bexio: t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle Pakete'),
        smallinvoice: t('Paid plans', 'Placené tarify', 'Platené tarify', 'Bezahlte Tarife'),
        abaninja: t('Yes, even free', 'Ano, i zdarma', 'Áno, aj zadarmo', 'Ja, auch kostenlos')
      },
      good: ['billanta', 'bexio', 'abaninja']
    },
    {
      key: 'vat',
      label: t('VAT statement', 'Přehled DPH', 'Prehľad DPH', 'MWST-Abrechnung'),
      cells: {
        billanta: t('No, deadline calendar only', 'Ne, jen kalendář termínů', 'Nie, len kalendár termínov', 'Nein, nur Fristenkalender'),
        bexio: t('Yes, ESTV form', 'Ano, formulář ESTV', 'Áno, formulár ESTV', 'Ja, nach ESTV-Formular'),
        smallinvoice: NS,
        abaninja: t('Paid plans', 'Placené tarify', 'Platené tarify', 'Bezahlte Tarife')
      },
      good: ['bexio', 'abaninja']
    },
    {
      key: 'einvoice',
      label: t('E-invoice', 'E-faktura', 'E-faktúra', 'E-Rechnung'),
      cells: {
        billanta: t('UBL download, no eBill', 'Stažení UBL, bez eBill', 'Stiahnutie UBL, bez eBill', 'UBL-Download, kein eBill'),
        bexio: NS,
        smallinvoice: NS,
        abaninja: t('eBill, paid plans', 'eBill, placené tarify', 'eBill, platené tarify', 'eBill, bezahlte Tarife')
      },
      good: ['abaninja']
    },
    {
      key: 'bank',
      label: t('Bank matching', 'Párování z banky', 'Párovanie z banky', 'Bankabgleich'),
      cells: {
        billanta: t('Statement upload, paid plans', 'Nahraný výpis, placené tarify', 'Nahraný výpis, platené tarify', 'Kontoauszug-Upload, bezahlte Tarife'),
        bexio: t('From 2nd paid plan', 'Od 2. placeného', 'Od 2. plateného', 'Ab 2. bezahltem Paket'),
        smallinvoice: t('File import paid, PostFinance matching from 2nd', 'Import souboru v placených, PostFinance od 2.', 'Import súboru v platených, PostFinance od 2.', 'Dateiimport bezahlt, PostFinance-Abgleich ab 2.'),
        abaninja: t('Live link to 70+ banks, paid plans', 'Živé napojení na 70+ bank, placené', 'Živé napojenie na 70+ bánk, platené', 'Feste Anbindung an 70+ Banken, bezahlt')
      },
      good: ['abaninja']
    },
    {
      key: 'recurring',
      label: t('Recurring invoices', 'Opakované faktury', 'Opakované faktúry', 'Wiederkehrende Rechnungen'),
      cells: {
        billanta: t('Yes, 2 even free', 'Ano, 2 i zdarma', 'Áno, 2 aj zadarmo', 'Ja, 2 auch kostenlos'),
        bexio: t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle Pakete'),
        smallinvoice: NS,
        abaninja: NS
      },
      good: ['billanta', 'bexio']
    },
    {
      key: 'reminders',
      label: t('Payment reminders', 'Upomínky', 'Upomienky', 'Zahlungserinnerungen'),
      cells: {
        billanta: t('Automatic on paid plans', 'Automatické v placených', 'Automatické v platených', 'Automatisch in bezahlten Tarifen'),
        bexio: t('Dunning runs, all plans', 'Hromadné upomínky, všechny tarify', 'Hromadné upomienky, všetky tarify', 'Mahnläufe, alle Pakete'),
        smallinvoice: t('Automatic from 2nd paid plan', 'Automatické od 2. placeného', 'Automatické od 2. plateného', 'Automatisch ab 2. bezahltem Paket'),
        abaninja: NS
      },
      good: ['billanta', 'bexio']
    },
    {
      key: 'api',
      label: t('API', 'API', 'API', 'API'),
      cells: {
        billanta: t('Paid plans', 'Placené tarify', 'Platené tarify', 'Bezahlte Tarife'),
        bexio: t('Yes, plan not stated', 'Ano, tarif neuvádí', 'Áno, tarif neuvádza', 'Ja, Paket nicht angegeben'),
        smallinvoice: t('Paid plans', 'Placené tarify', 'Platené tarify', 'Bezahlte Tarife'),
        abaninja: t('Paid plans', 'Placené tarify', 'Platené tarify', 'Bezahlte Tarife')
      },
      good: ['billanta', 'smallinvoice', 'abaninja']
    },
    {
      key: 'mobile',
      label: t('Mobile app', 'Mobilní aplikace', 'Mobilná aplikácia', 'Mobile App'),
      cells: {
        billanta: t('Installable web app', 'Instalovatelná webová aplikace', 'Inštalovateľná webová aplikácia', 'Installierbare Web-App'),
        bexio: t('bexio Go', 'bexio Go', 'bexio Go', 'bexio Go'),
        smallinvoice: NS,
        abaninja: NS
      },
      good: ['bexio']
    },
    {
      key: 'voice',
      label: t('Invoice by voice / message', 'Faktura hlasem / zprávou', 'Faktúra hlasom / správou', 'Rechnung per Sprache / Nachricht'),
      cells: {
        billanta: t('Yes, dictated in the app', 'Ano, diktováním v aplikaci', 'Áno, diktovaním v aplikácii', 'Ja, per Diktat in der App'),
        bexio: NS,
        smallinvoice: NS,
        abaninja: NS
      },
      good: ['billanta']
    }
  ],
  notes: [
    t(
      'Monthly prices. bexio excl. VAT with yearly billing (CHF 45 monthly), its Advanced plan has a new-customer discount until 11 Dec 2026. smallinvoice is billed monthly in arrears and AbaNinja does not state the billing period; neither page says whether VAT is included.',
      'Měsíční ceny. bexio bez DPH při ročním placení (45 CHF měsíčně), tarif Advanced má slevu pro nové zákazníky do 11. 12. 2026. smallinvoice se platí měsíčně zpětně a AbaNinja období placení neuvádí; ani jeden ceník neříká, zda je v ceně DPH.',
      'Mesačné ceny. bexio bez DPH pri ročnej platbe (45 CHF mesačne), tarif Advanced má zľavu pre nových zákazníkov do 11. 12. 2026. smallinvoice sa platí mesačne spätne a AbaNinja obdobie platby neuvádza; ani jeden cenník nehovorí, či je v cene DPH.',
      'Monatspreise. bexio exkl. MWST bei jährlicher Zahlung (CHF 45 monatlich), Advanced hat bis 11.12.2026 einen Rabatt für Neukunden. smallinvoice wird monatlich im Nachhinein verrechnet, AbaNinja nennt keine Zahlungsperiode; beide sagen nicht, ob die MWST inbegriffen ist.'
    ),
    t(
      '"2nd paid plan" means the second cheapest paid plan. "–" means the vendor\'s price page does not say.',
      '„2. placený" znamená druhý nejlevnější placený tarif. „–" znamená, že to ceník dodavatele neuvádí.',
      '„2. platený" znamená druhý najlacnejší platený tarif. „–" znamená, že to cenník dodávateľa neuvádza.',
      '„2. bezahltes Paket" ist das zweitgünstigste bezahlte Paket. „–" heisst, dass die Preisseite des Anbieters dazu nichts sagt.'
    )
  ]
};
