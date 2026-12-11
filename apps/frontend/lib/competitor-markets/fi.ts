/**
 * Finland: Zervant (invoicing app for freelancers), Holvi (business account
 * with invoicing in Pro) and Procountor Solo (invoicing plus bank account and
 * bookkeeping prep, used with an accountant). Read 2026-12 from their Finnish
 * pages; prices without VAT (25.5 %) where the page says so.
 */
import type { CompetitorMarket } from './types';
import { BILLANTA, LABELS, SUITS_US, SWITCH_TAIL, notStated, pick, t, entry } from './north-shared';

const LOCAL = 'fi' as const;
const NS = notStated(LOCAL);
const tail = SWITCH_TAIL.map((x) => pick(x, LOCAL));

export const market: CompetitorMarket = {
  country: 'FI',
  comparedAt: '2026-12',
  currency: 'EUR',
  brands: [
    {
      key: 'zervant',
      name: 'Zervant',
      pricingUrl: 'https://www.zervant.com/fi/hinnasto/',
      sources: [
        'https://www.zervant.com/fi/hinnasto/',
        'https://www.zervant.com/fi/hinnoittelu/',
        'https://ageras.com/us/support/360048668512-payment-reference-types',
        'https://ageras.com/us/support/360036008772-exporting-several-invoices-at-once'
      ],
      page: {
        lead: t(
          'Zervant started in Finland as a simple invoicing app for freelancers and small firms. It sends Finnish e-invoices and prints the Finnish reference number, but its free plan stops at five customers and five invoices a month, and recurring invoices start on the Pro plan.',
          'Zervant vznikl ve Finsku jako jednoduchá fakturace pro živnostníky a malé firmy. Posílá finské e-faktury a tiskne finský referenční symbol, jenže bezplatný tarif končí u pěti odběratelů a pěti faktur měsíčně a pravidelné faktury jsou až v tarifu Pro.',
          'Zervant vznikol vo Fínsku ako jednoduchá fakturácia pre živnostníkov a malé firmy. Posiela fínske e-faktúry a tlačí fínsky referenčný symbol, no bezplatný plán končí pri piatich odberateľoch a piatich faktúrach mesačne a pravidelné faktúry sú až v pláne Pro.',
          'Zervant on Suomesta lähtöisin oleva helppo laskutusohjelma yrittäjille ja pienyrityksille. Se lähettää verkkolaskuja ja tulostaa suomalaisen viitenumeron, mutta ilmainen paketti rajoittuu viiteen asiakkaaseen ja viiteen laskuun kuussa, ja toistuvat laskut alkavat vasta Pro-paketista.'
        ),
        suitsUs: [
          pick(SUITS_US.freeNoCustomerLimit, LOCAL),
          pick(SUITS_US.aiAndVoice, LOCAL),
          t(
            'You want recurring invoices without moving up to a mid-range plan: Billanta has two even on the free plan, Zervant only from Pro.',
            'Chcete pravidelné faktury bez přechodu na dražší tarif: Billanta má dvě i zdarma, Zervant je nabízí až od tarifu Pro.',
            'Chcete pravidelné faktúry bez prechodu na drahší plán: Billanta má dve aj zadarmo, Zervant ich ponúka až od plánu Pro.',
            'Haluat toistuvat laskut ilman kalliimpaa pakettia: Billantassa niitä on kaksi myös ilmaisessa, Zervantissa vasta Pro-paketista alkaen.'
          ),
          pick(SUITS_US.history, LOCAL)
        ],
        suitsThem: [
          t(
            'You send e-invoices (verkkolasku) to Finnish companies. Zervant sends them through the e-invoice network; Billanta only gives you a Peppol file to download.',
            'Posíláte e-faktury (verkkolasku) finským firmám. Zervant je odešle přes síť e-faktur, Billanta vám dá jen soubor Peppol ke stažení.',
            'Posielate e-faktúry (verkkolasku) fínskym firmám. Zervant ich odošle cez sieť e-faktúr, Billanta vám dá len súbor Peppol na stiahnutie.',
            'Lähetät verkkolaskuja suomalaisille yrityksille. Zervant lähettää ne verkkolaskuverkossa, Billantasta saat vain ladattavan Peppol-tiedoston.'
          ),
          t(
            'You need the invoice itself in Finnish. Billanta prints the Finnish reference number (viitenumero) and the virtual bar code, but not Finnish-language invoices yet.',
            'Potřebujete samotnou fakturu ve finštině. Billanta tiskne finské referenční číslo (viitenumero) i virtuální čárový kód, ale faktury ve finštině zatím ne.',
            'Potrebujete samotnú faktúru vo fínčine. Billanta tlačí fínske referenčné číslo (viitenumero) aj virtuálny čiarový kód, ale faktúry vo fínčine zatiaľ nie.',
            'Tarvitset itse laskun suomeksi. Billanta tulostaa viitenumeron ja virtuaaliviivakoodin, mutta ei vielä suomenkielisiä laskuja.'
          ),
          t(
            'You want a native mobile app from the App Store or Google Play.',
            'Chcete nativní mobilní aplikaci z App Store nebo Google Play.',
            'Chcete natívnu mobilnú aplikáciu z App Store alebo Google Play.',
            'Haluat natiivin mobiilisovelluksen App Storesta tai Google Playsta.'
          )
        ],
        switchSteps: [
          t(
            'In Zervant, export your invoice list to CSV (filtered by status or by customer). The sales report can also give you the invoice PDFs in a ZIP file for your archive.',
            'V Zervantu exportujte seznam faktur do CSV (podle stavu nebo podle odběratele). Přehled prodejů vám navíc dá PDF faktur v souboru ZIP pro archiv.',
            'V Zervante exportujte zoznam faktúr do CSV (podľa stavu alebo podľa odberateľa). Prehľad predaja vám navyše dá PDF faktúr v súbore ZIP na archiváciu.',
            'Vie Zervantissa laskulista CSV-tiedostoksi (tilan tai asiakkaan mukaan rajattuna). Myyntiraportista saat lisäksi laskujen PDF:t ZIP-tiedostona arkistoon.'
          ),
          ...tail
        ]
      }
    },
    {
      key: 'holvi',
      name: 'Holvi',
      pricingUrl: 'https://www.holvi.com/fi-en/pricing',
      sources: [
        'https://www.holvi.com/fi-en/pricing',
        'https://www.holvi.com/fien/pricing/',
        'https://www.holvi.com/fi-en/invoicing/',
        'https://support.holvi.com/hc/en-gb/articles/25322063635858-Recurring-invoices'
      ],
      page: {
        lead: t(
          'Holvi is a business account first: IBAN, cards and bookkeeping prep, with invoicing and e-invoices included from the Pro plan. Payments land on the same account, so Holvi matches them to invoices itself. If you want a bank account and invoicing in one place, that is hard to beat; if you keep your bank and only need invoicing, Billanta costs less.',
          'Holvi je hlavně podnikatelský účet: IBAN, karty a příprava podkladů pro účetní, fakturace a e-faktury jsou v tarifu Pro. Platby chodí na stejný účet, takže je Holvi k fakturám spáruje samo. Pokud chcete účet a fakturaci na jednom místě, těžko ho porazit; pokud zůstáváte u své banky a potřebujete jen fakturaci, vyjde Billanta levněji.',
          'Holvi je najmä podnikateľský účet: IBAN, karty a príprava podkladov pre účtovníka, fakturácia a e-faktúry sú v pláne Pro. Platby chodia na ten istý účet, takže ich Holvi k faktúram spáruje samo. Ak chcete účet a fakturáciu na jednom mieste, ťažko ho prekonať; ak ostávate pri svojej banke a potrebujete len fakturáciu, vyjde Billanta lacnejšie.',
          'Holvi on ennen kaikkea yritystili: IBAN, kortit ja kirjanpidon valmistelu, ja laskutus sekä verkkolaskut kuuluvat Pro-pakettiin. Maksut tulevat samalle tilille, joten Holvi kohdistaa ne laskuihin itse. Jos haluat tilin ja laskutuksen samaan paikkaan, sitä on vaikea voittaa; jos pidät oman pankkisi ja tarvitset vain laskutusta, Billanta on edullisempi.'
        ),
        suitsUs: [
          t(
            'You want to keep your current bank and only need invoicing, without paying for a business account you will not use.',
            'Chcete zůstat u své banky a potřebujete jen fakturaci, bez placení podnikatelského účtu, který nevyužijete.',
            'Chcete ostať pri svojej banke a potrebujete len fakturáciu, bez platenia podnikateľského účtu, ktorý nevyužijete.',
            'Haluat pitää nykyisen pankkisi ja tarvitset vain laskutuksen, etkä halua maksaa yritystilistä, jota et käytä.'
          ),
          t(
            'You want to invoice for free: Holvi includes invoicing only from Pro (€15 a month), Billanta from the free plan.',
            'Chcete fakturovat zdarma: Holvi má fakturaci až v tarifu Pro (15 € měsíčně), Billanta už v bezplatném.',
            'Chcete fakturovať zadarmo: Holvi má fakturáciu až v pláne Pro (15 € mesačne), Billanta už v bezplatnom.',
            'Haluat laskuttaa ilmaiseksi: Holvissa laskutus kuuluu vasta Pro-pakettiin (15 € kuussa), Billantassa jo ilmaiseen.'
          ),
          pick(SUITS_US.aiAndVoice, LOCAL),
          pick(SUITS_US.history, LOCAL)
        ],
        suitsThem: [
          t(
            'You want the account and the invoices in one place, with incoming payments matched to invoices without uploading statements.',
            'Chcete účet a faktury na jednom místě a příchozí platby spárované s fakturami bez nahrávání výpisů.',
            'Chcete účet a faktúry na jednom mieste a prichádzajúce platby spárované s faktúrami bez nahrávania výpisov.',
            'Haluat tilin ja laskut samaan paikkaan ja saapuvat maksut kohdistettuina laskuihin ilman tiliotteiden lataamista.'
          ),
          t(
            'You send e-invoices to Finnish companies: Holvi Pro includes up to 500 a month, Billanta only gives you a Peppol file.',
            'Posíláte e-faktury finským firmám: Holvi Pro jich zahrnuje až 500 měsíčně, Billanta vám dá jen soubor Peppol.',
            'Posielate e-faktúry fínskym firmám: Holvi Pro ich zahŕňa až 500 mesačne, Billanta vám dá len súbor Peppol.',
            'Lähetät verkkolaskuja suomalaisille yrityksille: Holvi Prossa niitä sisältyy jopa 500 kuussa, Billantasta saat vain Peppol-tiedoston.'
          ),
          t(
            'You want invoices in Finnish, which Billanta does not do yet.',
            'Chcete faktury ve finštině, což Billanta zatím neumí.',
            'Chcete faktúry vo fínčine, čo Billanta zatiaľ nevie.',
            'Haluat suomenkieliset laskut, mitä Billanta ei vielä tee.'
          )
        ],
        switchSteps: [
          t(
            'Export your invoices and customers from Holvi to CSV or Excel, if your plan allows it.',
            'Exportujte faktury a odběratele z Holvi do CSV nebo Excelu, pokud to váš tarif umožňuje.',
            'Exportujte faktúry a odberateľov z Holvi do CSV alebo Excelu, ak to váš plán umožňuje.',
            'Vie laskut ja asiakkaat Holvista CSV- tai Excel-tiedostoksi, jos pakettisi sen sallii.'
          ),
          ...tail
        ]
      }
    },
    {
      key: 'procountor-solo',
      name: 'Procountor Solo',
      pricingUrl: 'https://procountor.fi/en/procountor-solo/prices/',
      sources: [
        'https://procountor.fi/en/procountor-solo/prices/',
        'https://procountor.fi/en/procountor-solo/',
        'https://help.procountor.fi/en/articles/531932-finago-procountor-solo-pricing-and-customer-service'
      ],
      page: {
        lead: t(
          'Procountor Solo is the small-company edition of Procountor, a Finnish financial management system. It does invoicing, purchase invoices, a bank connection and receipt reading, and prepares the bookkeeping for your accountant, who files the VAT returns. Billanta does less, but it is free to start and you do not need an accountant inside the app.',
          'Procountor Solo je verze finského ekonomického systému Procountor pro malé firmy. Umí fakturaci, přijaté faktury, napojení na banku a čtení účtenek a připraví účetnictví pro vaši účetní, která podává přiznání k DPH. Billanta umí méně, ale začít můžete zdarma a účetní v aplikaci mít nemusíte.',
          'Procountor Solo je verzia fínskeho ekonomického systému Procountor pre malé firmy. Zvláda fakturáciu, prijaté faktúry, napojenie na banku a čítanie bločkov a pripraví účtovníctvo pre vášho účtovníka, ktorý podáva daňové priznanie k DPH. Billanta vie menej, ale začať môžete zadarmo a účtovníka v aplikácii mať nemusíte.',
          'Procountor Solo on suomalaisen Procountor-taloushallinto-ohjelman pienyrityksille tarkoitettu versio. Siinä on laskutus, ostolaskut, pankkiyhteys ja kuittien luku, ja se valmistelee kirjanpidon tilitoimistollesi, joka tekee ALV-ilmoitukset. Billanta tekee vähemmän, mutta aloittaminen on ilmaista eikä sovelluksessa tarvita kirjanpitäjää.'
        ),
        suitsUs: [
          t(
            'You only need invoicing and do not want a monthly fee that grows with your revenue plus a fee for every e-invoice.',
            'Potřebujete jen fakturaci a nechcete měsíční poplatek, který roste s obratem, plus poplatek za každou e-fakturu.',
            'Potrebujete len fakturáciu a nechcete mesačný poplatok, ktorý rastie s obratom, plus poplatok za každú e-faktúru.',
            'Tarvitset vain laskutuksen etkä halua liikevaihdon mukaan kasvavaa kuukausimaksua ja maksua jokaisesta verkkolaskusta.'
          ),
          pick(SUITS_US.freeNoCustomerLimit, LOCAL),
          pick(SUITS_US.aiAndVoice, LOCAL),
          t(
            'You need an API: Billanta has one on its paid plans, Procountor does not mention one for Solo.',
            'Potřebujete API: Billanta ho má v placených tarifech, Procountor ho u verze Solo neuvádí.',
            'Potrebujete API: Billanta ho má v platených plánoch, Procountor ho pri verzii Solo neuvádza.',
            'Tarvitset rajapinnan: Billantassa se on maksullisissa paketeissa, Procountor ei mainitse sitä Solon kohdalla.'
          )
        ],
        suitsThem: [
          t(
            'You want invoicing, purchase invoices, the bank and the bookkeeping in one system that your accountant also works in, including the VAT return.',
            'Chcete fakturaci, přijaté faktury, banku i účetnictví v jednom systému, ve kterém pracuje i vaše účetní, včetně přiznání k DPH.',
            'Chcete fakturáciu, prijaté faktúry, banku aj účtovníctvo v jednom systéme, v ktorom pracuje aj váš účtovník, vrátane daňového priznania k DPH.',
            'Haluat laskutuksen, ostolaskut, pankin ja kirjanpidon samaan järjestelmään, jossa myös tilitoimistosi työskentelee, ALV-ilmoitusta myöten.'
          ),
          t(
            'You send and receive e-invoices, also over Peppol; Billanta only gives you a Peppol file to download.',
            'Posíláte a přijímáte e-faktury, i přes Peppol; Billanta vám dá jen soubor Peppol ke stažení.',
            'Posielate a prijímate e-faktúry, aj cez Peppol; Billanta vám dá len súbor Peppol na stiahnutie.',
            'Lähetät ja vastaanotat verkkolaskuja, myös Peppolissa; Billantasta saat vain ladattavan Peppol-tiedoston.'
          ),
          t(
            'You want incoming payments matched to invoices through a live bank connection and reference numbers.',
            'Chcete příchozí platby párovat s fakturami přes přímé napojení na banku a referenční čísla.',
            'Chcete prichádzajúce platby párovať s faktúrami cez priame napojenie na banku a referenčné čísla.',
            'Haluat saapuvat maksut kohdistettuina laskuihin suoran pankkiyhteyden ja viitenumeroiden avulla.'
          )
        ],
        switchSteps: [
          t(
            'Export your invoices and customers from Procountor to CSV or Excel, if your plan allows it.',
            'Exportujte faktury a odběratele z Procountoru do CSV nebo Excelu, pokud to váš tarif umožňuje.',
            'Exportujte faktúry a odberateľov z Procountoru do CSV alebo Excelu, ak to váš plán umožňuje.',
            'Vie laskut ja asiakkaat Procountorista CSV- tai Excel-tiedostoksi, jos pakettisi sen sallii.'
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
        billanta: pick(BILLANTA.free, LOCAL),
        zervant: t(
          '5 customers, 5 invoices/mo',
          '5 odběratelů, 5 faktur/měs.',
          '5 odberateľov, 5 faktúr/mes.',
          '5 asiakasta, 5 laskua/kk'
        ),
        holvi: t(
          'Flex account €0, but no invoicing',
          'Účet Flex za 0 €, ale bez fakturace',
          'Účet Flex za 0 €, ale bez fakturácie',
          'Flex-tili 0 €, mutta ei laskutusta'
        ),
        'procountor-solo': t(
          'No; first 3 months free, a year free for companies under 6 months old',
          'Ne; první 3 měsíce zdarma, firmy mladší 6 měsíců rok zdarma',
          'Nie; prvé 3 mesiace zadarmo, firmy mladšie ako 6 mesiacov rok zadarmo',
          'Ei; 3 ensimmäistä kuukautta ilmaiseksi, alle 6 kk vanhoille yrityksille vuosi ilmaiseksi'
        )
      },
      good: ['billanta']
    },
    {
      key: 'entry',
      label: pick(LABELS.entry, LOCAL),
      cells: {
        billanta: pick(entry('EUR'), LOCAL),
        zervant: t(
          'Startti €9.99/mo yearly (€11.99 monthly)',
          'Startti 9,99 €/měs. ročně (11,99 € měsíčně)',
          'Startti 9,99 €/mes. ročne (11,99 € mesačne)',
          'Startti 9,99 €/kk vuosilaskutuksella (11,99 € kuukausittain)'
        ),
        holvi: t(
          'Pro €15/mo, 1-year subscription billed monthly',
          'Pro 15 €/měs., roční předplatné placené měsíčně',
          'Pro 15 €/mes., ročné predplatné platené mesačne',
          'Pro 15 €/kk, vuoden sopimus kuukausilaskutuksella'
        ),
        'procountor-solo': t(
          '€15.90/mo (revenue up to €50,000), plus €0.67 per e-invoice',
          '15,90 €/měs. (obrat do 50 000 €), plus 0,67 € za e-fakturu',
          '15,90 €/mes. (obrat do 50 000 €), plus 0,67 € za e-faktúru',
          '15,90 €/kk (liikevaihto enintään 50 000 €) ja 0,67 € per verkkolasku'
        )
      },
      good: []
    },
    {
      key: 'einvoice',
      label: pick(LABELS.einvoice, LOCAL),
      cells: {
        billanta: pick(BILLANTA.einvoiceFile, LOCAL),
        zervant: t(
          'Yes, from Startti (3 e-invoice or post sends a month included)',
          'Ano, od Startti (3 odeslání e-fakturou nebo poštou měsíčně v ceně)',
          'Áno, od Startti (3 odoslania e-faktúrou alebo poštou mesačne v cene)',
          'Kyllä, Startista alkaen (3 verkko- tai paperilaskun lähetystä kuussa)'
        ),
        holvi: t(
          'Yes on Pro, up to 500/mo, then €0.50 each',
          'Ano v Pro, až 500/měs., pak 0,50 € za kus',
          'Áno v Pro, až 500/mes., potom 0,50 € za kus',
          'Kyllä Prossa, enintään 500/kk, sen jälkeen 0,50 €/kpl'
        ),
        'procountor-solo': t(
          'Yes, also Peppol; €0.67 per e-invoice sent or received',
          'Ano, i Peppol; 0,67 € za odeslanou či přijatou e-fakturu',
          'Áno, aj Peppol; 0,67 € za odoslanú či prijatú e-faktúru',
          'Kyllä, myös Peppol; 0,67 € lähetetyltä tai vastaanotetulta verkkolaskulta'
        )
      },
      good: ['zervant', 'holvi', 'procountor-solo']
    },
    {
      key: 'reference',
      label: t('Finnish reference number', 'Finské referenční číslo', 'Fínske referenčné číslo', 'Viitenumero'),
      cells: {
        billanta: t(
          'Yes, Finnish or RF, with the virtual bar code',
          'Ano, finský nebo RF formát, s virtuálním čárovým kódem',
          'Áno, fínsky alebo RF formát, s virtuálnym čiarovým kódom',
          'Kyllä, suomalainen tai RF-viite ja virtuaaliviivakoodi'
        ),
        zervant: t(
          'Yes, Finnish or RF reference',
          'Ano, finský nebo RF formát',
          'Áno, fínsky alebo RF formát',
          'Kyllä, suomalainen tai RF-viite'
        ),
        holvi: t(
          'Yes, generated automatically',
          'Ano, generuje se automaticky',
          'Áno, generuje sa automaticky',
          'Kyllä, muodostetaan automaattisesti'
        ),
        'procountor-solo': t(
          'Yes, used to match payments',
          'Ano, slouží k párování plateb',
          'Áno, slúži na párovanie platieb',
          'Kyllä, maksujen kohdistukseen'
        )
      },
      good: ['billanta', 'zervant', 'holvi', 'procountor-solo']
    },
    {
      key: 'language',
      label: t('Invoices in Finnish', 'Faktury ve finštině', 'Faktúry vo fínčine', 'Suomenkieliset laskut'),
      cells: {
        billanta: t(
          'No; English and other EU languages',
          'Ne; angličtina a další jazyky EU',
          'Nie; angličtina a ďalšie jazyky EÚ',
          'Ei; englanti ja muita EU-kieliä'
        ),
        zervant: NS,
        holvi: t(
          'Yes, Finnish or English per invoice',
          'Ano, finsky nebo anglicky u každé faktury',
          'Áno, po fínsky alebo po anglicky pri každej faktúre',
          'Kyllä, suomi tai englanti laskukohtaisesti'
        ),
        'procountor-solo': NS
      },
      good: ['holvi']
    },
    {
      key: 'bank',
      label: pick(LABELS.bank, LOCAL),
      cells: {
        billanta: pick(BILLANTA.bank, LOCAL),
        zervant: t(
          'Bank connection from Pro',
          'Napojení na banku od tarifu Pro',
          'Napojenie na banku od plánu Pro',
          'Pankkiyhteys Pro-paketista alkaen'
        ),
        holvi: t(
          'Payments to the Holvi account matched to invoices',
          'Platby na účet Holvi se párují s fakturami',
          'Platby na účet Holvi sa párujú s faktúrami',
          'Holvi-tilille tulevat maksut kohdistetaan laskuihin'
        ),
        'procountor-solo': t(
          'Bank connection, payments matched by reference',
          'Napojení na banku, platby párované podle reference',
          'Napojenie na banku, platby párované podľa referencie',
          'Pankkiyhteys, maksut kohdistetaan viitteellä'
        )
      },
      good: ['holvi', 'procountor-solo']
    },
    {
      key: 'ai',
      label: pick(LABELS.ai, LOCAL),
      cells: {
        billanta: pick(BILLANTA.ai, LOCAL),
        zervant: NS,
        holvi: t(
          'Receipt scanning on Lite and Pro; AI not stated',
          'Skenování účtenek v Lite a Pro; AI neuvedena',
          'Skenovanie bločkov v Lite a Pro; AI neuvedená',
          'Kuittien skannaus Litessä ja Prossa; tekoälyä ei mainita'
        ),
        'procountor-solo': t(
          'Yes, text recognition for receipts and invoices',
          'Ano, rozpoznávání textu účtenek a faktur',
          'Áno, rozpoznávanie textu bločkov a faktúr',
          'Kyllä, kuittien ja laskujen tekstintunnistus'
        )
      },
      good: ['billanta', 'procountor-solo']
    },
    {
      key: 'voice',
      label: pick(LABELS.voice, LOCAL),
      cells: { billanta: pick(BILLANTA.voice, LOCAL), zervant: NS, holvi: NS, 'procountor-solo': NS },
      good: ['billanta']
    },
    {
      key: 'recurring',
      label: pick(LABELS.recurring, LOCAL),
      cells: {
        billanta: pick(BILLANTA.recurring, LOCAL),
        zervant: t('From Pro', 'Od tarifu Pro', 'Od plánu Pro', 'Pro-paketista alkaen'),
        holvi: t('Yes, on Pro', 'Ano, v Pro', 'Áno, v Pro', 'Kyllä, Prossa'),
        'procountor-solo': NS
      },
      good: ['billanta']
    },
    {
      key: 'reminders',
      label: pick(LABELS.reminders, LOCAL),
      cells: {
        billanta: pick(BILLANTA.paidPlans, LOCAL),
        zervant: t('Reminders from Startti', 'Upomínky od Startti', 'Upomienky od Startti', 'Muistutukset Startista alkaen'),
        holvi: t(
          'One-click reminder for overdue invoices',
          'Upomínka jedním klikem u faktur po splatnosti',
          'Upomienka jedným klikom pri faktúrach po splatnosti',
          'Muistutus yhdellä klikkauksella erääntyneistä laskuista'
        ),
        'procountor-solo': t(
          'Reminder invoices; collection via Finago Maksuvahti',
          'Upomínkové faktury; vymáhání přes Finago Maksuvahti',
          'Upomienkové faktúry; vymáhanie cez Finago Maksuvahti',
          'Maksumuistutukset; perintä Finago Maksuvahdin kautta'
        )
      },
      good: []
    },
    {
      key: 'qr',
      label: pick(LABELS.qr, LOCAL),
      cells: { billanta: pick(BILLANTA.qrEpc, LOCAL), zervant: NS, holvi: NS, 'procountor-solo': NS },
      good: []
    },
    {
      key: 'currencies',
      label: pick(LABELS.currencies, LOCAL),
      cells: { billanta: pick(BILLANTA.currenciesEcb, LOCAL), zervant: NS, holvi: NS, 'procountor-solo': NS },
      good: []
    },
    {
      key: 'accounting',
      label: pick(LABELS.accounting, LOCAL),
      cells: {
        billanta: pick(BILLANTA.accountingNone, LOCAL),
        zervant: t(
          'No; sales reports for your accountant',
          'Ne; přehledy prodejů pro účetní',
          'Nie; prehľady predaja pre účtovníka',
          'Ei; myyntiraportit kirjanpitäjälle'
        ),
        holvi: t(
          'Income reports and a VAT calculator; accountant service in Zen plans from €79/mo',
          'Přehledy příjmů a kalkulačka DPH; účetní služba v tarifech Zen od 79 €/měs.',
          'Prehľady príjmov a kalkulačka DPH; účtovnícka služba v plánoch Zen od 79 €/mes.',
          'Tuloraportit ja ALV-laskuri; kirjanpitopalvelu Zen-paketeissa alkaen 79 €/kk'
        ),
        'procountor-solo': t(
          'Entries and VAT calculated automatically; your accountant files the returns',
          'Zápisy a DPH se počítají automaticky; přiznání podává vaše účetní',
          'Zápisy a DPH sa počítajú automaticky; priznania podáva váš účtovník',
          'Kirjaukset ja ALV lasketaan automaattisesti; tilitoimisto tekee ilmoitukset'
        )
      },
      good: ['procountor-solo']
    },
    {
      key: 'mobile',
      label: pick(LABELS.mobile, LOCAL),
      cells: {
        billanta: pick(BILLANTA.mobile, LOCAL),
        zervant: t('Mobile app, all plans', 'Mobilní aplikace, všechny tarify', 'Mobilná aplikácia, všetky plány', 'Mobiilisovellus kaikissa paketeissa'),
        holvi: t('Holvi app (iOS, Android)', 'Aplikace Holvi (iOS, Android)', 'Aplikácia Holvi (iOS, Android)', 'Holvi-sovellus (iOS, Android)'),
        'procountor-solo': t(
          'In the browser, no separate app',
          'V prohlížeči, bez samostatné aplikace',
          'V prehliadači, bez samostatnej aplikácie',
          'Selaimessa, ei erillistä sovellusta'
        )
      },
      good: ['zervant', 'holvi']
    },
    {
      key: 'history',
      label: pick(LABELS.history, LOCAL),
      cells: { billanta: pick(BILLANTA.yes, LOCAL), zervant: NS, holvi: NS, 'procountor-solo': NS },
      good: ['billanta']
    }
  ],
  notes: [
    t(
      'Prices per month without VAT (25.5 %), read 2026-12 on each vendor’s Finnish price list. Zervant: yearly billing where offered. Holvi’s page does not say whether its prices include VAT. Procountor Solo’s fee depends on revenue over the last 12 months; its help centre lists lower fees than its price page, we use the price page.',
      'Ceny za měsíc bez DPH (25,5 %), čteno 2026-12 z finského ceníku každého dodavatele. Zervant: při roční platbě, kde je nabízena. Holvi na stránce neuvádí, zda jsou ceny s DPH. Poplatek Procountor Solo závisí na obratu za posledních 12 měsíců; jeho nápověda uvádí nižší částky než ceník, používáme ceník.',
      'Ceny za mesiac bez DPH (25,5 %), čítané 2026-12 z fínskeho cenníka každého dodávateľa. Zervant: pri ročnej platbe, kde sa ponúka. Holvi na stránke neuvádza, či sú ceny s DPH. Poplatok Procountor Solo závisí od obratu za posledných 12 mesiacov; jeho pomocník uvádza nižšie sumy ako cenník, používame cenník.',
      'Hinnat kuukaudessa ilman ALV:tä (25,5 %), luettu 2026-12 kunkin palvelun suomalaisesta hinnastosta. Zervant: vuosilaskutuksella, jos sitä tarjotaan. Holvin sivu ei kerro, sisältävätkö hinnat ALV:n. Procountor Solon hinta riippuu viimeisen 12 kuukauden liikevaihdosta; sen ohjesivusto mainitsee hinnastoa pienemmät hinnat, käytämme hinnastoa.'
    ),
    t(
      '“–” means the vendor’s pages do not say.',
      '„–“ znamená, že to stránky dodavatele neuvádějí.',
      '„–“ znamená, že to stránky dodávateľa neuvádzajú.',
      '”–” tarkoittaa, ettei palvelun sivuilla kerrota asiasta.'
    )
  ]
};
