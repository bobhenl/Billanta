/**
 * Denmark: Dinero, e-conomic and Billy are the programs Danish freelancers
 * and small firms usually choose between, and all three are full
 * bookkeeping programs with invoicing inside. Zervant was left out: it has
 * no Danish edition (no Denmark on its site, no DKK price list).
 */
import { BILLANTA, LABELS, notStated, pick, SUITS_US, SWITCH_TAIL, t, entry } from './north-shared';
import type { CompetitorMarket, MarketText } from './types';

const L = 'da' as const;
const NS = notStated(L);
const tail = SWITCH_TAIL.map((x) => pick(x, L));

const genericExport: MarketText = t(
  'Export your invoices and customers to CSV or Excel, if your plan allows it.',
  'Exportujte faktury a odběratele do CSV nebo Excelu, pokud to váš tarif umožňuje.',
  'Exportujte faktúry a odberateľov do CSV alebo Excelu, ak to váš plán umožňuje.',
  'Eksportér dine fakturaer og kunder til CSV eller Excel, hvis dit abonnement giver mulighed for det.'
);

const bookkeepingThem: MarketText = t(
  'You want bookkeeping and the VAT return in the same program as your invoices, instead of sending exports to a bookkeeper.',
  'Chcete účetnictví a přiznání k DPH ve stejném programu jako faktury, místo posílání exportů účetní.',
  'Chcete účtovníctvo a daňové priznanie k DPH v tom istom programe ako faktúry, namiesto posielania exportov účtovníkovi.',
  'Du vil have bogføring og momsangivelse i samme program som fakturaerne i stedet for at sende eksporter til en bogholder.'
);

export const market: CompetitorMarket = {
  country: 'DK',
  comparedAt: '2026-12',
  currency: 'DKK',
  brands: [
    {
      key: 'dinero',
      name: 'Dinero',
      pricingUrl: 'https://dinero.dk/priser/',
      sources: ['https://dinero.dk/priser/', 'https://dinero.dk/support/indbetalingskort-fi-kode/'],
      page: {
        lead: t(
          'Dinero is a Danish bookkeeping program for small businesses, free until your turnover passes 100,000 kr a year. Billanta does invoicing only: its free plan counts documents rather than turnover, and AI and voice come with every plan, but it has no bookkeeping and no Danish invoices yet.',
          'Dinero je dánský účetní program pro malé firmy, zdarma do obratu 100 000 kr ročně. Billanta dělá jen fakturaci: bezplatný tarif počítá doklady, ne obrat, a AI i hlasové zadávání jsou v každém tarifu, ale účetnictví ani dánské faktury zatím nemá.',
          'Dinero je dánsky účtovný program pre malé firmy, zadarmo do obratu 100 000 kr ročne. Billanta robí len fakturáciu: bezplatný plán počíta doklady, nie obrat, a AI aj hlasové zadávanie sú v každom pláne, ale účtovníctvo ani dánske faktúry zatiaľ nemá.',
          'Dinero er et dansk regnskabsprogram til små virksomheder, gratis indtil omsætningen passerer 100.000 kr. om året. Billanta laver kun fakturering: gratisplanen tæller bilag og ikke omsætning, og AI og tale er med i alle abonnementer, men der er ingen bogføring og endnu ingen danske fakturaer.'
        ),
        suitsUs: [
          t(
            'Your turnover is over 100,000 kr a year but you send few invoices: Dinero then needs a paid plan, Billanta stays free up to 10 documents a month.',
            'Máte obrat přes 100 000 kr ročně, ale posíláte málo faktur: Dinero pak vyžaduje placený tarif, Billanta zůstává zdarma do 10 dokladů měsíčně.',
            'Máte obrat nad 100 000 kr ročne, ale posielate málo faktúr: Dinero potom vyžaduje platený plán, Billanta zostáva zadarmo do 10 dokladov mesačne.',
            'Din omsætning er over 100.000 kr. om året, men du sender få fakturaer: så kræver Dinero et betalt abonnement, mens Billanta er gratis op til 10 bilag om måneden.'
          ),
          t(
            'You need recurring invoices without Pro: Dinero has subscriptions on Pro and Total only, Billanta includes two even on the free plan.',
            'Potřebujete pravidelné faktury bez tarifu Pro: Dinero má předplatné jen v Pro a Total, Billanta má dvě i v bezplatném tarifu.',
            'Potrebujete pravidelné faktúry bez plánu Pro: Dinero má predplatné len v Pro a Total, Billanta má dve aj v bezplatnom pláne.',
            'Du har brug for gentagne fakturaer uden Pro: Dinero har abonnementer kun i Pro og Total, Billanta har to også i gratisplanen.'
          ),
          pick(SUITS_US.aiAndVoice, L),
          pick(SUITS_US.history, L)
        ],
        suitsThem: [
          bookkeepingThem,
          t(
            'You want bank transactions imported automatically, and matched automatically on Pro.',
            'Chcete, aby se bankovní pohyby načítaly samy a v tarifu Pro se i samy párovaly.',
            'Chcete, aby sa bankové pohyby načítavali samy a v pláne Pro sa aj samy párovali.',
            'Du vil have banktransaktioner importeret automatisk og på Pro også afstemt automatisk.'
          ),
          t(
            'You invoice Danish customers who pay with an FI code (+71) or MobilePay, or send EAN invoices to the public sector.',
            'Fakturujete dánským zákazníkům, kteří platí kódem FI (+71) nebo přes MobilePay, nebo posíláte faktury EAN veřejnému sektoru.',
            'Fakturujete dánskym zákazníkom, ktorí platia kódom FI (+71) alebo cez MobilePay, alebo posielate faktúry EAN verejnému sektoru.',
            'Du fakturerer danske kunder, der betaler med FI-kode (+71) eller MobilePay, eller sender EAN-fakturaer til det offentlige.'
          )
        ],
        switchSteps: [genericExport, ...tail]
      }
    },
    {
      key: 'e-conomic',
      name: 'e-conomic',
      pricingUrl: 'https://www.e-conomic.dk/priser',
      sources: ['https://www.e-conomic.dk/priser', 'https://www.e-conomic.dk/support/artikler/indsaet-ocr-linje-paa-faktura-skabelonen'],
      page: {
        lead: t(
          'e-conomic is a Danish bookkeeping program, priced by plan and by the number of postings a year, with invoicing in every plan. Billanta is an invoicing app with a free plan, AI and voice; it does not keep your books and does not send OIOUBL e-invoices or print Danish invoices yet.',
          'e-conomic je dánský účetní program, cena se řídí tarifem a počtem zaúčtování za rok, fakturace je v každém tarifu. Billanta je fakturační aplikace s bezplatným tarifem, AI a hlasovým zadáváním; účetnictví za vás nevede a e-faktury OIOUBL ani dánské faktury zatím neumí.',
          'e-conomic je dánsky účtovný program, cena sa riadi plánom a počtom zaúčtovaní za rok, fakturácia je v každom pláne. Billanta je fakturačná aplikácia s bezplatným plánom, AI a hlasovým zadávaním; účtovníctvo za vás nevedie a e-faktúry OIOUBL ani dánske faktúry zatiaľ nevie.',
          'e-conomic er et dansk regnskabsprogram, hvor prisen afhænger af pakken og antallet af posteringer om året, og fakturering er med i alle pakker. Billanta er en faktureringsapp med gratisplan, AI og tale; den fører ikke dit regnskab og sender endnu ikke OIOUBL-fakturaer eller danske fakturaer.'
        ),
        suitsUs: [
          t(
            'You only need invoicing and want to start for free: e-conomic has no free plan and starts at 249 kr a month.',
            'Potřebujete jen fakturaci a chcete začít zdarma: e-conomic nemá bezplatný tarif a začíná na 249 kr měsíčně.',
            'Potrebujete len fakturáciu a chcete začať zadarmo: e-conomic nemá bezplatný plán a začína na 249 kr mesačne.',
            'Du har kun brug for fakturering og vil starte gratis: e-conomic har ingen gratisplan og starter ved 249 kr. om måneden.'
          ),
          t(
            'You want reminders and recurring invoices without moving up a plan: e-conomic Basis has neither.',
            'Chcete upomínky a pravidelné faktury bez přechodu na vyšší tarif: e-conomic Basis nemá ani jedno.',
            'Chcete upomienky a pravidelné faktúry bez prechodu na vyšší plán: e-conomic Basis nemá ani jedno.',
            'Du vil have rykkere og gentagne fakturaer uden at skifte pakke: e-conomic Basis har ingen af delene.'
          ),
          pick(SUITS_US.aiAndVoice, L),
          pick(SUITS_US.history, L)
        ],
        suitsThem: [
          bookkeepingThem,
          t(
            'You want a live bank connection in every plan and automatic matching on Smart and Komplet.',
            'Chcete přímé napojení na banku v každém tarifu a automatické párování v tarifech Smart a Komplet.',
            'Chcete priame napojenie na banku v každom pláne a automatické párovanie v plánoch Smart a Komplet.',
            'Du vil have bankintegration i alle pakker og automatisk afstemning i Smart og Komplet.'
          ),
          t(
            'You send OIOUBL e-invoices to the public sector or print an FI payment line on your invoices.',
            'Posíláte e-faktury OIOUBL veřejnému sektoru nebo tisknete na faktury platební řádek FI.',
            'Posielate e-faktúry OIOUBL verejnému sektoru alebo tlačíte na faktúry platobný riadok FI.',
            'Du sender OIOUBL-fakturaer til det offentlige eller har en FI-betalingslinje på dine fakturaer.'
          )
        ],
        switchSteps: [genericExport, ...tail]
      }
    },
    {
      key: 'billy',
      name: 'Billy',
      pricingUrl: 'https://www.billy.dk/priser/',
      sources: ['https://www.billy.dk/priser/', 'https://www.billy.dk/fakturering/'],
      page: {
        lead: t(
          'Billy is a Danish bookkeeping program with a free plan for 3 invoices and 10 expense receipts a month, bank integration and VAT reporting. Billanta does invoicing only, with 10 free documents a month and AI and voice on every plan, but no bookkeeping and no Danish invoices yet.',
          'Billy je dánský účetní program s bezplatným tarifem na 3 faktury a 10 výdajových dokladů měsíčně, napojením na banku a přiznáním DPH. Billanta dělá jen fakturaci, s 10 doklady měsíčně zdarma a AI i hlasem v každém tarifu, ale bez účetnictví a zatím bez dánských faktur.',
          'Billy je dánsky účtovný program s bezplatným plánom na 3 faktúry a 10 výdavkových dokladov mesačne, napojením na banku a priznaním DPH. Billanta robí len fakturáciu, s 10 dokladmi mesačne zadarmo a AI aj hlasom v každom pláne, ale bez účtovníctva a zatiaľ bez dánskych faktúr.',
          'Billy er et dansk regnskabsprogram med en gratisplan til 3 fakturaer og 10 udgiftsbilag om måneden, bankintegration og momsindberetning. Billanta laver kun fakturering med 10 gratis bilag om måneden og AI og tale i alle abonnementer, men uden bogføring og endnu uden danske fakturaer.'
        ),
        suitsUs: [
          t(
            'You send more than 3 invoices a month and want to stay free: Billy Free stops at 3, Billanta allows 10 and then charges per document.',
            'Posíláte víc než 3 faktury měsíčně a chcete zůstat zdarma: Billy Free končí na 3, Billanta dovolí 10 a pak účtuje po dokladech.',
            'Posielate viac ako 3 faktúry mesačne a chcete zostať zadarmo: Billy Free končí na 3, Billanta dovolí 10 a potom účtuje po dokladoch.',
            'Du sender mere end 3 fakturaer om måneden og vil blive på gratis: Billy Free stopper ved 3, Billanta tillader 10 og tager derefter betaling pr. bilag.'
          ),
          t(
            'You want reminders and recurring invoices without the Plus plan: at Billy both start at Plus.',
            'Chcete upomínky a pravidelné faktury bez tarifu Plus: u Billy obojí začíná až v Plus.',
            'Chcete upomienky a pravidelné faktúry bez plánu Plus: pri Billy oboje začína až v Plus.',
            'Du vil have rykkere og gentagne fakturaer uden Plus: hos Billy starter begge dele først i Plus.'
          ),
          pick(SUITS_US.aiAndVoice, L),
          pick(SUITS_US.history, L)
        ],
        suitsThem: [
          bookkeepingThem,
          t(
            'You want bank integration and e-invoicing already on the free plan.',
            'Chcete napojení na banku a e-fakturaci už v bezplatném tarifu.',
            'Chcete napojenie na banku a e-fakturáciu už v bezplatnom pláne.',
            'Du vil have bankintegration og e-fakturering allerede i gratisplanen.'
          ),
          t(
              'You invoice Danish customers in Danish and want a native mobile app.',
              'Fakturujete dánským zákazníkům dánsky a chcete nativní mobilní aplikaci.',
              'Fakturujete dánskym zákazníkom po dánsky a chcete natívnu mobilnú aplikáciu.',
              'Du fakturerer danske kunder på dansk og vil have en rigtig mobilapp.'
            )
        ],
        switchSteps: [genericExport, ...tail]
      }
    }
  ],
  rows: [
    {
      key: 'free',
      label: pick(LABELS.free, L),
      cells: {
        billanta: pick(BILLANTA.free, L),
        dinero: t(
          'Starter: unlimited invoices until turnover passes 100,000 kr a year',
          'Starter: neomezeně faktur do obratu 100 000 kr ročně',
          'Starter: neobmedzene faktúr do obratu 100 000 kr ročne',
          'Starter: ubegrænset antal fakturaer, indtil omsætningen passerer 100.000 kr. om året'
        ),
        'e-conomic': t('No; free trial', 'Ne; zkušební verze zdarma', 'Nie; skúšobná verzia zadarmo', 'Nej; gratis prøveperiode'),
        billy: t(
          '3 invoices and 10 expense receipts a month',
          '3 faktury a 10 výdajových dokladů měsíčně',
          '3 faktúry a 10 výdavkových dokladov mesačne',
          '3 fakturaer og 10 udgiftsbilag om måneden'
        )
      },
      good: ['billanta', 'dinero']
    },
    {
      key: 'entry',
      label: pick(LABELS.entry, L),
      cells: {
        billanta: pick(entry('DKK'), L),
        dinero: t('Starter+ 245 kr/mo (yearly billing)', 'Starter+ 245 kr/měs. (roční platba)', 'Starter+ 245 kr/mes. (ročná platba)', 'Starter+ 245 kr./md. (årlig betaling)'),
        'e-conomic': t(
          'Basis 249 kr/mo (up to 1,000 postings a year)',
          'Basis 249 kr/měs. (do 1 000 zaúčtování ročně)',
          'Basis 249 kr/mes. (do 1 000 zaúčtovaní ročne)',
          'Basis 249 kr./md. (op til 1.000 posteringer om året)'
        ),
        billy: t('Basic 160 kr/mo (yearly billing)', 'Basic 160 kr/měs. (roční platba)', 'Basic 160 kr/mes. (ročná platba)', 'Basic 160 kr./md. (årlig betaling)')
      },
      good: []
    },
    {
      key: 'bank',
      label: pick(LABELS.bank, L),
      cells: {
        billanta: pick(BILLANTA.bank, L),
        dinero: t(
          'Automatic import from your bank; automatic matching on Pro and Total',
          'Automatický import z banky; automatické párování v Pro a Total',
          'Automatický import z banky; automatické párovanie v Pro a Total',
          'Automatisk import fra banken; automatisk afstemning i Pro og Total'
        ),
        'e-conomic': t(
          'Bank integration in every plan; automatic matching on Smart and Komplet',
          'Napojení na banku v každém tarifu; automatické párování ve Smart a Komplet',
          'Napojenie na banku v každom pláne; automatické párovanie v Smart a Komplet',
          'Bankintegration i alle pakker; automatisk afstemning i Smart og Komplet'
        ),
        billy: t('Bank integration in every plan, Free included', 'Napojení na banku v každém tarifu včetně Free', 'Napojenie na banku v každom pláne vrátane Free', 'Bankintegration i alle abonnementer, også Free')
      },
      good: ['dinero', 'e-conomic', 'billy']
    },
    {
      key: 'fik',
      label: t('FI payment code (+71)', 'Platební kód FI (+71)', 'Platobný kód FI (+71)', 'FI-kode (+71)'),
      cells: {
        billanta: t('Not generated yet', 'Zatím se negeneruje', 'Zatiaľ sa negeneruje', 'Dannes ikke endnu'),
        dinero: t('Yes, +71, with a creditor number from your bank', 'Ano, +71, s číslem věřitele od banky', 'Áno, +71, s číslom veriteľa od banky', 'Ja, +71, med kreditornummer fra banken'),
        'e-conomic': t('Yes, OCR line on the invoice template', 'Ano, řádek OCR v šabloně faktury', 'Áno, riadok OCR v šablóne faktúry', 'Ja, OCR-linje på fakturaskabelonen'),
        billy: NS
      },
      good: ['dinero', 'e-conomic']
    },
    {
      key: 'einvoice',
      label: pick(LABELS.einvoice, L),
      cells: {
        billanta: t(
          'Peppol BIS 3.0 (UBL) file to download; no OIOUBL, not sent via NemHandel or Peppol',
          'Soubor Peppol BIS 3.0 (UBL) ke stažení; bez OIOUBL, neodesílá se přes NemHandel ani Peppol',
          'Súbor Peppol BIS 3.0 (UBL) na stiahnutie; bez OIOUBL, neodosiela sa cez NemHandel ani Peppol',
          'Peppol BIS 3.0-fil (UBL) til download; ingen OIOUBL, sendes ikke via NemHandel eller Peppol'
        ),
        dinero: t('EAN invoicing', 'Fakturace EAN', 'Fakturácia EAN', 'EAN-fakturering'),
        'e-conomic': t('OIOUBL or OIOXML e-invoices, every plan', 'E-faktury OIOUBL nebo OIOXML, v každém tarifu', 'E-faktúry OIOUBL alebo OIOXML, v každom pláne', 'OIOUBL- eller OIOXML-fakturaer, alle pakker'),
        billy: t('E-invoicing in every plan, Free included', 'E-fakturace v každém tarifu včetně Free', 'E-fakturácia v každom pláne vrátane Free', 'E-fakturering i alle abonnementer, også Free')
      },
      good: ['dinero', 'e-conomic', 'billy']
    },
    {
      key: 'mobilepay',
      label: t('MobilePay', 'MobilePay', 'MobilePay', 'MobilePay'),
      cells: {
        billanta: t('No', 'Ne', 'Nie', 'Nej'),
        dinero: t('Customers can pay invoices with MobilePay', 'Zákazníci mohou faktury platit přes MobilePay', 'Zákazníci môžu faktúry platiť cez MobilePay', 'Kunderne kan betale fakturaer med MobilePay'),
        'e-conomic': NS,
        billy: t('Through integrations, Plus and Complete', 'Přes integrace, v Plus a Complete', 'Cez integrácie, v Plus a Complete', 'Via integrationer, Plus og Complete')
      },
      good: ['dinero']
    },
    {
      key: 'reminders',
      label: pick(LABELS.reminders, L),
      cells: {
        billanta: pick(BILLANTA.paidPlans, L),
        dinero: t(
          'Reminders can be sent; automatic not stated; debt collection on Pro and Total',
          'Upomínky lze poslat; automatické neuvedeny; vymáhání v Pro a Total',
          'Upomienky možno poslať; automatické neuvedené; vymáhanie v Pro a Total',
          'Rykkere kan sendes; automatik nævnes ikke; inkasso i Pro og Total'
        ),
        'e-conomic': t('Plus, Smart and Komplet', 'Plus, Smart a Komplet', 'Plus, Smart a Komplet', 'Plus, Smart og Komplet'),
        billy: t('Plus and Complete', 'Plus a Complete', 'Plus a Complete', 'Plus og Complete')
      },
      good: []
    },
    {
      key: 'recurring',
      label: pick(LABELS.recurring, L),
      cells: {
        billanta: pick(BILLANTA.recurring, L),
        dinero: t('Pro and Total', 'Pro a Total', 'Pro a Total', 'Pro og Total'),
        'e-conomic': t('Plus, Smart and Komplet', 'Plus, Smart a Komplet', 'Plus, Smart a Komplet', 'Plus, Smart og Komplet'),
        billy: t('Plus and Complete', 'Plus a Complete', 'Plus a Complete', 'Plus og Complete')
      },
      good: ['billanta']
    },
    {
      key: 'currencies',
      label: pick(LABELS.currencies, L),
      cells: {
        billanta: t(
          'Yes, Danmarks Nationalbank rate filled in',
          'Ano, doplní kurz Danmarks Nationalbank',
          'Áno, doplní kurz Danmarks Nationalbank',
          'Ja, Nationalbankens kurs udfyldes'
        ),
        dinero: t('Yes, Nationalbanken rates updated daily', 'Ano, kurzy Nationalbanken aktualizované denně', 'Áno, kurzy Nationalbanken aktualizované denne', 'Ja, Nationalbankens kurser opdateres dagligt'),
        'e-conomic': t('Yes, every plan', 'Ano, v každém tarifu', 'Áno, v každom pláne', 'Ja, alle pakker'),
        billy: t('Yes, set on the invoice template', 'Ano, nastavení v šabloně faktury', 'Áno, nastavenie v šablóne faktúry', 'Ja, vælges på fakturaskabelonen')
      },
      good: ['billanta', 'dinero', 'e-conomic', 'billy']
    },
    {
      key: 'language',
      label: t('Invoices in Danish', 'Faktury v dánštině', 'Faktúry v dánčine', 'Fakturaer på dansk'),
      cells: {
        billanta: t(
          'Not yet; English and 17 other languages',
          'Zatím ne; angličtina a 17 dalších jazyků',
          'Zatiaľ nie; angličtina a 17 ďalších jazykov',
          'Ikke endnu; engelsk og 17 andre sprog'
        ),
        dinero: t('Danish; English in every plan', 'Dánsky; anglicky v každém tarifu', 'Po dánsky; po anglicky v každom pláne', 'Dansk; engelsk i alle abonnementer'),
        'e-conomic': t('Danish, English and other languages', 'Dánsky, anglicky i v dalších jazycích', 'Po dánsky, po anglicky aj v ďalších jazykoch', 'Dansk, engelsk og andre sprog'),
        billy: t('Danish and English', 'Dánsky a anglicky', 'Po dánsky a po anglicky', 'Dansk og engelsk')
      },
      good: ['dinero', 'e-conomic', 'billy']
    },
    {
      key: 'accounting',
      label: pick(LABELS.accounting, L),
      cells: {
        billanta: pick(BILLANTA.accountingNone, L),
        dinero: t(
          'Full bookkeeping; VAT posted with one click (automatic bookkeeping on Pro and Total)',
          'Plné účetnictví; DPH zaúčtujete jedním kliknutím (automatické účtování v Pro a Total)',
          'Plné účtovníctvo; DPH zaúčtujete jedným kliknutím (automatické účtovanie v Pro a Total)',
          'Fuld bogføring; moms bogføres med ét klik (automatisk bogføring i Pro og Total)'
        ),
        'e-conomic': t('Full bookkeeping and VAT statement, every plan', 'Plné účetnictví a výkaz DPH, v každém tarifu', 'Plné účtovníctvo a výkaz DPH, v každom pláne', 'Fuld bogføring og momsopgørelse, alle pakker'),
        billy: t('Full bookkeeping and VAT reporting, Free included', 'Plné účetnictví a hlášení DPH, i ve Free', 'Plné účtovníctvo a hlásenie DPH, aj vo Free', 'Fuld bogføring og momsindberetning, også i Free')
      },
      good: ['dinero', 'e-conomic', 'billy']
    },
    {
      key: 'ai',
      label: pick(LABELS.ai, L),
      cells: {
        billanta: pick(BILLANTA.ai, L),
        dinero: t('Receipt scan fills in data on Pro and Total', 'Sken účtenky vyplní údaje v Pro a Total', 'Sken bločku vyplní údaje v Pro a Total', 'Bilagsscan udfylder data i Pro og Total'),
        'e-conomic': t(
          'Document reading and posting suggestions on Smart and Komplet',
          'Čtení dokladů a návrhy zaúčtování ve Smart a Komplet',
          'Čítanie dokladov a návrhy zaúčtovania v Smart a Komplet',
          'Aflæsning af bilag og konteringsforslag i Smart og Komplet'
        ),
        billy: t('Receipt scanning on Plus and Complete', 'Skenování účtenek v Plus a Complete', 'Skenovanie bločkov v Plus a Complete', 'Scanning af bilag i Plus og Complete')
      },
      good: ['billanta']
    },
    {
      key: 'voice',
      label: pick(LABELS.voice, L),
      cells: { billanta: pick(BILLANTA.voice, L), dinero: NS, 'e-conomic': NS, billy: NS },
      good: ['billanta']
    },
    {
      key: 'mobile',
      label: pick(LABELS.mobile, L),
      cells: {
        billanta: pick(BILLANTA.mobile, L),
        dinero: t('Mobile app for all users', 'Mobilní aplikace pro všechny', 'Mobilná aplikácia pre všetkých', 'Mobilapp til alle brugere'),
        'e-conomic': t('Free mobile app, every plan', 'Mobilní aplikace zdarma, v každém tarifu', 'Mobilná aplikácia zadarmo, v každom pláne', 'Gratis app, alle pakker'),
        billy: t('Mobile app, every plan', 'Mobilní aplikace, v každém tarifu', 'Mobilná aplikácia, v každom pláne', 'Mobilapp i alle abonnementer')
      },
      good: ['dinero', 'e-conomic', 'billy']
    },
    {
      key: 'history',
      label: pick(LABELS.history, L),
      cells: { billanta: pick(BILLANTA.yes, L), dinero: NS, 'e-conomic': NS, billy: NS },
      good: ['billanta']
    }
  ],
  notes: [
    t(
      'Prices per month, read 2026-12. Billy and e-conomic state prices excl. VAT; Dinero does not say on its price page. Yearly billing where offered (Dinero, Billy). e-conomic prices are for up to 1,000 postings a year.',
      'Ceny za měsíc, zjištěno 2026-12. Billy a e-conomic uvádějí ceny bez DPH; Dinero to na ceníku neuvádí. Při roční platbě, kde ji nabízejí (Dinero, Billy). Ceny e-conomic platí do 1 000 zaúčtování ročně.',
      'Ceny za mesiac, zistené 2026-12. Billy a e-conomic uvádzajú ceny bez DPH; Dinero to na cenníku neuvádza. Pri ročnej platbe, kde ju ponúkajú (Dinero, Billy). Ceny e-conomic platia do 1 000 zaúčtovaní ročne.',
      'Priser pr. måned, læst 2026-12. Billy og e-conomic angiver priserne ekskl. moms; Dinero oplyser det ikke på prissiden. Årlig betaling, hvor den tilbydes (Dinero, Billy). e-conomics priser gælder op til 1.000 posteringer om året.'
    ),
    t(
      '"–" means the vendor does not state it on its public pages, not that the feature is missing.',
      '„–“ znamená, že to dodavatel na svých veřejných stránkách neuvádí, ne že funkce chybí.',
      '„–“ znamená, že to dodávateľ na svojich verejných stránkach neuvádza, nie že funkcia chýba.',
      '"–" betyder, at leverandøren ikke oplyser det på sine offentlige sider, ikke at funktionen mangler.'
    )
  ]
};
