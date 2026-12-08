import type { LedgerAccountKind } from "../../drizzle/schema";

/**
 * The účtový rozvrh a small Czech company starts with: synthetic accounts of
 * the směrná účtová osnova (vyhláška č. 500/2002 Sb., classes 0–7) that such
 * a company actually uses, plus the analytics the posting rules need. Seeded
 * per company when accounting is turned on; the company adds its own
 * analytics afterwards. Names are Czech on purpose: they are the legal names
 * of the accounts, as an accountant or auditor expects to read them.
 */
export interface ChartAccount {
  code: string;
  name: string;
  kind: LedgerAccountKind;
}

export const CZ_CHART: readonly ChartAccount[] = [
  // Třída 0 – dlouhodobý majetek
  { code: "013", name: "Software", kind: "A" },
  { code: "019", name: "Ostatní dlouhodobý nehmotný majetek", kind: "A" },
  { code: "021", name: "Stavby", kind: "A" },
  { code: "022", name: "Hmotné movité věci a jejich soubory", kind: "A" },
  { code: "031", name: "Pozemky", kind: "A" },
  { code: "041", name: "Nedokončený dlouhodobý nehmotný majetek", kind: "A" },
  { code: "042", name: "Nedokončený dlouhodobý hmotný majetek", kind: "A" },
  { code: "073", name: "Oprávky k softwaru", kind: "A" },
  { code: "081", name: "Oprávky ke stavbám", kind: "A" },
  { code: "082", name: "Oprávky k hmotným movitým věcem a jejich souborům", kind: "A" },
  // Třída 1 – zásoby
  { code: "112", name: "Materiál na skladě", kind: "A" },
  { code: "131", name: "Pořízení zboží", kind: "A" },
  { code: "132", name: "Zboží na skladě a v prodejnách", kind: "A" },
  // Třída 2 – krátkodobý finanční majetek a krátkodobé finanční zdroje
  { code: "211", name: "Peněžní prostředky v pokladně", kind: "A" },
  { code: "211.001", name: "Pokladna CZK", kind: "A" },
  { code: "213", name: "Ceniny", kind: "A" },
  { code: "221", name: "Peněžní prostředky na účtech", kind: "A" },
  { code: "221.001", name: "Bankovní účet CZK", kind: "A" },
  { code: "221.002", name: "Bankovní účet EUR", kind: "A" },
  { code: "221.003", name: "Bankovní účet USD", kind: "A" },
  { code: "221.009", name: "Bankovní účty v ostatních měnách", kind: "A" },
  { code: "231", name: "Krátkodobé úvěry", kind: "P" },
  { code: "261", name: "Peníze na cestě", kind: "A" },
  // Třída 3 – zúčtovací vztahy
  { code: "311", name: "Pohledávky z obchodních vztahů", kind: "A" },
  { code: "311.001", name: "Odběratelé", kind: "A" },
  { code: "314", name: "Poskytnuté provozní zálohy", kind: "A" },
  { code: "321", name: "Dluhy z obchodních vztahů", kind: "P" },
  { code: "321.001", name: "Dodavatelé", kind: "P" },
  { code: "324", name: "Přijaté provozní zálohy", kind: "P" },
  { code: "331", name: "Zaměstnanci", kind: "P" },
  { code: "333", name: "Ostatní závazky vůči zaměstnancům", kind: "P" },
  { code: "336", name: "Zúčtování s institucemi sociálního zabezpečení a zdravotního pojištění", kind: "P" },
  { code: "341", name: "Daň z příjmů", kind: "P" },
  { code: "342", name: "Ostatní přímé daně", kind: "P" },
  { code: "343", name: "Daň z přidané hodnoty", kind: "P" },
  { code: "343.100", name: "DPH na vstupu – ostatní sazby", kind: "P" },
  { code: "343.112", name: "DPH na vstupu 12 %", kind: "P" },
  { code: "343.121", name: "DPH na vstupu 21 %", kind: "P" },
  { code: "343.200", name: "DPH na výstupu – ostatní sazby", kind: "P" },
  { code: "343.212", name: "DPH na výstupu 12 %", kind: "P" },
  { code: "343.221", name: "DPH na výstupu 21 %", kind: "P" },
  { code: "343.900", name: "Vypořádání DPH s finančním úřadem", kind: "P" },
  { code: "345", name: "Ostatní daně a poplatky", kind: "P" },
  { code: "355", name: "Ostatní pohledávky za společníky", kind: "A" },
  { code: "364", name: "Závazky ke společníkům při rozdělování zisku", kind: "P" },
  { code: "365", name: "Ostatní závazky ke společníkům", kind: "P" },
  { code: "378", name: "Jiné pohledávky", kind: "A" },
  { code: "379", name: "Jiné závazky", kind: "P" },
  { code: "381", name: "Náklady příštích období", kind: "A" },
  { code: "383", name: "Výdaje příštích období", kind: "P" },
  { code: "384", name: "Výnosy příštích období", kind: "P" },
  { code: "385", name: "Příjmy příštích období", kind: "A" },
  { code: "388", name: "Dohadné účty aktivní", kind: "A" },
  { code: "389", name: "Dohadné účty pasivní", kind: "P" },
  { code: "395", name: "Vnitřní zúčtování", kind: "A" },
  // Třída 4 – kapitálové účty a dlouhodobé závazky
  { code: "411", name: "Základní kapitál", kind: "P" },
  { code: "413", name: "Ostatní kapitálové fondy", kind: "P" },
  { code: "421", name: "Ostatní rezervní fondy", kind: "P" },
  { code: "428", name: "Nerozdělený zisk minulých let", kind: "P" },
  { code: "429", name: "Neuhrazená ztráta minulých let", kind: "P" },
  { code: "431", name: "Výsledek hospodaření ve schvalovacím řízení", kind: "P" },
  { code: "461", name: "Dluhy k úvěrovým institucím", kind: "P" },
  // Třída 5 – náklady
  { code: "501", name: "Spotřeba materiálu", kind: "N" },
  { code: "501.001", name: "Spotřeba materiálu", kind: "N" },
  { code: "501.002", name: "Kancelářské potřeby", kind: "N" },
  { code: "501.003", name: "Pohonné hmoty", kind: "N" },
  { code: "502", name: "Spotřeba energie", kind: "N" },
  { code: "504", name: "Prodané zboží", kind: "N" },
  { code: "511", name: "Opravy a udržování", kind: "N" },
  { code: "512", name: "Cestovné", kind: "N" },
  { code: "513", name: "Náklady na reprezentaci", kind: "N" },
  { code: "518", name: "Ostatní služby", kind: "N" },
  { code: "518.001", name: "Ostatní služby", kind: "N" },
  { code: "518.002", name: "Software a licence", kind: "N" },
  { code: "518.003", name: "Nájemné", kind: "N" },
  { code: "518.004", name: "Telefon a internet", kind: "N" },
  { code: "518.005", name: "Reklama a marketing", kind: "N" },
  { code: "521", name: "Mzdové náklady", kind: "N" },
  { code: "524", name: "Zákonné sociální a zdravotní pojištění", kind: "N" },
  { code: "527", name: "Zákonné sociální náklady", kind: "N" },
  { code: "531", name: "Daň silniční", kind: "N" },
  { code: "538", name: "Ostatní daně a poplatky", kind: "N" },
  { code: "543", name: "Dary", kind: "N" },
  { code: "545", name: "Ostatní pokuty a penále", kind: "N" },
  { code: "548", name: "Ostatní provozní náklady", kind: "N" },
  { code: "551", name: "Odpisy dlouhodobého nehmotného a hmotného majetku", kind: "N" },
  { code: "562", name: "Úroky", kind: "N" },
  { code: "563", name: "Kursové ztráty", kind: "N" },
  { code: "568", name: "Ostatní finanční náklady", kind: "N" },
  { code: "591", name: "Daň z příjmů – splatná", kind: "N" },
  { code: "592", name: "Daň z příjmů – odložená", kind: "N" },
  // Třída 6 – výnosy
  { code: "601", name: "Tržby za vlastní výrobky", kind: "V" },
  { code: "602", name: "Tržby z prodeje služeb", kind: "V" },
  { code: "602.001", name: "Tržby z prodeje služeb", kind: "V" },
  { code: "604", name: "Tržby za zboží", kind: "V" },
  { code: "641", name: "Tržby z prodeje dlouhodobého nehmotného a hmotného majetku", kind: "V" },
  { code: "644", name: "Smluvní pokuty a úroky z prodlení", kind: "V" },
  { code: "648", name: "Ostatní provozní výnosy", kind: "V" },
  { code: "662", name: "Úroky", kind: "V" },
  { code: "663", name: "Kursové zisky", kind: "V" },
  { code: "668", name: "Ostatní finanční výnosy", kind: "V" },
  // Třída 7 – závěrkové a podrozvahové účty
  { code: "701", name: "Počáteční účet rozvažný", kind: "Z" },
  { code: "702", name: "Konečný účet rozvažný", kind: "Z" },
  { code: "710", name: "Účet zisků a ztrát", kind: "Z" },
];

export const syntheticOf = (code: string) => code.slice(0, 3);

/** Accounts the posting rules use. Every one is a leaf of CZ_CHART (spec). */
export const POSTING_ACCOUNTS = {
  cash: "211.001",
  receivables: "311.001",
  payables: "321.001",
  advancesReceived: "324",
  revenueServices: "602.001",
  fxLoss: "563",
  fxGain: "663",
  vatInputOther: "343.100",
  vatOutputOther: "343.200",
} as const;

const BANK_BY_CURRENCY: Record<string, string> = { CZK: "221.001", EUR: "221.002", USD: "221.003" };
export const bankAccountFor = (currency: string) => BANK_BY_CURRENCY[currency] ?? "221.009";

/** DPH analytic by rate: 21 % and 12 % have their own, anything else (old 15 / 10 %, foreign) the "ostatní" one. */
export function vatAccountFor(direction: "input" | "output", ratePercent: number): string {
  const prefix = direction === "input" ? "343.1" : "343.2";
  if (ratePercent === 21) return `${prefix}21`;
  if (ratePercent === 12) return `${prefix}12`;
  return direction === "input" ? POSTING_ACCOUNTS.vatInputOther : POSTING_ACCOUNTS.vatOutputOther;
}

/** Cost account of an expense by its category (the same set the AI receipt reader picks from). */
const COST_BY_CATEGORY: Record<string, string> = {
  material: "501.001",
  office: "501.002",
  fuel: "501.003",
  services: "518.001",
  software: "518.002",
  rent: "518.003",
  telecom: "518.004",
  marketing: "518.005",
  travel: "512",
};
export const costAccountFor = (category: string | null | undefined) => (category && COST_BY_CATEGORY[category]) || "518.001";

/** Codes in a chart that have analytics under them: posting goes to the analytics, never to their synthetic. */
export function parentCodes(codes: Iterable<string>): Set<string> {
  const parents = new Set<string>();
  for (const code of codes) if (code.includes(".")) parents.add(syntheticOf(code));
  return parents;
}

/** An account a company may add: an analytic under a synthetic account of its chart. */
export const ANALYTIC_CODE = /^[0-9]{3}\.[0-9A-Za-z]{1,12}$/;
