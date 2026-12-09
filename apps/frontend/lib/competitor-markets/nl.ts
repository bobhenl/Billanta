import { entryPrice } from './north-shared';
import type { CompetitorMarket, MarketText } from './types';

const t = (en: string, cs: string, sk: string, local: string): MarketText => ({ en, cs, sk, local });

/** Shown wherever a vendor's page does not state the fact. */
const NS = t('–', '–', '–', '–');

const importSteps = (vendor: string): MarketText[] => [
  t(
    `Export your contacts and invoices from ${vendor} as CSV or Excel.`,
    `Z ${vendor} si vyexportujte kontakty a faktury do CSV nebo Excelu.`,
    `Z ${vendor} si vyexportujte kontakty a faktúry do CSV alebo Excelu.`,
    `Exporteer je contacten en facturen uit ${vendor} als CSV of Excel.`
  ),
  t(
    'In Billanta, open Import, upload the file and match the columns once.',
    'V Billantě otevřete Import, nahrajte soubor a jednou přiřaďte sloupce.',
    'V Billante otvorte Import, nahrajte súbor a raz priraďte stĺpce.',
    'Open in Billanta Importeren, upload het bestand en koppel de kolommen één keer.'
  )
];

const voice = t(
  'You want to dictate an invoice draft in the app.',
  'Chcete nadiktovat návrh faktury přímo v aplikaci.',
  'Chcete nadiktovať návrh faktúry priamo v aplikácii.',
  'Je wilt een conceptfactuur direct in de app inspreken.'
);

const btwThem = (vendor: string): MarketText =>
  t(
    `You want to file your VAT return (btw-aangifte) from the same app. ${vendor} does, Billanta only shows the deadlines.`,
    `Chcete podávat přiznání k DPH (btw-aangifte) ze stejné aplikace. ${vendor} to umí, Billanta ukazuje jen termíny.`,
    `Chcete podávať priznanie k DPH (btw-aangifte) z tej istej aplikácie. ${vendor} to vie, Billanta ukazuje len termíny.`,
    `Je wilt je btw-aangifte vanuit dezelfde app doen. ${vendor} kan dat, Billanta toont alleen de deadlines.`
  );

/**
 * Netherlands. Moneybird, Jortt, Rompslomp and e-Boekhouden.nl are the Dutch
 * apps zzp'ers and small firms usually choose between. All four combine
 * invoices with bookkeeping and the btw-aangifte, which Billanta does not do.
 * Cells read in 2026-12 from the Dutch price pages.
 */
export const market: CompetitorMarket = {
  country: 'NL',
  comparedAt: '2026-12',
  currency: 'EUR',
  brands: [
    {
      key: 'moneybird',
      name: 'Moneybird',
      pricingUrl: 'https://www.moneybird.nl/prijzen/',
      sources: ['https://www.moneybird.nl/prijzen/'],
      page: {
        lead: t(
          'Moneybird is a Dutch invoicing and bookkeeping app. Every plan has the API, recurring invoices, automatic reminders and Peppol. The electronic btw-aangifte starts on Start, linked bank accounts on Groei. There is no free plan, only a 60-day trial; Compact costs €3 a month for one invoice.',
          'Moneybird je nizozemská aplikace na fakturaci a účetnictví. Každý tarif má API, opakované faktury, automatické upomínky a Peppol. Elektronické přiznání k DPH začíná v tarifu Start, napojené účty v Groei. Bezplatný tarif nemá, jen 60 dní na zkoušku; Compact stojí 3 € měsíčně za jednu fakturu.',
          'Moneybird je holandská aplikácia na fakturáciu a účtovníctvo. Každý tarif má API, opakované faktúry, automatické upomienky a Peppol. Elektronické priznanie k DPH začína v tarife Start, napojené účty v Groei. Bezplatný tarif nemá, iba 60 dní na skúšku; Compact stojí 3 € mesačne za jednu faktúru.',
          'Moneybird is een Nederlands programma voor facturen en boekhouding. Elk pakket heeft de API, periodieke facturen, automatische herinneringen en Peppol. De elektronische btw-aangifte begint bij Start, gekoppelde bankrekeningen bij Groei. Er is geen gratis pakket, wel 60 dagen proberen; Compact kost € 3 per maand voor één factuur.'
        ),
        suitsUs: [
          t('You write a few invoices a month. Billanta includes 10 free, Moneybird\'s Compact plan only one.', 'Píšete pár faktur měsíčně. Billanta jich má 10 zdarma, Compact od Moneybirdu jen jednu.', 'Píšete pár faktúr mesačne. Billanta ich má 10 zadarmo, Compact od Moneybirdu len jednu.', 'Je schrijft een paar facturen per maand. Billanta heeft er 10 gratis, Compact van Moneybird maar één.'),
          t('You only need invoices and do not want to pay for bookkeeping.', 'Potřebujete jen faktury a nechcete platit za účetnictví.', 'Potrebujete len faktúry a nechcete platiť za účtovníctvo.', 'Je hebt alleen facturen nodig en wilt niet betalen voor een boekhouding.'),
          voice
        ],
        suitsThem: [
          btwThem('Moneybird'),
          t('You must send or receive e-invoices through Peppol. Billanta only downloads UBL.', 'Musíte posílat nebo přijímat e-faktury přes Peppol. Billanta jen stáhne UBL.', 'Musíte posielať alebo prijímať e-faktúry cez Peppol. Billanta len stiahne UBL.', 'Je moet e-facturen via Peppol versturen of ontvangen. Billanta downloadt alleen UBL.'),
          t('You want your bank accounts linked automatically.', 'Chcete bankovní účty napojené automaticky.', 'Chcete bankové účty napojené automaticky.', 'Je wilt je bankrekeningen automatisch koppelen.')
        ],
        switchSteps: importSteps('Moneybird')
      }
    },
    {
      key: 'jortt',
      name: 'Jortt',
      pricingUrl: 'https://www.jortt.nl/prijs/',
      sources: ['https://www.jortt.nl/prijs/'],
      page: {
        lead: t(
          'Jortt is a Dutch bookkeeping app for zzp\'ers. The free Starter plan has invoices, quotes, Peppol and the phone app, but no bookkeeping. The ZZP plan adds bookkeeping, the btw-aangifte and one linked bank. The API starts on MKB, group invoices for subscriptions on Plus.',
          'Jortt je nizozemské účetnictví pro živnostníky. Bezplatný Starter má faktury, nabídky, Peppol a mobilní aplikaci, ale ne účetnictví. Tarif ZZP přidá účetnictví, přiznání k DPH a jednu napojenou banku. API začíná v MKB, hromadné faktury za předplatné v Plus.',
          'Jortt je holandské účtovníctvo pre živnostníkov. Bezplatný Starter má faktúry, ponuky, Peppol a mobilnú aplikáciu, ale nie účtovníctvo. Tarif ZZP pridá účtovníctvo, priznanie k DPH a jednu napojenú banku. API začína v MKB, hromadné faktúry za predplatné v Plus.',
          'Jortt is een Nederlands boekhoudprogramma voor zzp\'ers. Het gratis Starter-pakket heeft facturen, offertes, Peppol en de app, maar geen boekhouding. jortt ZZP voegt boekhouding, btw-aangifte en één gekoppelde bank toe. De API zit vanaf MKB, groepsfacturen voor abonnementen in Plus.'
        ),
        suitsUs: [
          t('You bill clients on a schedule. Billanta has recurring invoices on every paid plan, Jortt only on Plus.', 'Fakturujete pravidelně. Billanta má opakované faktury ve všech placených tarifech, Jortt až v Plus.', 'Fakturujete pravidelne. Billanta má opakované faktúry vo všetkých platených tarifoch, Jortt až v Plus.', 'Je factureert op vaste momenten. Billanta heeft periodieke facturen in elk betaald pakket, Jortt pas in Plus.'),
          t('You want an API and automatic reminders without the second paid plan.', 'Chcete API a automatické upomínky bez druhého placeného tarifu.', 'Chcete API a automatické upomienky bez druhého plateného tarifu.', 'Je wilt een API en automatische herinneringen zonder het tweede betaalde pakket.'),
          voice
        ],
        suitsThem: [
          btwThem('Jortt'),
          t('You want Peppol e-invoices and a native phone app, even on the free plan.', 'Chcete e-faktury přes Peppol a nativní aplikaci, i v bezplatném tarifu.', 'Chcete e-faktúry cez Peppol a natívnu aplikáciu, aj v bezplatnom tarife.', 'Je wilt Peppol-e-facturen en een echte app, ook in het gratis pakket.')
        ],
        switchSteps: importSteps('Jortt')
      }
    },
    {
      key: 'rompslomp',
      name: 'Rompslomp',
      pricingUrl: 'https://rompslomp.nl/tarieven',
      sources: ['https://rompslomp.nl/tarieven'],
      page: {
        lead: t(
          'Rompslomp is a Dutch invoicing and bookkeeping app, part of Visma. The free Starter plan allows 5 invoices a month. Every paid plan has automatic reminders, the btw-aangifte, Peppol (with credits) and the app. The bank link starts on Basic, recurring invoices on Professional.',
          'Rompslomp je nizozemská aplikace na faktury a účetnictví, patří pod Visma. Bezplatný Starter dovolí 5 faktur měsíčně. Každý placený tarif má automatické upomínky, přiznání k DPH, Peppol (za kredity) a aplikaci. Napojení banky začíná v Basic, opakované faktury v Professional.',
          'Rompslomp je holandská aplikácia na faktúry a účtovníctvo, patrí pod Visma. Bezplatný Starter dovolí 5 faktúr mesačne. Každý platený tarif má automatické upomienky, priznanie k DPH, Peppol (za kredity) a aplikáciu. Napojenie banky začína v Basic, opakované faktúry v Professional.',
          'Rompslomp is een Nederlands factuur- en boekhoudprogramma van Visma. Het gratis Starter-pakket heeft 5 facturen per maand. Elk betaald pakket heeft automatische herinneringen, btw-aangifte, Peppol (met credits) en de app. De bankkoppeling begint bij Basic, periodieke facturen bij Professional.'
        ),
        suitsUs: [
          t('You need more than 5 documents a month for free. Billanta includes 10.', 'Potřebujete zdarma víc než 5 dokladů měsíčně. Billanta jich má 10.', 'Potrebujete zadarmo viac ako 5 dokladov mesačne. Billanta ich má 10.', 'Je hebt gratis meer dan 5 documenten per maand nodig. Billanta heeft er 10.'),
          t('You want recurring invoices without the third paid plan.', 'Chcete opakované faktury bez třetího placeného tarifu.', 'Chcete opakované faktúry bez tretieho plateného tarifu.', 'Je wilt periodieke facturen zonder het derde betaalde pakket.'),
          voice
        ],
        suitsThem: [
          btwThem('Rompslomp'),
          t('You want Peppol sending and a native app on the cheapest paid plan.', 'Chcete odesílání přes Peppol a nativní aplikaci už v nejlevnějším placeném tarifu.', 'Chcete odosielanie cez Peppol a natívnu aplikáciu už v najlacnejšom platenom tarife.', 'Je wilt Peppol-verzending en een echte app al in het goedkoopste betaalde pakket.')
        ],
        switchSteps: importSteps('Rompslomp')
      }
    },
    {
      key: 'e-boekhouden',
      name: 'e-Boekhouden.nl',
      pricingUrl: 'https://www.e-boekhouden.nl/prijzen',
      sources: ['https://www.e-boekhouden.nl/prijzen'],
      page: {
        lead: t(
          'e-Boekhouden.nl is a long-running Dutch online bookkeeping app. The ZZP plan covers bookkeeping and invoicing up to 240 bookings a year. Bank links, the btw-aangifte, reminders, subscriptions, UBL, the API and the app are on every plan. There is a 14-day trial, and new businesses get up to 15 months free.',
          'e-Boekhouden.nl je zavedené nizozemské online účetnictví. Tarif ZZP pokryje účetnictví a fakturaci do 240 zápisů ročně. Napojení banky, přiznání k DPH, upomínky, předplatné, UBL, API i aplikace jsou ve všech tarifech. Zkušební doba je 14 dní, nové firmy mají až 15 měsíců zdarma.',
          'e-Boekhouden.nl je zavedené holandské online účtovníctvo. Tarif ZZP pokryje účtovníctvo a fakturáciu do 240 zápisov ročne. Napojenie banky, priznanie k DPH, upomienky, predplatné, UBL, API aj aplikácia sú vo všetkých tarifoch. Skúšobná doba je 14 dní, nové firmy majú až 15 mesiacov zadarmo.',
          'e-Boekhouden.nl is een bekend Nederlands online boekhoudprogramma. Het ZZP-pakket dekt boekhouden en factureren tot 240 boekingen per jaar. Bankkoppelingen, btw-aangifte, herinneringen, abonnementen, UBL, API en de app zitten in elk pakket. Je probeert het 14 dagen gratis, starters krijgen tot 15 maanden gratis.'
        ),
        suitsUs: [
          t('You only need invoices and want a free plan that does not end after a trial.', 'Potřebujete jen faktury a chcete bezplatný tarif, který po zkušební době neskončí.', 'Potrebujete len faktúry a chcete bezplatný tarif, ktorý po skúšobnej dobe neskončí.', 'Je hebt alleen facturen nodig en wilt een gratis pakket dat niet stopt na een proefperiode.'),
          t('You want recurring invoices on a free plan. Billanta includes 2 templates.', 'Chcete opakované faktury v bezplatném tarifu. Billanta má 2 šablony.', 'Chcete opakované faktúry v bezplatnom tarife. Billanta má 2 šablóny.', 'Je wilt periodieke facturen in een gratis pakket. Billanta heeft er 2.'),
          voice
        ],
        suitsThem: [
          btwThem('e-Boekhouden.nl'),
          t('You want full bookkeeping with bank links included in the lowest price.', 'Chcete celé účetnictví s napojením banky už v nejnižší ceně.', 'Chcete celé účtovníctvo s napojením banky už v najnižšej cene.', 'Je wilt een volledige boekhouding met bankkoppeling al in het goedkoopste pakket.')
        ],
        switchSteps: importSteps('e-Boekhouden.nl')
      }
    }
  ],
  rows: [
    {
      key: 'free',
      label: t('Free plan', 'Zdarma', 'Zadarmo', 'Gratis pakket'),
      cells: {
        billanta: t('10 docs/mo, then 10 for €2', '10 dokladů/měs., dalších 10 za 2 €', '10 dokladov/mes., ďalších 10 za 2 €', '10 documenten/mnd, daarna 10 voor € 2'),
        moneybird: t('No, 60-day trial', 'Ne, 60 dní na zkoušku', 'Nie, 60 dní na skúšku', 'Nee, 60 dagen proberen'),
        jortt: t('Yes, no bookkeeping', 'Ano, bez účetnictví', 'Áno, bez účtovníctva', 'Ja, zonder boekhouding'),
        rompslomp: t('5 invoices/mo', '5 faktur/měs.', '5 faktúr/mes.', '5 facturen/mnd'),
        'e-boekhouden': t('No, 14-day trial (15 months for starters)', 'Ne, 14 dní na zkoušku (startupy 15 měsíců)', 'Nie, 14 dní na skúšku (začínajúci 15 mesiacov)', 'Nee, 14 dagen proberen (starters 15 maanden)')
      },
      good: ['billanta', 'jortt']
    },
    {
      key: 'entry',
      label: t('Cheapest plan', 'Nejlevnější tarif', 'Najlacnejší tarif', 'Goedkoopste pakket'),
      cells: {
        // Filled at runtime with the visitor's Start price.
        billanta: t(`${entryPrice('EUR', 'en-IE')}/mo`, `${entryPrice('EUR', 'cs-CZ')}/měs.`, `${entryPrice('EUR', 'sk-SK')}/mes.`, `${entryPrice('EUR', 'nl-NL')}/mnd`),
        moneybird: t('€3/mo for 1 invoice, Start €15/mo', '3 €/měs. za 1 fakturu, Start 15 €/měs.', '3 €/mes. za 1 faktúru, Start 15 €/mes.', '€ 3/mnd voor 1 factuur, Start € 15/mnd'),
        jortt: t('€19.95/mo', '19,95 €/měs.', '19,95 €/mes.', '€ 19,95/mnd'),
        rompslomp: t('€8.95/mo, 8 invoices', '8,95 €/měs., 8 faktur', '8,95 €/mes., 8 faktúr', '€ 8,95/mnd, 8 facturen'),
        'e-boekhouden': t('€9.95/mo, 240 bookings/year', '9,95 €/měs., 240 zápisů/rok', '9,95 €/mes., 240 zápisov/rok', '€ 9,95/mnd, 240 boekingen/jaar')
      },
      good: ['billanta']
    },
    {
      key: 'btw',
      label: t('VAT return (btw-aangifte)', 'Přiznání k DPH (btw-aangifte)', 'Priznanie k DPH (btw-aangifte)', 'Btw-aangifte'),
      cells: {
        billanta: t('No, deadline calendar only', 'Ne, jen kalendář termínů', 'Nie, len kalendár termínov', 'Nee, alleen deadlinekalender'),
        moneybird: t('From Start', 'Od tarifu Start', 'Od tarifu Start', 'Vanaf Start'),
        jortt: t('Paid plans', 'Placené tarify', 'Platené tarify', 'Betaalde pakketten'),
        rompslomp: t('Paid plans', 'Placené tarify', 'Platené tarify', 'Betaalde pakketten'),
        'e-boekhouden': t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle pakketten')
      },
      good: ['jortt', 'rompslomp', 'e-boekhouden']
    },
    {
      key: 'bank',
      label: t('Bank feeds', 'Napojení banky', 'Napojenie banky', 'Bankkoppeling'),
      cells: {
        billanta: t('Statement upload, paid plans', 'Nahraný výpis, placené tarify', 'Nahraný výpis, platené tarify', 'Afschrift uploaden, betaalde pakketten'),
        moneybird: t('Manual import on Start, linked from Groei', 'Ruční import ve Start, napojení od Groei', 'Ručný import v Start, napojenie od Groei', 'Handmatig in Start, gekoppeld vanaf Groei'),
        jortt: t('1 bank on ZZP, unlimited from MKB', '1 banka v ZZP, neomezeně od MKB', '1 banka v ZZP, neobmedzene od MKB', '1 bank in ZZP, onbeperkt vanaf MKB'),
        rompslomp: t('From 2nd paid plan', 'Od 2. placeného', 'Od 2. plateného', 'Vanaf 2e betaalde pakket'),
        'e-boekhouden': t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle pakketten')
      },
      good: ['jortt', 'e-boekhouden']
    },
    {
      key: 'einvoice',
      label: t('Peppol e-invoice', 'E-faktura přes Peppol', 'E-faktúra cez Peppol', 'Peppol-e-factuur'),
      cells: {
        billanta: t('UBL download, no sending', 'Stažení UBL, bez odeslání', 'Stiahnutie UBL, bez odoslania', 'UBL downloaden, niet versturen'),
        moneybird: t('Send and receive, all plans', 'Odeslání i příjem, všechny tarify', 'Odoslanie aj príjem, všetky tarify', 'Versturen en ontvangen, alle pakketten'),
        jortt: t('Send and receive, even free', 'Odeslání i příjem, i zdarma', 'Odoslanie aj príjem, aj zadarmo', 'Versturen en ontvangen, ook gratis'),
        rompslomp: t('Paid plans, with credits', 'Placené tarify, za kredity', 'Platené tarify, za kredity', 'Betaalde pakketten, met credits'),
        'e-boekhouden': t('UBL', 'UBL', 'UBL', 'UBL')
      },
      good: ['moneybird', 'jortt']
    },
    {
      key: 'recurring',
      label: t('Recurring invoices', 'Opakované faktury', 'Opakované faktúry', 'Periodieke facturen'),
      cells: {
        billanta: t('Yes, 2 even free', 'Ano, 2 i zdarma', 'Áno, 2 aj zadarmo', 'Ja, 2 ook gratis'),
        moneybird: t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle pakketten'),
        jortt: t('Top plan only', 'Jen nejvyšší tarif', 'Len najvyšší tarif', 'Alleen duurste pakket'),
        rompslomp: t('From 3rd paid plan', 'Od 3. placeného', 'Od 3. plateného', 'Vanaf 3e betaalde pakket'),
        'e-boekhouden': t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle pakketten')
      },
      good: ['billanta', 'moneybird', 'e-boekhouden']
    },
    {
      key: 'reminders',
      label: t('Payment reminders', 'Upomínky', 'Upomienky', 'Betalingsherinneringen'),
      cells: {
        billanta: t('Automatic on paid plans', 'Automatické v placených', 'Automatické v platených', 'Automatisch in betaalde pakketten'),
        moneybird: t('Automatic, all plans', 'Automatické, všechny tarify', 'Automatické, všetky tarify', 'Automatisch, alle pakketten'),
        jortt: t('Manual', 'Ruční', 'Ručné', 'Handmatig'),
        rompslomp: t('Automatic, paid plans', 'Automatické, placené tarify', 'Automatické, platené tarify', 'Automatisch, betaalde pakketten'),
        'e-boekhouden': t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle pakketten')
      },
      good: ['billanta', 'moneybird', 'rompslomp']
    },
    {
      key: 'api',
      label: t('API', 'API', 'API', 'API'),
      cells: {
        billanta: t('Paid plans', 'Placené tarify', 'Platené tarify', 'Betaalde pakketten'),
        moneybird: t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle pakketten'),
        jortt: t('From 2nd paid plan', 'Od 2. placeného', 'Od 2. plateného', 'Vanaf 2e betaalde pakket'),
        rompslomp: t('Paid plans, 1 link', 'Placené tarify, 1 propojení', 'Platené tarify, 1 prepojenie', 'Betaalde pakketten, 1 koppeling'),
        'e-boekhouden': t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle pakketten')
      },
      good: ['moneybird', 'e-boekhouden']
    },
    {
      key: 'mobile',
      label: t('Mobile app', 'Mobilní aplikace', 'Mobilná aplikácia', 'Mobiele app'),
      cells: {
        billanta: t('Installable web app', 'Instalovatelná webová aplikace', 'Inštalovateľná webová aplikácia', 'Installeerbare web-app'),
        moneybird: t('Scan app', 'Skenovací aplikace', 'Skenovacia aplikácia', 'Scan-app'),
        jortt: t('iOS, Android, even free', 'iOS, Android, i zdarma', 'iOS, Android, aj zadarmo', 'iOS, Android, ook gratis'),
        rompslomp: t('iOS, Android, paid plans', 'iOS, Android, placené', 'iOS, Android, platené', 'iOS, Android, betaalde pakketten'),
        'e-boekhouden': t('Yes', 'Ano', 'Áno', 'Ja')
      },
      good: ['jortt']
    },
    {
      key: 'voice',
      label: t('Invoice by voice / message', 'Faktura hlasem / zprávou', 'Faktúra hlasom / správou', 'Factuur via spraak / bericht'),
      cells: {
        billanta: t('Yes, dictated in the app', 'Ano, diktováním v aplikaci', 'Áno, diktovaním v aplikácii', 'Ja, inspreken in de app'),
        moneybird: NS,
        jortt: NS,
        rompslomp: NS,
        'e-boekhouden': NS
      },
      good: ['billanta']
    }
  ],
  notes: [
    t(
      'Monthly prices. Jortt (€21.95 monthly) and Moneybird Start (€18 monthly) with yearly billing; Jortt and Rompslomp state excl. VAT, Moneybird and e-Boekhouden.nl do not say. e-Boekhouden.nl gives new customers 50% off for the first 12 months. Rompslomp does not say whether yearly billing exists.',
      'Měsíční ceny. Jortt (21,95 € měsíčně) a Moneybird Start (18 € měsíčně) při ročním placení; Jortt a Rompslomp uvádějí ceny bez DPH, Moneybird a e-Boekhouden.nl to neříkají. e-Boekhouden.nl dává novým zákazníkům 50% slevu na prvních 12 měsíců. Rompslomp neuvádí, zda jde platit ročně.',
      'Mesačné ceny. Jortt (21,95 € mesačne) a Moneybird Start (18 € mesačne) pri ročnej platbe; Jortt a Rompslomp uvádzajú ceny bez DPH, Moneybird a e-Boekhouden.nl to nehovoria. e-Boekhouden.nl dáva novým zákazníkom 50 % zľavu na prvých 12 mesiacov. Rompslomp neuvádza, či sa dá platiť ročne.',
      'Maandprijzen. Jortt (€ 21,95 per maand) en Moneybird Start (€ 18 per maand) bij jaarbetaling; Jortt en Rompslomp noemen prijzen excl. btw, Moneybird en e-Boekhouden.nl zeggen het niet. e-Boekhouden.nl geeft nieuwe klanten de eerste 12 maanden 50% korting. Rompslomp zegt niet of jaarbetaling kan.'
    ),
    t(
      '"2nd paid plan" means the second cheapest paid plan. "–" means the vendor\'s price page does not say.',
      '„2. placený" znamená druhý nejlevnější placený tarif. „–" znamená, že to ceník dodavatele neuvádí.',
      '„2. platený" znamená druhý najlacnejší platený tarif. „–" znamená, že to cenník dodávateľa neuvádza.',
      '"2e betaalde pakket" is het op een na goedkoopste betaalde pakket. "–" betekent dat de prijspagina van de leverancier het niet vermeldt.'
    )
  ]
};
