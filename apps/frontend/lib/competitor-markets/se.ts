/**
 * Sweden: the invoicing apps Swedish freelancers and small firms usually
 * pick between. Fortnox, Spiris (formerly Visma eEkonomi) and Bokio are
 * bookkeeping programs with invoicing inside; Zervant is invoicing only.
 * Billecta was left out: it sells invoicing and collection services more
 * than an app sole traders sign up for themselves.
 */
import { BILLANTA, LABELS, notStated, pick, SUITS_US, SWITCH_TAIL, t, entry } from './north-shared';
import type { CompetitorMarket, MarketText } from './types';

const L = 'sv' as const;
const NS = notStated(L);
const tail = SWITCH_TAIL.map((x) => pick(x, L));

const genericExport: MarketText = t(
  'Export your invoices and customers to CSV or Excel, if your plan allows it.',
  'Exportujte faktury a odběratele do CSV nebo Excelu, pokud to váš tarif umožňuje.',
  'Exportujte faktúry a odberateľov do CSV alebo Excelu, ak to váš plán umožňuje.',
  'Exportera fakturor och kunder till CSV eller Excel, om ditt paket tillåter det.'
);

const swedishRot: MarketText = t(
  'You do not need Swedish invoices, OCR numbers or ROT/RUT, for example because you bill mostly foreign or business customers in English.',
  'Nepotřebujete švédské faktury, čísla OCR ani ROT/RUT, například protože fakturujete hlavně zahraničním nebo firemním zákazníkům v angličtině.',
  'Nepotrebujete švédske faktúry, čísla OCR ani ROT/RUT, napríklad preto, že fakturujete hlavne zahraničným alebo firemným zákazníkom v angličtine.',
  'Du behöver inte svenska fakturor, OCR-nummer eller ROT/RUT, till exempel för att du mest fakturerar utländska kunder eller företag på engelska.'
);

export const market: CompetitorMarket = {
  country: 'SE',
  comparedAt: '2026-12',
  currency: 'SEK',
  brands: [
    {
      key: 'fortnox',
      name: 'Fortnox',
      pricingUrl: 'https://www.fortnox.se/prislista',
      sources: [
        'https://www.fortnox.se/prislista',
        'https://www.fortnox.se/produkt/fakturering',
        'https://fortnox.se/paket',
        'https://support.fortnox.se/hc/sv/articles/208331555-Inställningar-Nummerserier-och-OCR',
        'https://support.fortnox.se/hc/sv/articles/360016427140-Bokföring-från-kontoutdrag',
        'https://support.fortnox.se/produkthjalp/fakturering/latt-att-skapa-kundfaktura-med-rot-eller-rutavdrag',
        'https://support.fortnox.se/produkthjalp/fakturering/skapa-kundfaktura-med-husabete-i-fortnox-app',
        'https://www.fortnox.se/fortnox-foretagsguide/driva-foretag/skatt/forenkla-momsdeklarationen-med-skatteverkets-nya-api'
      ],
      page: {
        lead: t(
          'Fortnox is a Swedish business platform where invoicing is one module next to bookkeeping, payroll and reporting. Billanta does invoicing only: the first 10 documents a month are free, and AI and voice come with every plan. It has no bookkeeping, no OCR numbers and no Swedish invoices yet.',
          'Fortnox je švédská firemní platforma, kde je fakturace jedním modulem vedle účetnictví, mezd a reportů. Billanta dělá jen fakturaci: prvních 10 dokladů měsíčně je zdarma a AI i hlasové zadávání jsou v každém tarifu. Účetnictví, čísla OCR ani švédské faktury zatím nemá.',
          'Fortnox je švédska firemná platforma, kde je fakturácia jedným modulom popri účtovníctve, mzdách a reportoch. Billanta robí len fakturáciu: prvých 10 dokladov mesačne je zadarmo a AI aj hlasové zadávanie sú v každom pláne. Účtovníctvo, čísla OCR ani švédske faktúry zatiaľ nemá.',
          'Fortnox är en svensk affärsplattform där fakturering är en modul bredvid bokföring, lön och rapporter. Billanta gör bara fakturering: de första 10 dokumenten i månaden är gratis, och AI och röst ingår i alla paket. Bokföring, OCR-nummer och svenska fakturor finns inte än.'
        ),
        suitsUs: [
          t(
            'You send a handful of invoices a month and do not want a fee per invoice: in Fortnox Fakturering Enkel and Standard every invoice costs extra, in Billanta the first 10 documents a month are free.',
            'Posíláte jen pár faktur měsíčně a nechcete platit za každou: ve Fortnox Fakturering Enkel a Standard se platí za každou fakturu, v Billantě je prvních 10 dokladů měsíčně zdarma.',
            'Posielate len pár faktúr mesačne a nechcete platiť za každú: vo Fortnox Fakturering Enkel a Standard sa platí za každú faktúru, v Billante je prvých 10 dokladov mesačne zadarmo.',
            'Du skickar några fakturor i månaden och vill slippa en avgift per faktura: i Fortnox Fakturering Enkel och Standard kostar varje faktura extra, i Billanta är de första 10 dokumenten i månaden gratis.'
          ),
          pick(SUITS_US.aiAndVoice, L),
          pick(SUITS_US.history, L),
          swedishRot
        ],
        suitsThem: [
          t(
            'You want bookkeeping, payroll and the VAT return sent to Skatteverket in the same system as your invoices.',
            'Chcete účetnictví, mzdy a přiznání k DPH odesílané na Skatteverket ve stejném systému jako faktury.',
            'Chcete účtovníctvo, mzdy a daňové priznanie k DPH odosielané na Skatteverket v tom istom systéme ako faktúry.',
            'Du vill ha bokföring, lön och momsdeklarationen till Skatteverket i samma system som fakturorna.'
          ),
          t(
            'You want OCR numbers on invoices and a bank connection that matches payments to invoices on its own.',
            'Chcete čísla OCR na fakturách a napojení na banku, které platby k fakturám spáruje samo.',
            'Chcete čísla OCR na faktúrach a napojenie na banku, ktoré platby k faktúram spáruje samo.',
            'Du vill ha OCR-nummer på fakturorna och en bankkoppling som matchar betalningar mot fakturor av sig själv.'
          ),
          t(
            'You invoice private customers in Swedish with ROT or RUT deduction.',
            'Fakturujete soukromým zákazníkům švédsky se srážkou ROT nebo RUT.',
            'Fakturujete súkromným zákazníkom po švédsky so zrážkou ROT alebo RUT.',
            'Du fakturerar privatpersoner på svenska med ROT- eller RUT-avdrag.'
          )
        ],
        switchSteps: [genericExport, ...tail]
      }
    },
    {
      key: 'spiris',
      name: 'Spiris',
      pricingUrl: 'https://www.spiris.se/priser',
      sources: [
        'https://www.spiris.se/priser',
        'https://support.spiris.se/bokforing-fakturering/sv-se/content/online-help/cashbank-match-transactions.htm',
        'https://support.spiris.se/bokforing-fakturering/sv-se/content/online-help/settings-company.htm',
        'https://support.spiris.se/bokforing-fakturering/en-se/content/online-help/settings-import-export.htm',
        'https://www.spiris.se/nytt-i-spiris/alla-nyheter/momsredovisning-till-skatteverket'
      ],
      page: {
        lead: t(
          'Spiris (formerly Visma eEkonomi) is a Swedish bookkeeping program with invoicing, bank connection and payroll in its plans. Billanta is an invoicing app with a free plan, AI and voice; it does not keep your books, and its invoices are not in Swedish yet.',
          'Spiris (dříve Visma eEkonomi) je švédský účetní program, který má v tarifech fakturaci, napojení na banku i mzdy. Billanta je fakturační aplikace s bezplatným tarifem, AI a hlasovým zadáváním; účetnictví za vás nevede a faktury zatím neumí švédsky.',
          'Spiris (predtým Visma eEkonomi) je švédsky účtovný program, ktorý má v plánoch fakturáciu, napojenie na banku aj mzdy. Billanta je fakturačná aplikácia s bezplatným plánom, AI a hlasovým zadávaním; účtovníctvo za vás nevedie a faktúry zatiaľ nevie po švédsky.',
          'Spiris (tidigare Visma eEkonomi) är ett svenskt bokföringsprogram med fakturering, bankkoppling och lön i paketen. Billanta är en faktureringsapp med gratisplan, AI och röst; den sköter inte din bokföring och fakturorna finns inte på svenska än.'
        ),
        suitsUs: [
          t(
            'You want a free plan for good: Spiris is free only for the first six months of a new company, and Starta then charges 19 kr per invoice on top of the monthly fee.',
            'Chcete bezplatný tarif natrvalo: Spiris je zdarma jen prvních šest měsíců u nové firmy a tarif Starta pak účtuje 19 kr za fakturu navíc k měsíčnímu poplatku.',
            'Chcete bezplatný plán natrvalo: Spiris je zadarmo len prvých šesť mesiacov pri novej firme a plán Starta potom účtuje 19 kr za faktúru navyše k mesačnému poplatku.',
            'Du vill ha en gratisplan på riktigt: Spiris är gratis bara de första sex månaderna för nystartade företag, och Starta tar sedan 19 kr per faktura utöver månadsavgiften.'
          ),
          pick(SUITS_US.aiAndVoice, L),
          pick(SUITS_US.history, L),
          swedishRot
        ],
        suitsThem: [
          t(
            'You want bookkeeping and the VAT return sent to Skatteverket in the same program as your invoices.',
            'Chcete účetnictví a přiznání k DPH odesílané na Skatteverket ve stejném programu jako faktury.',
            'Chcete účtovníctvo a daňové priznanie k DPH odosielané na Skatteverket v tom istom programe ako faktúry.',
            'Du vill ha bokföringen och momsdeklarationen till Skatteverket i samma program som fakturorna.'
          ),
          t(
            'You want a bank connection in every plan and payments matched to invoices by OCR number and amount.',
            'Chcete napojení na banku v každém tarifu a platby párované k fakturám podle čísla OCR a částky.',
            'Chcete napojenie na banku v každom pláne a platby párované k faktúram podľa čísla OCR a sumy.',
            'Du vill ha bankkoppling i alla paket och betalningar som matchas mot fakturor via OCR-nummer och belopp.'
          ),
          t(
            'You send e-invoices or Kivra invoices to Swedish customers, or invoice with ROT or RUT deduction.',
            'Posíláte švédským zákazníkům e-faktury nebo faktury přes Kivru, případně fakturujete se srážkou ROT nebo RUT.',
            'Posielate švédskym zákazníkom e-faktúry alebo faktúry cez Kivru, prípadne fakturujete so zrážkou ROT alebo RUT.',
            'Du skickar e-fakturor eller Kivra-fakturor till svenska kunder, eller fakturerar med ROT- eller RUT-avdrag.'
          )
        ],
        switchSteps: [
          t(
            'In Spiris, export your customer register to CSV (Settings → Import/Export). Invoices come out as an SI file or a zip with PDFs, which Billanta does not read, so bring over customers first and open invoices by hand or as CSV.',
            'Ve Spiris exportujte registr zákazníků do CSV (Nastavení → Import/Export). Faktury se exportují jako soubor SI nebo zip s PDF, které Billanta nenačte, takže nejdřív převeďte odběratele a otevřené faktury ručně nebo přes CSV.',
            'V Spiris exportujte register zákazníkov do CSV (Nastavenia → Import/Export). Faktúry sa exportujú ako súbor SI alebo zip s PDF, ktoré Billanta nenačíta, takže najprv preneste odberateľov a otvorené faktúry ručne alebo cez CSV.',
            'Exportera kundregistret till CSV i Spiris (Inställningar → Import/Export). Fakturor exporteras som SI-fil eller zip med PDF, som Billanta inte läser, så flytta kunderna först och öppna fakturor för hand eller som CSV.'
          ),
          ...tail
        ]
      }
    },
    {
      key: 'bokio',
      name: 'Bokio',
      pricingUrl: 'https://www.bokio.se/priser/',
      sources: [
        'https://www.bokio.se/priser/',
        'https://www.bokio.se/fakturering/',
        'https://www.bokio.se/hjalp/fakturera-kunder/skapa-faktura/kan-jag-lagga-till-ocr-pa-min-faktura/',
        'https://www.bokio.se/hjalp/fakturera-kunder/skapa-faktura/kan-jag-skapa-fakturor-pa-engelska/',
        'https://www.bokio.se/hjalp/fakturera-kunder/skapa-faktura/kan-jag-skapa-fakturor-med-utlandsk-valuta/',
        'https://www.bokio.se/hjalp/bokio-foretagskonto/bokio-foretagskonto/automatisk-avprickning-av-fakturor/',
        'https://www.bokio.se/hjalp/fakturera-kunder/kunder-artiklar/importera-och-exportera-kunder/'
      ],
      page: {
        lead: t(
          'Bokio is a Swedish all-in-one program: bookkeeping, VAT return, annual closing, payroll and a business account, with invoicing included from Premium or as an add-on on Basic. Billanta does invoicing only, with a free plan and AI and voice on every plan, but without Swedish invoices or OCR numbers yet.',
          'Bokio je švédský program „vše v jednom“: účetnictví, přiznání k DPH, roční uzávěrka, mzdy a firemní účet, fakturace je v ceně od tarifu Premium nebo jako doplněk k Basic. Billanta dělá jen fakturaci, s bezplatným tarifem a AI i hlasem v každém tarifu, ale zatím bez švédských faktur a čísel OCR.',
          'Bokio je švédsky program „všetko v jednom“: účtovníctvo, daňové priznanie k DPH, ročná uzávierka, mzdy a firemný účet, fakturácia je v cene od plánu Premium alebo ako doplnok k Basic. Billanta robí len fakturáciu, s bezplatným plánom a AI aj hlasom v každom pláne, ale zatiaľ bez švédskych faktúr a čísel OCR.',
          'Bokio är ett svenskt allt-i-ett-program: bokföring, momsdeklaration, bokslut, lön och företagskonto, med fakturering från Premium eller som tillägg till Basic. Billanta gör bara fakturering, med gratisplan och AI och röst i alla paket, men utan svenska fakturor och OCR-nummer än.'
        ),
        suitsUs: [
          t(
            'You only need invoicing and do not want to pay for a bookkeeping plan: Bokio has no free plan, and its cheapest plan with invoicing costs over 350 kr a month.',
            'Potřebujete jen fakturaci a nechcete platit účetní tarif: Bokio nemá bezplatný tarif a nejlevnější tarif s fakturací stojí přes 350 kr měsíčně.',
            'Potrebujete len fakturáciu a nechcete platiť účtovný plán: Bokio nemá bezplatný plán a najlacnejší plán s fakturáciou stojí viac ako 350 kr mesačne.',
            'Du behöver bara fakturering och vill inte betala för ett bokföringspaket: Bokio har ingen gratisplan, och billigaste paketet med fakturering kostar över 350 kr i månaden.'
          ),
          pick(SUITS_US.aiAndVoice, L),
          pick(SUITS_US.history, L),
          swedishRot
        ],
        suitsThem: [
          t(
            'You want bookkeeping, VAT return, annual closing and payroll in one subscription.',
            'Chcete účetnictví, přiznání k DPH, roční uzávěrku a mzdy v jednom předplatném.',
            'Chcete účtovníctvo, daňové priznanie k DPH, ročnú uzávierku a mzdy v jednom predplatnom.',
            'Du vill ha bokföring, momsdeklaration, bokslut och lön i ett och samma abonnemang.'
          ),
          t(
            'You want a business account where payments with the right OCR number are matched to invoices automatically.',
            'Chcete firemní účet, kde se platby se správným číslem OCR k fakturám spárují automaticky.',
            'Chcete firemný účet, kde sa platby so správnym číslom OCR k faktúram spárujú automaticky.',
            'Du vill ha ett företagskonto där betalningar med rätt OCR-nummer prickas av mot fakturorna automatiskt.'
          ),
          t(
            'You invoice Swedish private customers with OCR, a payment QR code and ROT or RUT deduction.',
            'Fakturujete švédským soukromým zákazníkům s číslem OCR, platebním QR kódem a srážkou ROT nebo RUT.',
            'Fakturujete švédskym súkromným zákazníkom s číslom OCR, platobným QR kódom a zrážkou ROT alebo RUT.',
            'Du fakturerar svenska privatpersoner med OCR, betalnings-QR och ROT- eller RUT-avdrag.'
          )
        ],
        switchSteps: [
          t(
            'In Bokio, export your customers to CSV (Invoicing → Customers → … → Export all). For invoices, export what your plan offers, or move open invoices by hand.',
            'V Bokiu exportujte odběratele do CSV (Fakturering → Kunder → … → Exportera alla). Faktury exportujte tak, jak to váš tarif nabízí, nebo otevřené faktury převeďte ručně.',
            'V Bokiu exportujte odberateľov do CSV (Fakturering → Kunder → … → Exportera alla). Faktúry exportujte tak, ako to váš plán ponúka, alebo otvorené faktúry preneste ručne.',
            'Exportera kunderna till CSV i Bokio (Fakturering → Kunder → … → Exportera alla). Exportera fakturor så som ditt paket erbjuder, eller flytta öppna fakturor för hand.'
          ),
          ...tail
        ]
      }
    },
    {
      key: 'zervant',
      name: 'Zervant',
      pricingUrl: 'https://www.zervant.com/sv/priser/',
      sources: [
        'https://www.zervant.com/sv/priser/',
        'https://www.zervant.com/sv/',
        'https://www.ageras.com/us/support/360036369991-sales-of-services-with-rot-or-rut-deduction-sweden',
        'https://ageras.com/us/support/360036007972-exporting-your-customer-list'
      ],
      page: {
        lead: t(
          'Zervant is an invoicing app from Finland with a Swedish edition, now part of Ageras. Like Billanta it does invoicing only; its free plan is capped at 5 customers and 5 invoices a month, Billanta counts documents and not customers.',
          'Zervant je fakturační aplikace z Finska se švédskou verzí, dnes patří pod Ageras. Stejně jako Billanta dělá jen fakturaci; její bezplatný tarif má strop 5 zákazníků a 5 faktur měsíčně, Billanta počítá doklady, ne odběratele.',
          'Zervant je fakturačná aplikácia z Fínska so švédskou verziou, dnes patrí pod Ageras. Rovnako ako Billanta robí len fakturáciu; jej bezplatný plán má strop 5 zákazníkov a 5 faktúr mesačne, Billanta počíta doklady, nie odberateľov.',
          'Zervant är en faktureringsapp från Finland med en svensk version, i dag en del av Ageras. Precis som Billanta gör den bara fakturering; gratisplanen är begränsad till 5 kunder och 5 fakturor i månaden, Billanta räknar dokument och inte kunder.'
        ),
        suitsUs: [
          pick(SUITS_US.freeNoCustomerLimit, L),
          pick(SUITS_US.aiAndVoice, L),
          t(
            'You need recurring invoices but not a Pro plan: Zervant has them from Pro, Billanta includes two even on the free plan.',
            'Potřebujete pravidelné faktury, ale ne tarif Pro: Zervant je má od Pro, Billanta má dvě i v bezplatném tarifu.',
            'Potrebujete pravidelné faktúry, ale nie plán Pro: Zervant ich má od Pro, Billanta má dve aj v bezplatnom pláne.',
            'Du behöver återkommande fakturor men inte Pro: Zervant har dem från Pro, Billanta har två även i gratisplanen.'
          ),
          pick(SUITS_US.history, L)
        ],
        suitsThem: [
          t(
            'You invoice in Swedish, including ROT and RUT invoices for private customers.',
            'Fakturujete švédsky, včetně faktur se srážkou ROT a RUT pro soukromé zákazníky.',
            'Fakturujete po švédsky, vrátane faktúr so zrážkou ROT a RUT pre súkromných zákazníkov.',
            'Du fakturerar på svenska, även ROT- och RUT-fakturor till privatpersoner.'
          ),
          t(
            'You want e-invoices or paper invoices sent for you: paid plans include a number of such deliveries each month.',
            'Chcete, aby za vás někdo odeslal e-faktury nebo papírové faktury: placené tarify mají určitý počet takových doručení měsíčně v ceně.',
            'Chcete, aby za vás niekto odoslal e-faktúry alebo papierové faktúry: platené plány majú určitý počet takých doručení mesačne v cene.',
            'Du vill att e-fakturor eller pappersfakturor skickas åt dig: betalpaketen har ett antal sådana leveranser per månad.'
          ),
          t(
            'You want a native mobile app rather than a web app on your home screen.',
            'Chcete nativní mobilní aplikaci, ne webovou aplikaci na ploše telefonu.',
            'Chcete natívnu mobilnú aplikáciu, nie webovú aplikáciu na ploche telefónu.',
            'Du vill ha en riktig mobilapp i stället för en webbapp på hemskärmen.'
          )
        ],
        switchSteps: [
          t(
            'In Zervant, download your customer list as a CSV file from the Customers tab. For invoices, export what your plan offers (Zervant can download them as PDFs), or move open invoices by hand.',
            'V Zervantu stáhněte seznam zákazníků jako CSV na kartě Zákazníci. Faktury exportujte tak, jak to tarif nabízí (Zervant je umí stáhnout jako PDF), nebo otevřené faktury převeďte ručně.',
            'V Zervante stiahnite zoznam zákazníkov ako CSV na karte Zákazníci. Faktúry exportujte tak, ako to plán ponúka (Zervant ich vie stiahnuť ako PDF), alebo otvorené faktúry preneste ručne.',
            'Ladda ner kundlistan som CSV-fil under fliken Kunder i Zervant. Exportera fakturor så som ditt paket erbjuder (Zervant kan ladda ner dem som PDF), eller flytta öppna fakturor för hand.'
          ),
          ...tail
        ]
      }
    }
  ],
  rows: [
    {
      key: 'free',
      label: pick(LABELS.free, L),
      cells: {
        billanta: pick(BILLANTA.free, L),
        fortnox: t(
          'Fakturering Enkel: no monthly fee, from 4.90 kr per invoice through Fakturaservice or 39 kr if you send it yourself, plus Fortnox Access from 9 kr/mo',
          'Fakturering Enkel: bez měsíčního poplatku, od 4,90 kr za fakturu přes Fakturaservice nebo 39 kr při vlastním odeslání, k tomu Fortnox Access od 9 kr/měs.',
          'Fakturering Enkel: bez mesačného poplatku, od 4,90 kr za faktúru cez Fakturaservice alebo 39 kr pri vlastnom odoslaní, k tomu Fortnox Access od 9 kr/mes.',
          'Fakturering Enkel: ingen månadsavgift, från 4,90 kr per faktura via Fakturaservice eller 39 kr om du skickar själv, plus Fortnox Access från 9 kr/mån'
        ),
        spiris: t(
          'No; 6 months free for newly started companies',
          'Ne; 6 měsíců zdarma pro nově založené firmy',
          'Nie; 6 mesiacov zadarmo pre novozaložené firmy',
          'Nej; 6 månader gratis för nystartade företag'
        ),
        bokio: t('No; 14-day trial', 'Ne; 14denní zkušební verze', 'Nie; 14-dňová skúšobná verzia', 'Nej; 14 dagars provperiod'),
        zervant: t(
          '5 customers and 5 invoices a month',
          '5 zákazníků a 5 faktur měsíčně',
          '5 zákazníkov a 5 faktúr mesačne',
          '5 kunder och 5 fakturor i månaden'
        )
      },
      good: ['billanta']
    },
    {
      key: 'entry',
      label: pick(LABELS.entry, L),
      cells: {
        billanta: pick(entry('SEK'), L),
        fortnox: t(
          'Fakturering Standard 99 kr/mo (12-month binding) plus from 9.90 kr per invoice you send yourself',
          'Fakturering Standard 99 kr/měs. (úvazek 12 měsíců) a k tomu od 9,90 kr za fakturu, kterou odešlete sami',
          'Fakturering Standard 99 kr/mes. (viazanosť 12 mesiacov) a k tomu od 9,90 kr za faktúru, ktorú odošlete sami',
          'Fakturering Standard 99 kr/mån (12 månaders bindning) plus från 9,90 kr per faktura du skickar själv'
        ),
        spiris: t('Starta 199 kr/mo plus 19 kr per invoice', 'Starta 199 kr/měs. a 19 kr za fakturu', 'Starta 199 kr/mes. a 19 kr za faktúru', 'Starta 199 kr/mån plus 19 kr per faktura'),
        bokio: t(
          'Basic 269 kr/mo plus invoicing 89 kr/mo, or Premium with invoicing 359 kr/mo (yearly billing)',
          'Basic 269 kr/měs. a fakturace 89 kr/měs., nebo Premium s fakturací 359 kr/měs. (roční platba)',
          'Basic 269 kr/mes. a fakturácia 89 kr/mes., alebo Premium s fakturáciou 359 kr/mes. (ročná platba)',
          'Basic 269 kr/mån plus fakturering 89 kr/mån, eller Premium med fakturering 359 kr/mån (årsbetalning)'
        ),
        zervant: t('Start 99.90 kr/mo (yearly billing)', 'Start 99,90 kr/měs. (roční platba)', 'Start 99,90 kr/mes. (ročná platba)', 'Start 99,90 kr/mån (årsbetalning)')
      },
      good: []
    },
    {
      key: 'bank',
      label: pick(LABELS.bank, L),
      cells: {
        billanta: pick(BILLANTA.bank, L),
        fortnox: t(
          'Bank connection in Fortnox Access; payments matched to invoices by OCR, amount and date',
          'Napojení na banku ve Fortnox Access; platby se párují k fakturám podle OCR, částky a data',
          'Napojenie na banku vo Fortnox Access; platby sa párujú k faktúram podľa OCR, sumy a dátumu',
          'Bankkoppling i Fortnox Access; betalningar matchas mot fakturor via OCR, belopp och datum'
        ),
        spiris: t(
          'Bank connection in every plan; matched by OCR number and amount',
          'Napojení na banku v každém tarifu; párování podle čísla OCR a částky',
          'Napojenie na banku v každom pláne; párovanie podľa čísla OCR a sumy',
          'Bankkoppling i alla paket; matchning via OCR-nummer och belopp'
        ),
        bokio: t(
          'Bank connection as a paid add-on; with the Bokio business account, OCR payments are matched automatically',
          'Napojení na banku jako placený doplněk; s firemním účtem Bokio se platby s OCR párují automaticky',
          'Napojenie na banku ako platený doplnok; s firemným účtom Bokio sa platby s OCR párujú automaticky',
          'Bankkoppling som betalt tillägg; med Bokio Företagskonto prickas OCR-betalningar av automatiskt'
        ),
        zervant: t('Bank connection on Pro and Tillväxt', 'Napojení na banku v tarifech Pro a Tillväxt', 'Napojenie na banku v plánoch Pro a Tillväxt', 'Bankkoppling i Pro och Tillväxt')
      },
      good: ['fortnox', 'spiris', 'bokio']
    },
    {
      key: 'ocr',
      label: t('OCR number (Bankgiro)', 'Číslo OCR (Bankgiro)', 'Číslo OCR (Bankgiro)', 'OCR-nummer (Bankgiro)'),
      cells: {
        billanta: t('Not generated yet', 'Zatím se negeneruje', 'Zatiaľ sa negeneruje', 'Skapas inte än'),
        fortnox: t('Yes, with bankgiro or plusgiro', 'Ano, s bankgiro nebo plusgiro', 'Áno, s bankgiro alebo plusgiro', 'Ja, med bankgiro eller plusgiro'),
        spiris: t('Yes, with an OCR agreement with your bank', 'Ano, se smlouvou o OCR s bankou', 'Áno, so zmluvou o OCR s bankou', 'Ja, med OCR-avtal med banken'),
        bokio: t('Yes, plus a payment QR code', 'Ano, k tomu platební QR kód', 'Áno, k tomu platobný QR kód', 'Ja, plus betalnings-QR'),
        zervant: NS
      },
      good: ['fortnox', 'spiris', 'bokio']
    },
    {
      key: 'einvoice',
      label: pick(LABELS.einvoice, L),
      cells: {
        billanta: pick(BILLANTA.einvoiceFile, L),
        fortnox: t(
          'Yes, including the formats the public sector requires; 3 kr per e-invoice sent',
          'Ano, včetně formátů, které vyžaduje veřejný sektor; 3 kr za odeslanou e-fakturu',
          'Áno, vrátane formátov, ktoré vyžaduje verejný sektor; 3 kr za odoslanú e-faktúru',
          'Ja, även de format offentlig sektor kräver; 3 kr per skickad e-faktura'
        ),
        spiris: t('Yes, Kivra included, every plan', 'Ano, včetně Kivry, v každém tarifu', 'Áno, vrátane Kivry, v každom pláne', 'Ja, även Kivra, i alla paket'),
        bokio: t('3 kr per e-invoice, 5 kr per Kivra invoice', '3 kr za e-fakturu, 5 kr za fakturu přes Kivru', '3 kr za e-faktúru, 5 kr za faktúru cez Kivru', '3 kr per e-faktura, 5 kr per Kivra-faktura'),
        zervant: t(
          'E-invoice or post as a "premium delivery": 3, 10 or 30 a month from Start',
          'E-faktura nebo pošta jako „prémiové doručení“: 3, 10 nebo 30 měsíčně od tarifu Start',
          'E-faktúra alebo pošta ako „prémiové doručenie“: 3, 10 alebo 30 mesačne od plánu Start',
          'E-faktura eller post som premiumleverans: 3, 10 eller 30 i månaden från Start'
        )
      },
      good: ['fortnox', 'spiris']
    },
    {
      key: 'rotRut',
      label: t('ROT/RUT invoices', 'Faktury s ROT/RUT', 'Faktúry s ROT/RUT', 'ROT/RUT-fakturor'),
      cells: {
        billanta: t('No', 'Ne', 'Nie', 'Nej'),
        fortnox: t('Yes, with a payout request file for Skatteverket', 'Ano, se souborem žádosti o výplatu pro Skatteverket', 'Áno, so súborom žiadosti o výplatu pre Skatteverket', 'Ja, med fil för begäran om utbetalning till Skatteverket'),
        spiris: t('Yes, with a file for Skatteverket', 'Ano, se souborem pro Skatteverket', 'Áno, so súborom pre Skatteverket', 'Ja, med fil till Skatteverket'),
        bokio: t('Yes, payout request sent to Skatteverket', 'Ano, žádost o výplatu odejde na Skatteverket', 'Áno, žiadosť o výplatu odíde na Skatteverket', 'Ja, begäran om utbetalning skickas till Skatteverket'),
        zervant: t('Yes, ROT or RUT invoice type', 'Ano, typ faktury ROT nebo RUT', 'Áno, typ faktúry ROT alebo RUT', 'Ja, fakturatyp ROT eller RUT')
      },
      good: ['fortnox', 'spiris', 'bokio', 'zervant']
    },
    {
      key: 'reminders',
      label: pick(LABELS.reminders, L),
      cells: {
        billanta: pick(BILLANTA.paidPlans, L),
        fortnox: t(
          'Through Fakturaservice, or sent by you',
          'Přes Fakturaservice, nebo je posíláte sami',
          'Cez Fakturaservice, alebo ich posielate sami',
          'Via Fakturaservice, eller så skickar du själv'
        ),
        spiris: t('Reminders and collection, every plan', 'Upomínky i vymáhání, v každém tarifu', 'Upomienky aj vymáhanie, v každom pláne', 'Påminnelser och inkasso, i alla paket'),
        bokio: t('Yes', 'Ano', 'Áno', 'Ja'),
        zervant: t('From Start', 'Od tarifu Start', 'Od plánu Start', 'Från Start')
      },
      good: ['spiris']
    },
    {
      key: 'recurring',
      label: pick(LABELS.recurring, L),
      cells: {
        billanta: pick(BILLANTA.recurring, L),
        fortnox: t('Yes; plan not stated', 'Ano; tarif neuveden', 'Áno; plán neuvedený', 'Ja; paket anges inte'),
        spiris: t('Every plan', 'Každý tarif', 'Každý plán', 'Alla paket'),
        bokio: t('Every plan', 'Každý tarif', 'Každý plán', 'Alla paket'),
        zervant: t('Pro and Tillväxt', 'Pro a Tillväxt', 'Pro a Tillväxt', 'Pro och Tillväxt')
      },
      good: ['billanta']
    },
    {
      key: 'currencies',
      label: pick(LABELS.currencies, L),
      cells: {
        billanta: t('Yes, Riksbank rate filled in', 'Ano, doplní kurz Riksbank', 'Áno, doplní kurz Riksbank', 'Ja, Riksbankens kurs fylls i'),
        fortnox: t('Yes; plan not stated', 'Ano; tarif neuveden', 'Áno; plán neuvedený', 'Ja; paket anges inte'),
        spiris: t('Yes, automatic exchange rates', 'Ano, automatické kurzy', 'Áno, automatické kurzy', 'Ja, automatiska valutakurser'),
        bokio: t('Yes, Riksbank rate', 'Ano, kurz Riksbank', 'Áno, kurz Riksbank', 'Ja, Riksbankens kurs'),
        zervant: NS
      },
      good: ['billanta', 'spiris', 'bokio']
    },
    {
      key: 'language',
      label: t('Invoices in Swedish', 'Faktury ve švédštině', 'Faktúry vo švédčine', 'Fakturor på svenska'),
      cells: {
        billanta: t(
          'Not yet; English and 17 other languages',
          'Zatím ne; angličtina a 17 dalších jazyků',
          'Zatiaľ nie; angličtina a 17 ďalších jazykov',
          'Inte än; engelska och 17 andra språk'
        ),
        fortnox: t('Swedish and English, set per customer', 'Švédsky a anglicky, nastavení u zákazníka', 'Po švédsky a po anglicky, nastavenie pri zákazníkovi', 'Svenska och engelska, per kund'),
        spiris: t('Swedish; English for foreign customers', 'Švédsky; anglicky pro zahraniční zákazníky', 'Po švédsky; po anglicky pre zahraničných zákazníkov', 'Svenska; engelska för utländska kunder'),
        bokio: t('Swedish or English, set per customer', 'Švédsky nebo anglicky, nastavení u zákazníka', 'Po švédsky alebo po anglicky, nastavenie pri zákazníkovi', 'Svenska eller engelska, per kund'),
        zervant: NS
      },
      good: ['fortnox', 'spiris', 'bokio']
    },
    {
      key: 'accounting',
      label: pick(LABELS.accounting, L),
      cells: {
        billanta: pick(BILLANTA.accountingNone, L),
        fortnox: t(
          'Fortnox Bokföring (packages from 228 kr/mo); VAT return sent to Skatteverket',
          'Fortnox Bokföring (balíčky od 228 kr/měs.); přiznání k DPH odchází na Skatteverket',
          'Fortnox Bokföring (balíky od 228 kr/mes.); daňové priznanie k DPH odchádza na Skatteverket',
          'Fortnox Bokföring (paket från 228 kr/mån); momsdeklarationen skickas till Skatteverket'
        ),
        spiris: t(
          'Bookkeeping in every plan; VAT return sent to Skatteverket',
          'Účetnictví v každém tarifu; přiznání k DPH odchází na Skatteverket',
          'Účtovníctvo v každom pláne; daňové priznanie k DPH odchádza na Skatteverket',
          'Bokföring i alla paket; momsdeklarationen skickas till Skatteverket'
        ),
        bokio: t(
          'Bookkeeping, VAT return, annual closing and payroll in every plan',
          'Účetnictví, přiznání k DPH, roční uzávěrka a mzdy v každém tarifu',
          'Účtovníctvo, daňové priznanie k DPH, ročná uzávierka a mzdy v každom pláne',
          'Bokföring, momsdeklaration, bokslut och lön i alla paket'
        ),
        zervant: NS
      },
      good: ['fortnox', 'spiris', 'bokio']
    },
    {
      key: 'ai',
      label: pick(LABELS.ai, L),
      cells: {
        billanta: pick(BILLANTA.ai, L),
        fortnox: t('Receipt reading in Fortnox Access', 'Čtení účtenek ve Fortnox Access', 'Čítanie bločkov vo Fortnox Access', 'Kvittotolkning i Fortnox Access'),
        spiris: t(
          'Receipt and supplier invoice reading: 3.90 kr each on Starta, unlimited from Skala',
          'Čtení účtenek a přijatých faktur: 3,90 kr za kus ve Starta, neomezeně od Skala',
          'Čítanie bločkov a prijatých faktúr: 3,90 kr za kus v Starta, neobmedzene od Skala',
          'Tolkning av kvitton och leverantörsfakturor: 3,90 kr st i Starta, obegränsat från Skala'
        ),
        bokio: t('Automatic reading of receipts and invoices', 'Automatické čtení účtenek a faktur', 'Automatické čítanie bločkov a faktúr', 'Automatisk avläsning av kvitton och fakturor'),
        zervant: NS
      },
      good: ['billanta']
    },
    {
      key: 'voice',
      label: pick(LABELS.voice, L),
      cells: { billanta: pick(BILLANTA.voice, L), fortnox: NS, spiris: NS, bokio: NS, zervant: NS },
      good: ['billanta']
    },
    {
      key: 'mobile',
      label: pick(LABELS.mobile, L),
      cells: {
        billanta: pick(BILLANTA.mobile, L),
        fortnox: t('Fortnox app, invoices can be created in it', 'Aplikace Fortnox, faktury v ní lze vystavit', 'Aplikácia Fortnox, faktúry v nej možno vystaviť', 'Fortnox-appen, fakturor kan skapas i den'),
        spiris: t('App for invoices and receipts', 'Aplikace na faktury a účtenky', 'Aplikácia na faktúry a bločky', 'App för fakturor och kvitton'),
        bokio: t('Mobile app', 'Mobilní aplikace', 'Mobilná aplikácia', 'Mobilapp'),
        zervant: t('Free mobile app', 'Mobilní aplikace zdarma', 'Mobilná aplikácia zadarmo', 'Gratis mobilapp')
      },
      good: ['fortnox', 'spiris', 'bokio', 'zervant']
    },
    {
      key: 'history',
      label: pick(LABELS.history, L),
      cells: { billanta: pick(BILLANTA.yes, L), fortnox: NS, spiris: NS, bokio: NS, zervant: NS },
      good: ['billanta']
    }
  ],
  notes: [
    t(
      'Prices per month, read 2026-12. Fortnox states its prices excl. VAT; Spiris, Bokio and Zervant do not say on their price pages. Yearly billing where offered (Bokio, Zervant; Fortnox with 12-month binding).',
      'Ceny za měsíc, zjištěno 2026-12. Fortnox uvádí ceny bez DPH; Spiris, Bokio a Zervant to na cenících neuvádějí. Při roční platbě, kde ji nabízejí (Bokio, Zervant; Fortnox s úvazkem 12 měsíců).',
      'Ceny za mesiac, zistené 2026-12. Fortnox uvádza ceny bez DPH; Spiris, Bokio a Zervant to na cenníkoch neuvádzajú. Pri ročnej platbe, kde ju ponúkajú (Bokio, Zervant; Fortnox s viazanosťou 12 mesiacov).',
      'Priser per månad, lästa 2026-12. Fortnox anger priserna exkl. moms; Spiris, Bokio och Zervant anger det inte på sina prissidor. Årsbetalning där den finns (Bokio, Zervant; Fortnox med 12 månaders bindning).'
    ),
    t(
      '"–" means the vendor does not state it on its public pages, not that the feature is missing.',
      '„–“ znamená, že to dodavatel na svých veřejných stránkách neuvádí, ne že funkce chybí.',
      '„–“ znamená, že to dodávateľ na svojich verejných stránkach neuvádza, nie že funkcia chýba.',
      '"–" betyder att leverantören inte anger det på sina offentliga sidor, inte att funktionen saknas.'
    )
  ]
};
