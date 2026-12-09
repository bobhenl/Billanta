/**
 * Texts shared by the SE, DK, FI, EE, LV, LT, CY, MT, HK, SG and JP markets:
 * row labels and the Billanta cells that read the same in all of them.
 *
 * Billanta's cells hold for a company registered in any of these countries
 * (checked 2026-12-09): documents print in English, Japanese and the other
 * DOCUMENT_LANGUAGES of cz-compliance, but not yet in Swedish, Danish,
 * Finnish, Estonian, Latvian, Lithuanian, Greek or Chinese; payments are
 * matched from an uploaded statement, since bank feeds (PSD2) are not live;
 * the UBL file is Peppol BIS 3.0, sent over Peppol only for BE and NO; the
 * EPC QR is printed on euro invoices only. A country file states anything
 * country-specific itself.
 *
 * `{price}` in the entry cell is the cheapest paid plan's yearly-billed
 * monthly price for the country's company, filled in by the page (the same
 * placeholder as comparePage.rows.entry.billanta), because the price depends
 * on the currency and tier switches (lib/plan-currencies.ts).
 */
import { PROPOSED_PLAN_PRICES } from '../plan-currencies';
import { PLANS } from '../plans';
import type { MarketText } from './types';

export type NorthLocale = 'sv' | 'da' | 'fi' | 'et' | 'lv' | 'lt' | 'ja';

/** A text in English, Czech, Slovak and every local language of this group. */
export type NorthText = { en: string; cs: string; sk: string } & Record<NorthLocale, string>;

/** The MarketText for one country: `local` only where the country has a locale of its own. */
export function pick(text: NorthText, local?: NorthLocale): MarketText {
  const out: MarketText = { en: text.en, cs: text.cs, sk: text.sk };
  if (local) out.local = text[local];
  return out;
}

/** A text with no local version (CY, MT, HK, SG). */
export const t = (en: string, cs: string, sk: string, local?: string): MarketText => (local ? { en, cs, sk, local } : { en, cs, sk });

/** "Not stated on the vendor's pages." */
export const NOT_STATED: MarketText = { en: '–', cs: '–', sk: '–' };
export const notStated = (local?: NorthLocale): MarketText => (local ? { ...NOT_STATED, local: '–' } : NOT_STATED);

const all = (s: string): NorthText => ({ en: s, cs: s, sk: s, sv: s, da: s, fi: s, et: s, lv: s, lt: s, ja: s });

export const LABELS = {
  free: { en: 'Free plan', cs: 'Zdarma', sk: 'Zadarmo', sv: 'Gratisplan', da: 'Gratis abonnement', fi: 'Ilmainen paketti', et: 'Tasuta pakett', lv: 'Bezmaksas plāns', lt: 'Nemokamas planas', ja: '無料プラン' },
  entry: { en: 'Cheapest plan', cs: 'Nejlevnější tarif', sk: 'Najlacnejší plán', sv: 'Billigaste paketet', da: 'Billigste abonnement', fi: 'Edullisin paketti', et: 'Odavaim pakett', lv: 'Lētākais plāns', lt: 'Pigiausias planas', ja: '最安の有料プラン' },
  bank: { en: 'Bank matching', cs: 'Párování plateb', sk: 'Párovanie platieb', sv: 'Bankavstämning', da: 'Bankafstemning', fi: 'Maksujen täsmäytys', et: 'Laekumiste sidumine', lv: 'Maksājumu sasaiste', lt: 'Mokėjimų susiejimas', ja: '入金消込' },
  ai: { en: 'AI document reading', cs: 'AI čtení dokladů', sk: 'AI čítanie dokladov', sv: 'AI-tolkning av kvitton', da: 'AI-aflæsning af bilag', fi: 'Kuittien luku tekoälyllä', et: 'Dokumentide lugemine tehisintellektiga', lv: 'Dokumentu nolasīšana ar MI', lt: 'Dokumentų nuskaitymas su DI', ja: 'AIによる書類読み取り' },
  voice: { en: 'Invoice by voice / message', cs: 'Faktura hlasem / zprávou', sk: 'Faktúra hlasom / správou', sv: 'Faktura med röst eller meddelande', da: 'Faktura via tale eller besked', fi: 'Lasku puheella tai viestillä', et: 'Arve hääle või sõnumiga', lv: 'Rēķins ar balsi vai ziņu', lt: 'Sąskaita balsu ar žinute', ja: '音声・メッセージで請求書作成' },
  recurring: { en: 'Recurring invoices', cs: 'Pravidelné faktury', sk: 'Pravidelné faktúry', sv: 'Återkommande fakturor', da: 'Gentagne fakturaer', fi: 'Toistuvat laskut', et: 'Korduvad arved', lv: 'Periodiskie rēķini', lt: 'Periodinės sąskaitos', ja: '定期請求書' },
  reminders: { en: 'Automatic reminders', cs: 'Automatické upomínky', sk: 'Automatické upomienky', sv: 'Automatiska påminnelser', da: 'Automatiske rykkere', fi: 'Automaattiset maksumuistutukset', et: 'Automaatsed meeldetuletused', lv: 'Automātiski atgādinājumi', lt: 'Automatiniai priminimai', ja: '自動督促' },
  einvoice: { en: 'E-invoice', cs: 'E-faktura', sk: 'E-faktúra', sv: 'E-faktura', da: 'E-faktura', fi: 'Verkkolasku', et: 'E-arve', lv: 'E-rēķins', lt: 'E. sąskaita', ja: '電子インボイス' },
  qr: { en: 'QR payment', cs: 'QR platba', sk: 'QR platba', sv: 'Betalnings-QR', da: 'Betalings-QR', fi: 'Maksun QR-koodi', et: 'Makse QR-kood', lv: 'Maksājuma QR kods', lt: 'Mokėjimo QR kodas', ja: '支払い用QRコード' },
  currencies: { en: 'Foreign currencies', cs: 'Cizí měny', sk: 'Cudzie meny', sv: 'Utländsk valuta', da: 'Fremmed valuta', fi: 'Ulkomaan valuutat', et: 'Välisvaluuta', lv: 'Ārvalstu valūtas', lt: 'Užsienio valiutos', ja: '外貨建て請求' },
  accounting: { en: 'Bookkeeping and VAT return', cs: 'Účetnictví a přiznání k DPH', sk: 'Účtovníctvo a daňové priznanie k DPH', sv: 'Bokföring och momsdeklaration', da: 'Bogføring og momsangivelse', fi: 'Kirjanpito ja ALV-ilmoitus', et: 'Raamatupidamine ja käibedeklaratsioon', lv: 'Grāmatvedība un PVN deklarācija', lt: 'Buhalterija ir PVM deklaracija', ja: '会計・消費税申告' },
  import: { en: 'Import from another app', cs: 'Import z jiné aplikace', sk: 'Import z inej aplikácie', sv: 'Import från annat program', da: 'Import fra andet program', fi: 'Tuonti toisesta ohjelmasta', et: 'Import teisest programmist', lv: 'Imports no citas programmas', lt: 'Importas iš kitos programos', ja: '他サービスからの移行' },
  api: all('API'),
  mobile: { en: 'Mobile', cs: 'Mobil', sk: 'Mobil', sv: 'Mobil', da: 'Mobil', fi: 'Mobiili', et: 'Mobiil', lv: 'Mobilā ierīce', lt: 'Mobilusis', ja: 'モバイル' },
  history: { en: 'Change history', cs: 'Historie změn', sk: 'História zmien', sv: 'Ändringshistorik', da: 'Ændringshistorik', fi: 'Muutoshistoria', et: 'Muudatuste ajalugu', lv: 'Izmaiņu vēsture', lt: 'Pakeitimų istorija', ja: '変更履歴' }
} satisfies Record<string, NorthText>;

export const BILLANTA = {
  free: {
    en: '10 docs/mo, then €0.20 each, no customer limit',
    cs: '10 dokladů/měs., další 0,20 €, bez limitu odběratelů',
    sk: '10 dokladov/mes., ďalší 0,20 €, bez limitu odberateľov',
    sv: '10 dokument/mån, sedan 0,20 € styck, ingen kundgräns',
    da: '10 bilag/md., derefter 0,20 € pr. stk., ingen kundegrænse',
    fi: '10 asiakirjaa/kk, sitten 0,20 €/kpl, ei asiakasrajaa',
    et: '10 dokumenti kuus, edasi 0,20 € tükk, klientide arv piiramata',
    lv: '10 dokumenti mēnesī, tālāk 0,20 € par katru, klientu skaits neierobežots',
    lt: '10 dokumentų per mėn., toliau po 0,20 €, klientų skaičius neribojamas',
    ja: '月10件まで、以降1件0.20ユーロ。取引先数は無制限'
  },
  entry: { en: '{price}/mo', cs: '{price}/měs.', sk: '{price}/mes.', sv: '{price}/mån', da: '{price}/md.', fi: '{price}/kk', et: '{price}/kuus', lv: '{price}/mēn.', lt: '{price}/mėn.', ja: '月{price}' },
  bank: {
    en: 'Statement upload (camt.053, MT940, OFX, CSV) on paid plans; no live bank feed',
    cs: 'Nahrání výpisu (camt.053, MT940, OFX, CSV) v placených tarifech; bez přímého napojení na banku',
    sk: 'Nahratie výpisu (camt.053, MT940, OFX, CSV) v platených plánoch; bez priameho napojenia na banku',
    sv: 'Uppladdning av kontoutdrag (camt.053, MT940, OFX, CSV) i betalpaketen; ingen direktkoppling till banken',
    da: 'Upload af kontoudtog (camt.053, MT940, OFX, CSV) i de betalte abonnementer; ingen direkte bankforbindelse',
    fi: 'Tiliotteen lataus (camt.053, MT940, OFX, CSV) maksullisissa paketeissa; ei suoraa pankkiyhteyttä',
    et: 'Konto väljavõtte üleslaadimine (camt.053, MT940, OFX, CSV) tasulistes pakettides; otseühendust pangaga pole',
    lv: 'Konta izraksta augšupielāde (camt.053, MT940, OFX, CSV) maksas plānos; tiešas sasaistes ar banku nav',
    lt: 'Banko išrašo įkėlimas (camt.053, MT940, OFX, CSV) mokamuose planuose; tiesioginio ryšio su banku nėra',
    ja: '有料プランで明細ファイル（camt.053、MT940、OFX、CSV）を取り込み。銀行との自動連携なし'
  },
  ai: { en: 'Yes, even free', cs: 'Ano, i zdarma', sk: 'Áno, aj zadarmo', sv: 'Ja, även gratis', da: 'Ja, også gratis', fi: 'Kyllä, myös ilmaisessa', et: 'Jah, ka tasuta', lv: 'Jā, arī bez maksas', lt: 'Taip, net nemokamai', ja: 'あり（無料プランでも）' },
  voice: {
    en: 'Yes, Telegram and WhatsApp',
    cs: 'Ano, Telegram a WhatsApp',
    sk: 'Áno, Telegram a WhatsApp',
    sv: 'Ja, Telegram och WhatsApp',
    da: 'Ja, Telegram og WhatsApp',
    fi: 'Kyllä, Telegram ja WhatsApp',
    et: 'Jah, Telegram ja WhatsApp',
    lv: 'Jā, Telegram un WhatsApp',
    lt: 'Taip, Telegram ir WhatsApp',
    ja: 'あり（Telegram、WhatsApp）'
  },
  recurring: { en: 'Yes, 2 even free', cs: 'Ano, 2 i zdarma', sk: 'Áno, 2 aj zadarmo', sv: 'Ja, 2 även gratis', da: 'Ja, 2 også gratis', fi: 'Kyllä, 2 myös ilmaisessa', et: 'Jah, 2 ka tasuta', lv: 'Jā, 2 arī bez maksas', lt: 'Taip, 2 net nemokamai', ja: 'あり（無料でも2件）' },
  paidPlans: { en: 'Paid plans', cs: 'Placené tarify', sk: 'Platené plány', sv: 'Betalpaketen', da: 'Betalte abonnementer', fi: 'Maksulliset paketit', et: 'Tasulised paketid', lv: 'Maksas plāni', lt: 'Mokami planai', ja: '有料プラン' },
  einvoiceFile: {
    en: 'Peppol BIS 3.0 (UBL) file to download; no sending over Peppol yet',
    cs: 'Soubor Peppol BIS 3.0 (UBL) ke stažení; odesílání přes Peppol zatím ne',
    sk: 'Súbor Peppol BIS 3.0 (UBL) na stiahnutie; odosielanie cez Peppol zatiaľ nie',
    sv: 'Peppol BIS 3.0-fil (UBL) att ladda ner; skickas inte via Peppol än',
    da: 'Peppol BIS 3.0-fil (UBL) til download; sendes endnu ikke via Peppol',
    fi: 'Peppol BIS 3.0 -tiedosto (UBL) ladattavaksi; lähetys Peppolissa ei vielä onnistu',
    et: 'Peppol BIS 3.0 fail (UBL) allalaadimiseks; Peppoli kaudu saata veel ei saa',
    lv: 'Peppol BIS 3.0 fails (UBL) lejupielādei; sūtīšana caur Peppol vēl nav pieejama',
    lt: 'Peppol BIS 3.0 failas (UBL) atsisiųsti; siųsti per Peppol dar negalima',
    ja: 'Peppol BIS 3.0（UBL）ファイルをダウンロード。Peppolでの送信は未対応'
  },
  qrEpc: {
    en: 'EPC (SEPA) QR, even free',
    cs: 'EPC (SEPA) QR, i zdarma',
    sk: 'EPC (SEPA) QR, aj zadarmo',
    sv: 'EPC-QR (SEPA), även gratis',
    da: 'EPC-QR (SEPA), også gratis',
    fi: 'EPC-QR (SEPA), myös ilmaisessa',
    et: 'EPC (SEPA) QR, ka tasuta',
    lv: 'EPC (SEPA) QR, arī bez maksas',
    lt: 'EPC (SEPA) QR, net nemokamai',
    ja: 'EPC（SEPA）QR、無料プランでも'
  },
  currenciesEcb: {
    en: 'Yes, ECB rate filled in',
    cs: 'Ano, doplní kurz ECB',
    sk: 'Áno, doplní kurz ECB',
    sv: 'Ja, ECB:s kurs fylls i',
    da: 'Ja, ECB-kursen udfyldes',
    fi: 'Kyllä, EKP:n kurssi täytetään',
    et: 'Jah, EKP kurss täidetakse ise',
    lv: 'Jā, ECB kurss tiek aizpildīts',
    lt: 'Taip, ECB kursas įrašomas',
    ja: 'あり（ECBレートを自動入力）'
  },
  /** HKD, SGD, JPY: no home-currency source in rate-sources.ts, the backend uses an ECB cross rate. */
  currenciesEcbCross: {
    en: 'Yes, rate from ECB cross rates',
    cs: 'Ano, kurz z křížových kurzů ECB',
    sk: 'Áno, kurz z krížových kurzov ECB',
    sv: 'Ja, kurs från ECB:s korskurser',
    da: 'Ja, kurs ud fra ECB-krydskurser',
    fi: 'Kyllä, kurssi EKP:n ristikursseista',
    et: 'Jah, kurss EKP ristkurssidest',
    lv: 'Jā, kurss no ECB krusteniskajiem kursiem',
    lt: 'Taip, kursas iš ECB kryžminių kursų',
    ja: 'あり（ECBのクロスレートから換算）'
  },
  accountingNone: {
    en: 'No, invoicing only; CSV export for your accountant',
    cs: 'Ne, jen fakturace; export CSV pro účetní',
    sk: 'Nie, len fakturácia; export CSV pre účtovníka',
    sv: 'Nej, bara fakturering; CSV-export till din redovisningskonsult',
    da: 'Nej, kun fakturering; CSV-eksport til din bogholder',
    fi: 'Ei, vain laskutus; CSV-vienti kirjanpitäjälle',
    et: 'Ei, ainult arveldus; CSV-eksport raamatupidajale',
    lv: 'Nē, tikai rēķini; CSV eksports grāmatvedim',
    lt: 'Ne, tik sąskaitos; CSV eksportas buhalteriui',
    ja: 'なし（請求書のみ）。税理士向けにCSV出力'
  },
  import: {
    en: 'CSV or Excel export from any app, columns mapped in a preview',
    cs: 'Export CSV nebo Excel z jakékoli aplikace, sloupce přiřadíte v náhledu',
    sk: 'Export CSV alebo Excel z akejkoľvek aplikácie, stĺpce priradíte v náhľade',
    sv: 'CSV- eller Excel-export från valfritt program, kolumnerna paras ihop i en förhandsvisning',
    da: 'CSV- eller Excel-eksport fra ethvert program, kolonnerne kobles i en forhåndsvisning',
    fi: 'CSV- tai Excel-vienti mistä tahansa ohjelmasta, sarakkeet yhdistetään esikatselussa',
    et: 'CSV- või Exceli eksport mis tahes programmist, veerud seotakse eelvaates',
    lv: 'CSV vai Excel eksports no jebkuras programmas, kolonnas sasaista priekšskatījumā',
    lt: 'CSV ar Excel eksportas iš bet kurios programos, stulpeliai susiejami peržiūroje',
    ja: '任意のサービスのCSV・Excelを取り込み、プレビューで列を対応付け'
  },
  mobile: {
    en: 'Installable web app',
    cs: 'Web. aplikace k instalaci',
    sk: 'Webová aplikácia na inštaláciu',
    sv: 'Installerbar webbapp',
    da: 'Installerbar webapp',
    fi: 'Asennettava verkkosovellus',
    et: 'Paigaldatav veebirakendus',
    lv: 'Instalējama tīmekļa lietotne',
    lt: 'Įdiegiama žiniatinklio programėlė',
    ja: 'インストールできるWebアプリ'
  },
  yes: { en: 'Yes', cs: 'Ano', sk: 'Áno', sv: 'Ja', da: 'Ja', fi: 'Kyllä', et: 'Jah', lv: 'Jā', lt: 'Taip', ja: 'あり' }
} satisfies Record<string, NorthText>;

/** Reasons that hold in every market of this group; a country file adds its own. */
export const SUITS_US = {
  freeNoCustomerLimit: {
    en: 'You bill many different customers and want a free plan that counts documents, not customers.',
    cs: 'Fakturujete hodně různým odběratelům a chcete bezplatný tarif, který počítá doklady, ne odběratele.',
    sk: 'Fakturujete veľa rôznym odberateľom a chcete bezplatný plán, ktorý počíta doklady, nie odberateľov.',
    sv: 'Du fakturerar många olika kunder och vill ha en gratisplan som räknar dokument, inte kunder.',
    da: 'Du fakturerer mange forskellige kunder og vil have en gratis plan, der tæller bilag, ikke kunder.',
    fi: 'Laskutat monia eri asiakkaita ja haluat ilmaisen paketin, joka laskee asiakirjoja eikä asiakkaita.',
    et: 'Esitad arveid paljudele eri klientidele ja tahad tasuta paketti, mis loeb dokumente, mitte kliente.',
    lv: 'Izraksti rēķinus daudziem dažādiem klientiem un gribi bezmaksas plānu, kas skaita dokumentus, nevis klientus.',
    lt: 'Išrašai sąskaitas daugybei skirtingų klientų ir nori nemokamo plano, kuris skaičiuoja dokumentus, o ne klientus.',
    ja: '取引先が多く、取引先数ではなく書類数で数える無料プランを使いたい場合。'
  },
  aiAndVoice: {
    en: 'You want receipts read by AI and invoices dictated or sent as a Telegram or WhatsApp message, on every plan including the free one.',
    cs: 'Chcete, aby AI četla účtenky a faktury šlo nadiktovat nebo poslat zprávou přes Telegram či WhatsApp, a to v každém tarifu včetně bezplatného.',
    sk: 'Chcete, aby AI čítala bločky a faktúry sa dali nadiktovať alebo poslať správou cez Telegram či WhatsApp, a to v každom pláne vrátane bezplatného.',
    sv: 'Du vill att AI läser kvitton och att fakturor kan dikteras eller skickas som meddelande i Telegram eller WhatsApp, i alla paket, även gratis.',
    da: 'Du vil have AI til at aflæse kvitteringer og kunne diktere fakturaer eller sende dem som besked på Telegram eller WhatsApp, i alle abonnementer, også det gratis.',
    fi: 'Haluat tekoälyn lukevan kuitit ja laskun sanelun tai lähettämisen Telegram- tai WhatsApp-viestinä kaikissa paketeissa, myös ilmaisessa.',
    et: 'Tahad, et tehisintellekt loeks tšekke ja arve saaks dikteerida või saata Telegrami või WhatsAppi sõnumiga, igas paketis, ka tasuta.',
    lv: 'Gribi, lai MI nolasa čekus un rēķinu var nodiktēt vai nosūtīt kā Telegram vai WhatsApp ziņu jebkurā plānā, arī bezmaksas.',
    lt: 'Nori, kad DI nuskaitytų kvitus, o sąskaitą būtų galima padiktuoti arba atsiųsti Telegram ar WhatsApp žinute, bet kuriame plane, net nemokamame.',
    ja: 'レシートをAIで読み取り、請求書を音声やTelegram・WhatsAppのメッセージで作りたい場合（無料プランを含む全プラン）。'
  },
  history: {
    en: 'You want every change to an issued invoice logged with a reason the whole team can see.',
    cs: 'Chcete, aby se každá změna vystavené faktury zapsala i s důvodem, který vidí celý tým.',
    sk: 'Chcete, aby sa každá zmena vystavenej faktúry zapísala aj s dôvodom, ktorý vidí celý tím.',
    sv: 'Du vill att varje ändring i en utfärdad faktura loggas med ett skäl som hela teamet ser.',
    da: 'Du vil have hver ændring af en udstedt faktura logget med en begrundelse, som hele teamet kan se.',
    fi: 'Haluat, että jokainen muutos lähetettyyn laskuun kirjataan syineen koko tiimin nähtäväksi.',
    et: 'Tahad, et iga muudatus väljastatud arvel logitaks koos põhjusega, mida näeb kogu meeskond.',
    lv: 'Gribi, lai katra izrakstīta rēķina izmaiņa tiktu reģistrēta ar iemeslu, ko redz visa komanda.',
    lt: 'Nori, kad kiekvienas išrašytos sąskaitos pakeitimas būtų užfiksuotas su priežastimi, kurią mato visa komanda.',
    ja: '発行済み請求書の変更を、理由とともにチーム全員が確認できる形で記録したい場合。'
  }
} satisfies Record<string, NorthText>;

/** The two steps after "export from the old app", the same for every brand. */
export const SWITCH_TAIL: NorthText[] = [
  {
    en: 'In Billanta, open Settings → Import from another system and upload the file. Map any column it does not recognise in the preview.',
    cs: 'V Billantě otevřete Nastavení → Import z jiného systému a nahrajte soubor. Sloupce, které import nepozná, přiřadíte v náhledu.',
    sk: 'V Billante otvorte Nastavenia → Import z iného systému a nahrajte súbor. Stĺpce, ktoré import nespozná, priradíte v náhľade.',
    sv: 'Öppna Inställningar → Import från annat system i Billanta och ladda upp filen. Kolumner som inte känns igen paras ihop i förhandsvisningen.',
    da: 'Åbn Indstillinger → Import fra andet system i Billanta, og upload filen. Kolonner, den ikke genkender, kobler du i forhåndsvisningen.',
    fi: 'Avaa Billantassa Asetukset → Tuonti toisesta järjestelmästä ja lataa tiedosto. Sarakkeet, joita tuonti ei tunnista, yhdistät esikatselussa.',
    et: 'Ava Billantas Seaded → Import teisest süsteemist ja laadi fail üles. Veerud, mida import ei tunne, seod eelvaates ise.',
    lv: 'Billantā atver Iestatījumi → Imports no citas sistēmas un augšupielādē failu. Kolonnas, ko imports neatpazīst, sasaisti priekšskatījumā.',
    lt: 'Billantoje atidaryk Nustatymai → Importas iš kitos sistemos ir įkelk failą. Stulpelius, kurių importas neatpažįsta, susiesi peržiūroje.',
    ja: 'Billantaで「設定 → 他システムからの取り込み」を開き、ファイルをアップロードします。認識されない列はプレビューで対応付けます。'
  },
  {
    en: 'Nothing is saved until you confirm the preview, and nothing changes in your old account, so you can run both side by side for a while.',
    cs: 'Nic se neuloží, dokud náhled nepotvrdíte, a ve starém účtu se nic nezmění, takže můžete chvíli používat obě aplikace souběžně.',
    sk: 'Nič sa neuloží, kým náhľad nepotvrdíte, a v starom účte sa nič nezmení, takže môžete chvíľu používať obe aplikácie súbežne.',
    sv: 'Inget sparas förrän du godkänt förhandsvisningen och inget ändras i ditt gamla konto, så du kan köra båda parallellt en tid.',
    da: 'Intet gemmes, før du godkender forhåndsvisningen, og intet ændres i din gamle konto, så du kan bruge begge side om side en tid.',
    fi: 'Mitään ei tallenneta ennen kuin hyväksyt esikatselun, eikä vanhalla tililläsi muutu mitään, joten voit käyttää molempia rinnakkain jonkin aikaa.',
    et: 'Midagi ei salvestata enne, kui eelvaate kinnitad, ja vanas kontos ei muutu midagi, nii et võid mõnda aega mõlemat kõrvuti kasutada.',
    lv: 'Nekas netiek saglabāts, kamēr neapstiprini priekšskatījumu, un vecajā kontā nekas nemainās, tāpēc kādu laiku vari lietot abas programmas paralēli.',
    lt: 'Niekas neišsaugoma, kol nepatvirtini peržiūros, o senoje paskyroje niekas nesikeičia, todėl kurį laiką gali naudoti abi programas kartu.',
    ja: 'プレビューを確定するまで何も保存されず、元のアカウントも変更されないので、しばらく両方を並行して使えます。'
  }
];

const INTL_TAG: Record<keyof NorthText, string> = { en: 'en-IE', cs: 'cs-CZ', sk: 'sk-SK', sv: 'sv-SE', da: 'da-DK', fi: 'fi-FI', et: 'et-EE', lv: 'lv-LV', lt: 'lt-LT', ja: 'ja-JP' };

/**
 * BILLANTA.entry with {price} filled in: Start, yearly billing, on the base
 * price list in the table's currency. The shared comparison component prints
 * market texts as they are, so the price has to be in the text itself.
 */
export function entry(currency: 'EUR' | 'SEK' | 'DKK' | 'SGD'): NorthText {
  const amount = currency === 'EUR' ? PLANS.find((p) => p.key === 'start')!.price.EUR.yearly : PROPOSED_PLAN_PRICES.start[currency].yearly;
  const out = {} as NorthText;
  for (const lang of Object.keys(INTL_TAG) as (keyof NorthText)[]) {
    const price = new Intl.NumberFormat(INTL_TAG[lang], { style: 'currency', currency, maximumFractionDigits: Number.isInteger(amount) ? 0 : 2 }).format(amount);
    out[lang] = BILLANTA.entry[lang].replace('{price}', price);
  }
  return out;
}
