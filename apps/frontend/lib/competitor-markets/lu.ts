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
    `Exportieren Sie Kontakte und Rechnungen aus ${vendor} als CSV oder Excel.`
  ),
  t(
    'In Billanta, open Import, upload the file and match the columns once.',
    'V Billantě otevřete Import, nahrajte soubor a jednou přiřaďte sloupce.',
    'V Billante otvorte Import, nahrajte súbor a raz priraďte stĺpce.',
    'Öffnen Sie in Billanta den Import, laden Sie die Datei hoch und ordnen Sie die Spalten einmal zu.'
  )
];

/**
 * Luxembourg. Billit and Banqup are the Benelux e-invoicing apps with a
 * Luxembourg page; Odoo is the common all-in-one choice. Few vendors publish
 * Luxembourg prices, so this market has three competitors. `local` is German,
 * one of Luxembourg's official languages. Cells read in 2026-12 from the
 * French-language pages.
 */
export const market: CompetitorMarket = {
  country: 'LU',
  comparedAt: '2026-12',
  currency: 'EUR',
  brands: [
    {
      key: 'billit',
      name: 'Billit',
      pricingUrl: 'https://www.billit.eu/fr-lu/tarifs/',
      sources: ['https://www.billit.eu/fr-lu/tarifs/'],
      page: {
        lead: t(
          'Billit is a Belgian e-invoicing app sold in Luxembourg. Every plan has every feature, including Peppol, recurring invoices, automatic reminders, a bank link and an app. Plans differ by the number of documents. There is no free plan, only a 15-day trial.',
          'Billit je belgická aplikace na e-faktury prodávaná i v Lucembursku. Každý tarif má všechny funkce včetně Peppolu, opakovaných faktur, automatických upomínek, napojení banky a aplikace. Tarify se liší počtem dokladů. Bezplatný tarif nemá, jen 15denní zkušební verzi.',
          'Billit je belgická aplikácia na e-faktúry predávaná aj v Luxembursku. Každý tarif má všetky funkcie vrátane Peppolu, opakovaných faktúr, automatických upomienok, napojenia banky a aplikácie. Tarify sa líšia počtom dokladov. Bezplatný tarif nemá, iba 15-dňovú skúšobnú verziu.',
          'Billit ist eine belgische E-Rechnungs-App, die auch in Luxemburg verkauft wird. Jedes Paket hat alle Funktionen, auch Peppol, Serienrechnungen, automatische Erinnerungen, Bankanbindung und App. Die Pakete unterscheiden sich nach Anzahl Dokumente. Kostenlos gibt es nur 15 Tage zum Testen.'
        ),
        suitsUs: [
          t('You write a few invoices a month and want a free plan.', 'Píšete pár faktur měsíčně a chcete bezplatný tarif.', 'Píšete pár faktúr mesačne a chcete bezplatný tarif.', 'Sie schreiben wenige Rechnungen im Monat und wollen einen kostenlosen Tarif.'),
          t('You want to dictate an invoice draft in the app.', 'Chcete nadiktovat návrh faktury přímo v aplikaci.', 'Chcete nadiktovať návrh faktúry priamo v aplikácii.', 'Sie wollen einen Rechnungsentwurf direkt in der App diktieren.'),
          t('You want a documented API. Billit\'s price page does not mention one.', 'Chcete zdokumentované API. Ceník Billitu ho nezmiňuje.', 'Chcete zdokumentované API. Cenník Billitu ho nespomína.', 'Sie wollen eine dokumentierte API. Die Preisseite von Billit erwähnt keine.')
        ],
        suitsThem: [
          t('You must send e-invoices through Peppol, for example to the public sector. Billit sends them, Billanta only downloads UBL.', 'Musíte posílat e-faktury přes Peppol, například veřejné správě. Billit je odešle, Billanta jen stáhne UBL.', 'Musíte posielať e-faktúry cez Peppol, napríklad verejnej správe. Billit ich odošle, Billanta len stiahne UBL.', 'Sie müssen E-Rechnungen über Peppol senden, etwa an die öffentliche Hand. Billit sendet sie, Billanta lädt nur UBL herunter.'),
          t('You want a live bank link and a native app on every plan.', 'Chcete živé napojení banky a nativní aplikaci v každém tarifu.', 'Chcete živé napojenie banky a natívnu aplikáciu v každom tarife.', 'Sie wollen eine Bankanbindung und eine native App in jedem Paket.')
        ],
        switchSteps: importSteps('Billit')
      }
    },
    {
      key: 'banqup',
      name: 'Banqup',
      pricingUrl: 'https://www.banqup.com/fr-be/tarification',
      sources: ['https://www.banqup.com/fr-be/offre-locale/luxembourg', 'https://www.banqup.com/fr-be/tarification'],
      page: {
        lead: t(
          'Banqup (from Unifiedpost) is an e-invoicing platform with a Luxembourg offer. Premium E-invoicing costs €20 a month and includes Peppol, 3 users and an API; the price depends on your invoice volume. QR codes, open banking and the mobile app are a €36 a month add-on.',
          'Banqup (od Unifiedpost) je platforma na e-faktury s nabídkou pro Lucembursko. Premium E-invoicing stojí 20 € měsíčně a obsahuje Peppol, 3 uživatele a API; cena závisí na počtu faktur. QR kódy, open banking a mobilní aplikace jsou doplněk za 36 € měsíčně.',
          'Banqup (od Unifiedpost) je platforma na e-faktúry s ponukou pre Luxembursko. Premium E-invoicing stojí 20 € mesačne a obsahuje Peppol, 3 používateľov a API; cena závisí od počtu faktúr. QR kódy, open banking a mobilná aplikácia sú doplnok za 36 € mesačne.',
          'Banqup (von Unifiedpost) ist eine E-Rechnungs-Plattform mit einem Angebot für Luxemburg. Premium E-invoicing kostet 20 € im Monat mit Peppol, 3 Nutzern und API; der Preis hängt vom Rechnungsvolumen ab. QR-Codes, Open Banking und die App sind ein Zusatz für 36 € im Monat.'
        ),
        suitsUs: [
          t('You want QR codes on invoices without a €36 add-on. Billanta adds an EPC QR code on every plan.', 'Chcete QR kódy na fakturách bez doplňku za 36 €. Billanta přidá EPC QR kód v každém tarifu.', 'Chcete QR kódy na faktúrach bez doplnku za 36 €. Billanta pridá EPC QR kód v každom tarife.', 'Sie wollen QR-Codes auf Rechnungen ohne Zusatz für 36 €. Billanta druckt den EPC-QR-Code in jedem Tarif.'),
          t('You want a simple, fixed price and a free plan to start.', 'Chcete jednoduchou pevnou cenu a začít zdarma.', 'Chcete jednoduchú pevnú cenu a začať zadarmo.', 'Sie wollen einen einfachen, festen Preis und kostenlos starten.'),
          t('You want to dictate an invoice draft in the app.', 'Chcete nadiktovat návrh faktury přímo v aplikaci.', 'Chcete nadiktovať návrh faktúry priamo v aplikácii.', 'Sie wollen einen Rechnungsentwurf direkt in der App diktieren.')
        ],
        suitsThem: [
          t('You need to send and receive Peppol e-invoices. Billanta does not send through Peppol.', 'Potřebujete posílat a přijímat e-faktury přes Peppol. Billanta přes Peppol neposílá.', 'Potrebujete posielať a prijímať e-faktúry cez Peppol. Billanta cez Peppol neposiela.', 'Sie müssen Peppol-E-Rechnungen senden und empfangen. Billanta sendet nicht über Peppol.'),
          t('Several people in your firm work on invoices together.', 'Na fakturách u vás pracuje víc lidí najednou.', 'Na faktúrach u vás pracuje viac ľudí naraz.', 'In Ihrer Firma arbeiten mehrere Personen an den Rechnungen.')
        ],
        switchSteps: importSteps('Banqup')
      }
    },
    {
      key: 'odoo',
      name: 'Odoo',
      pricingUrl: 'https://www.odoo.com/fr_FR/pricing',
      sources: ['https://www.odoo.com/fr_FR/pricing'],
      page: {
        lead: t(
          'Odoo is a Belgian all-in-one business suite. One app, for example Invoicing, is free with unlimited users. Paid plans add more apps; the price list varies by country and promotion, so we do not quote it.',
          'Odoo je belgický balík podnikových aplikací. Jedna aplikace, třeba Fakturace, je zdarma pro neomezeně uživatelů. Placené tarify přidají další aplikace; ceník se liší podle země a akce, proto ho neuvádíme.',
          'Odoo je belgický balík podnikových aplikácií. Jedna aplikácia, napríklad Fakturácia, je zadarmo pre neobmedzene používateľov. Platené tarify pridajú ďalšie aplikácie; cenník sa líši podľa krajiny a akcie, preto ho neuvádzame.',
          'Odoo ist eine belgische Business-Suite. Eine App, etwa Rechnungsstellung, ist kostenlos für beliebig viele Nutzer. Bezahlte Pakete bringen weitere Apps; die Preise ändern sich je nach Land und Aktion, deshalb nennen wir sie nicht.'
        ),
        suitsUs: [
          t('You only need invoicing and want it ready in minutes, without setting up an ERP.', 'Potřebujete jen fakturaci a chcete ji mít hotovou za pár minut, bez nastavování ERP.', 'Potrebujete len fakturáciu a chcete ju mať hotovú za pár minút, bez nastavovania ERP.', 'Sie brauchen nur Rechnungen und wollen in Minuten starten, ohne ein ERP einzurichten.'),
          t('You want one fixed monthly price with recurring invoices and automatic reminders included.', 'Chcete jednu pevnou měsíční cenu, v níž jsou opakované faktury i automatické upomínky.', 'Chcete jednu pevnú mesačnú cenu, v ktorej sú opakované faktúry aj automatické upomienky.', 'Sie wollen einen festen Monatspreis, in dem Serienrechnungen und automatische Erinnerungen enthalten sind.'),
          t('You want to dictate an invoice draft in the app.', 'Chcete nadiktovat návrh faktury přímo v aplikaci.', 'Chcete nadiktovať návrh faktúry priamo v aplikácii.', 'Sie wollen einen Rechnungsentwurf direkt in der App diktieren.')
        ],
        suitsThem: [
          t('Your firm needs more than invoices: stock, CRM, projects or bookkeeping in one system.', 'Vaše firma potřebuje víc než faktury: sklad, CRM, projekty nebo účetnictví v jednom systému.', 'Vaša firma potrebuje viac než faktúry: sklad, CRM, projekty alebo účtovníctvo v jednom systéme.', 'Ihre Firma braucht mehr als Rechnungen: Lager, CRM, Projekte oder Buchhaltung in einem System.'),
          t('Many people in your firm need access and you want the invoicing app free for all of them.', 'Přístup potřebuje víc lidí ve firmě a chcete fakturaci zdarma pro všechny.', 'Prístup potrebuje viac ľudí vo firme a chcete fakturáciu zadarmo pre všetkých.', 'Viele Personen brauchen Zugang und Sie wollen die Rechnungs-App für alle kostenlos.')
        ],
        switchSteps: importSteps('Odoo')
      }
    }
  ],
  rows: [
    {
      key: 'free',
      label: t('Free plan', 'Zdarma', 'Zadarmo', 'Kostenloser Tarif'),
      cells: {
        billanta: t('10 docs/mo, then 10 for €2', '10 dokladů/měs., dalších 10 za 2 €', '10 dokladov/mes., ďalších 10 za 2 €', '10 Dokumente/Monat, dann 10 für 2 €'),
        billit: t('No, 15-day trial', 'Ne, 15 dní na zkoušku', 'Nie, 15 dní na skúšku', 'Nein, 15 Tage Test'),
        banqup: NS,
        odoo: t('One app, unlimited users', 'Jedna aplikace, neomezeně uživatelů', 'Jedna aplikácia, neobmedzene používateľov', 'Eine App, beliebig viele Nutzer')
      },
      good: ['billanta', 'odoo']
    },
    {
      key: 'entry',
      label: t('Cheapest plan', 'Nejlevnější tarif', 'Najlacnejší tarif', 'Günstigster Tarif'),
      cells: {
        // Filled at runtime with the visitor's Start price.
        billanta: t(`${entryPrice('EUR', 'en-IE')}/mo`, `${entryPrice('EUR', 'cs-CZ')}/měs.`, `${entryPrice('EUR', 'sk-SK')}/mes.`, `${entryPrice('EUR', 'de-DE')}/Monat`),
        billit: t('€6.90/mo, 25 documents', '6,90 €/měs., 25 dokladů', '6,90 €/mes., 25 dokladov', '6,90 €/Monat, 25 Dokumente'),
        banqup: t('€20/mo, depends on volume', '20 €/měs., podle objemu', '20 €/mes., podľa objemu', '20 €/Monat, je nach Volumen'),
        odoo: NS
      },
      good: ['billanta']
    },
    {
      key: 'einvoice',
      label: t('Peppol e-invoice', 'E-faktura přes Peppol', 'E-faktúra cez Peppol', 'Peppol-E-Rechnung'),
      cells: {
        billanta: t('UBL download, no sending', 'Stažení UBL, bez odeslání', 'Stiahnutie UBL, bez odoslania', 'UBL-Download, kein Versand'),
        billit: t('Send and receive, all plans', 'Odeslání i příjem, všechny tarify', 'Odoslanie aj príjem, všetky tarify', 'Senden und Empfangen, alle Pakete'),
        banqup: t('Yes', 'Ano', 'Áno', 'Ja'),
        odoo: NS
      },
      good: ['billit', 'banqup']
    },
    {
      key: 'qr',
      label: t('Payment QR code', 'QR platba', 'QR platba', 'Zahlungs-QR-Code'),
      cells: {
        billanta: t('EPC QR, all plans', 'EPC QR, všechny tarify', 'EPC QR, všetky tarify', 'EPC-QR, alle Tarife'),
        billit: t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle Pakete'),
        banqup: t('€36/mo add-on', 'Doplněk za 36 €/měs.', 'Doplnok za 36 €/mes.', 'Zusatz für 36 €/Monat'),
        odoo: NS
      },
      good: ['billanta', 'billit']
    },
    {
      key: 'bank',
      label: t('Bank matching', 'Párování z banky', 'Párovanie z banky', 'Bankabgleich'),
      cells: {
        billanta: t('Statement upload, paid plans', 'Nahraný výpis, placené tarify', 'Nahraný výpis, platené tarify', 'Kontoauszug-Upload, bezahlte Tarife'),
        billit: t('Bank link, all plans', 'Napojení banky, všechny tarify', 'Napojenie banky, všetky tarify', 'Bankanbindung, alle Pakete'),
        banqup: t('Open banking in €36/mo add-on', 'Open banking v doplňku za 36 €/měs.', 'Open banking v doplnku za 36 €/mes.', 'Open Banking im Zusatz für 36 €/Monat'),
        odoo: NS
      },
      good: ['billit']
    },
    {
      key: 'recurring',
      label: t('Recurring invoices', 'Opakované faktury', 'Opakované faktúry', 'Wiederkehrende Rechnungen'),
      cells: {
        billanta: t('Yes, 2 even free', 'Ano, 2 i zdarma', 'Áno, 2 aj zadarmo', 'Ja, 2 auch kostenlos'),
        billit: t('All plans', 'Všechny tarify', 'Všetky tarify', 'Alle Pakete'),
        banqup: NS,
        odoo: NS
      },
      good: ['billanta', 'billit']
    },
    {
      key: 'reminders',
      label: t('Payment reminders', 'Upomínky', 'Upomienky', 'Zahlungserinnerungen'),
      cells: {
        billanta: t('Automatic on paid plans', 'Automatické v placených', 'Automatické v platených', 'Automatisch in bezahlten Tarifen'),
        billit: t('Automatic, all plans', 'Automatické, všechny tarify', 'Automatické, všetky tarify', 'Automatisch, alle Pakete'),
        banqup: NS,
        odoo: NS
      },
      good: ['billanta', 'billit']
    },
    {
      key: 'api',
      label: t('API', 'API', 'API', 'API'),
      cells: {
        billanta: t('Paid plans', 'Placené tarify', 'Platené tarify', 'Bezahlte Tarife'),
        billit: NS,
        banqup: t('Yes', 'Ano', 'Áno', 'Ja'),
        odoo: NS
      },
      good: ['billanta', 'banqup']
    },
    {
      key: 'mobile',
      label: t('Mobile app', 'Mobilní aplikace', 'Mobilná aplikácia', 'Mobile App'),
      cells: {
        billanta: t('Installable web app', 'Instalovatelná webová aplikace', 'Inštalovateľná webová aplikácia', 'Installierbare Web-App'),
        billit: t('Yes, all plans', 'Ano, všechny tarify', 'Áno, všetky tarify', 'Ja, alle Pakete'),
        banqup: t('In €36/mo add-on', 'V doplňku za 36 €/měs.', 'V doplnku za 36 €/mes.', 'Im Zusatz für 36 €/Monat'),
        odoo: NS
      },
      good: ['billit']
    },
    {
      key: 'voice',
      label: t('Invoice by voice / message', 'Faktura hlasem / zprávou', 'Faktúra hlasom / správou', 'Rechnung per Sprache / Nachricht'),
      cells: {
        billanta: t('Yes, dictated in the app', 'Ano, diktováním v aplikaci', 'Áno, diktovaním v aplikácii', 'Ja, per Diktat in der App'),
        billit: NS,
        banqup: NS,
        odoo: NS
      },
      good: ['billanta']
    }
  ],
  notes: [
    t(
      'Monthly prices. Billit with yearly billing (€7.50 monthly), its page does not say whether VAT is included. Banqup is billed monthly excl. VAT; its page does not make clear which invoice volume the €20 covers. Odoo\'s paid prices change by country and promotion, so we leave them out.',
      'Měsíční ceny. Billit při ročním placení (7,50 € měsíčně), jeho stránka neuvádí, zda je v ceně DPH. Banqup se platí měsíčně bez DPH; ze stránky není jasné, na jaký objem faktur se 20 € vztahuje. Placené ceny Odoo se mění podle země a akce, proto je neuvádíme.',
      'Mesačné ceny. Billit pri ročnej platbe (7,50 € mesačne), jeho stránka neuvádza, či je v cene DPH. Banqup sa platí mesačne bez DPH; zo stránky nie je jasné, na aký objem faktúr sa 20 € vzťahuje. Platené ceny Odoo sa menia podľa krajiny a akcie, preto ich neuvádzame.',
      'Monatspreise. Billit bei jährlicher Zahlung (7,50 € monatlich), die Seite sagt nicht, ob die MwSt. inbegriffen ist. Banqup wird monatlich exkl. MwSt. abgerechnet; welches Rechnungsvolumen die 20 € abdecken, geht aus der Seite nicht klar hervor. Die bezahlten Preise von Odoo ändern sich je nach Land und Aktion, deshalb fehlen sie.'
    ),
    t(
      '"–" means the vendor\'s price page does not say.',
      '„–" znamená, že to ceník dodavatele neuvádí.',
      '„–" znamená, že to cenník dodávateľa neuvádza.',
      '„–" heißt, dass die Preisseite des Anbieters dazu nichts sagt.'
    )
  ]
};
