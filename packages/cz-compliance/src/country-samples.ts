import { countryPack } from './countries/index.js';
import type { CountryPack, CountryTaxIdKind, EInvoiceMandate, InvoiceRequirement, TaxIdSpec } from './countries/types.js';
import { isValidIban } from './bank-account-validator.js';
import { localized, standardVatRate, vatRateChoices } from './country-profile.js';
import { isActiveCountry } from './tenant-country.js';

/**
 * Sample content for a pack country: the public sample invoice, the guest
 * invoice placeholders and the demo company. The rules (currency, rates, tax
 * IDs, mandatory content) are read from the pack; this file only adds what a
 * pack must not contain: made-up names, addresses, IDs and accounts.
 *
 * Every name here is invented. Pack `example` IDs can belong to real
 * companies (GB's company-number example is a listed retailer), so they are
 * never shown as a sample company's ID: `sampleTaxId` derives a different
 * number that passes the same checksum.
 */

export interface SampleParty {
  name: string;
  street: string;
  city: string;
  postalCode: string;
}

export interface CountrySampleNames {
  /** A limited company that is VAT/GST registered. */
  company: SampleParty;
  /** A sole trader; the person's name doubles as the owner of the company. */
  freelancer: SampleParty;
  /** Business customers, invented. */
  customers: readonly SampleParty[];
  /** A private customer. */
  person: SampleParty;
  /** Letters that start the BBAN where the IBAN format has a bank code in letters (GB, IE, NL, MT, LV). */
  ibanBankLetters?: string;
  /** Bank details for a country without IBAN, in the local form, invented and obviously zeroed. */
  localAccount?: string;
}

const p = (name: string, street: string, city: string, postalCode: string): SampleParty => ({ name, street, city, postalCode });

const NAMES: Readonly<Record<string, CountrySampleNames>> = {
  AT: {
    company: p('Lindengrund Software GmbH', 'Kirchengasse 14', 'Graz', '8010'),
    freelancer: p('Lena Hofbauer', 'Mühlweg 3', 'Linz', '4020'),
    customers: [p('Alpenblick Hotelbetriebe GmbH', 'Seestraße 22', 'Zell am See', '5700'), p('Donaukanal Werbeatelier OG', 'Praterstraße 61', 'Wien', '1020'), p('Steirische Holzwerkstatt KG', 'Industriezeile 8', 'Leoben', '8700')],
    person: p('Markus Pichler', 'Rosengasse 5', 'Salzburg', '5020'),
  },
  CY: {
    company: p('Olive Coast Digital Ltd', '12 Archbishop Street', 'Limassol', '3036'),
    freelancer: p('Eleni Christodoulou', '4 Lemon Tree Lane', 'Nicosia', '1065'),
    customers: [p('Blue Harbour Charters Ltd', '33 Marina Road', 'Larnaca', '6023'), p('Troodos Herb Gardens Ltd', '8 Mountain View', 'Paphos', '8046'), p('Aphrodite Bay Rentals Ltd', '19 Coral Avenue', 'Paphos', '8042')],
    person: p('Andreas Georgiou', '7 Cypress Street', 'Nicosia', '2015'),
  },
  DE: {
    company: p('Birkenfeld Webdesign GmbH', 'Lindenstraße 27', 'Leipzig', '04109'),
    freelancer: p('Jonas Weber', 'Am Mühlbach 9', 'Freiburg im Breisgau', '79098'),
    customers: [p('Elbufer Gartenbau GmbH', 'Hafenweg 4', 'Hamburg', '20457'), p('Rheinblick Tagungshaus GmbH', 'Uferstraße 18', 'Koblenz', '56068'), p('Schwarzwald Holzmanufaktur KG', 'Talstraße 41', 'Titisee-Neustadt', '79822')],
    person: p('Sabine Krüger', 'Ahornweg 12', 'Kassel', '34117'),
  },
  DK: {
    company: p('Fjordlys Design ApS', 'Strandvejen 48', 'Aarhus', '8000'),
    freelancer: p('Mette Lund', 'Bøgevej 6', 'Odense', '5000'),
    customers: [p('Havnebryg Café ApS', 'Havnegade 3', 'Esbjerg', '6700'), p('Nordkyst Cykler ApS', 'Jernbanegade 15', 'Aalborg', '9000'), p('Lyngby Trævarer A/S', 'Skovvej 22', 'Kongens Lyngby', '2800')],
    person: p('Søren Madsen', 'Kastanievej 9', 'Roskilde', '4000'),
  },
  EE: {
    company: p('Rabarber Tarkvara OÜ', 'Kalda tn 7', 'Tartu', '50104'),
    freelancer: p('Kadri Tamm', 'Pärna tn 12', 'Tallinn', '10115'),
    customers: [p('Läänemere Puidutöö OÜ', 'Sadama tn 3', 'Pärnu', '80010'), p('Saaremaa Mesila OÜ', 'Lossi tn 9', 'Kuressaare', '93815'), p('Toompea Kohvik OÜ', 'Vana tn 4', 'Tallinn', '10130')],
    person: p('Märt Kask', 'Kase tn 5', 'Viljandi', '71020'),
  },
  FI: {
    company: p('Kuusikko Digital Oy', 'Rantakatu 16', 'Tampere', '33100'),
    freelancer: p('Aino Virtanen', 'Koivukuja 4', 'Turku', '20100'),
    customers: [p('Järvimaa Mökkivuokraus Oy', 'Rantatie 8', 'Kuopio', '70100'), p('Pohjoistuuli Leipomo Oy', 'Myllykatu 2', 'Oulu', '90100'), p('Saimaan Veneveistämö Oy', 'Satamakatu 11', 'Lappeenranta', '53100')],
    person: p('Mikko Laine', 'Pihlajatie 7', 'Helsinki', '00270'),
  },
  IE: {
    company: p('Hazelbrook Studio Ltd', '14 Quay Street', 'Galway', 'H91 X2C4'),
    freelancer: p('Aoife Brennan', '6 Willow Park', 'Cork', 'T12 K8R3'),
    customers: [p('Atlantic Edge Surf School Ltd', '2 Strand Road', 'Lahinch', 'V95 T6W2'), p('Liffey Bend Bakery Ltd', '31 Mill Lane', 'Dublin 8', 'D08 Y4F7'), p('Kerry Hills Joinery Ltd', '9 Market Square', 'Killarney', 'V93 P5N1')],
    person: p('Ciarán Walsh', '22 Oak Grove', 'Limerick', 'V94 R3H6'),
    ibanBankLetters: 'XBNK',
  },
  LT: {
    company: p('UAB „Liepų kodas“', 'Pilies g. 18', 'Vilnius', 'LT-01123'),
    freelancer: p('Rūta Jankauskienė', 'Ąžuolų g. 5', 'Kaunas', 'LT-44280'),
    customers: [p('UAB „Nemuno vingis“', 'Krantinės g. 7', 'Kaunas', 'LT-44133'), p('UAB „Pajūrio dirbtuvės“', 'Uosto g. 12', 'Klaipėda', 'LT-91247'), p('UAB „Gintaro takas“', 'Jūros g. 3', 'Palanga', 'LT-00135')],
    person: p('Tomas Kazlauskas', 'Beržų g. 9', 'Šiauliai', 'LT-76285'),
  },
  LU: {
    company: p('Moselle Pixel S.à r.l.', '12, rue des Vignes', 'Remich', 'L-5560'),
    freelancer: p('Claire Weber', '5, rue du Moulin', 'Esch-sur-Alzette', 'L-4040'),
    customers: [p('Ardennes Randonnées S.à r.l.', '8, route de Vianden', 'Diekirch', 'L-9214'), p('Pétrusse Conseil S.A.', '21, boulevard Royal', 'Luxembourg', 'L-2449'), p('Kirchberg Catering S.à r.l.', '3, rue Alcide', 'Luxembourg', 'L-1855')],
    person: p('Paul Schmit', '14, rue des Prés', 'Mersch', 'L-7553'),
  },
  LV: {
    company: p('SIA „Kadiķu dizains“', 'Avotu iela 21', 'Rīga', 'LV-1009'),
    freelancer: p('Laura Ozola', 'Liepu iela 4', 'Jelgava', 'LV-3001'),
    customers: [p('SIA „Daugavas krasts“', 'Krasta iela 15', 'Daugavpils', 'LV-5401'), p('SIA „Jūrmalas kafejnīca“', 'Jomas iela 8', 'Jūrmala', 'LV-2015'), p('SIA „Gaujas laivas“', 'Upes iela 2', 'Sigulda', 'LV-2150')],
    person: p('Jānis Bērziņš', 'Ozolu iela 6', 'Liepāja', 'LV-3401'),
    ibanBankLetters: 'XBNK',
  },
  MT: {
    company: p('Limestone Bay Digital Ltd', '14 Triq il-Merkanti', 'Valletta', 'VLT 1170'),
    freelancer: p('Maria Camilleri', '7 Triq il-Ward', 'Sliema', 'SLM 1520'),
    customers: [p('Gozo Ferry Tours Ltd', '3 Triq ix-Xatt', 'Mġarr', 'MGR 1012'), p('Mdina Glassworks Studio Ltd', '9 Triq is-Sur', 'Rabat', 'RBT 1210'), p('Golden Sands Kayak Ltd', '21 Triq il-Bajja', 'Mellieħa', 'MLH 2510')],
    person: p('Joseph Borg', '5 Triq San Pawl', 'Birkirkara', 'BKR 1314'),
    ibanBankLetters: 'XBNK',
  },
  NL: {
    company: p('Grachtzicht Webstudio B.V.', 'Oudegracht 112', 'Utrecht', '3511 AX'),
    freelancer: p('Sanne de Vries', 'Lindelaan 8', 'Eindhoven', '5611 AB'),
    customers: [p('Polderwind Fietsverhuur B.V.', 'Dijkweg 14', 'Alkmaar', '1811 KB'), p('Maasoever Koffiebranderij B.V.', 'Kade 5', 'Maastricht', '6211 HB'), p('Duinrand Bouw B.V.', 'Zeeweg 33', 'Haarlem', '2011 VH')],
    person: p('Pieter Bakker', 'Kerkstraat 21', 'Groningen', '9711 KE'),
    ibanBankLetters: 'XBNK',
  },
  SE: {
    company: p('Granskogen Digital AB', 'Storgatan 24', 'Uppsala', '753 31'),
    freelancer: p('Elin Lindqvist', 'Björkvägen 3', 'Västerås', '722 14'),
    customers: [p('Skärgårdens Kajak AB', 'Hamngatan 6', 'Norrtälje', '761 30'), p('Fjällbacka Bageri AB', 'Torget 2', 'Fjällbacka', '457 40'), p('Norrsken Snickeri AB', 'Industrivägen 11', 'Umeå', '903 27')],
    person: p('Johan Nyberg', 'Lönnvägen 8', 'Örebro', '702 15'),
  },
  GB: {
    company: p('Hollowbrook Studio Ltd', '14 Mill Lane', 'Leeds', 'LS1 4AB'),
    freelancer: p('Olivia Hartley', '7 Elm Grove', 'Bristol', 'BS6 5QA'),
    customers: [p('Riverside Tearooms Ltd', '3 Bridge Street', 'York', 'YO1 6DD'), p('Ashcombe Garden Design Ltd', '22 Orchard Road', 'Bath', 'BA1 2PL'), p('Northgate Bike Repairs Ltd', '9 Station Road', 'Durham', 'DH1 4RB')],
    person: p('James Whitfield', '41 Cedar Close', 'Norwich', 'NR2 3JT'),
    ibanBankLetters: 'XBNK',
  },
  CH: {
    company: p('Bergsicht Informatik GmbH', 'Seestrasse 45', 'Luzern', '6004'),
    freelancer: p('Nina Keller', 'Rebweg 6', 'Winterthur', '8400'),
    customers: [p('Aareblick Gästehaus AG', 'Uferweg 12', 'Thun', '3600'), p('Jura Uhrenatelier Sàrl', 'Rue du Marché 4', 'La Chaux-de-Fonds', '2300'), p('Engadin Bergsport GmbH', 'Via Maistra 19', 'Pontresina', '7504')],
    person: p('Lukas Meier', 'Birkenweg 7', 'Bern', '3013'),
  },
  LI: {
    company: p('Rheintal Softwarehaus AG', 'Landstrasse 33', 'Vaduz', '9490'),
    freelancer: p('Julia Frick', 'Bergstrasse 5', 'Schaan', '9494'),
    customers: [p('Gutenberg Weinkeller Anstalt', 'Dorfstrasse 8', 'Balzers', '9496'), p('Malbun Skischule AG', 'Malbunstrasse 2', 'Triesenberg', '9497'), p('Eschnerberg Schreinerei AG', 'Werkstrasse 14', 'Eschen', '9492')],
    person: p('Thomas Büchel', 'Feldweg 3', 'Triesen', '9495'),
  },
  AU: {
    company: p('Wattle Creek Digital Pty Ltd', '18 Harbour Street', 'Wollongong', 'NSW 2500'),
    freelancer: p('Chloe Mitchell', '5 Banksia Avenue', 'Geelong', 'VIC 3220'),
    customers: [p('Coral Reef Snorkel Tours Pty Ltd', '22 Esplanade', 'Cairns', 'QLD 4870'), p('Red Gum Cabinetmakers Pty Ltd', '9 Workshop Road', 'Ballarat', 'VIC 3350'), p('Southern Swell Surfboards Pty Ltd', '41 Beach Road', 'Margaret River', 'WA 6285')],
    person: p('Liam O’Connor', '13 Jacaranda Street', 'Hobart', 'TAS 7000'),
    localAccount: 'BSB 000-000, account 12345678',
  },
  NZ: {
    company: p('Kowhai Hill Digital Ltd', '27 Quay Street', 'Tauranga', '3110'),
    freelancer: p('Aroha Ngata', '4 Totara Road', 'Nelson', '7010'),
    customers: [p('Fiordland Kayak Hire Ltd', '6 Lakefront Drive', 'Te Anau', '9600'), p('Pohutukawa Café Ltd', '15 Marine Parade', 'Napier', '4110'), p('Southern Alps Joinery Ltd', '32 Mill Road', 'Timaru', '7910')],
    person: p('Sam Wilson', '8 Rimu Street', 'Dunedin', '9016'),
    localAccount: 'Account 00-0000-0000000-00',
  },
  HK: {
    company: p('Harbourline Digital Limited', 'Room 1203, 88 Lockhart Road, Wan Chai', 'Hong Kong', ''),
    freelancer: p('Wong Ka Yan', 'Flat 6B, 12 Fuk Wing Street, Sham Shui Po', 'Kowloon', ''),
    customers: [p('Mid-Levels Tea House Limited', 'Shop 3, 21 Hollywood Road, Central', 'Hong Kong', ''), p('Lantau Trail Outfitters Limited', '15 Tung Chung Waterfront Road', 'Lantau Island', ''), p('Kowloon Bay Print Works Limited', 'Unit 9, 7 Kai Hing Road', 'Kowloon', '')],
    person: p('Chan Tai Man', 'Flat 12A, 5 Tai Po Road', 'New Territories', ''),
    localAccount: 'Bank code 000, account 000-123456-001',
  },
  JP: {
    company: p('株式会社みどりの木デザイン', '神南2-14-7', '東京都渋谷区', '150-0041'),
    freelancer: p('佐倉 葵', '本町3-8-2', '大阪府大阪市中央区', '541-0053'),
    customers: [p('有限会社しおかぜ珈琲', '海岸通1-5-3', '神奈川県横浜市中区', '231-0002'), p('株式会社やまびこ木工所', '旭町4-2-10', '長野県松本市', '390-0871'), p('合同会社ほしぞら旅舎', '大手町2-6-1', '北海道函館市', '040-0064')],
    person: p('田中 健太', '桜丘5-3-12', '東京都世田谷区', '156-0054'),
    localAccount: 'Bank 0000, branch 000, ordinary account 0001234',
  },
  TH: {
    company: p('บริษัท ใบไม้เขียว ดิจิทัล จำกัด', '88/12 ถนนนิมมานเหมินท์', 'เชียงใหม่', '50200'),
    freelancer: p('สุนิสา แก้วมณี', '45 ซอยสุขุมวิท 31', 'กรุงเทพมหานคร', '10110'),
    customers: [p('บริษัท ทะเลคราม ทัวร์ จำกัด', '19 ถนนทวีวงศ์ ป่าตอง', 'ภูเก็ต', '83150'), p('ห้างหุ้นส่วนจำกัด บ้านไม้สัก เฟอร์นิเจอร์', '7 ถนนมิตรภาพ', 'ขอนแก่น', '40000'), p('บริษัท สวนชาลมหนาว จำกัด', '210 ถนนพหลโยธิน', 'เชียงราย', '57000')],
    person: p('ธนากร ศรีสุข', '23 ถนนราชดำเนิน', 'นครศรีธรรมราช', '80000'),
    localAccount: 'Bank 000, account 000-0-00123-4',
  },
  KR: {
    company: p('주식회사 푸른솔디자인', '테헤란로 152길 7', '서울특별시 강남구', '06236'),
    freelancer: p('김하늘', '해운대로 570번길 12', '부산광역시 해운대구', '48094'),
    customers: [p('주식회사 바다빛여행', '중앙로 41', '제주특별자치도 제주시', '63166'), p('한결목공방 주식회사', '동성로3길 18', '대구광역시 중구', '41940'), p('유한회사 들꽃베이커리', '충장로 55', '광주광역시 동구', '61475')],
    person: p('이준호', '월드컵로25길 9', '서울특별시 마포구', '04003'),
    localAccount: 'Bank 000, account 000-000000-00-000',
  },
  SG: {
    company: p('Lionsgate Pixel Pte. Ltd.', '#08-12, 21 Tanjong Pagar Road', 'Singapore', '088444'),
    freelancer: p('Tan Hui Min', '#05-31, Blk 214 Bishan Street 23', 'Singapore', '570214'),
    customers: [p('Kampong Glam Coffee Works Pte. Ltd.', '15 Arab Street', 'Singapore', '199720'), p('Sentosa Cove Sailing Pte. Ltd.', '#01-07, 31 Ocean Way', 'Singapore', '098375'), p('Jurong Print Studio Pte. Ltd.', '#03-15, 9 Kian Teck Road', 'Singapore', '628773')],
    person: p('Lim Wei Jie', '#11-204, Blk 588 Ang Mo Kio Avenue 3', 'Singapore', '560588'),
    localAccount: 'Bank code 0000, branch 000, account 000-000000-0',
  },
  US: {
    company: p('Maple Ridge Studio LLC', '1420 Pine Street', 'Portland, OR', '97205'),
    freelancer: p('Emily Carter', '86 Willow Avenue', 'Austin, TX', '78704'),
    customers: [p('Bluebonnet Coffee Roasters LLC', '310 Congress Avenue', 'Austin, TX', '78701'), p('Cedar Lake Outfitters Inc.', '55 Lakeshore Drive', 'Duluth, MN', '55802'), p('Harbor Light Bakery LLC', '12 Wharf Street', 'Portland, ME', '04101')],
    person: p('Michael Turner', '742 Oak Street', 'Denver, CO', '80203'),
    localAccount: 'Routing 000000000, account 0001234567',
  },
  CA: {
    company: p('Northern Pine Digital Inc.', '250 Front Street', 'Kingston, ON', 'K7L 1A1'),
    freelancer: p('Sophie Tremblay', '18 Rue des Érables', 'Sherbrooke, QC', 'J1H 2B3'),
    customers: [p('Rocky Shore Kayaks Ltd.', '9 Harbour Road', 'Halifax, NS', 'B3H 1A1'), p('Prairie Sky Bakery Inc.', '410 Main Street', 'Saskatoon, SK', 'S7K 0J5'), p('Okanagan Valley Woodworks Ltd.', '77 Lakeshore Road', 'Kelowna, BC', 'V1Y 7R3')],
    person: p('Ethan MacDonald', '33 Birch Crescent', 'Winnipeg, MB', 'R3C 0A5'),
    localAccount: 'Transit 00000, institution 000, account 1234567',
  },
};

/** Used for a registered country without names of its own: plain English, nothing that points at one country. */
const GENERIC: CountrySampleNames = {
  company: p('Brightfield Studio Ltd', '12 Market Street', 'Sample City', '1000'),
  freelancer: p('Alex Morgan', '4 Garden Lane', 'Sample City', '1001'),
  customers: [p('Harbourview Café Ltd', '8 Quay Road', 'Sample City', '1002'), p('Greenleaf Joinery Ltd', '21 Mill Road', 'Sample City', '1003'), p('Summit Outdoor Gear Ltd', '3 Hill Street', 'Sample City', '1004')],
  person: p('Sam Taylor', '15 Elm Street', 'Sample City', '1005'),
};

/** Whether the country has its own invented names (the demo then uses them), else the generic set. */
export const hasSampleNames = (code: string): boolean => code.toUpperCase() in NAMES;

export function sampleNames(code: string): CountrySampleNames {
  return NAMES[code.toUpperCase()] ?? GENERIC;
}

/**
 * Rough size of one euro in the currency, so sample prices read like real
 * prices (CHF 1,200, SEK 13,000, HKD 9,600). Not an exchange rate: the
 * amounts are rounded to round numbers.
 */
const PRICE_SCALE: Readonly<Record<string, number>> = {
  EUR: 1, GBP: 1, CHF: 1, USD: 1, AUD: 1.5, NZD: 1.7, CAD: 1.5, SGD: 1.5, HKD: 8, AED: 4, BHD: 0.4, QAR: 4, OMR: 0.4, SAR: 4,
  SEK: 11, DKK: 7.5, NOK: 11, ISK: 150, PLN: 4, HUF: 400, RON: 5, BGN: 2, JPY: 160, THB: 40, KRW: 1500,
};

/** `euros` in `currency`, rounded to two significant digits so it looks like a price someone set. */
export function samplePrice(euros: number, currency: string): number {
  const raw = euros * (PRICE_SCALE[currency.toUpperCase()] ?? 1);
  const magnitude = 10 ** Math.max(0, Math.floor(Math.log10(raw)) - 1);
  return Math.round(raw / magnitude) * magnitude;
}

/**
 * A made-up ID of the same kind as the pack's example: its digits are
 * shifted until the pack's own `validate` accepts the result, so the number
 * has the right shape and checksum but is not the published example. The
 * result depends only on the spec and `salt`, so the sample and the demo
 * show the same number on every run. Falls back to the example only if no
 * variant validates (a format with no digits).
 */
export function sampleTaxId(spec: TaxIdSpec, salt = 0): string {
  const example = spec.example;
  const original = spec.normalize(example);
  const positions = [...example].map((ch, i) => (/\d/.test(ch) ? i : -1)).filter((i) => i >= 0);
  if (!positions.length) return example;
  // A small seeded generator (mulberry32): deterministic, and it reaches every digit combination.
  let state = (0x9e3779b9 ^ (salt * 0x85ebca6b)) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let attempt = 1; attempt < 5000; attempt++) {
    const chars = [...example];
    for (const pos of positions) chars[pos] = String(Math.floor(next() * 10));
    const candidate = chars.join('');
    const normalized = spec.normalize(candidate);
    if (normalized !== original && spec.validate(normalized)) return candidate;
  }
  return example;
}

/** IBAN lengths (ISO 13616 registry) for the IBAN countries with sample names. */
const IBAN_LENGTH: Readonly<Record<string, number>> = {
  AT: 20, CY: 28, DE: 22, DK: 18, EE: 20, FI: 18, IE: 22, LT: 20, LU: 20, LV: 21, MT: 31, NL: 18, SE: 24, GB: 22, CH: 21, LI: 21,
};

function mod97(digits: string): number {
  let rest = 0;
  for (const ch of digits) rest = (rest * 10 + Number(ch)) % 97;
  return rest;
}

/**
 * A made-up IBAN with correct check digits. The bank code part is zeros (or
 * the letters XBNK where the format wants letters), which no real bank uses,
 * so nobody can pay into it by mistake. Null for a country without IBAN.
 */
export function sampleIban(code: string, salt = 0): string | null {
  const cc = code.toUpperCase();
  const length = IBAN_LENGTH[cc];
  if (!length) return null;
  const letters = NAMES[cc]?.ibanBankLetters ?? '';
  const digitsNeeded = length - 4 - letters.length;
  const account = String(1234567 + salt * 1111).padStart(digitsNeeded, '0').slice(-digitsNeeded);
  const bban = letters + account;
  const numeric = (bban + cc + '00').replace(/[A-Z]/g, (ch) => String(ch.charCodeAt(0) - 55));
  const check = String(98 - mod97(numeric)).padStart(2, '0');
  const iban = cc + check + bban;
  return isValidIban(iban) ? iban : null;
}

/** Spaces every four characters, the way an IBAN is printed. */
export const formatIban = (iban: string): string => iban.replace(/(.{4})(?=.)/g, '$1 ');

export interface SampleTaxId {
  kind: CountryTaxIdKind;
  label: string;
  /** A made-up value that passes the pack's validation. */
  value: string;
  requiredOnInvoice: boolean;
}

export interface SampleLine {
  /** Message key of the description, the caller translates it. */
  key: 'design' | 'development' | 'hosting';
  quantity: number;
  unitPrice: number;
  taxRate: number | null;
}

export interface CountryInvoiceSample {
  country: string;
  countryName: string;
  currency: string;
  minorUnits: number;
  /** BCP 47 locale for dates and amounts, e.g. `en-GB`, `de-AT`. */
  formatLocale: string;
  taxKind: 'vat' | 'gst' | 'sales_tax' | 'none';
  taxName: string | null;
  /** The rates a registered supplier can use on `date`, highest first, 0 included. Empty for no nationwide rate. */
  rates: number[];
  standardRate: number | null;
  taxIds: SampleTaxId[];
  /** The document title the law prescribes ('Tax invoice'), else null. */
  title: string | null;
  requirements: readonly InvoiceRequirement[];
  simplifiedThreshold: { amount: number; currency: string } | null;
  gaplessNumbering: boolean;
  retentionYears: number;
  homeCurrencyTaxRequired: boolean;
  smallBusiness: { threshold: number; currency: string; note: string } | null;
  registrationThreshold: { amount: number; currency: string } | null;
  einvoicing: readonly Pick<EInvoiceMandate, 'scope' | 'model' | 'from' | 'platform'>[];
  /** IBAN is the domestic account format. */
  iban: boolean;
  supplier: SampleParty;
  customer: SampleParty;
  supplierIban: string | null;
  supplierAccount: string | null;
  lines: SampleLine[];
}

/** `${language}-${country}` from the pack's first locale, so dates and numbers follow the country even on an English page. */
export function packFormatLocale(pack: CountryPack): string {
  const first = pack.locales[0] ?? 'en';
  return first.includes('-') ? first : `${first}-${pack.code}`;
}

/** For an English page, the English-speaking packs in the order the site prioritises them. */
const ENGLISH_ORDER = ['GB', 'US', 'AU', 'IE', 'NZ', 'CA'];

/**
 * The country a country picker starts on for a visitor on `siteLocale`, out
 * of the codes it offers (CZ / SK included when offered). Czech and Slovak
 * map to their own country, other languages to their main country when it
 * is offered, else the first offered pack whose first locale is in that
 * language (English in ENGLISH_ORDER, so a
 * British sample comes before an Irish one). Falls back to CZ, the home
 * market, or the first offered code.
 */
export function defaultCountryFor(siteLocale: string, offered: readonly string[]): string {
  const codes = offered.map((c) => c.toUpperCase());
  const lang = siteLocale.toLowerCase().split('-')[0] ?? '';
  // The country a language is first of all (German → Germany before Austria or Switzerland).
  const own: Record<string, string> = { cs: 'CZ', sk: 'SK', de: 'DE', nl: 'NL', pl: 'PL', hu: 'HU', ro: 'RO', fr: 'FR', es: 'ES', it: 'IT', pt: 'PT' };
  if (own[lang] && codes.includes(own[lang]!)) return own[lang]!;
  const speaks = (code: string) => (countryPack(code)?.locales[0] ?? '').toLowerCase().split('-')[0] === lang;
  const ordered = lang === 'en' ? [...ENGLISH_ORDER.filter((c) => codes.includes(c)), ...codes] : codes;
  return ordered.find((c) => !isActiveCountry(c) && speaks(c)) ?? (codes.includes('CZ') ? 'CZ' : (codes[0] ?? 'CZ'));
}

/**
 * Everything the public sample invoice shows for a pack country, on `date`
 * (ISO day) and with labels in `lang` where the pack has them. Null for CZ
 * and SK, which keep their own templates, and for unknown codes.
 */
export function countryInvoiceSample(code: string, date: string, lang = 'en'): CountryInvoiceSample | null {
  const upper = code.trim().toUpperCase();
  if (isActiveCountry(upper)) return null;
  const pack = countryPack(upper);
  if (!pack) return null;
  const names = sampleNames(upper);
  const standardRate = pack.indirectTax.kind === 'none' ? null : standardVatRate(upper, date);
  const rates = standardRate == null ? [] : vatRateChoices(upper, date);
  const lineRate = standardRate;
  const sb = pack.indirectTax.smallBusiness;
  return {
    country: upper,
    countryName: pack.name,
    currency: pack.currency,
    minorUnits: pack.currencyMinorUnits,
    formatLocale: packFormatLocale(pack),
    taxKind: pack.indirectTax.kind,
    taxName: pack.indirectTax.kind === 'none' ? null : localized(pack.indirectTax.name, lang),
    rates,
    standardRate,
    taxIds: pack.taxIds.map((spec, i) => ({ kind: spec.kind, label: localized(spec.label, lang), value: sampleTaxId(spec, i), requiredOnInvoice: spec.requiredOnInvoice })),
    title: pack.invoice.title ? localized(pack.invoice.title.standard, lang) : null,
    requirements: pack.invoice.requirements,
    simplifiedThreshold: pack.invoice.simplifiedThreshold ?? null,
    gaplessNumbering: pack.invoice.numbering.gapless,
    retentionYears: pack.invoice.retentionYears,
    homeCurrencyTaxRequired: pack.invoice.homeCurrencyTaxRequired,
    smallBusiness: sb ? { threshold: sb.threshold, currency: sb.currency, note: localized(sb.invoiceNote, lang) } : null,
    registrationThreshold: pack.indirectTax.registrationThreshold ?? null,
    einvoicing: pack.einvoicing.map(({ scope, model, from, platform }) => ({ scope, model, from, platform })),
    iban: pack.payments.iban,
    supplier: names.company,
    customer: names.customers[0]!,
    supplierIban: sampleIban(upper),
    supplierAccount: names.localAccount ?? null,
    lines: [
      { key: 'design', quantity: 1, unitPrice: samplePrice(1200, pack.currency), taxRate: lineRate },
      { key: 'development', quantity: 12, unitPrice: samplePrice(60, pack.currency), taxRate: lineRate },
      { key: 'hosting', quantity: 12, unitPrice: samplePrice(15, pack.currency), taxRate: lineRate },
    ],
  };
}
