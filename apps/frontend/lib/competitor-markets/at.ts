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
 * Austria. sevdesk (Austrian site), FreeFinance, ProSaldo.net and SumUp
 * Rechnungen all sell to Austrian freelancers with an Austrian price page.
 * Lexware Office was left out: lexware.at forwards to the German site and
 * there is no Austrian offer. Cells read in 2026-12.
 */
export const market: CompetitorMarket = {
  country: 'AT',
  comparedAt: '2026-12',
  currency: 'EUR',
  brands: [
    {
      key: 'sevdesk',
      name: 'sevdesk',
      pricingUrl: 'https://sevdesk.at/preise/',
      sources: ['https://sevdesk.at/preise/'],
      page: {
        lead: t(
          'sevdesk sells the same plans in Austria as in Germany. The free plan allows 3 invoices a month. Recurring invoices, dunning levels, online banking and the VAT evaluation start on the Buchhaltung plan, the API on Buchhaltung Pro.',
          'sevdesk prodává v Rakousku stejné tarify jako v Německu. Bezplatný tarif dovolí 3 faktury měsíčně. Opakované faktury, stupně upomínek, online banking a přehled DPH začínají v tarifu Buchhaltung, API v Buchhaltung Pro.',
          'sevdesk predáva v Rakúsku rovnaké tarify ako v Nemecku. Bezplatný tarif dovolí 3 faktúry mesačne. Opakované faktúry, stupne upomienok, online banking a prehľad DPH začínajú v tarife Buchhaltung, API v Buchhaltung Pro.',
          'sevdesk bietet in Österreich dieselben Pakete wie in Deutschland an. Der kostenlose Tarif erlaubt 3 Rechnungen im Monat. Serienrechnungen, Mahnstufen, Online-Banking und die Umsatzsteuerauswertung gibt es ab Buchhaltung, die API ab Buchhaltung Pro.'
        ),
        suitsUs: [
          t('You need more than 3 documents a month for free. Billanta includes 10.', 'Potřebujete zdarma víc než 3 doklady měsíčně. Billanta jich má 10.', 'Potrebujete zadarmo viac ako 3 doklady mesačne. Billanta ich má 10.', 'Sie brauchen kostenlos mehr als 3 Dokumente im Monat. Billanta hat 10.'),
          t('You want recurring invoices without a bookkeeping plan. Billanta has them on every paid plan, 2 templates even free.', 'Chcete opakované faktury bez účetního tarifu. Billanta je má ve všech placených tarifech, 2 šablony i zdarma.', 'Chcete opakované faktúry bez účtovného tarifu. Billanta ich má vo všetkých platených tarifoch, 2 šablóny aj zadarmo.', 'Sie wollen Serienrechnungen ohne Buchhaltungspaket. Billanta hat sie in jedem bezahlten Tarif, 2 Vorlagen sogar kostenlos.'),
          t('You want an API on the cheapest paid plan.', 'Chcete API už v nejlevnějším placeném tarifu.', 'Chcete API už v najlacnejšom platenom tarife.', 'Sie wollen eine API schon im günstigsten bezahlten Tarif.')
        ],
        suitsThem: [
          t('Your accountant wants a DATEV export. sevdesk has one on every plan, Billanta has none.', 'Váš účetní chce export do DATEV. sevdesk ho má ve všech tarifech, Billanta žádný.', 'Váš účtovník chce export do DATEV. sevdesk ho má vo všetkých tarifoch, Billanta žiadny.', 'Ihre Buchhaltung will einen DATEV-Export. sevdesk hat ihn in allen Paketen, Billanta nicht.'),
          t('You want online banking and a VAT evaluation in the same app as your invoices.', 'Chcete online banking a přehled DPH ve stejné aplikaci jako faktury.', 'Chcete online banking a prehľad DPH v tej istej aplikácii ako faktúry.', 'Sie wollen Online-Banking und Umsatzsteuerauswertung in derselben App wie Ihre Rechnungen.')
        ],
        switchSteps: importSteps('sevdesk', 'CSV')
      }
    },
    {
      key: 'freefinance',
      name: 'FreeFinance',
      pricingUrl: 'https://www.freefinance.at/preise/',
      sources: ['https://www.freefinance.at/preise/'],
      page: {
        lead: t(
          'FreeFinance is an Austrian bookkeeping app. Every plan sends the UVA and ZM straight to FinanzOnline. Invoicing and the bank connection start on the Plus plan. You pay upfront for 12 or 36 months.',
          'FreeFinance je rakouské účetnictví. Každý tarif posílá UVA a souhrnné hlášení rovnou do FinanzOnline. Fakturace a napojení banky začínají v tarifu Plus. Platí se předem na 12 nebo 36 měsíců.',
          'FreeFinance je rakúske účtovníctvo. Každý tarif posiela UVA a súhrnný výkaz rovno do FinanzOnline. Fakturácia a napojenie banky začínajú v tarife Plus. Platí sa vopred na 12 alebo 36 mesiacov.',
          'FreeFinance ist eine österreichische Buchhaltungs-App. Jedes Paket übermittelt UVA und ZM direkt an FinanzOnline. Rechnungslegung und Bankanbindung gibt es ab Plus. Bezahlt wird im Voraus für 12 oder 36 Monate.'
        ),
        suitsUs: [
          t('You only need invoices and do not want to pay a year in advance.', 'Potřebujete jen faktury a nechcete platit rok dopředu.', 'Potrebujete len faktúry a nechcete platiť rok dopredu.', 'Sie brauchen nur Rechnungen und wollen nicht ein Jahr im Voraus zahlen.'),
          t('You want a free plan to start with.', 'Chcete začít s bezplatným tarifem.', 'Chcete začať s bezplatným tarifom.', 'Sie wollen mit einem kostenlosen Tarif starten.'),
          t('You want to dictate an invoice draft in the app.', 'Chcete nadiktovat návrh faktury přímo v aplikaci.', 'Chcete nadiktovať návrh faktúry priamo v aplikácii.', 'Sie wollen einen Rechnungsentwurf direkt in der App diktieren.')
        ],
        suitsThem: [
          t('You want your UVA sent to FinanzOnline from the same app. Billanta only shows the deadlines.', 'Chcete posílat UVA do FinanzOnline ze stejné aplikace. Billanta ukazuje jen termíny.', 'Chcete posielať UVA do FinanzOnline z tej istej aplikácie. Billanta ukazuje len termíny.', 'Sie wollen die UVA aus derselben App an FinanzOnline senden. Billanta zeigt nur die Fristen.'),
          t('You keep your own books and want invoices, bank and bookkeeping in one place.', 'Vedete si účetnictví sami a chcete faktury, banku a účetnictví na jednom místě.', 'Vediete si účtovníctvo sami a chcete faktúry, banku a účtovníctvo na jednom mieste.', 'Sie buchen selbst und wollen Rechnungen, Bank und Buchhaltung an einem Ort.')
        ],
        switchSteps: importSteps('FreeFinance', 'CSV')
      }
    },
    {
      key: 'prosaldo',
      name: 'ProSaldo.net',
      pricingUrl: 'https://www.prosaldo.net/preise/',
      sources: ['https://www.prosaldo.net/preise/'],
      page: {
        lead: t(
          'ProSaldo.net is Austrian accounting software for small firms. Every plan writes reminders and e-invoices to the federal government. Bank import and a BMD/DATEV export start on GO, recurring invoices and the UVA to FinanzOnline on PLUS.',
          'ProSaldo.net je rakouský software pro malé firmy. Každý tarif umí upomínky a e-faktury pro spolkové úřady. Import z banky a export do BMD/DATEV začínají v GO, opakované faktury a UVA do FinanzOnline v PLUS.',
          'ProSaldo.net je rakúsky softvér pre malé firmy. Každý tarif vie upomienky a e-faktúry pre spolkové úrady. Import z banky a export do BMD/DATEV začínajú v GO, opakované faktúry a UVA do FinanzOnline v PLUS.',
          'ProSaldo.net ist österreichische Software für kleine Betriebe. Jedes Paket kann Mahnungen und E-Rechnungen an den Bund. Bankimport und BMD/DATEV-Export gibt es ab GO, Serienrechnungen und die UVA an FinanzOnline ab PLUS.'
        ),
        suitsUs: [
          t('You want a free plan instead of a 30-day trial.', 'Chcete bezplatný tarif místo 30denní zkušební verze.', 'Chcete bezplatný tarif namiesto 30-dňovej skúšobnej verzie.', 'Sie wollen einen kostenlosen Tarif statt 30 Tagen Test.'),
          t('You want recurring invoices without the third plan. Billanta has them on every paid plan.', 'Chcete opakované faktury bez třetího tarifu. Billanta je má ve všech placených.', 'Chcete opakované faktúry bez tretieho tarifu. Billanta ich má vo všetkých platených.', 'Sie wollen Serienrechnungen ohne das dritte Paket. Billanta hat sie in jedem bezahlten Tarif.'),
          t('You want to dictate an invoice draft in the app.', 'Chcete nadiktovat návrh faktury přímo v aplikaci.', 'Chcete nadiktovať návrh faktúry priamo v aplikácii.', 'Sie wollen einen Rechnungsentwurf direkt in der App diktieren.')
        ],
        suitsThem: [
          t('You send e-invoices to the Austrian federal government. ProSaldo sends them, Billanta only downloads UBL and has no ebInterface.', 'Posíláte e-faktury rakouským spolkovým úřadům. ProSaldo je odešle, Billanta jen stáhne UBL a ebInterface nemá.', 'Posielate e-faktúry rakúskym spolkovým úradom. ProSaldo ich odošle, Billanta len stiahne UBL a ebInterface nemá.', 'Sie stellen E-Rechnungen an den Bund. ProSaldo sendet sie, Billanta lädt nur UBL herunter und kann kein ebInterface.'),
          t('Your accountant uses BMD or DATEV, or you want the UVA filed from the app.', 'Váš účetní používá BMD nebo DATEV, nebo chcete podávat UVA z aplikace.', 'Váš účtovník používa BMD alebo DATEV, alebo chcete podávať UVA z aplikácie.', 'Ihre Steuerberatung nutzt BMD oder DATEV, oder Sie wollen die UVA aus der App übermitteln.')
        ],
        switchSteps: importSteps('ProSaldo.net', 'CSV')
      }
    },
    {
      key: 'sumup-rechnungen',
      name: 'SumUp Rechnungen',
      pricingUrl: 'https://www.sumup.com/de-at/rechnungen/preise/',
      sources: ['https://www.sumup.com/de-at/rechnungen/preise/'],
      page: {
        lead: t(
          'SumUp Rechnungen is the invoicing app of the card terminal company. The free plan allows 4 invoices a month and only accepts transfers to a SumUp business account. Plus has unlimited invoices. Both plans have recurring invoices and automatic reminders.',
          'SumUp Rechnungen je fakturační aplikace firmy s platebními terminály. Bezplatný tarif dovolí 4 faktury měsíčně a platby přijímá jen na firemní účet SumUp. Plus má neomezeně faktur. Oba tarify mají opakované faktury a automatické upomínky.',
          'SumUp Rechnungen je fakturačná aplikácia firmy s platobnými terminálmi. Bezplatný tarif dovolí 4 faktúry mesačne a platby prijíma len na firemný účet SumUp. Plus má neobmedzene faktúr. Oba tarify majú opakované faktúry a automatické upomienky.',
          'SumUp Rechnungen ist die Rechnungs-App des Kartenterminal-Anbieters. Der kostenlose Tarif erlaubt 4 Rechnungen im Monat und Überweisungen nur auf ein SumUp-Geschäftskonto. Plus hat unbegrenzt Rechnungen. Beide Tarife haben Serienrechnungen und automatische Erinnerungen.'
        ),
        suitsUs: [
          t('You want customers to pay into your own bank account on the free plan.', 'Chcete, aby zákazníci i v bezplatném tarifu platili na váš vlastní účet.', 'Chcete, aby zákazníci aj v bezplatnom tarife platili na váš vlastný účet.', 'Sie wollen auch im kostenlosen Tarif Zahlungen auf Ihr eigenes Bankkonto.'),
          t('You want an API and a UBL e-invoice download.', 'Chcete API a stažení e-faktury v UBL.', 'Chcete API a stiahnutie e-faktúry v UBL.', 'Sie wollen eine API und E-Rechnungen als UBL zum Herunterladen.'),
          t('You want to dictate an invoice draft in the app.', 'Chcete nadiktovat návrh faktury přímo v aplikaci.', 'Chcete nadiktovať návrh faktúry priamo v aplikácii.', 'Sie wollen einen Rechnungsentwurf direkt in der App diktieren.')
        ],
        suitsThem: [
          t('You already take card payments with SumUp and want them on the invoice.', 'Už přijímáte karty přes SumUp a chcete je mít na faktuře.', 'Už prijímate karty cez SumUp a chcete ich mať na faktúre.', 'Sie nehmen schon Kartenzahlungen mit SumUp an und wollen sie auf der Rechnung.'),
          t('You want automatic reminders even on the free plan.', 'Chcete automatické upomínky i v bezplatném tarifu.', 'Chcete automatické upomienky aj v bezplatnom tarife.', 'Sie wollen automatische Erinnerungen auch im kostenlosen Tarif.')
        ],
        switchSteps: importSteps('SumUp', 'CSV')
      }
    }
  ],
  rows: [
    {
      key: 'free',
      label: t('Free plan', 'Zdarma', 'Zadarmo', 'Kostenloser Tarif'),
      cells: {
        billanta: t('10 docs/mo, then 10 for €2', '10 dokladů/měs., dalších 10 za 2 €', '10 dokladov/mes., ďalších 10 za 2 €', '10 Dokumente/Monat, dann 10 für 2 €'),
        sevdesk: t('3 invoices/mo', '3 faktury/měs.', '3 faktúry/mes.', '3 Rechnungen/Monat'),
        freefinance: NS,
        prosaldo: t('No, 30-day trial', 'Ne, 30 dní na zkoušku', 'Nie, 30 dní na skúšku', 'Nein, 30 Tage Test'),
        'sumup-rechnungen': t('4 invoices/mo, SumUp account only', '4 faktury/měs., jen účet SumUp', '4 faktúry/mes., len účet SumUp', '4 Rechnungen/Monat, nur SumUp-Konto')
      },
      good: ['billanta']
    },
    {
      key: 'entry',
      label: t('Cheapest plan', 'Nejlevnější tarif', 'Najlacnejší tarif', 'Günstigster Tarif'),
      cells: {
        // Filled at runtime with the visitor's Start price.
        billanta: t(`${entryPrice('EUR', 'en-IE')}/mo`, `${entryPrice('EUR', 'cs-CZ')}/měs.`, `${entryPrice('EUR', 'sk-SK')}/mes.`, `${entryPrice('EUR', 'de-AT')}/Monat`),
        sevdesk: t('€9.90/mo', '9,90 €/měs.', '9,90 €/mes.', '9,90 €/Monat'),
        freefinance: t('€25/mo (Plus, first with invoices), 12 months upfront', '25 €/měs. (Plus, první s fakturami), 12 měsíců předem', '25 €/mes. (Plus, prvý s faktúrami), 12 mesiacov vopred', '25 €/Monat (Plus, erstes mit Rechnungen), 12 Monate im Voraus'),
        prosaldo: t('€9/mo', '9 €/měs.', '9 €/mes.', '9 €/Monat'),
        'sumup-rechnungen': t('€8/mo', '8 €/měs.', '8 €/mes.', '8 €/Monat')
      },
      good: ['billanta']
    },
    {
      key: 'einvoice',
      label: t('E-invoice', 'E-faktura', 'E-faktúra', 'E-Rechnung'),
      cells: {
        billanta: t('UBL download, no ebInterface', 'Stažení UBL, bez ebInterface', 'Stiahnutie UBL, bez ebInterface', 'UBL-Download, kein ebInterface'),
        sevdesk: t('ZUGFeRD, XRechnung, even free', 'ZUGFeRD, XRechnung, i zdarma', 'ZUGFeRD, XRechnung, aj zadarmo', 'ZUGFeRD, XRechnung, auch kostenlos'),
        freefinance: t('From Plus, e.g. to the federal government', 'Od Plus, např. pro spolkové úřady', 'Od Plus, napr. pre spolkové úrady', 'Ab Plus, z. B. an den Bund'),
        prosaldo: t('To the federal government, all plans', 'Pro spolkové úřady, všechny tarify', 'Pre spolkové úrady, všetky tarify', 'An den Bund, alle Pakete'),
        'sumup-rechnungen': NS
      },
      good: ['prosaldo']
    },
    {
      key: 'uva',
      label: t('VAT return (UVA) to FinanzOnline', 'Přiznání DPH (UVA) do FinanzOnline', 'Priznanie DPH (UVA) do FinanzOnline', 'UVA an FinanzOnline'),
      cells: {
        billanta: t('No, deadline calendar only', 'Ne, jen kalendář termínů', 'Nie, len kalendár termínov', 'Nein, nur Fristenkalender'),
        sevdesk: t('VAT evaluation from 2nd paid plan, filing not stated', 'Přehled DPH od 2. placeného, podání neuvádí', 'Prehľad DPH od 2. plateného, podanie neuvádza', 'Umsatzsteuerauswertung ab 2. Paket, Übermittlung nicht angegeben'),
        freefinance: t('All plans, with ZM', 'Všechny tarify, i souhrnné hlášení', 'Všetky tarify, aj súhrnný výkaz', 'Alle Pakete, mit ZM'),
        prosaldo: t('From 3rd paid plan', 'Od 3. placeného', 'Od 3. plateného', 'Ab 3. bezahltem Paket'),
        'sumup-rechnungen': NS
      },
      good: ['freefinance']
    },
    {
      key: 'export',
      label: t('BMD / DATEV export', 'Export do BMD / DATEV', 'Export do BMD / DATEV', 'BMD-/DATEV-Export'),
      cells: {
        billanta: t('No', 'Ne', 'Nie', 'Nein'),
        sevdesk: t('DATEV, all plans', 'DATEV, všechny tarify', 'DATEV, všetky tarify', 'DATEV, alle Pakete'),
        freefinance: NS,
        prosaldo: t('From 2nd paid plan', 'Od 2. placeného', 'Od 2. plateného', 'Ab 2. bezahltem Paket'),
        'sumup-rechnungen': NS
      },
      good: ['sevdesk', 'prosaldo']
    },
    {
      key: 'bank',
      label: t('Bank matching', 'Párování z banky', 'Párovanie z banky', 'Bankabgleich'),
      cells: {
        billanta: t('Statement upload, paid plans', 'Nahraný výpis, placené tarify', 'Nahraný výpis, platené tarify', 'Kontoauszug-Upload, bezahlte Tarife'),
        sevdesk: t('From 2nd paid plan', 'Od 2. placeného', 'Od 2. plateného', 'Ab 2. bezahltem Paket'),
        freefinance: t('Live bank link from Plus', 'Živé napojení od Plus', 'Živé napojenie od Plus', 'Bankanbindung ab Plus'),
        prosaldo: t('From 2nd paid plan', 'Od 2. placeného', 'Od 2. plateného', 'Ab 2. bezahltem Paket'),
        'sumup-rechnungen': t('Automatic matching, both plans', 'Automatické párování, oba tarify', 'Automatické párovanie, oba tarify', 'Automatischer Abgleich, beide Tarife')
      },
      good: ['sumup-rechnungen']
    },
    {
      key: 'recurring',
      label: t('Recurring invoices', 'Opakované faktury', 'Opakované faktúry', 'Wiederkehrende Rechnungen'),
      cells: {
        billanta: t('Yes, 2 even free', 'Ano, 2 i zdarma', 'Áno, 2 aj zadarmo', 'Ja, 2 auch kostenlos'),
        sevdesk: t('From 2nd paid plan', 'Od 2. placeného', 'Od 2. plateného', 'Ab 2. bezahltem Paket'),
        freefinance: NS,
        prosaldo: t('From 3rd paid plan', 'Od 3. placeného', 'Od 3. plateného', 'Ab 3. bezahltem Paket'),
        'sumup-rechnungen': t('Yes, even free', 'Ano, i zdarma', 'Áno, aj zadarmo', 'Ja, auch kostenlos')
      },
      good: ['billanta', 'sumup-rechnungen']
    },
    {
      key: 'reminders',
      label: t('Payment reminders', 'Upomínky', 'Upomienky', 'Zahlungserinnerungen'),
      cells: {
        billanta: t('Automatic on paid plans', 'Automatické v placených', 'Automatické v platených', 'Automatisch in bezahlten Tarifen'),
        sevdesk: t('Paid plans, dunning levels from 2nd', 'Placené, stupně upomínek od 2.', 'Platené, stupne upomienok od 2.', 'Bezahlte Pakete, Mahnstufen ab 2.'),
        freefinance: t('From Plus', 'Od Plus', 'Od Plus', 'Ab Plus'),
        prosaldo: t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle Pakete'),
        'sumup-rechnungen': t('Automatic, even free', 'Automatické, i zdarma', 'Automatické, aj zadarmo', 'Automatisch, auch kostenlos')
      },
      good: ['sumup-rechnungen']
    },
    {
      key: 'api',
      label: t('API', 'API', 'API', 'API'),
      cells: {
        billanta: t('Paid plans', 'Placené tarify', 'Platené tarify', 'Bezahlte Tarife'),
        sevdesk: t('Top plan only', 'Jen nejvyšší tarif', 'Len najvyšší tarif', 'Nur größtes Paket'),
        freefinance: NS,
        prosaldo: NS,
        'sumup-rechnungen': NS
      },
      good: ['billanta']
    },
    {
      key: 'voice',
      label: t('Invoice by voice / message', 'Faktura hlasem / zprávou', 'Faktúra hlasom / správou', 'Rechnung per Sprache / Nachricht'),
      cells: {
        billanta: t('Yes, dictated in the app', 'Ano, diktováním v aplikaci', 'Áno, diktovaním v aplikácii', 'Ja, per Diktat in der App'),
        sevdesk: NS,
        freefinance: NS,
        prosaldo: NS,
        'sumup-rechnungen': NS
      },
      good: ['billanta']
    }
  ],
  notes: [
    t(
      'Monthly prices excl. VAT, with yearly billing. FreeFinance is paid upfront for 12 months (€22/mo for 36 months) and has no monthly billing. Monthly billing: sevdesk €11.90, ProSaldo.net €10, SumUp €10.',
      'Měsíční ceny bez DPH při ročním placení. FreeFinance se platí předem na 12 měsíců (22 €/měs. na 36 měsíců) a měsíčně platit nejde. Při měsíčním placení: sevdesk 11,90 €, ProSaldo.net 10 €, SumUp 10 €.',
      'Mesačné ceny bez DPH pri ročnej platbe. FreeFinance sa platí vopred na 12 mesiacov (22 €/mes. na 36 mesiacov) a mesačne platiť nejde. Pri mesačnej platbe: sevdesk 11,90 €, ProSaldo.net 10 €, SumUp 10 €.',
      'Monatspreise exkl. USt. bei jährlicher Zahlung. FreeFinance wird 12 Monate im Voraus bezahlt (22 €/Monat bei 36 Monaten), monatlich geht nicht. Bei monatlicher Zahlung: sevdesk 11,90 €, ProSaldo.net 10 €, SumUp 10 €.'
    ),
    t(
      '"2nd paid plan" means the second cheapest paid plan. "–" means the vendor\'s price page does not say.',
      '„2. placený" znamená druhý nejlevnější placený tarif. „–" znamená, že to ceník dodavatele neuvádí.',
      '„2. platený" znamená druhý najlacnejší platený tarif. „–" znamená, že to cenník dodávateľa neuvádza.',
      '„2. bezahltes Paket" ist das zweitgünstigste bezahlte Paket. „–" heißt, dass die Preisseite des Anbieters dazu nichts sagt.'
    )
  ]
};
