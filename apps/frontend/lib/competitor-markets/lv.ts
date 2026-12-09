/**
 * Latvia: pats.lv (local accounting app with a free invoicing plan, aimed at
 * the self-employed), Jumis Finance (cloud bookkeeping of the Jumis family)
 * and Invoice123 (Lithuanian invoicing app with a Latvian site). Visma
 * Horizon was left out: its price is on request only.
 *
 * Invoice123's Latvian FAQ names only Lithuanian and English invoices, while
 * the Lithuanian price list of the same app (Sąskaita123) also lists
 * Latvian; the language cell says both, and both pages are in `sources`.
 */
import type { CompetitorMarket, MarketText } from './types';
import { BILLANTA, LABELS, SUITS_US, SWITCH_TAIL, notStated, pick, entry } from './north-shared';

const LOCAL = 'lv' as const;
const l = (en: string, cs: string, sk: string, lv: string): MarketText => ({ en, cs, sk, local: lv });
const b = (key: keyof typeof BILLANTA) => pick(BILLANTA[key], LOCAL);
const NS = notStated(LOCAL);
const tail = SWITCH_TAIL.map((x) => pick(x, LOCAL));

const noLatvian = l(
  'Not in Latvian yet; English, German, Polish and 15 other languages',
  'Lotyšsky zatím ne; anglicky, německy, polsky a v 15 dalších jazycích',
  'Po lotyšsky zatiaľ nie; po anglicky, nemecky, poľsky a v 15 ďalších jazykoch',
  'Latviski vēl nē; angliski, vāciski, poliski un vēl 15 valodās'
);

const PATS = 'https://pats.lv/';
const PATS_BLOG = 'https://pats.lv/en/blog/jaunums-bezmaksas-rekini';
const JUMIS = 'https://www.mansjumis.lv/cenas';
const I123 = 'https://invoice123.com/lv';
const I123_LT = 'https://saskaita123.lt/kainos/';

export const market: CompetitorMarket = {
  country: 'LV',
  comparedAt: '2026-12',
  currency: 'EUR',
  brands: [
    {
      key: 'pats-lv',
      name: 'pats.lv',
      pricingUrl: PATS,
      sources: [PATS, PATS_BLOG],
      page: {
        lead: l(
          'pats.lv is a Latvian online accounting app for the self-employed and small companies, with a free plan for invoicing. Billanta is an invoicing app with AI that does not keep your books. Where do they differ, and when is each worth it?',
          'pats.lv je lotyšská online účetní aplikace pro OSVČ a malé firmy s bezplatným tarifem na fakturaci. Billanta je fakturační aplikace s AI, která účetnictví nevede. V čem se liší a kdy se vyplatí která?',
          'pats.lv je lotyšská online účtovná aplikácia pre živnostníkov a malé firmy s bezplatným plánom na fakturáciu. Billanta je fakturačná aplikácia s AI, ktorá účtovníctvo nevedie. V čom sa líšia a kedy sa oplatí ktorá?',
          'pats.lv ir Latvijas tiešsaistes grāmatvedības programma pašnodarbinātajiem un mazajiem uzņēmumiem ar bezmaksas plānu rēķiniem. Billanta ir rēķinu programma ar MI, kas grāmatvedību nekārto. Ar ko tās atšķiras un kad kura ir izdevīgāka?'
        ),
        suitsUs: [
          pick(SUITS_US.aiAndVoice, LOCAL),
          l(
            'You want recurring invoices and automatic payment reminders. The pats.lv price list mentions neither.',
            'Chcete pravidelné faktury a automatické upomínky. Ceník pats.lv nezmiňuje ani jedno.',
            'Chcete pravidelné faktúry a automatické upomienky. Cenník pats.lv nespomína ani jedno.',
            'Gribi periodiskus rēķinus un automātiskus maksājumu atgādinājumus. pats.lv cenrādī nav minēts ne viens, ne otrs.'
          ),
          l(
            'You want an EPC QR code on every invoice, even on the free plan, so customers pay by scanning it in their banking app.',
            'Chcete EPC QR kód na každé faktuře, i v bezplatném tarifu, aby odběratel zaplatil naskenováním v bankovní aplikaci.',
            'Chcete EPC QR kód na každej faktúre, aj v bezplatnom pláne, aby odberateľ zaplatil naskenovaním v bankovej aplikácii.',
            'Gribi EPC QR kodu uz katra rēķina, arī bezmaksas plānā, lai klients samaksā, to noskenējot bankas lietotnē.'
          ),
          pick(SUITS_US.history, LOCAL)
        ],
        suitsThem: [
          l(
            'You want your books, VAT return and annual report in the same app. Billanta only handles invoicing.',
            'Chcete účetnictví, přiznání k DPH a roční závěrku v jedné aplikaci. Billanta řeší jen fakturaci.',
            'Chcete účtovníctvo, daňové priznanie k DPH a účtovnú závierku v jednej aplikácii. Billanta rieši len fakturáciu.',
            'Gribi grāmatvedību, PVN deklarāciju un gada pārskatu vienā programmā. Billanta kārto tikai rēķinus.'
          ),
          l(
            'You need invoices in Latvian. Billanta cannot print them in Latvian yet.',
            'Potřebujete faktury v lotyštině. Billanta je lotyšsky zatím netiskne.',
            'Potrebujete faktúry v lotyštine. Billanta ich po lotyšsky zatiaľ netlačí.',
            'Tev vajag rēķinus latviešu valodā. Billanta tos latviski vēl neizdrukā.'
          ),
          l(
            'You want bank statements fetched automatically (Pro and Premium) instead of uploading a file.',
            'Chcete, aby se výpisy z banky stahovaly samy (Pro a Premium), ne nahrávat soubor.',
            'Chcete, aby sa výpisy z banky sťahovali samy (Pro a Premium), nie nahrávať súbor.',
            'Gribi, lai bankas izraksti tiek saņemti automātiski (Pro un Premium), nevis augšupielādēt failu.'
          )
        ],
        switchSteps: [
          l(
            'In pats.lv, export your invoices and customers to CSV or Excel, if your plan allows it. pats.lv says you can still export entered data for 90 days after a plan ends.',
            'V pats.lv vyexportujte faktury a odběratele do CSV nebo Excelu, pokud to váš tarif umožňuje. Podle pats.lv lze zadaná data exportovat ještě 90 dní po skončení tarifu.',
            'V pats.lv vyexportujte faktúry a odberateľov do CSV alebo Excelu, ak to váš plán umožňuje. Podľa pats.lv sa zadané údaje dajú exportovať ešte 90 dní po skončení plánu.',
            'pats.lv eksportē rēķinus un klientus CSV vai Excel formātā, ja tavs plāns to atļauj. pats.lv norāda, ka ievadītos datus var eksportēt vēl 90 dienas pēc plāna beigām.'
          ),
          ...tail
        ]
      }
    },
    {
      key: 'jumis',
      name: 'Jumis Finance',
      pricingUrl: JUMIS,
      sources: [JUMIS],
      page: {
        lead: l(
          'Jumis Finance is the cloud bookkeeping app of the Latvian Jumis family, which belongs to Visma. Billanta only does invoicing, with AI included and a free plan. Which one fits you?',
          'Jumis Finance je cloudové účetnictví z lotyšské rodiny Jumis, která patří pod Visma. Billanta dělá jen fakturaci, s AI a bezplatným tarifem. Která se hodí vám?',
          'Jumis Finance je cloudové účtovníctvo z lotyšskej rodiny Jumis, ktorá patrí pod Visma. Billanta robí len fakturáciu, s AI a bezplatným plánom. Ktorá sa hodí vám?',
          'Jumis Finance ir mākoņa grāmatvedības programma no Latvijas Jumis saimes, kas pieder Visma. Billanta nodarbojas tikai ar rēķiniem, tai ir MI un bezmaksas plāns. Kura der tev?'
        ),
        suitsUs: [
          l(
            'You want to start for free. Jumis Finance starts at €10 a month after a 14-day trial.',
            'Chcete začít zdarma. Jumis Finance stojí po 14denní zkušební době od 10 € měsíčně.',
            'Chcete začať zadarmo. Jumis Finance stojí po 14-dňovej skúšobnej dobe od 10 € mesačne.',
            'Gribi sākt bez maksas. Jumis Finance pēc 14 dienu izmēģinājuma maksā no 10 € mēnesī.'
          ),
          pick(SUITS_US.aiAndVoice, LOCAL),
          l(
            'You invoice in foreign currencies. Jumis Finance leaves invoices in other currencies to the full Jumis.',
            'Fakturujete v cizích měnách. Jumis Finance nechává faktury v jiných měnách až plnému Jumisu.',
            'Fakturujete v cudzích menách. Jumis Finance necháva faktúry v iných menách až plnému Jumisu.',
            'Izraksti rēķinus ārvalstu valūtās. Jumis Finance rēķinus citās valūtās atstāj pilnajai Jumis versijai.'
          ),
          l(
            'You want automatic payment reminders. Jumis lists dunning letters only in the full Jumis, not in Finance.',
            'Chcete automatické upomínky. Jumis má upomínací dopisy jen v plném Jumisu, ne ve Finance.',
            'Chcete automatické upomienky. Jumis má upomienkové listy len v plnom Jumise, nie vo Finance.',
            'Gribi automātiskus maksājumu atgādinājumus. Jumis brīdinājuma vēstules parādniekiem piedāvā tikai pilnajā Jumis, ne Finance.'
          )
        ],
        suitsThem: [
          l(
            'You want bookkeeping and the VAT return sent to VID EDS straight from the app.',
            'Chcete účetnictví a přiznání k DPH odeslané do VID EDS přímo z aplikace.',
            'Chcete účtovníctvo a daňové priznanie k DPH odoslané do VID EDS priamo z aplikácie.',
            'Gribi grāmatvedību un PVN deklarāciju, ko iesniedz VID EDS tieši no programmas.'
          ),
          l(
            'You need invoices in Latvian and e-invoices you can email or save for latvija.gov.lv.',
            'Potřebujete faktury v lotyštině a e-faktury, které pošlete e-mailem nebo uložíte pro latvija.gov.lv.',
            'Potrebujete faktúry v lotyštine a e-faktúry, ktoré pošlete e-mailom alebo uložíte pre latvija.gov.lv.',
            'Tev vajag rēķinus latviski un e-rēķinus, ko nosūtīt e-pastā vai saglabāt augšupielādei latvija.gov.lv.'
          ),
          l(
            'You have or will have staff. Jumis People adds payroll from €3 a month.',
            'Máte nebo budete mít zaměstnance. Jumis People přidá mzdy od 3 € měsíčně.',
            'Máte alebo budete mať zamestnancov. Jumis People pridá mzdy od 3 € mesačne.',
            'Tev ir vai būs darbinieki. Jumis People pievieno algu aprēķinu no 3 € mēnesī.'
          )
        ],
        switchSteps: [
          l(
            'In Jumis, export your invoices and customers to CSV or Excel, if your plan allows it.',
            'V Jumisu vyexportujte faktury a odběratele do CSV nebo Excelu, pokud to váš tarif umožňuje.',
            'V Jumise vyexportujte faktúry a odberateľov do CSV alebo Excelu, ak to váš plán umožňuje.',
            'Jumis eksportē rēķinus un klientus CSV vai Excel formātā, ja tavs plāns to atļauj.'
          ),
          ...tail
        ]
      }
    },
    {
      key: 'invoice123',
      name: 'Invoice123',
      pricingUrl: I123,
      sources: [I123, I123_LT],
      page: {
        lead: l(
          'Invoice123 is an online invoicing app from Lithuania with a Latvian version and bank sync. Billanta is an invoicing app with AI and a free plan. Here is how they compare.',
          'Invoice123 je online fakturace z Litvy s lotyšskou verzí a napojením na banku. Billanta je fakturační aplikace s AI a bezplatným tarifem. Takhle si stojí vedle sebe.',
          'Invoice123 je online fakturácia z Litvy s lotyšskou verziou a napojením na banku. Billanta je fakturačná aplikácia s AI a bezplatným plánom. Takto si stoja vedľa seba.',
          'Invoice123 ir tiešsaistes rēķinu programma no Lietuvas ar latviešu versiju un bankas sinhronizāciju. Billanta ir rēķinu programma ar MI un bezmaksas plānu. Lūk, kā tās salīdzināmas.'
        ),
        suitsUs: [
          l(
            'You want a free plan with no time limit. Invoice123 offers a 14-day trial, then a paid plan.',
            'Chcete bezplatný tarif bez časového omezení. Invoice123 nabízí 14denní zkušební dobu a pak placený tarif.',
            'Chcete bezplatný plán bez časového obmedzenia. Invoice123 ponúka 14-dňovú skúšobnú dobu a potom platený plán.',
            'Gribi bezmaksas plānu bez laika ierobežojuma. Invoice123 piedāvā 14 dienu izmēģinājumu, pēc tam maksas plānu.'
          ),
          pick(SUITS_US.aiAndVoice, LOCAL),
          l(
            'You want recurring invoices and the API without the top plan. Invoice123 lists both on Business only.',
            'Chcete pravidelné faktury a API bez nejvyššího tarifu. Invoice123 je má jen v tarifu Business.',
            'Chcete pravidelné faktúry a API bez najvyššieho plánu. Invoice123 ich má len v pláne Business.',
            'Gribi periodiskus rēķinus un API bez augstākā plāna. Invoice123 abus piedāvā tikai plānā Business.'
          ),
          pick(SUITS_US.history, LOCAL)
        ],
        suitsThem: [
          l(
            'You want your bank account synced directly, which Invoice123 lists even on Starter.',
            'Chcete bankovní účet napojený přímo, což Invoice123 uvádí už v tarifu Starter.',
            'Chcete bankový účet napojený priamo, čo Invoice123 uvádza už v pláne Starter.',
            'Gribi bankas kontu sinhronizēt tieši, un Invoice123 to piedāvā jau plānā Starter.'
          ),
          l(
            'You need invoices in Lithuanian, for example because you also sell in Lithuania.',
            'Potřebujete faktury v litevštině, třeba protože prodáváte i v Litvě.',
            'Potrebujete faktúry v litovčine, napríklad preto, že predávate aj v Litve.',
            'Tev vajag rēķinus lietuviešu valodā, piemēram, jo tirgo arī Lietuvā.'
          ),
          l(
            'You sell online and want the e-commerce integrations Invoice123 lists.',
            'Prodáváte online a chcete napojení na e-shopy, které Invoice123 nabízí.',
            'Predávate online a chcete napojenie na e-shopy, ktoré Invoice123 ponúka.',
            'Tirgo tiešsaistē un gribi e-komercijas integrācijas, ko piedāvā Invoice123.'
          )
        ],
        switchSteps: [
          l(
            'In Invoice123, export your invoices and customers to CSV or Excel, if your plan allows it. Invoice123 lists invoice export in several document formats.',
            'V Invoice123 vyexportujte faktury a odběratele do CSV nebo Excelu, pokud to váš tarif umožňuje. Invoice123 uvádí export faktur v několika formátech.',
            'V Invoice123 vyexportujte faktúry a odberateľov do CSV alebo Excelu, ak to váš plán umožňuje. Invoice123 uvádza export faktúr v niekoľkých formátoch.',
            'Invoice123 eksportē rēķinus un klientus CSV vai Excel formātā, ja tavs plāns to atļauj. Invoice123 norāda rēķinu eksportu dažādos dokumentu formātos.'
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
        'pats-lv': l(
          '10 invoices/mo, 10 scanned documents, access to documents for 90 days',
          '10 faktur/měs., 10 naskenovaných dokladů, přístup k dokladům 90 dní',
          '10 faktúr/mes., 10 naskenovaných dokladov, prístup k dokladom 90 dní',
          '10 rēķini mēnesī, 10 skenēti dokumenti, piekļuve dokumentiem 90 dienas'
        ),
        jumis: l('No, 14-day trial', 'Ne, zkušební doba 14 dní', 'Nie, skúšobná doba 14 dní', 'Nē, 14 dienu izmēģinājums'),
        invoice123: l('No, 14-day trial', 'Ne, zkušební doba 14 dní', 'Nie, skúšobná doba 14 dní', 'Nē, 14 dienu izmēģinājums')
      },
      good: ['billanta', 'pats-lv']
    },
    {
      key: 'entry',
      label: pick(LABELS.entry, LOCAL),
      cells: {
        billanta: pick(entry('EUR'), LOCAL),
        'pats-lv': l(
          'Basic €7.50/mo (€90/yr, 10 invoices/mo); Pro €15.83/mo (€190/yr), incl. VAT',
          'Basic 7,50 €/měs. (90 €/rok, 10 faktur/měs.); Pro 15,83 €/měs. (190 €/rok), vč. DPH',
          'Basic 7,50 €/mes. (90 €/rok, 10 faktúr/mes.); Pro 15,83 €/mes. (190 €/rok), vrátane DPH',
          'Basic 7,50 €/mēn. (90 €/gadā, 10 rēķini mēnesī); Pro 15,83 €/mēn. (190 €/gadā), ar PVN'
        ),
        jumis: l('Finance from €10.00/mo', 'Finance od 10,00 €/měs.', 'Finance od 10,00 €/mes.', 'Finance no 10,00 €/mēn.'),
        invoice123: l(
          'Starter €3.30/mo (30 invoices, €3,000 limit); Business €9.99/mo yearly',
          'Starter 3,30 €/měs. (30 faktur, limit 3 000 €); Business 9,99 €/měs. při ročním placení',
          'Starter 3,30 €/mes. (30 faktúr, limit 3 000 €); Business 9,99 €/mes. pri ročnej platbe',
          'Starter 3,30 €/mēn. (30 rēķini, limits 3000 €); Business 9,99 €/mēn., maksājot par gadu'
        )
      },
      good: ['invoice123']
    },
    {
      key: 'language',
      label: l('Invoices in Latvian', 'Faktury v lotyštině', 'Faktúry v lotyštine', 'Rēķini latviešu valodā'),
      cells: {
        billanta: noLatvian,
        'pats-lv': l(
          'Language choice on every plan; languages not listed',
          'Volba jazyka v každém tarifu; jazyky neuvádí',
          'Voľba jazyka v každom pláne; jazyky neuvádza',
          'Valodas izvēle visos plānos; valodas nav uzskaitītas'
        ),
        jumis: l('Yes, Latvian and English', 'Ano, lotyšsky a anglicky', 'Áno, po lotyšsky a anglicky', 'Jā, latviski un angliski'),
        invoice123: l(
          'Latvian, Lithuanian and English per its Lithuanian price list; the Latvian FAQ names only Lithuanian and English',
          'Lotyšsky, litevsky a anglicky podle litevského ceníku; lotyšské FAQ uvádí jen litevštinu a angličtinu',
          'Po lotyšsky, litovsky a anglicky podľa litovského cenníka; lotyšské FAQ uvádza len litovčinu a angličtinu',
          'Latviski, lietuviski un angliski pēc Lietuvas cenrāža; Latvijas BUJ minēta tikai lietuviešu un angļu valoda'
        )
      },
      good: ['jumis']
    },
    {
      key: 'bank',
      label: pick(LABELS.bank, LOCAL),
      cells: {
        billanta: b('bank'),
        'pats-lv': l(
          'Automatic bank statements on Pro and Premium',
          'Automatické stahování výpisů v Pro a Premium',
          'Automatické sťahovanie výpisov v Pro a Premium',
          'Automātiska bankas izrakstu saņemšana Pro un Premium plānā'
        ),
        jumis: l(
          'Automatic statement import via Swedbank Gateway; other banks via GoCardless with the Jumis Online add-on',
          'Automatický import výpisů přes Swedbank Gateway; jiné banky přes GoCardless s doplňkem Jumis Online',
          'Automatický import výpisov cez Swedbank Gateway; iné banky cez GoCardless s doplnkom Jumis Online',
          'Automātisks izrakstu imports caur Swedbank Gateway; citas bankas caur GoCardless ar papildrisinājumu Jumis Online'
        ),
        invoice123: l(
          'Bank sync: 1 account on Starter, unlimited on Business',
          'Napojení banky: 1 účet ve Starter, neomezeně v Business',
          'Napojenie banky: 1 účet v Starter, neobmedzene v Business',
          'Bankas sinhronizācija: 1 konts plānā Starter, neierobežoti plānā Business'
        )
      },
      good: ['pats-lv', 'jumis', 'invoice123']
    },
    {
      key: 'einvoice',
      label: pick(LABELS.einvoice, LOCAL),
      cells: {
        billanta: b('einvoiceFile'),
        'pats-lv': l(
          'On paid plans, not on Free',
          'V placených tarifech, ne ve Free',
          'V platených plánoch, nie vo Free',
          'Maksas plānos, ne bezmaksas plānā'
        ),
        jumis: l(
          'Create, email and save for latvija.gov.lv; sending via e-adrese only in the full Jumis',
          'Vytvoření, odeslání e-mailem a uložení pro latvija.gov.lv; přes e-adrese jen v plném Jumisu',
          'Vytvorenie, odoslanie e-mailom a uloženie pre latvija.gov.lv; cez e-adrese len v plnom Jumise',
          'Izveide, nosūtīšana e-pastā un saglabāšana latvija.gov.lv; caur e-adresi tikai pilnajā Jumis'
        ),
        invoice123: NS
      },
      good: ['jumis']
    },
    {
      key: 'accounting',
      label: pick(LABELS.accounting, LOCAL),
      cells: {
        billanta: b('accountingNone'),
        'pats-lv': l(
          'Yes from Basic: books, VAT return, annual report, self-employed reports',
          'Ano od Basic: účetnictví, přiznání k DPH, roční závěrka, výkazy OSVČ',
          'Áno od Basic: účtovníctvo, daňové priznanie k DPH, účtovná závierka, výkazy živnostníka',
          'Jā, no Basic: grāmatvedība, PVN deklarācija, gada pārskats, pašnodarbinātā atskaites'
        ),
        jumis: l(
          'Yes: bookkeeping, VAT return sent to VID EDS',
          'Ano: účetnictví, přiznání k DPH odeslané do VID EDS',
          'Áno: účtovníctvo, daňové priznanie k DPH odoslané do VID EDS',
          'Jā: grāmatvedība, PVN deklarācija tiek iesniegta VID EDS'
        ),
        invoice123: l(
          'Tax calculator and accounting helper',
          'Daňová kalkulačka a pomocník pro účetnictví',
          'Daňová kalkulačka a pomocník pre účtovníctvo',
          'Nodokļu kalkulators un grāmatvedības palīgs'
        )
      },
      good: ['pats-lv', 'jumis']
    },
    {
      key: 'recurring',
      label: pick(LABELS.recurring, LOCAL),
      cells: {
        billanta: b('recurring'),
        'pats-lv': NS,
        jumis: NS,
        invoice123: l('Business plan', 'Tarif Business', 'Plán Business', 'Plāns Business')
      },
      good: ['billanta']
    },
    {
      key: 'reminders',
      label: pick(LABELS.reminders, LOCAL),
      cells: {
        billanta: b('paidPlans'),
        'pats-lv': NS,
        jumis: l(
          'Not in Finance; dunning letters in the full Jumis',
          'Ve Finance ne; upomínací dopisy v plném Jumisu',
          'Vo Finance nie; upomienkové listy v plnom Jumise',
          'Finance nav; brīdinājuma vēstules pilnajā Jumis'
        ),
        invoice123: l('Business plan', 'Tarif Business', 'Plán Business', 'Plāns Business')
      },
      good: ['billanta', 'invoice123']
    },
    {
      key: 'ai',
      label: pick(LABELS.ai, LOCAL),
      cells: {
        billanta: b('ai'),
        'pats-lv': l(
          'Receipt and invoice scanning, 10/mo on Free and Basic, unlimited on Pro',
          'Skenování účtenek a faktur, 10/měs. ve Free a Basic, neomezeně v Pro',
          'Skenovanie bločkov a faktúr, 10/mes. vo Free a Basic, neobmedzene v Pro',
          'Čeku un rēķinu skenēšana, 10 mēnesī Free un Basic plānā, neierobežoti Pro'
        ),
        jumis: l(
          'Expense document digitising with the Jumis Online add-on',
          'Digitalizace výdajových dokladů s doplňkem Jumis Online',
          'Digitalizácia výdavkových dokladov s doplnkom Jumis Online',
          'Izdevumu dokumentu digitalizēšana ar papildrisinājumu Jumis Online'
        ),
        invoice123: NS
      },
      good: ['billanta']
    },
    {
      key: 'voice',
      label: pick(LABELS.voice, LOCAL),
      cells: { billanta: b('voice'), 'pats-lv': NS, jumis: NS, invoice123: NS },
      good: ['billanta']
    },
    {
      key: 'qr',
      label: pick(LABELS.qr, LOCAL),
      cells: {
        billanta: b('qrEpc'),
        'pats-lv': l(
          'No QR listed; card or bank transfer payment on the invoice from Basic',
          'QR neuvádí; platba kartou nebo převodem z faktury od Basic',
          'QR neuvádza; platba kartou alebo prevodom z faktúry od Basic',
          'QR nav minēts; apmaksa ar karti vai pārskaitījumu no rēķina, sākot ar Basic'
        ),
        jumis: l(
          'No QR listed; payment link in emailed invoices (paid add-on)',
          'QR neuvádí; platební odkaz v e-mailu s fakturou (placený doplněk)',
          'QR neuvádza; platobný odkaz v e-maile s faktúrou (platený doplnok)',
          'QR nav minēts; maksājuma saite rēķina e-pastā (maksas papildrisinājums)'
        ),
        invoice123: NS
      },
      good: ['billanta']
    },
    {
      key: 'currencies',
      label: pick(LABELS.currencies, LOCAL),
      cells: {
        billanta: b('currenciesEcb'),
        'pats-lv': NS,
        jumis: l(
          'Not in Finance; invoices in other currencies in the full Jumis',
          'Ve Finance ne; faktury v jiných měnách v plném Jumisu',
          'Vo Finance nie; faktúry v iných menách v plnom Jumise',
          'Finance nav; rēķini citās valūtās pilnajā Jumis'
        ),
        invoice123: NS
      },
      good: ['billanta']
    },
    {
      key: 'api',
      label: pick(LABELS.api, LOCAL),
      cells: {
        billanta: b('paidPlans'),
        'pats-lv': NS,
        jumis: NS,
        invoice123: l('Business plan', 'Tarif Business', 'Plán Business', 'Plāns Business')
      },
      good: ['billanta', 'invoice123']
    },
    {
      key: 'history',
      label: pick(LABELS.history, LOCAL),
      cells: { billanta: b('yes'), 'pats-lv': NS, jumis: NS, invoice123: NS },
      good: ['billanta']
    }
  ],
  notes: [
    l(
      'Prices per month, read in December 2026. pats.lv prices include VAT and are yearly prices divided by 12 (monthly billing: Basic €9, Pro €19). The Jumis and Invoice123 pages do not say whether VAT is included.',
      'Ceny za měsíc, čteno v prosinci 2026. Ceny pats.lv jsou vč. DPH a jde o roční cenu dělenou 12 (při měsíčním placení Basic 9 €, Pro 19 €). Stránky Jumis a Invoice123 neuvádějí, zda jsou ceny s DPH.',
      'Ceny za mesiac, čítané v decembri 2026. Ceny pats.lv sú vrátane DPH a ide o ročnú cenu delenú 12 (pri mesačnej platbe Basic 9 €, Pro 19 €). Stránky Jumis a Invoice123 neuvádzajú, či sú ceny s DPH.',
      'Cenas mēnesī, skatītas 2026. gada decembrī. pats.lv cenas ir ar PVN un ir gada cena, dalīta ar 12 (maksājot par mēnesi: Basic 9 €, Pro 19 €). Jumis un Invoice123 lapās nav norādīts, vai cenas ir ar PVN.'
    ),
    l(
      'Structured e-invoices are mandatory for public sector buyers in Latvia since 2025 and for all B2B invoices from 1 January 2028 (VID). Billanta makes a Peppol BIS 3.0 file but does not send it over e-adrese or Peppol.',
      'Strukturované e-faktury jsou v Lotyšsku povinné pro veřejný sektor od roku 2025 a pro všechny B2B faktury od 1. ledna 2028 (VID). Billanta vytvoří soubor Peppol BIS 3.0, ale přes e-adrese ani Peppol ho neodešle.',
      'Štruktúrované e-faktúry sú v Lotyšsku povinné pre verejný sektor od roku 2025 a pre všetky B2B faktúry od 1. januára 2028 (VID). Billanta vytvorí súbor Peppol BIS 3.0, ale cez e-adrese ani Peppol ho neodošle.',
      'Strukturēti e-rēķini Latvijā ir obligāti darījumos ar valsts iestādēm kopš 2025. gada un visos B2B darījumos no 2028. gada 1. janvāra (VID). Billanta izveido Peppol BIS 3.0 failu, bet nesūta to caur e-adresi vai Peppol.'
    )
  ]
};
