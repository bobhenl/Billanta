import { entryPrice } from './north-shared';
import type { CompetitorMarket, MarketText } from './types';

const t = (en: string, cs: string, sk: string, local: string): MarketText => ({ en, cs, sk, local });

/** Shown wherever a vendor's page does not state the fact. */
const NS = t('–', '–', '–', '–');

/**
 * Germany. Lexware Office, sevdesk, Papierkram and FastBill are the apps German
 * freelancers and small firms usually shortlist; all four sell mainly to
 * Germany. Cells read from the vendors' German price pages in 2026-12.
 */
export const market: CompetitorMarket = {
  country: 'DE',
  comparedAt: '2026-12',
  currency: 'EUR',
  brands: [
    {
      key: 'lexware-office',
      name: 'Lexware Office',
      pricingUrl: 'https://www.lexware.de/preise/',
      sources: ['https://www.lexware.de/preise/'],
      page: {
        lead: t(
          'Lexware Office (formerly lexoffice) is the best-known German online bookkeeping app. Invoices start on plan M, the cheaper S plan only handles receipts. There is no free plan, only a 30-day trial.',
          'Lexware Office (dříve lexoffice) je nejznámější německé online účetnictví. Faktury umí až tarif M, levnější S zvládne jen doklady. Bezplatný tarif nemá, jen 30denní zkušební verzi.',
          'Lexware Office (predtým lexoffice) je najznámejšie nemecké online účtovníctvo. Faktúry vie až tarif M, lacnejší S zvládne len doklady. Bezplatný tarif nemá, iba 30-dňovú skúšobnú verziu.',
          'Lexware Office (früher lexoffice) ist die bekannteste deutsche Online-Buchhaltung. Rechnungen gibt es erst ab Paket M, das günstigere S verwaltet nur Belege. Einen kostenlosen Tarif gibt es nicht, nur 30 Tage zum Testen.'
        ),
        suitsUs: [
          t(
            'You write only a few invoices a month and want a free plan instead of a trial.',
            'Píšete jen pár faktur měsíčně a chcete bezplatný tarif místo zkušební verze.',
            'Píšete len pár faktúr mesačne a chcete bezplatný tarif namiesto skúšobnej verzie.',
            'Sie schreiben nur wenige Rechnungen im Monat und wollen einen kostenlosen Tarif statt einer Testphase.'
          ),
          t(
            'You want recurring invoices and an API without paying for the top plan. Lexware has both on XL only.',
            'Chcete opakované faktury a API bez placení nejvyššího tarifu. Lexware je má až v XL.',
            'Chcete opakované faktúry a API bez platenia najvyššieho tarifu. Lexware ich má až v XL.',
            'Sie wollen Serienrechnungen und eine API, ohne das größte Paket zu zahlen. Bei Lexware gibt es beides erst in XL.'
          ),
          t(
            'You want to dictate an invoice draft in the app and check it later.',
            'Chcete nadiktovat návrh faktury přímo v aplikaci a zkontrolovat ho později.',
            'Chcete nadiktovať návrh faktúry priamo v aplikácii a skontrolovať ho neskôr.',
            'Sie wollen einen Rechnungsentwurf direkt in der App diktieren und später prüfen.'
          )
        ],
        suitsThem: [
          t(
            'You want your bookkeeping and VAT return (UStVA via ELSTER) in the same app. Billanta does not file to ELSTER.',
            'Chcete mít účetnictví i přiznání k DPH (UStVA přes ELSTER) v jedné aplikaci. Billanta do ELSTERu nepodává.',
            'Chcete mať účtovníctvo aj daňové priznanie k DPH (UStVA cez ELSTER) v jednej aplikácii. Billanta do ELSTERu nepodáva.',
            'Sie wollen Buchhaltung und Umsatzsteuervoranmeldung (per ELSTER) in einer App. Billanta übermittelt nicht an ELSTER.'
          ),
          t(
            'You want a live bank connection with automatic matching. Lexware includes multibanking on every plan, Billanta only reads uploaded statements.',
            'Chcete živé napojení na banku s automatickým párováním. Lexware má multibanking ve všech tarifech, Billanta jen načte nahraný výpis.',
            'Chcete živé napojenie na banku s automatickým párovaním. Lexware má multibanking vo všetkých tarifoch, Billanta len načíta nahraný výpis.',
            'Sie wollen eine echte Bankanbindung mit automatischem Abgleich. Lexware hat Multibanking in jedem Paket, Billanta liest nur hochgeladene Kontoauszüge.'
          ),
          t(
            'You want native iOS and Android apps and direct access for your tax adviser.',
            'Chcete nativní aplikace pro iOS a Android a přímý přístup pro daňového poradce.',
            'Chcete natívne aplikácie pre iOS a Android a priamy prístup pre daňového poradcu.',
            'Sie wollen native Apps für iOS und Android und einen direkten Zugang für Ihre Steuerberatung.'
          )
        ],
        switchSteps: [
          t(
            'Export your contacts and invoices from Lexware Office as CSV or Excel.',
            'Z Lexware Office si vyexportujte kontakty a faktury do CSV nebo Excelu.',
            'Z Lexware Office si vyexportujte kontakty a faktúry do CSV alebo Excelu.',
            'Exportieren Sie Kontakte und Rechnungen aus Lexware Office als CSV oder Excel.'
          ),
          t(
            'In Billanta, open Import, upload the file and match the columns once.',
            'V Billantě otevřete Import, nahrajte soubor a jednou přiřaďte sloupce.',
            'V Billante otvorte Import, nahrajte súbor a raz priraďte stĺpce.',
            'Öffnen Sie in Billanta den Import, laden Sie die Datei hoch und ordnen Sie die Spalten einmal zu.'
          )
        ]
      }
    },
    {
      key: 'sevdesk',
      name: 'sevdesk',
      pricingUrl: 'https://sevdesk.de/preise/',
      sources: ['https://sevdesk.de/preise/'],
      page: {
        lead: t(
          'sevdesk is a German invoicing and bookkeeping app. The free plan allows 3 invoices a month including XRechnung and ZUGFeRD. The Rechnung plan adds reminders and a DATEV export, the Buchhaltung plans add recurring invoices, online banking and the VAT return.',
          'sevdesk je německá aplikace na fakturaci a účetnictví. Bezplatný tarif dovolí 3 faktury měsíčně včetně XRechnung a ZUGFeRD. Tarif Rechnung přidá upomínky a export do DATEV, tarify Buchhaltung opakované faktury, online banking a přiznání k DPH.',
          'sevdesk je nemecká aplikácia na fakturáciu a účtovníctvo. Bezplatný tarif dovolí 3 faktúry mesačne vrátane XRechnung a ZUGFeRD. Tarif Rechnung pridá upomienky a export do DATEV, tarify Buchhaltung opakované faktúry, online banking a priznanie k DPH.',
          'sevdesk ist eine deutsche App für Rechnungen und Buchhaltung. Der kostenlose Tarif erlaubt 3 Rechnungen im Monat, auch als XRechnung und ZUGFeRD. Das Paket Rechnung bringt Zahlungserinnerungen und DATEV-Export, die Buchhaltungspakete Serienrechnungen, Online-Banking und die UStVA.'
        ),
        suitsUs: [
          t(
            'You need more than 3 documents a month for free. Billanta includes 10.',
            'Potřebujete zdarma víc než 3 doklady měsíčně. Billanta jich má 10.',
            'Potrebujete zadarmo viac ako 3 doklady mesačne. Billanta ich má 10.',
            'Sie brauchen kostenlos mehr als 3 Dokumente im Monat. Billanta hat 10.'
          ),
          t(
            'You want recurring invoices without moving to a bookkeeping plan. In Billanta they are on every paid plan, 2 templates even free.',
            'Chcete opakované faktury bez přechodu na účetní tarif. V Billantě jsou ve všech placených tarifech, 2 šablony i zdarma.',
            'Chcete opakované faktúry bez prechodu na účtovný tarif. V Billante sú vo všetkých platených tarifoch, 2 šablóny aj zadarmo.',
            'Sie wollen Serienrechnungen, ohne auf ein Buchhaltungspaket zu wechseln. Bei Billanta gibt es sie in jedem bezahlten Tarif, 2 Vorlagen sogar kostenlos.'
          ),
          t(
            'You want an API on the cheapest paid plan. sevdesk offers its API on Buchhaltung Pro only.',
            'Chcete API už v nejlevnějším placeném tarifu. sevdesk ho nabízí až v Buchhaltung Pro.',
            'Chcete API už v najlacnejšom platenom tarife. sevdesk ho ponúka až v Buchhaltung Pro.',
            'Sie wollen eine API schon im günstigsten bezahlten Tarif. sevdesk bietet sie nur in Buchhaltung Pro.'
          )
        ],
        suitsThem: [
          t(
            'Your tax adviser works with DATEV. sevdesk exports to DATEV from the Rechnung plan, Billanta has no DATEV export.',
            'Váš daňový poradce pracuje s DATEV. sevdesk exportuje do DATEV od tarifu Rechnung, Billanta export do DATEV nemá.',
            'Váš daňový poradca pracuje s DATEV. sevdesk exportuje do DATEV od tarifu Rechnung, Billanta export do DATEV nemá.',
            'Ihre Steuerberatung arbeitet mit DATEV. sevdesk exportiert ab dem Paket Rechnung nach DATEV, Billanta hat keinen DATEV-Export.'
          ),
          t(
            'You want online banking and the UStVA in the same app as your invoices.',
            'Chcete online banking a UStVA ve stejné aplikaci jako faktury.',
            'Chcete online banking a UStVA v tej istej aplikácii ako faktúry.',
            'Sie wollen Online-Banking und UStVA in derselben App wie Ihre Rechnungen.'
          ),
          t(
            'You want a native mobile app.',
            'Chcete nativní mobilní aplikaci.',
            'Chcete natívnu mobilnú aplikáciu.',
            'Sie wollen eine native App fürs Handy.'
          )
        ],
        switchSteps: [
          t(
            'Export your contacts and invoices from sevdesk as CSV.',
            'Ze sevdesku si vyexportujte kontakty a faktury do CSV.',
            'Zo sevdesku si vyexportujte kontakty a faktúry do CSV.',
            'Exportieren Sie Kontakte und Rechnungen aus sevdesk als CSV.'
          ),
          t(
            'In Billanta, open Import, upload the file and match the columns once.',
            'V Billantě otevřete Import, nahrajte soubor a jednou přiřaďte sloupce.',
            'V Billante otvorte Import, nahrajte súbor a raz priraďte stĺpce.',
            'Öffnen Sie in Billanta den Import, laden Sie die Datei hoch und ordnen Sie die Spalten einmal zu.'
          )
        ]
      }
    },
    {
      key: 'papierkram',
      name: 'Papierkram',
      pricingUrl: 'https://www.papierkram.de/preise/',
      sources: ['https://www.papierkram.de/preise/'],
      page: {
        lead: t(
          'Papierkram is a German app for freelancers with invoices, bookkeeping and time tracking. The free plan writes invoices with a Papierkram logo on them. XRechnung and ZUGFeRD, reminders, DATEV export, the UStVA and bank sync start on plan S.',
          'Papierkram je německá aplikace pro živnostníky s fakturami, účetnictvím a evidencí času. Bezplatný tarif vystaví faktury s logem Papierkramu. XRechnung a ZUGFeRD, upomínky, export do DATEV, UStVA a napojení banky začínají v tarifu S.',
          'Papierkram je nemecká aplikácia pre živnostníkov s faktúrami, účtovníctvom a evidenciou času. Bezplatný tarif vystaví faktúry s logom Papierkramu. XRechnung a ZUGFeRD, upomienky, export do DATEV, UStVA a napojenie banky začínajú v tarife S.',
          'Papierkram ist eine deutsche App für Selbstständige mit Rechnungen, Buchhaltung und Zeiterfassung. Im kostenlosen Tarif tragen Rechnungen ein Papierkram-Logo. XRechnung und ZUGFeRD, Mahnungen, DATEV-Export, UStVA und Bankabgleich gibt es ab Paket S.'
        ),
        suitsUs: [
          t(
            'You want to send XRechnung or ZUGFeRD without paying. Papierkram creates them from plan S.',
            'Chcete posílat XRechnung nebo ZUGFeRD bez placení. Papierkram je vytváří až od tarifu S.',
            'Chcete posielať XRechnung alebo ZUGFeRD bez platenia. Papierkram ich vytvára až od tarifu S.',
            'Sie wollen XRechnung oder ZUGFeRD ohne Kosten erstellen. Papierkram kann das erst ab Paket S.'
          ),
          t(
            'You want free invoices without another company\'s logo on them.',
            'Chcete faktury zdarma bez loga jiné firmy.',
            'Chcete faktúry zadarmo bez loga inej firmy.',
            'Sie wollen kostenlose Rechnungen ohne das Logo einer anderen Firma.'
          ),
          t(
            'You want an API on the cheapest paid plan. Papierkram has its API (beta) from plan M.',
            'Chcete API už v nejlevnějším placeném tarifu. Papierkram má API (beta) až od tarifu M.',
            'Chcete API už v najlacnejšom platenom tarife. Papierkram má API (beta) až od tarifu M.',
            'Sie wollen eine API schon im günstigsten bezahlten Tarif. Papierkram hat seine API (Beta) erst ab Paket M.'
          )
        ],
        suitsThem: [
          t(
            'You want bookkeeping, the UStVA via ELSTER and a DATEV export next to your invoices. Billanta has none of the three.',
            'Chcete vedle faktur i účetnictví, UStVA přes ELSTER a export do DATEV. Billanta nemá ani jedno z toho.',
            'Chcete popri faktúrach aj účtovníctvo, UStVA cez ELSTER a export do DATEV. Billanta nemá ani jedno z toho.',
            'Sie wollen neben Rechnungen auch Buchhaltung, UStVA per ELSTER und DATEV-Export. Billanta hat nichts davon.'
          ),
          t(
            'You want a live bank sync (PSD2) and time tracking in the same app.',
            'Chcete živé napojení banky (PSD2) a evidenci času v jedné aplikaci.',
            'Chcete živé napojenie banky (PSD2) a evidenciu času v jednej aplikácii.',
            'Sie wollen eine echte Bankanbindung (PSD2) und Zeiterfassung in einer App.'
          )
        ],
        switchSteps: [
          t(
            'Export your contacts and invoices from Papierkram as CSV.',
            'Z Papierkramu si vyexportujte kontakty a faktury do CSV.',
            'Z Papierkramu si vyexportujte kontakty a faktúry do CSV.',
            'Exportieren Sie Kontakte und Rechnungen aus Papierkram als CSV.'
          ),
          t(
            'In Billanta, open Import, upload the file and match the columns once.',
            'V Billantě otevřete Import, nahrajte soubor a jednou přiřaďte sloupce.',
            'V Billante otvorte Import, nahrajte súbor a raz priraďte stĺpce.',
            'Öffnen Sie in Billanta den Import, laden Sie die Datei hoch und ordnen Sie die Spalten einmal zu.'
          )
        ]
      }
    },
    {
      key: 'fastbill',
      name: 'FastBill',
      pricingUrl: 'https://www.fastbill.com/preise',
      sources: ['https://www.fastbill.com/preise'],
      page: {
        lead: t(
          'FastBill is a German invoicing and receipts app. Every plan includes e-invoices, reminders, a DATEV export, the UStVA, bank accounts and the API. Recurring invoices start on Pro, the third plan. There is no free plan, only a 14-day trial.',
          'FastBill je německá aplikace na faktury a doklady. Každý tarif má e-faktury, upomínky, export do DATEV, UStVA, bankovní účty i API. Opakované faktury začínají v Pro, třetím tarifu. Bezplatný tarif nemá, jen 14denní zkušební verzi.',
          'FastBill je nemecká aplikácia na faktúry a doklady. Každý tarif má e-faktúry, upomienky, export do DATEV, UStVA, bankové účty aj API. Opakované faktúry začínajú v Pro, treťom tarife. Bezplatný tarif nemá, iba 14-dňovú skúšobnú verziu.',
          'FastBill ist eine deutsche App für Rechnungen und Belege. Jedes Paket enthält E-Rechnungen, Mahnungen, DATEV-Export, UStVA, Bankkonten und API. Wiederkehrende Rechnungen gibt es ab Pro, dem dritten Paket. Kostenlos gibt es nur 14 Tage zum Testen.'
        ),
        suitsUs: [
          t(
            'You want a free plan instead of a 14-day trial.',
            'Chcete bezplatný tarif místo 14denní zkušební verze.',
            'Chcete bezplatný tarif namiesto 14-dňovej skúšobnej verzie.',
            'Sie wollen einen kostenlosen Tarif statt 14 Tagen Test.'
          ),
          t(
            'You bill clients on a schedule. Billanta has recurring invoices on every paid plan, FastBill from Pro.',
            'Fakturujete klientům pravidelně. Billanta má opakované faktury ve všech placených tarifech, FastBill až od Pro.',
            'Fakturujete klientom pravidelne. Billanta má opakované faktúry vo všetkých platených tarifoch, FastBill až od Pro.',
            'Sie rechnen regelmäßig ab. Billanta hat wiederkehrende Rechnungen in jedem bezahlten Tarif, FastBill erst ab Pro.'
          ),
          t(
            'You want automatic payment reminders without an add-on. FastBill charges extra for fully automatic dunning below Premium.',
            'Chcete automatické upomínky bez doplňku. FastBill si za plně automatické upomínky pod tarifem Premium účtuje zvlášť.',
            'Chcete automatické upomienky bez doplnku. FastBill si za plne automatické upomienky pod tarifom Premium účtuje zvlášť.',
            'Sie wollen automatische Zahlungserinnerungen ohne Add-on. Vollautomatisches Mahnwesen kostet bei FastBill unterhalb von Premium extra.'
          )
        ],
        suitsThem: [
          t(
            'You want the UStVA, a DATEV export and a bank connection already on the cheapest plan. Billanta has neither the UStVA nor DATEV.',
            'Chcete UStVA, export do DATEV a napojení banky už v nejlevnějším tarifu. Billanta nemá UStVA ani DATEV.',
            'Chcete UStVA, export do DATEV a napojenie banky už v najlacnejšom tarife. Billanta nemá UStVA ani DATEV.',
            'Sie wollen UStVA, DATEV-Export und Bankanbindung schon im günstigsten Paket. Billanta hat weder UStVA noch DATEV.'
          ),
          t(
            'You want to receive e-invoices and keep receipts with text recognition and a scan app in the same place.',
            'Chcete přijímat e-faktury a mít doklady s rozpoznáváním textu a skenovací aplikací na jednom místě.',
            'Chcete prijímať e-faktúry a mať doklady s rozpoznávaním textu a skenovacou aplikáciou na jednom mieste.',
            'Sie wollen E-Rechnungen empfangen und Belege mit Texterkennung und Scan-App am selben Ort haben.'
          )
        ],
        switchSteps: [
          t(
            'Export your contacts and invoices from FastBill as CSV or XLS.',
            'Z FastBillu si vyexportujte kontakty a faktury do CSV nebo XLS.',
            'Z FastBillu si vyexportujte kontakty a faktúry do CSV alebo XLS.',
            'Exportieren Sie Kontakte und Rechnungen aus FastBill als CSV oder XLS.'
          ),
          t(
            'In Billanta, open Import, upload the file and match the columns once.',
            'V Billantě otevřete Import, nahrajte soubor a jednou přiřaďte sloupce.',
            'V Billante otvorte Import, nahrajte súbor a raz priraďte stĺpce.',
            'Öffnen Sie in Billanta den Import, laden Sie die Datei hoch und ordnen Sie die Spalten einmal zu.'
          )
        ]
      }
    }
  ],
  rows: [
    {
      key: 'free',
      label: t('Free plan', 'Zdarma', 'Zadarmo', 'Kostenloser Tarif'),
      cells: {
        billanta: t('10 docs/mo, then 10 for €2', '10 dokladů/měs., dalších 10 za 2 €', '10 dokladov/mes., ďalších 10 za 2 €', '10 Dokumente/Monat, dann 10 für 2 €'),
        'lexware-office': t('No, 30-day trial', 'Ne, 30 dní na zkoušku', 'Nie, 30 dní na skúšku', 'Nein, 30 Tage Test'),
        sevdesk: t('3 invoices/mo', '3 faktury/měs.', '3 faktúry/mes.', '3 Rechnungen/Monat'),
        papierkram: t('Yes, with Papierkram logo', 'Ano, s logem Papierkramu', 'Áno, s logom Papierkramu', 'Ja, mit Papierkram-Logo'),
        fastbill: t('No, 14-day trial', 'Ne, 14 dní na zkoušku', 'Nie, 14 dní na skúšku', 'Nein, 14 Tage Test')
      },
      good: ['billanta']
    },
    {
      key: 'entry',
      label: t('Cheapest plan', 'Nejlevnější tarif', 'Najlacnejší tarif', 'Günstigster Tarif'),
      cells: {
        // Filled at runtime with the visitor's Start price.
        billanta: t(`${entryPrice('EUR', 'en-IE')}/mo`, `${entryPrice('EUR', 'cs-CZ')}/měs.`, `${entryPrice('EUR', 'sk-SK')}/mes.`, `${entryPrice('EUR', 'de-DE')}/Monat`),
        'lexware-office': t('€12.90/mo (M, first with invoices)', '12,90 €/měs. (M, první s fakturami)', '12,90 €/mes. (M, prvý s faktúrami)', '12,90 €/Monat (M, erstes mit Rechnungen)'),
        sevdesk: t('€9.90/mo', '9,90 €/měs.', '9,90 €/mes.', '9,90 €/Monat'),
        papierkram: t('€12.90/mo', '12,90 €/měs.', '12,90 €/mes.', '12,90 €/Monat'),
        fastbill: t('€9/mo', '9 €/měs.', '9 €/mes.', '9 €/Monat')
      },
      good: ['billanta']
    },
    {
      key: 'einvoice',
      label: t('XRechnung / ZUGFeRD', 'XRechnung / ZUGFeRD', 'XRechnung / ZUGFeRD', 'XRechnung / ZUGFeRD'),
      cells: {
        billanta: t('Both, even free', 'Obojí, i zdarma', 'Oboje, aj zadarmo', 'Beides, auch kostenlos'),
        'lexware-office': t('From plan M', 'Od tarifu M', 'Od tarifu M', 'Ab Paket M'),
        sevdesk: t('Yes, even free', 'Ano, i zdarma', 'Áno, aj zadarmo', 'Ja, auch kostenlos'),
        papierkram: t('From plan S', 'Od tarifu S', 'Od tarifu S', 'Ab Paket S'),
        fastbill: t('All plans, also receiving', 'Všechny tarify, i příjem', 'Všetky tarify, aj príjem', 'Alle Pakete, auch Empfang')
      },
      good: ['billanta', 'sevdesk', 'fastbill']
    },
    {
      key: 'datev',
      label: t('DATEV export', 'Export do DATEV', 'Export do DATEV', 'DATEV-Export'),
      cells: {
        billanta: t('No', 'Ne', 'Nie', 'Nein'),
        'lexware-office': NS,
        sevdesk: t('Paid plans', 'Placené tarify', 'Platené tarify', 'Bezahlte Pakete'),
        papierkram: t('From plan S', 'Od tarifu S', 'Od tarifu S', 'Ab Paket S'),
        fastbill: t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle Pakete')
      },
      good: ['sevdesk', 'fastbill']
    },
    {
      key: 'ustva',
      label: t('VAT return (UStVA)', 'Přiznání k DPH (UStVA)', 'Priznanie k DPH (UStVA)', 'Umsatzsteuervoranmeldung'),
      cells: {
        billanta: t('No, deadline calendar only', 'Ne, jen kalendář termínů', 'Nie, len kalendár termínov', 'Nein, nur Fristenkalender'),
        'lexware-office': t('Via ELSTER, from plan L', 'Přes ELSTER, od tarifu L', 'Cez ELSTER, od tarifu L', 'Per ELSTER, ab Paket L'),
        sevdesk: t('From 2nd paid plan', 'Od 2. placeného', 'Od 2. plateného', 'Ab 2. bezahltem Paket'),
        papierkram: t('From plan S', 'Od tarifu S', 'Od tarifu S', 'Ab Paket S'),
        fastbill: t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle Pakete')
      },
      good: ['fastbill']
    },
    {
      key: 'gobd',
      label: t('GoBD archive', 'Archiv podle GoBD', 'Archív podľa GoBD', 'GoBD-Archiv'),
      cells: {
        billanta: t('Change history, no GoBD certificate', 'Historie změn, bez certifikátu GoBD', 'História zmien, bez certifikátu GoBD', 'Änderungsverlauf, kein GoBD-Testat'),
        'lexware-office': t('Yes', 'Ano', 'Áno', 'Ja'),
        sevdesk: NS,
        papierkram: t('From plan S', 'Od tarifu S', 'Od tarifu S', 'Ab Paket S'),
        fastbill: t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle Pakete')
      },
      good: ['lexware-office', 'fastbill']
    },
    {
      key: 'bank',
      label: t('Bank matching', 'Párování z banky', 'Párovanie z banky', 'Bankabgleich'),
      cells: {
        billanta: t('Statement upload, paid plans', 'Nahraný výpis, placené tarify', 'Nahraný výpis, platené tarify', 'Kontoauszug-Upload, bezahlte Tarife'),
        'lexware-office': t('Live bank link, all plans', 'Živé napojení, všechny tarify', 'Živé napojenie, všetky tarify', 'Bankanbindung, alle Pakete'),
        sevdesk: t('From 2nd paid plan', 'Od 2. placeného', 'Od 2. plateného', 'Ab 2. bezahltem Paket'),
        papierkram: t('Live bank link from plan S', 'Živé napojení od tarifu S', 'Živé napojenie od tarifu S', 'Bankanbindung ab Paket S'),
        fastbill: t('All plans, 1 account on Solo', 'Všechny tarify, v Solo 1 účet', 'Všetky tarify, v Solo 1 účet', 'Alle Pakete, in Solo 1 Konto')
      },
      good: ['lexware-office', 'fastbill']
    },
    {
      key: 'recurring',
      label: t('Recurring invoices', 'Opakované faktury', 'Opakované faktúry', 'Wiederkehrende Rechnungen'),
      cells: {
        billanta: t('Yes, 2 even free', 'Ano, 2 i zdarma', 'Áno, 2 aj zadarmo', 'Ja, 2 auch kostenlos'),
        'lexware-office': t('Top plan only', 'Jen nejvyšší tarif', 'Len najvyšší tarif', 'Nur größtes Paket'),
        sevdesk: t('From 2nd paid plan', 'Od 2. placeného', 'Od 2. plateného', 'Ab 2. bezahltem Paket'),
        papierkram: t('From plan S', 'Od tarifu S', 'Od tarifu S', 'Ab Paket S'),
        fastbill: t('From 3rd paid plan', 'Od 3. placeného', 'Od 3. plateného', 'Ab 3. bezahltem Paket')
      },
      good: ['billanta']
    },
    {
      key: 'reminders',
      label: t('Payment reminders', 'Upomínky', 'Upomienky', 'Zahlungserinnerungen'),
      cells: {
        billanta: t('Automatic on paid plans', 'Automatické v placených', 'Automatické v platených', 'Automatisch in bezahlten Tarifen'),
        'lexware-office': t('From plan M', 'Od tarifu M', 'Od tarifu M', 'Ab Paket M'),
        sevdesk: t('Paid plans, dunning levels from 2nd', 'Placené, stupně upomínek od 2.', 'Platené, stupne upomienok od 2.', 'Bezahlte Pakete, Mahnstufen ab 2.'),
        papierkram: t('From plan S', 'Od tarifu S', 'Od tarifu S', 'Ab Paket S'),
        fastbill: t('All plans, fully automatic as add-on', 'Všechny tarify, plně automatické za příplatek', 'Všetky tarify, plne automatické za príplatok', 'Alle Pakete, vollautomatisch als Add-on')
      },
      good: ['billanta', 'fastbill']
    },
    {
      key: 'api',
      label: t('API', 'API', 'API', 'API'),
      cells: {
        billanta: t('Paid plans', 'Placené tarify', 'Platené tarify', 'Bezahlte Tarife'),
        'lexware-office': t('Top plan only', 'Jen nejvyšší tarif', 'Len najvyšší tarif', 'Nur größtes Paket'),
        sevdesk: t('Top plan only', 'Jen nejvyšší tarif', 'Len najvyšší tarif', 'Nur größtes Paket'),
        papierkram: t('Beta, from plan M', 'Beta, od tarifu M', 'Beta, od tarifu M', 'Beta, ab Paket M'),
        fastbill: t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle Pakete')
      },
      good: ['billanta', 'fastbill']
    },
    {
      key: 'mobile',
      label: t('Mobile app', 'Mobilní aplikace', 'Mobilná aplikácia', 'Mobile App'),
      cells: {
        billanta: t('Installable web app', 'Instalovatelná webová aplikace', 'Inštalovateľná webová aplikácia', 'Installierbare Web-App'),
        'lexware-office': t('iOS, Android', 'iOS, Android', 'iOS, Android', 'iOS, Android'),
        sevdesk: t('Yes', 'Ano', 'Áno', 'Ja'),
        papierkram: t('From plan S', 'Od tarifu S', 'Od tarifu S', 'Ab Paket S'),
        fastbill: t('Scan app', 'Skenovací aplikace', 'Skenovacia aplikácia', 'Scan-App')
      },
      good: ['lexware-office', 'sevdesk']
    },
    {
      key: 'voice',
      label: t('Invoice by voice / message', 'Faktura hlasem / zprávou', 'Faktúra hlasom / správou', 'Rechnung per Sprache / Nachricht'),
      cells: {
        billanta: t('Yes, dictated in the app', 'Ano, diktováním v aplikaci', 'Áno, diktovaním v aplikácii', 'Ja, per Diktat in der App'),
        'lexware-office': NS,
        sevdesk: NS,
        papierkram: NS,
        fastbill: NS
      },
      good: ['billanta']
    }
  ],
  notes: [
    t(
      'Monthly prices excl. VAT, with yearly billing where the vendor offers it. Lexware Office is billed monthly. Monthly billing: sevdesk €11.90, Papierkram €15.90, FastBill €10.',
      'Měsíční ceny bez DPH, při ročním placení, kde ho dodavatel nabízí. Lexware Office se platí měsíčně. Při měsíčním placení: sevdesk 11,90 €, Papierkram 15,90 €, FastBill 10 €.',
      'Mesačné ceny bez DPH, pri ročnej platbe, kde ju dodávateľ ponúka. Lexware Office sa platí mesačne. Pri mesačnej platbe: sevdesk 11,90 €, Papierkram 15,90 €, FastBill 10 €.',
      'Monatspreise netto zzgl. USt., bei jährlicher Zahlung, wo der Anbieter sie anbietet. Lexware Office wird monatlich abgerechnet. Bei monatlicher Zahlung: sevdesk 11,90 €, Papierkram 15,90 €, FastBill 10 €.'
    ),
    t(
      '"2nd paid plan" means the second cheapest paid plan. "–" means the vendor\'s price page does not say.',
      '„2. placený" znamená druhý nejlevnější placený tarif. „–" znamená, že to ceník dodavatele neuvádí.',
      '„2. platený" znamená druhý najlacnejší platený tarif. „–" znamená, že to cenník dodávateľa neuvádza.',
      '„2. bezahltes Paket" ist das zweitgünstigste bezahlte Paket. „–" heißt, dass die Preisseite des Anbieters dazu nichts sagt.'
    ),
    t(
      'Billanta writes XRechnung and ZUGFeRD files for download. It does not send through Peppol and does not file the UStVA.',
      'Billanta vytvoří XRechnung a ZUGFeRD ke stažení. Neposílá přes Peppol a UStVA nepodává.',
      'Billanta vytvorí XRechnung a ZUGFeRD na stiahnutie. Neposiela cez Peppol a UStVA nepodáva.',
      'Billanta erstellt XRechnung und ZUGFeRD zum Herunterladen. Sie versendet nicht über Peppol und übermittelt keine UStVA.'
    )
  ]
};
