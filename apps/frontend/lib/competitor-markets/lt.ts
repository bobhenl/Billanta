/**
 * Lithuania: Sąskaita123 (the most visible invoicing app, bank links and
 * i.SAF), invoice.lt (simple invoicing with an unlimited free plan) and
 * Sąskaita plius (cheap invoicing that grows into bookkeeping for an MB).
 * B1.lt now redirects to site.pro accounting with a per-company price, and
 * Rivilė is an ERP, so neither is what a freelancer picks between.
 *
 * Billanta has no i.SAF export: the LT country pack only knows the deadline.
 * Every Lithuanian competitor here has one, so the row says so plainly.
 */
import type { CompetitorMarket, MarketText } from './types';
import { BILLANTA, LABELS, SUITS_US, SWITCH_TAIL, notStated, pick, entry } from './north-shared';

const LOCAL = 'lt' as const;
const l = (en: string, cs: string, sk: string, lt: string): MarketText => ({ en, cs, sk, local: lt });
const b = (key: keyof typeof BILLANTA) => pick(BILLANTA[key], LOCAL);
const NS = notStated(LOCAL);
const tail = SWITCH_TAIL.map((x) => pick(x, LOCAL));

const S123 = 'https://saskaita123.lt/kainos/';
const S123_HOME = 'https://saskaita123.lt/';
const INVLT = 'https://www.invoice.lt/';
const SPLIUS = 'https://www.saskaitaplius.lt/kaina';

const noIsaf = l(
  'No i.SAF file yet; you send the register from your accountant\'s software',
  'Soubor i.SAF zatím ne; registr odešlete z programu účetní',
  'Súbor i.SAF zatiaľ nie; register odošlete z programu účtovníčky',
  'i.SAF failo dar nėra; registrą pateiksite iš buhalterio programos'
);

export const market: CompetitorMarket = {
  country: 'LT',
  comparedAt: '2026-12',
  currency: 'EUR',
  brands: [
    {
      key: 'saskaita123',
      name: 'Sąskaita123',
      pricingUrl: S123,
      sources: [S123, S123_HOME],
      page: {
        lead: l(
          'Sąskaita123 is a Lithuanian online invoicing app with bank links, i.SAF export and exports to local accounting software. Billanta is an invoicing app with AI and a free plan that is not limited by turnover. How do they compare?',
          'Sąskaita123 je litevská online fakturace s napojením na banky, exportem i.SAF a exporty do místních účetních programů. Billanta je fakturační aplikace s AI a bezplatným tarifem bez limitu obratu. Jak si stojí?',
          'Sąskaita123 je litovská online fakturácia s napojením na banky, exportom i.SAF a exportmi do miestnych účtovných programov. Billanta je fakturačná aplikácia s AI a bezplatným plánom bez limitu obratu. Ako si stoja?',
          'Sąskaita123 yra lietuviška internetinė sąskaitų programa su banko jungtimis, i.SAF eksportu ir eksportu į vietines apskaitos programas. Billanta yra sąskaitų programa su DI ir nemokamu planu be apyvartos ribos. Kaip jos skiriasi?'
        ),
        suitsUs: [
          l(
            'Your free plan should not stop at 3 invoices or €1,000 of turnover a month, as Sąskaita123 Free does.',
            'Nechcete, aby bezplatný tarif skončil na 3 fakturách nebo 1 000 € obratu měsíčně jako Sąskaita123 Free.',
            'Nechcete, aby bezplatný plán skončil pri 3 faktúrach alebo 1 000 € obratu mesačne ako Sąskaita123 Free.',
            'Nenorite, kad nemokamas planas baigtųsi ties 3 sąskaitomis ar 1 000 € apyvartos per mėnesį, kaip Sąskaita123 Free.'
          ),
          pick(SUITS_US.aiAndVoice, LOCAL),
          l(
            'You want recurring invoices on the free plan. Sąskaita123 starts them on Freelance.',
            'Chcete pravidelné faktury i v bezplatném tarifu. Sąskaita123 je má až od tarifu Freelance.',
            'Chcete pravidelné faktúry aj v bezplatnom pláne. Sąskaita123 ich má až od plánu Freelance.',
            'Norite periodinių sąskaitų ir nemokamame plane. Sąskaita123 jas siūlo tik nuo Freelance plano.'
          ),
          pick(SUITS_US.history, LOCAL)
        ],
        suitsThem: [
          l(
            'You need invoices in Lithuanian and an i.SAF export for VMI. Billanta has neither yet.',
            'Potřebujete faktury v litevštině a export i.SAF pro VMI. Billanta zatím nemá ani jedno.',
            'Potrebujete faktúry v litovčine a export i.SAF pre VMI. Billanta zatiaľ nemá ani jedno.',
            'Jums reikia sąskaitų lietuvių kalba ir i.SAF eksporto VMI. Billanta kol kas neturi nė vieno.'
          ),
          l(
            'You want payments pulled straight from Swedbank, SEB, Luminor and other Lithuanian banks, not from an uploaded statement.',
            'Chcete platby stahovat přímo ze Swedbank, SEB, Luminor a dalších litevských bank, ne z nahraného výpisu.',
            'Chcete platby sťahovať priamo zo Swedbank, SEB, Luminor a ďalších litovských bánk, nie z nahraného výpisu.',
            'Norite, kad mokėjimai būtų gaunami tiesiai iš Swedbank, SEB, Luminor ir kitų Lietuvos bankų, o ne iš įkelto išrašo.'
          ),
          l(
            'You sell to the public sector through SABIS or your accountant uses Rivilė, Finvalda, Centas or Agnum.',
            'Prodáváte veřejnému sektoru přes SABIS nebo vaše účetní používá Rivilė, Finvalda, Centas či Agnum.',
            'Predávate verejnému sektoru cez SABIS alebo vaša účtovníčka používa Rivilė, Finvalda, Centas či Agnum.',
            'Parduodate viešajam sektoriui per SABIS arba jūsų buhalteris naudoja Rivilė, Finvalda, Centas ar Agnum.'
          )
        ],
        switchSteps: [
          l(
            'In Sąskaita123, export your invoices and customers to CSV or Excel, if your plan allows it.',
            'V Sąskaita123 vyexportujte faktury a odběratele do CSV nebo Excelu, pokud to váš tarif umožňuje.',
            'V Sąskaita123 vyexportujte faktúry a odberateľov do CSV alebo Excelu, ak to váš plán umožňuje.',
            'Sąskaita123 eksportuokite sąskaitas ir klientus į CSV arba Excel, jei jūsų planas tai leidžia.'
          ),
          ...tail
        ]
      }
    },
    {
      key: 'invoice-lt',
      name: 'invoice.lt',
      pricingUrl: INVLT,
      sources: [INVLT],
      page: {
        lead: l(
          'invoice.lt is a simple Lithuanian invoicing app with a free plan and a PRO plan that adds i.SAF and bank statement import. Billanta is an invoicing app with AI. Which suits you?',
          'invoice.lt je jednoduchá litevská fakturace s bezplatným tarifem a tarifem PRO, který přidává i.SAF a import výpisů. Billanta je fakturační aplikace s AI. Která se hodí vám?',
          'invoice.lt je jednoduchá litovská fakturácia s bezplatným plánom a plánom PRO, ktorý pridáva i.SAF a import výpisov. Billanta je fakturačná aplikácia s AI. Ktorá sa hodí vám?',
          'invoice.lt yra paprasta lietuviška sąskaitų programa su nemokamu planu ir PRO planu, kuris prideda i.SAF ir banko išrašų importą. Billanta yra sąskaitų programa su DI. Kuri jums tinka?'
        ),
        suitsUs: [
          l(
            'You want to email invoices straight from the app without a monthly cap. invoice.lt Free sends up to 10 emails a month.',
            'Chcete posílat faktury e-mailem přímo z aplikace bez měsíčního stropu. invoice.lt Free pošle nejvýš 10 e-mailů měsíčně.',
            'Chcete posielať faktúry e-mailom priamo z aplikácie bez mesačného stropu. invoice.lt Free pošle najviac 10 e-mailov mesačne.',
            'Norite siųsti sąskaitas el. paštu tiesiai iš programos be mėnesio ribos. invoice.lt Free išsiunčia iki 10 laiškų per mėnesį.'
          ),
          pick(SUITS_US.aiAndVoice, LOCAL),
          l(
            'You want recurring invoices without paying. invoice.lt has them on PRO only.',
            'Chcete pravidelné faktury bez placení. invoice.lt je má jen v PRO.',
            'Chcete pravidelné faktúry bez platenia. invoice.lt ich má len v PRO.',
            'Norite periodinių sąskaitų nemokėdami. invoice.lt jas turi tik PRO plane.'
          ),
          l(
            'You want an EPC QR code on euro invoices and a Peppol file you can download.',
            'Chcete EPC QR kód na eurových fakturách a soubor Peppol ke stažení.',
            'Chcete EPC QR kód na eurových faktúrach a súbor Peppol na stiahnutie.',
            'Norite EPC QR kodo eurų sąskaitose ir Peppol failo, kurį galima atsisiųsti.'
          )
        ],
        suitsThem: [
          l(
            'You issue many invoices and want them free with no document count. invoice.lt Free has no invoice limit.',
            'Vystavujete hodně faktur a chcete je zdarma bez počítání dokladů. invoice.lt Free nemá limit faktur.',
            'Vystavujete veľa faktúr a chcete ich zadarmo bez počítania dokladov. invoice.lt Free nemá limit faktúr.',
            'Išrašote daug sąskaitų ir norite jų nemokamai be dokumentų skaičiavimo. invoice.lt Free neriboja sąskaitų skaičiaus.'
          ),
          l(
            'You need invoices in Lithuanian and an i.SAF export for VMI.',
            'Potřebujete faktury v litevštině a export i.SAF pro VMI.',
            'Potrebujete faktúry v litovčine a export i.SAF pre VMI.',
            'Jums reikia sąskaitų lietuvių kalba ir i.SAF eksporto VMI.'
          )
        ],
        switchSteps: [
          l(
            'In invoice.lt, export your invoices and customers to CSV or Excel, if your plan allows it. PRO lists XLSX report export.',
            'V invoice.lt vyexportujte faktury a odběratele do CSV nebo Excelu, pokud to váš tarif umožňuje. PRO uvádí export přehledů do XLSX.',
            'V invoice.lt vyexportujte faktúry a odberateľov do CSV alebo Excelu, ak to váš plán umožňuje. PRO uvádza export prehľadov do XLSX.',
            'invoice.lt eksportuokite sąskaitas ir klientus į CSV arba Excel, jei jūsų planas tai leidžia. PRO plane nurodytas ataskaitų eksportas į XLSX.'
          ),
          ...tail
        ]
      }
    },
    {
      key: 'saskaita-plius',
      name: 'Sąskaita plius',
      pricingUrl: SPLIUS,
      sources: [SPLIUS],
      page: {
        lead: l(
          'Sąskaita plius is a Lithuanian invoicing app that is cheap on yearly payment and can grow into bookkeeping for a small partnership (MB). Billanta is an invoicing app with AI and voice input. Here is how they differ.',
          'Sąskaita plius je litevská fakturace, levná při ročním placení, která umí přerůst v účetnictví pro malé společenství (MB). Billanta je fakturační aplikace s AI a hlasovým zadáním. V tom se liší.',
          'Sąskaita plius je litovská fakturácia, lacná pri ročnej platbe, ktorá vie prerásť do účtovníctva pre malé spoločenstvo (MB). Billanta je fakturačná aplikácia s AI a hlasovým zadaním. V tom sa líšia.',
          'Sąskaita plius yra lietuviška sąskaitų programa, pigi mokant už metus, kuri gali išaugti į mažosios bendrijos (MB) apskaitą. Billanta yra sąskaitų programa su DI ir balso įvestimi. Štai kuo jos skiriasi.'
        ),
        suitsUs: [
          pick(SUITS_US.aiAndVoice, LOCAL),
          l(
            'You want automatic payment reminders. Sąskaita plius does not list them.',
            'Chcete automatické upomínky. Sąskaita plius je neuvádí.',
            'Chcete automatické upomienky. Sąskaita plius ich neuvádza.',
            'Norite automatinių mokėjimo priminimų. Sąskaita plius jų nenurodo.'
          ),
          l(
            'You want AI to read receipts without buying credits. Sąskaita plius charges for AI import with credits.',
            'Chcete, aby AI četla účtenky bez nákupu kreditů. Sąskaita plius si AI import účtuje kredity.',
            'Chcete, aby AI čítala bločky bez nákupu kreditov. Sąskaita plius si AI import účtuje kreditmi.',
            'Norite, kad DI skaitytų čekius neperkant kreditų. Sąskaita plius DI importą apmokestina kreditais.'
          ),
          pick(SUITS_US.history, LOCAL)
        ],
        suitsThem: [
          l(
            'You run an MB and want its bookkeeping, journals and declaration drafts in the same app.',
            'Máte MB a chcete jeho účetnictví, deníky a návrhy přiznání v jedné aplikaci.',
            'Máte MB a chcete jeho účtovníctvo, denníky a návrhy priznaní v jednej aplikácii.',
            'Turite MB ir norite jos apskaitos, žurnalų ir deklaracijų projektų vienoje programoje.'
          ),
          l(
            'You need invoices in Lithuanian, i.SAF and i.VAZ exports and SABIS files.',
            'Potřebujete faktury v litevštině, exporty i.SAF a i.VAZ a soubory pro SABIS.',
            'Potrebujete faktúry v litovčine, exporty i.SAF a i.VAZ a súbory pre SABIS.',
            'Jums reikia sąskaitų lietuvių kalba, i.SAF ir i.VAZ eksporto bei SABIS failų.'
          ),
          l(
            'You prefer paying once for 30 or 365 days with no automatic renewal.',
            'Raději platíte jednorázově na 30 nebo 365 dní bez automatického obnovení.',
            'Radšej platíte jednorazovo na 30 alebo 365 dní bez automatického obnovenia.',
            'Mieliau mokate vieną kartą už 30 ar 365 dienas be automatinio pratęsimo.'
          )
        ],
        switchSteps: [
          l(
            'In Sąskaita plius, export your invoices and customers to CSV or Excel, if your plan allows it.',
            'V Sąskaita plius vyexportujte faktury a odběratele do CSV nebo Excelu, pokud to váš tarif umožňuje.',
            'V Sąskaita plius vyexportujte faktúry a odberateľov do CSV alebo Excelu, ak to váš plán umožňuje.',
            'Sąskaita plius eksportuokite sąskaitas ir klientus į CSV arba Excel, jei jūsų planas tai leidžia.'
          ),
          ...tail
        ]
      }
    }
  ],
  rows: [
    {
      key: 'free',
      label: pick(LABELS.free, LOCAL),
      cells: {
        billanta: b('free'),
        saskaita123: l(
          '3 invoices and €1,000 turnover a month',
          '3 faktury a obrat 1 000 € měsíčně',
          '3 faktúry a obrat 1 000 € mesačne',
          '3 sąskaitos ir 1 000 € apyvarta per mėnesį'
        ),
        'invoice-lt': l(
          'Unlimited invoices, up to 10 sent by email a month',
          'Neomezeně faktur, e-mailem nejvýš 10 měsíčně',
          'Neobmedzene faktúr, e-mailom najviac 10 mesačne',
          'Neribotai sąskaitų, el. paštu iki 10 per mėnesį'
        ),
        'saskaita-plius': l(
          'Up to 20 documents or €2,000 income a month',
          'Do 20 dokladů nebo 2 000 € příjmů měsíčně',
          'Do 20 dokladov alebo 2 000 € príjmov mesačne',
          'Iki 20 dokumentų arba 2 000 € pajamų per mėnesį'
        )
      },
      good: ['invoice-lt', 'billanta']
    },
    {
      key: 'entry',
      label: pick(LABELS.entry, LOCAL),
      cells: {
        billanta: pick(entry('EUR'), LOCAL),
        saskaita123: l(
          'Basic €3.30/mo (30 invoices, €3,000 a month); Freelance €5.99/mo yearly',
          'Basic 3,30 €/měs. (30 faktur, 3 000 € měsíčně); Freelance 5,99 €/měs. při ročním placení',
          'Basic 3,30 €/mes. (30 faktúr, 3 000 € mesačne); Freelance 5,99 €/mes. pri ročnej platbe',
          'Basic 3,30 €/mėn. (30 sąskaitų, 3 000 € per mėnesį); Freelance 5,99 €/mėn. mokant už metus'
        ),
        'invoice-lt': l(
          'PRO €8.49/mo yearly (€9.99 quarterly)',
          'PRO 8,49 €/měs. při ročním placení (9,99 € čtvrtletně)',
          'PRO 8,49 €/mes. pri ročnej platbe (9,99 € štvrťročne)',
          'PRO 8,49 €/mėn. mokant už metus (9,99 € mokant ketvirčiais)'
        ),
        'saskaita-plius': l(
          'Pro €3.49/mo when paid for 365 days (€41.88); €4.49 for 30 days',
          'Pro 3,49 €/měs. při platbě na 365 dní (41,88 €); 4,49 € na 30 dní',
          'Pro 3,49 €/mes. pri platbe na 365 dní (41,88 €); 4,49 € na 30 dní',
          'Pro 3,49 €/mėn. mokant už 365 dienas (41,88 €); 4,49 € už 30 dienų'
        )
      },
      good: ['saskaita-plius', 'saskaita123']
    },
    {
      key: 'language',
      label: l('Invoices in Lithuanian', 'Faktury v litevštině', 'Faktúry v litovčine', 'Sąskaitos lietuvių kalba'),
      cells: {
        billanta: l(
          'Not in Lithuanian yet; English, German, Polish and 15 other languages',
          'Litevsky zatím ne; anglicky, německy, polsky a v 15 dalších jazycích',
          'Po litovsky zatiaľ nie; po anglicky, nemecky, poľsky a v 15 ďalších jazykoch',
          'Lietuviškai dar ne; angliškai, vokiškai, lenkiškai ir dar 15 kalbų'
        ),
        saskaita123: l(
          'Yes, Lithuanian, Latvian and English on every plan',
          'Ano, litevsky, lotyšsky a anglicky v každém tarifu',
          'Áno, po litovsky, lotyšsky a anglicky v každom pláne',
          'Taip, lietuvių, latvių ir anglų kalbomis visuose planuose'
        ),
        'invoice-lt': NS,
        'saskaita-plius': l(
          'Lithuanian on Free; Pro adds Latvian, German, English, Spanish, French and Polish',
          'Ve Free litevsky; Pro přidá lotyštinu, němčinu, angličtinu, španělštinu, francouzštinu a polštinu',
          'Vo Free po litovsky; Pro pridá lotyštinu, nemčinu, angličtinu, španielčinu, francúzštinu a poľštinu',
          'Free plane lietuvių kalba; Pro prideda latvių, vokiečių, anglų, ispanų, prancūzų ir lenkų'
        )
      },
      good: ['saskaita123', 'saskaita-plius']
    },
    {
      key: 'bank',
      label: pick(LABELS.bank, LOCAL),
      cells: {
        billanta: b('bank'),
        saskaita123: l(
          'Bank links from Basic: Swedbank, SEB, Šiaulių bankas, Luminor, Citadele, Paysera',
          'Napojení bank od Basic: Swedbank, SEB, Šiaulių bankas, Luminor, Citadele, Paysera',
          'Napojenie bánk od Basic: Swedbank, SEB, Šiaulių bankas, Luminor, Citadele, Paysera',
          'Banko jungtys nuo Basic: Swedbank, SEB, Šiaulių bankas, Luminor, Citadele, Paysera'
        ),
        'invoice-lt': l(
          'Statement import on PRO: SEB, Swedbank, Paysera, ISO 20022 camt.053',
          'Import výpisů v PRO: SEB, Swedbank, Paysera, ISO 20022 camt.053',
          'Import výpisov v PRO: SEB, Swedbank, Paysera, ISO 20022 camt.053',
          'Išrašų importas PRO plane: SEB, Swedbank, Paysera, ISO 20022 camt.053'
        ),
        'saskaita-plius': l(
          'Statement import with automatic matching on Pro',
          'Import výpisů s automatickým párováním v Pro',
          'Import výpisov s automatickým párovaním v Pro',
          'Išrašų importas su automatiniu susiejimu Pro plane'
        )
      },
      good: ['saskaita123']
    },
    {
      key: 'isaf',
      label: l('i.SAF export (VMI)', 'Export i.SAF (VMI)', 'Export i.SAF (VMI)', 'i.SAF eksportas (VMI)'),
      cells: {
        billanta: noIsaf,
        saskaita123: l('From Basic', 'Od Basic', 'Od Basic', 'Nuo Basic'),
        'invoice-lt': l('PRO plan', 'Tarif PRO', 'Plán PRO', 'PRO planas'),
        'saskaita-plius': l(
          'Sales and purchase i.SAF on Pro',
          'Prodejní i nákupní i.SAF v Pro',
          'Predajné aj nákupné i.SAF v Pro',
          'Pardavimų ir pirkimų i.SAF Pro plane'
        )
      },
      good: ['saskaita123', 'invoice-lt', 'saskaita-plius']
    },
    {
      key: 'einvoice',
      label: pick(LABELS.einvoice, LOCAL),
      cells: {
        billanta: b('einvoiceFile'),
        saskaita123: l('SABIS integration from Freelance', 'Napojení na SABIS od Freelance', 'Napojenie na SABIS od Freelance', 'SABIS integracija nuo Freelance'),
        'invoice-lt': NS,
        'saskaita-plius': l(
          'XML file to import into SABIS, on Pro',
          'Soubor XML k importu do SABIS, v Pro',
          'Súbor XML na import do SABIS, v Pro',
          'XML failas importui į SABIS, Pro plane'
        )
      },
      good: ['saskaita123']
    },
    {
      key: 'accounting',
      label: pick(LABELS.accounting, LOCAL),
      cells: {
        billanta: b('accountingNone'),
        saskaita123: l(
          'Export to Rivilė, Finvalda, Centas, Agnum and others; income journal and tax calculator (Freelance)',
          'Export do Rivilė, Finvalda, Centas, Agnum a dalších; deník příjmů a daňová kalkulačka (Freelance)',
          'Export do Rivilė, Finvalda, Centas, Agnum a ďalších; denník príjmov a daňová kalkulačka (Freelance)',
          'Eksportas į Rivilė, Finvalda, Centas, Agnum ir kt.; individualios veiklos žurnalas ir mokesčių skaičiuoklė (Freelance)'
        ),
        'invoice-lt': l(
          'No, the vendor says it is not bookkeeping software; XLSX reports on PRO',
          'Ne, podle výrobce nejde o účetní program; přehledy v XLSX v PRO',
          'Nie, podľa výrobcu nejde o účtovný program; prehľady v XLSX v PRO',
          'Ne, gamintojas nurodo, kad tai ne apskaitos programa; XLSX ataskaitos PRO plane'
        ),
        'saskaita-plius': l(
          'MB bookkeeping and declaration drafts on Pro; Agnum and Centas export',
          'Účetnictví MB a návrhy přiznání v Pro; export do Agnum a Centas',
          'Účtovníctvo MB a návrhy priznaní v Pro; export do Agnum a Centas',
          'MB apskaita ir deklaracijų projektai Pro plane; eksportas į Agnum ir Centas'
        )
      },
      good: ['saskaita-plius', 'saskaita123']
    },
    {
      key: 'recurring',
      label: pick(LABELS.recurring, LOCAL),
      cells: {
        billanta: b('recurring'),
        saskaita123: l('From Freelance', 'Od Freelance', 'Od Freelance', 'Nuo Freelance'),
        'invoice-lt': l('PRO plan', 'Tarif PRO', 'Plán PRO', 'PRO planas'),
        'saskaita-plius': l('Pro plan', 'Tarif Pro', 'Plán Pro', 'Pro planas')
      },
      good: ['billanta']
    },
    {
      key: 'reminders',
      label: pick(LABELS.reminders, LOCAL),
      cells: {
        billanta: b('paidPlans'),
        saskaita123: l('From Freelance', 'Od Freelance', 'Od Freelance', 'Nuo Freelance'),
        'invoice-lt': NS,
        'saskaita-plius': NS
      },
      good: ['billanta', 'saskaita123']
    },
    {
      key: 'ai',
      label: pick(LABELS.ai, LOCAL),
      cells: {
        billanta: b('ai'),
        saskaita123: l(
          'Expense invoice digitising from Freelance',
          'Digitalizace výdajových faktur od Freelance',
          'Digitalizácia výdavkových faktúr od Freelance',
          'Išlaidų sąskaitų skaitmeninimas nuo Freelance'
        ),
        'invoice-lt': NS,
        'saskaita-plius': l(
          'AI invoice import on every plan, paid with credits (20 credits for €2)',
          'AI import faktur v každém tarifu, placený kredity (20 kreditů za 2 €)',
          'AI import faktúr v každom pláne, platený kreditmi (20 kreditov za 2 €)',
          'DI sąskaitų importas visuose planuose, mokamas kreditais (20 kreditų už 2 €)'
        )
      },
      good: ['billanta']
    },
    {
      key: 'voice',
      label: pick(LABELS.voice, LOCAL),
      cells: { billanta: b('voice'), saskaita123: NS, 'invoice-lt': NS, 'saskaita-plius': NS },
      good: ['billanta']
    },
    {
      key: 'currencies',
      label: pick(LABELS.currencies, LOCAL),
      cells: {
        billanta: b('currenciesEcb'),
        saskaita123: l(
          'Extra currency on the invoice from Basic',
          'Další měna na faktuře od Basic',
          'Ďalšia mena na faktúre od Basic',
          'Papildoma valiuta sąskaitoje nuo Basic'
        ),
        'invoice-lt': l(
          'GBP, NOK, PLN, SEK and USD on PRO',
          'GBP, NOK, PLN, SEK a USD v PRO',
          'GBP, NOK, PLN, SEK a USD v PRO',
          'GBP, NOK, PLN, SEK ir USD PRO plane'
        ),
        'saskaita-plius': l('Several currencies on Pro', 'Více měn v Pro', 'Viac mien v Pro', 'Kelios valiutos Pro plane')
      },
      good: ['billanta']
    },
    {
      key: 'api',
      label: pick(LABELS.api, LOCAL),
      cells: {
        billanta: b('paidPlans'),
        saskaita123: l('From Freelance', 'Od Freelance', 'Od Freelance', 'Nuo Freelance'),
        'invoice-lt': NS,
        'saskaita-plius': l('Pro plan', 'Tarif Pro', 'Plán Pro', 'Pro planas')
      },
      good: ['billanta', 'saskaita123', 'saskaita-plius']
    },
    {
      key: 'history',
      label: pick(LABELS.history, LOCAL),
      cells: { billanta: b('yes'), saskaita123: NS, 'invoice-lt': NS, 'saskaita-plius': NS },
      good: ['billanta']
    }
  ],
  notes: [
    l(
      'Prices per month, read in December 2026, with yearly billing where offered. Sąskaita123 and invoice.lt prices exclude VAT. Sąskaita plius does not say whether VAT is included; it sells one-off periods of 30 or 365 days without automatic renewal.',
      'Ceny za měsíc, čteno v prosinci 2026, při ročním placení, kde je nabízeno. Ceny Sąskaita123 a invoice.lt jsou bez DPH. Sąskaita plius neuvádí, zda je DPH v ceně; prodává jednorázová období 30 nebo 365 dní bez automatického obnovení.',
      'Ceny za mesiac, čítané v decembri 2026, pri ročnej platbe, kde sa ponúka. Ceny Sąskaita123 a invoice.lt sú bez DPH. Sąskaita plius neuvádza, či je DPH v cene; predáva jednorazové obdobia 30 alebo 365 dní bez automatického obnovenia.',
      'Kainos per mėnesį, žiūrėta 2026 m. gruodį, mokant už metus, kur tai siūloma. Sąskaita123 ir invoice.lt kainos nurodytos be PVM. Sąskaita plius nenurodo, ar PVM įskaičiuotas; ji parduoda vienkartinius 30 arba 365 dienų laikotarpius be automatinio pratęsimo.'
    ),
    l(
      'VAT payers in Lithuania send VMI a monthly i.SAF register of issued and received invoices by the 20th. Billanta does not create the i.SAF file yet.',
      'Plátci DPH v Litvě posílají VMI každý měsíc do 20. dne registr vydaných a přijatých faktur i.SAF. Billanta soubor i.SAF zatím nevytváří.',
      'Platitelia DPH v Litve posielajú VMI každý mesiac do 20. dňa register vydaných a prijatých faktúr i.SAF. Billanta súbor i.SAF zatiaľ nevytvára.',
      'PVM mokėtojai Lietuvoje kas mėnesį iki 20 d. pateikia VMI išrašytų ir gautų sąskaitų registrą i.SAF. Billanta i.SAF failo kol kas nekuria.'
    )
  ]
};
