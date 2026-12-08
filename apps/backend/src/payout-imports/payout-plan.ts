import type { VatStatus } from "@faktur/cz-compliance";
import type { PayoutRow } from "./payout-csv";
import { PLATFORMS, type PayoutPlatform, type PlatformParty } from "./platforms";

/**
 * Turns the payments of an export into the drafts an import creates: per
 * calendar month and currency, an income document and, where the creator
 * pays the platform a commission, an expense. Which ones and with what VAT
 * treatment follows the platform's model (platforms.ts, docs/payout-imports.md).
 *
 * Nothing here is final: every document carries a review note for the
 * person who checks it, and a self-billed income is never issued under the
 * company's own number (payout-imports.service.ts).
 */

export interface PlanContext {
  vatStatus: VatStatus;
  /** Tax country of the company. The VAT notes follow Czech law; a Slovak company gets a note to check them. */
  country: string;
  homeCurrency: string;
  locale: string;
  /** Home-currency rate per unit of `currency` on `day` (YYYY-MM-DD); null = not found or the home currency. */
  rate: (currency: string, day: string) => number | null;
}

export interface Totals {
  gross: string;
  tax: string;
  fee: string;
  net: string;
}

interface PlannedBase {
  /** "2026-10" */
  period: string;
  currency: string;
  amount: string;
  /** Last day of the period: the taxable supply date of the income, the date of the expense. */
  date: string;
  description: string;
  note: string;
  rate: number | null;
  homeAmount: string | null;
}

export interface PlannedIncome extends PlannedBase {
  type: "income";
  selfBilled: boolean;
  customer: PlatformParty & { isPerson: boolean };
  /** Printed below the items, e.g. the place-of-supply clause. */
  noteBelow: string | null;
  /** Line VAT rate: null outside the VAT system, 0 for a supply taxed abroad, else the amount includes it. */
  vatRate: number | null;
}

export interface PlannedExpense extends PlannedBase {
  type: "expense";
  supplier: PlatformParty;
  vatRate: number;
  reverseCharge: boolean;
}

export interface PlannedGroup {
  period: string;
  currency: string;
  rows: number;
  totals: Totals;
  /** Payment ids of the group, recorded against the documents. */
  rowIds: string[];
  income: PlannedIncome | null;
  expense: PlannedExpense | null;
}

const cents = (amount: string) => Math.round(Number(amount) * 100);
const money = (c: number) => (c / 100).toFixed(2);

export function periodOf(date: Date): string {
  return date.toISOString().slice(0, 7);
}

export function periodEnd(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
}

/** The (currency, day) pairs `buildPayoutPlan` will ask `rate` for. */
export function ratesNeeded(rows: PayoutRow[]): { currency: string; day: string }[] {
  const keys = new Set(rows.map((r) => `${r.currency}|${periodEnd(periodOf(r.date))}`));
  return [...keys].map((k) => {
    const [currency, day] = k.split("|");
    return { currency: currency!, day: day! };
  });
}

type Lang = "cs" | "sk" | "en";
/** The language of the draft texts: Czech, Slovak, otherwise English. */
export const langOf = (locale: string): Lang => (locale === "cs" || locale === "sk" ? locale : "en");

const TEXT = {
  cs: {
    morLine: (party: string, p: string) => `Digitální obsah dodaný společnosti ${party} (obchodní cena), ${p}`,
    morNote: (label: string) =>
      `Samofakturace: ${label === "BuiltByBit" ? "u prodejů přes BuiltByBit je obchodníkem Tebex, který" : "Tebex"} vystavuje doklad za toto plnění ve vaší Tebex Wallet. Nevystavujte ho pod vlastním číslem. Zkontrolujte, že doklad uvádí vás jako dodavatele a že částka sedí, a zapište ho s číslem dokladu od Tebexu. Poplatky platformy jsou marže Tebexu, ne váš výdaj.`,
    paddleNote:
      "Samofakturace: Paddle ke každé výplatě vystavuje reverse invoice, tedy doklad za vaše plnění. Nevystavujte ho pod vlastním číslem. Zkontrolujte, že uvádí vás jako dodavatele a že částka sedí, a zapište ho s číslem dokladu od Paddle. Kupujícím v USA přeprodává Paddle.com Inc.; pokud doklad vystavila jiná společnost Paddle, opravte odběratele. Poplatky Paddle jsou jeho marže, ne váš výdaj.",
    gumroadNote:
      "Gumroad je od 1. 1. 2025 obchodník (merchant of record): obsah od vás kupuje a prodává dál. Příjmem je čistá částka, kterou vám vyplácí, a fakturu na ni vystavujete vy společnosti Gumroad, Inc. Poplatky Gumroadu jsou jeho marže, ne váš výdaj. Prodeje z doby před rokem 2025 probíhaly jinak (prodávali jste vy); ty zkontrolujte s účetní zvlášť.",
    morSelfBilledNote: (label: string, party: string) =>
      `Samofakturace: ${label} je obchodník (merchant of record) a doklad za vaše plnění k výplatě vystavuje sám (${party}). Nevystavujte ho pod vlastním číslem. Zkontrolujte, že uvádí vás jako dodavatele a že částka sedí, a zapište ho s číslem dokladu od ${label}. Poplatky ${label} jsou jeho marže, ne váš výdaj.`,
    morInvoiceNote: (label: string, party: string) =>
      `${label} je obchodník (merchant of record): obsah od vás kupuje a prodává dál. Příjmem je čistá částka, kterou vám vyplácí, a fakturu na ni vystavujete vy společnosti ${party}. Poplatky ${label} jsou jeho marže, ne váš výdaj.`,
    outside: "Místo plnění mimo tuzemsko (§ 9 odst. 1 zákona o DPH).",
    outsideEu: "Místo plnění mimo tuzemsko (§ 9 odst. 1 zákona o DPH). Daň odvede zákazník.",
    euNote: "Odběratel sídlí v jiném státě EU: plnění uveďte v souhrnném hlášení (§ 102 zákona o DPH).",
    fans: (label: string, platform: PayoutPlatform) => `${label} – ${platform === "forendors" ? "podporovatelé" : platform === "voxel" ? "kupující" : "předplatitelé"} (souhrn)`,
    directLine: (label: string, p: string) => `Platby fanoušků přes ${label}, ${p}`,
    heroheroNote: "Souhrn plateb předplatitelů za měsíc. Herohero je dokládá dokladem o příjmu; Herohero samotnému fakturu nevystavujte.",
    forendorsNote: "Souhrn plateb podporovatelů za měsíc. Podporovatelům, kteří už dostali fakturu vaším jménem ze systému Forendors, druhou nevystavujte.",
    voxelNote: (net: string, cur: string) =>
      `Z podmínek voxel.shop není jasné, kdo je prodávající. Návrh počítá s tím, že prodáváte kupujícím vy a Voxel si bere poplatky (výdaj zvlášť). Pokud Voxel obsah nakupuje a přeprodává, je příjmem čistá částka ${net} ${cur} fakturovaná Voxel Game Services LLC (místo plnění mimo tuzemsko) a výdaj za poplatky smažte.`,
    oss: "Prodej spotřebitelům v jiných zemích EU nad 10 000 EUR ročně se daní v zemi kupujícího (§ 10i, OSS).",
    commissionLine: (label: string, p: string) => `Provize ${label}, ${p}`,
    commissionNote: (party: string) =>
      `Spárujte s dokladem za provizi od ${party} (číslo, částka). Provize je výdajem jen při skutečných výdajích, ne při paušálu ani paušální dani.`,
    voxelFeeLine: (p: string) => `Poplatky voxel.shop (platforma a platby), ${p}`,
    voxelFeeNote: "Služba od dodavatele mimo EU. Poplatek zpracovatele plateb může být osvobozená finanční služba; zkontrolujte rozpis.",
    rcNote: "Daň z ní přiznáte v řádcích 12/13 přiznání k DPH (§ 108 odst. 1 písm. c).",
    nonPayerNote: "Přijetí služby ze zahraničí vás může učinit identifikovanou osobou (§ 6h zákona o DPH).",
    vatIncluded: "Částka zahrnuje DPH 21 %; návrh z ní počítá základ a daň. Zkontrolujte, že jde o tuzemská plnění.",
    skNote: "Poznámky vycházejí z českého zákona o DPH; slovenská pravidla ověřte.",
  },
  sk: {
    morLine: (party: string, p: string) => `Digitálny obsah dodaný spoločnosti ${party} (obchodná cena), ${p}`,
    morNote: (label: string) =>
      `Samofakturácia: ${label === "BuiltByBit" ? "pri predajoch cez BuiltByBit je obchodníkom Tebex, ktorý" : "Tebex"} vystavuje doklad za toto plnenie vo vašej Tebex Wallet. Nevystavujte ho pod vlastným číslom. Skontrolujte, či doklad uvádza vás ako dodávateľa a či suma sedí, a zapíšte ho s číslom dokladu od Tebexu. Poplatky platformy sú marža Tebexu, nie váš výdavok.`,
    paddleNote:
      "Samofakturácia: Paddle ku každej výplate vystavuje reverse invoice, teda doklad za vaše plnenie. Nevystavujte ho pod vlastným číslom. Skontrolujte, či uvádza vás ako dodávateľa a či suma sedí, a zapíšte ho s číslom dokladu od Paddle. Kupujúcim v USA predáva Paddle.com Inc.; ak doklad vystavila iná spoločnosť Paddle, opravte odberateľa. Poplatky Paddle sú jeho marža, nie váš výdavok.",
    gumroadNote:
      "Gumroad je od 1. 1. 2025 obchodníkom (merchant of record): obsah od vás kupuje a predáva ďalej. Príjmom je čistá suma, ktorú vám vypláca, a faktúru na ňu vystavujete vy spoločnosti Gumroad, Inc. Poplatky Gumroadu sú jeho marža, nie váš výdavok. Predaje spred roka 2025 prebiehali inak (predávali ste vy); tie skontrolujte s účtovníkom zvlášť.",
    morSelfBilledNote: (label: string, party: string) =>
      `Samofakturácia: ${label} je obchodníkom (merchant of record) a doklad za vaše plnenie k výplate vystavuje sám (${party}). Nevystavujte ho pod vlastným číslom. Skontrolujte, či uvádza vás ako dodávateľa a či suma sedí, a zapíšte ho s číslom dokladu od ${label}. Poplatky ${label} sú jeho marža, nie váš výdavok.`,
    morInvoiceNote: (label: string, party: string) =>
      `${label} je obchodníkom (merchant of record): obsah od vás kupuje a predáva ďalej. Príjmom je čistá suma, ktorú vám vypláca, a faktúru na ňu vystavujete vy spoločnosti ${party}. Poplatky ${label} sú jeho marža, nie váš výdavok.`,
    outside: "Miesto dodania mimo tuzemska (§ 9 ods. 1 zákona o DPH).",
    outsideEu: "Miesto dodania mimo tuzemska (§ 9 ods. 1 zákona o DPH). Daň odvedie zákazník.",
    euNote: "Odberateľ sídli v inom štáte EÚ: plnenie uveďte v súhrnnom hlásení (§ 102 českého zákona o DPH).",
    fans: (label: string, platform: PayoutPlatform) => `${label} – ${platform === "forendors" ? "podporovatelia" : platform === "voxel" ? "kupujúci" : "predplatitelia"} (súhrn)`,
    directLine: (label: string, p: string) => `Platby fanúšikov cez ${label}, ${p}`,
    heroheroNote: "Súhrn platieb predplatiteľov za mesiac. Herohero ich dokladá dokladom o príjme; samotnému Herohero faktúru nevystavujte.",
    forendorsNote: "Súhrn platieb podporovateľov za mesiac. Podporovateľom, ktorí už dostali faktúru vaším menom zo systému Forendors, druhú nevystavujte.",
    voxelNote: (net: string, cur: string) =>
      `Z podmienok voxel.shop nie je jasné, kto je predávajúci. Návrh počíta s tým, že predávate kupujúcim vy a Voxel si berie poplatky (výdavok zvlášť). Ak Voxel obsah nakupuje a ďalej predáva, príjmom je čistá suma ${net} ${cur} fakturovaná Voxel Game Services LLC (miesto dodania mimo tuzemska) a výdavok za poplatky zmažte.`,
    oss: "Predaj spotrebiteľom v iných krajinách EÚ nad 10 000 EUR ročne sa daní v krajine kupujúceho (OSS).",
    commissionLine: (label: string, p: string) => `Provízia ${label}, ${p}`,
    commissionNote: (party: string) =>
      `Spárujte s dokladom za províziu od ${party} (číslo, suma). Provízia je výdavkom len pri skutočných výdavkoch, nie pri paušálnych výdavkoch.`,
    voxelFeeLine: (p: string) => `Poplatky voxel.shop (platforma a platby), ${p}`,
    voxelFeeNote: "Služba od dodávateľa mimo EÚ. Poplatok spracovateľa platieb môže byť oslobodená finančná služba; skontrolujte rozpis.",
    rcNote: "Daň z nej priznáte v českom priznaní k DPH, riadky 12/13 (§ 108 ods. 1 písm. c).",
    nonPayerNote: "Prijatie služby zo zahraničia vás môže urobiť identifikovanou osobou (§ 6h českého zákona o DPH).",
    vatIncluded: "Suma zahŕňa DPH 21 %; návrh z nej počíta základ a daň. Skontrolujte, či ide o tuzemské plnenia.",
    skNote: "Poznámky vychádzajú z českého zákona o DPH; slovenské pravidlá overte.",
  },
  en: {
    morLine: (party: string, p: string) => `Digital content supplied to ${party} (trade price), ${p}`,
    morNote: (label: string) =>
      `Self-billing: ${label === "BuiltByBit" ? "for BuiltByBit sales the merchant is Tebex, which" : "Tebex"} prepares the invoice for this supply in your Tebex Wallet. Don't issue it under your own number. Check that it names you as the supplier and that the amount matches, then record it with Tebex's invoice number. The platform fees are Tebex's margin, not your expense.`,
    paddleNote:
      "Self-billing: Paddle issues a reverse invoice for every payout, which is the invoice for your supply. Don't issue it under your own number. Check that it names you as the supplier and that the amount matches, then record it with Paddle's invoice number. Paddle.com Inc. resells to US buyers; if another Paddle company issued the invoice, change the customer. Paddle's fees are its margin, not your expense.",
    gumroadNote:
      "Since 1 January 2025 Gumroad is the merchant of record: it buys the content from you and resells it. Your income is the net amount it pays you, and you invoice it to Gumroad, Inc. Gumroad's fees are its margin, not your expense. Sales from before 2025 worked differently (you were the seller); check those with your accountant separately.",
    morSelfBilledNote: (label: string, party: string) =>
      `Self-billing: ${label} is the merchant of record and issues the invoice for your supply itself (${party}). Don't issue it under your own number. Check that it names you as the supplier and that the amount matches, then record it with ${label}'s invoice number. ${label}'s fees are its margin, not your expense.`,
    morInvoiceNote: (label: string, party: string) =>
      `${label} is the merchant of record: it buys the content from you and resells it. Your income is the net amount it pays you, and you invoice it to ${party}. ${label}'s fees are its margin, not your expense.`,
    outside: "Place of supply outside the Czech Republic (Section 9(1) of the VAT Act).",
    outsideEu: "Place of supply outside the Czech Republic (Section 9(1) of the VAT Act). Reverse charge: the customer accounts for the VAT.",
    euNote: "The customer is in another EU country: report the supply in the EC Sales List (Section 102 of the VAT Act).",
    fans: (label: string, platform: PayoutPlatform) => `${label} – ${platform === "forendors" ? "supporters" : platform === "voxel" ? "buyers" : "subscribers"} (summary)`,
    directLine: (label: string, p: string) => `Fan payments through ${label}, ${p}`,
    heroheroNote: "Summary of the month's subscriber payments. Herohero documents them with a proof of income; never invoice Herohero itself.",
    forendorsNote: "Summary of the month's supporter payments. Supporters who already got an invoice in your name from Forendors' system must not get a second one.",
    voxelNote: (net: string, cur: string) =>
      `voxel.shop's terms don't say who the seller is. This draft assumes you sell to the buyers and Voxel charges fees (separate expense). If Voxel buys and resells the content, your income is the net ${net} ${cur}, invoiced to Voxel Game Services LLC (place of supply outside the Czech Republic), and the fee expense should be deleted.`,
    oss: "Sales to consumers in other EU countries above EUR 10,000 a year are taxed in the buyer's country (OSS).",
    commissionLine: (label: string, p: string) => `${label} commission, ${p}`,
    commissionNote: (party: string) =>
      `Match it to the commission invoice from ${party} (number, amount). The commission counts only with actual expenses, not with flat-rate expenses or the flat tax.`,
    voxelFeeLine: (p: string) => `voxel.shop fees (platform and payments), ${p}`,
    voxelFeeNote: "A service from a supplier outside the EU. The payment processor fee may be an exempt financial service; check the breakdown.",
    rcNote: "You declare its VAT in lines 12/13 of the VAT return (Section 108(1)(c)).",
    nonPayerNote: "Receiving a service from abroad can make you an identified person (Section 6h of the VAT Act).",
    vatIncluded: "The amount includes 21% VAT; the draft splits it into base and tax. Check that these are domestic supplies.",
    skNote: "These notes follow Czech VAT law; check the Slovak rules.",
  },
} satisfies Record<Lang, unknown>;

/** EU member states other than CZ/SK themselves: a supply to a business there is reverse charged and reported (§ 102). */
const EU = new Set(["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"]);

/** The review note of a merchant-of-record income; Tebex, Paddle and Gumroad have their own wording. */
function morNote(t: (typeof TEXT)[Lang], platform: PayoutPlatform): string {
  const info = PLATFORMS[platform];
  if (platform === "paddle") return t.paddleNote;
  if (platform === "gumroad") return t.gumroadNote;
  if (platform === "tebex" || platform === "builtbybit") return t.morNote(info.label);
  return info.selfBilled ? t.morSelfBilledNote(info.label, info.party.legalName) : t.morInvoiceNote(info.label, info.party.legalName);
}

const monthTag = (period: string) => `${period.slice(5, 7)}/${period.slice(0, 4)}`;

export function buildPayoutPlan(platform: PayoutPlatform, rows: PayoutRow[], ctx: PlanContext): PlannedGroup[] {
  const info = PLATFORMS[platform];
  const t = TEXT[langOf(ctx.locale)];
  const cz = ctx.country.toUpperCase() !== "SK";
  const groups = new Map<string, PayoutRow[]>();
  for (const row of rows) {
    const key = `${periodOf(row.date)}|${row.currency}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }

  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, group]) => {
      const [period, currency] = key.split("|") as [string, string];
      const sum = (f: "gross" | "tax" | "fee" | "net") => group.reduce((s, r) => s + cents(r[f]), 0);
      const totals = { gross: sum("gross"), tax: sum("tax"), fee: sum("fee"), net: sum("net") };
      const date = periodEnd(period);
      const rate = currency === ctx.homeCurrency ? null : ctx.rate(currency, date);
      const priced = (amount: number) => ({
        amount: money(amount),
        rate,
        homeAmount: currency === ctx.homeCurrency ? money(amount) : rate === null ? null : money(Math.round(amount * rate)),
      });
      const p = monthTag(period);
      const skNote = cz ? "" : ` ${t.skNote}`;

      let income: PlannedIncome | null = null;
      let expense: PlannedExpense | null = null;
      if (info.model === "mor") {
        // The trade price is what reached the wallet; Tebex's fees and the tax it collected never were the creator's.
        if (totals.net > 0) {
          const vatRegistered = cz && ctx.vatStatus !== "non_payer";
          const euCustomer = EU.has(info.party.country) && info.party.country !== (cz ? "CZ" : "SK");
          income = {
            type: "income",
            period,
            currency,
            date,
            ...priced(totals.net),
            selfBilled: info.selfBilled,
            customer: { ...info.party, isPerson: false },
            description: t.morLine(info.party.legalName, p),
            note: morNote(t, platform) + (vatRegistered && euCustomer ? ` ${t.euNote}` : "") + skNote,
            noteBelow: vatRegistered ? (euCustomer ? t.outsideEu : t.outside) : null,
            vatRate: cz && ctx.vatStatus === "payer" ? 0 : null,
          };
        }
      } else {
        // The creator sold to the fans: the income is what they paid, less any tax the platform collected for them.
        const sales = totals.gross - totals.tax;
        if (sales > 0) {
          // A payer owes Czech VAT on fan payments, which the platforms pass on gross.
          const vatRate = cz && ctx.vatStatus === "payer" ? 21 : null;
          const extra = ctx.vatStatus === "payer" ? ` ${t.oss}` : "";
          income = {
            type: "income",
            period,
            currency,
            date,
            ...priced(sales),
            selfBilled: false,
            customer: { legalName: t.fans(info.label, platform), country: cz ? "CZ" : "SK", isPerson: true },
            description: t.directLine(info.label, p),
            note:
              (platform === "herohero" ? t.heroheroNote : platform === "forendors" ? t.forendorsNote : `${t.voxelNote(money(totals.net), currency)} ${t.oss}`) +
              (platform === "voxel" ? "" : extra) +
              (vatRate ? ` ${t.vatIncluded}` : "") +
              skNote,
            noteBelow: null,
            vatRate,
          };
        }
        if (totals.fee > 0) {
          const domestic = info.party.country === (cz ? "CZ" : "SK");
          // A commission from a Czech platform comes with Czech VAT included; one from outside the EU is reverse charged.
          const reverseCharge = !domestic && cz && ctx.vatStatus !== "non_payer";
          const vatRate = domestic && cz ? (info.commissionVatIncluded ?? 0) : reverseCharge ? 21 : 0;
          expense = {
            type: "expense",
            period,
            currency,
            date,
            ...priced(totals.fee),
            supplier: info.party,
            vatRate,
            reverseCharge,
            description: platform === "voxel" ? t.voxelFeeLine(p) : t.commissionLine(info.label, p),
            note:
              (platform === "voxel"
                ? `${t.voxelFeeNote} ${reverseCharge ? t.rcNote : cz && ctx.vatStatus === "non_payer" ? t.nonPayerNote : ""}`.trim()
                : t.commissionNote(info.party.legalName)) + skNote,
          };
        }
      }
      return {
        period,
        currency,
        rows: group.length,
        totals: { gross: money(totals.gross), tax: money(totals.tax), fee: money(totals.fee), net: money(totals.net) },
        rowIds: group.map((r) => r.id),
        income,
        expense,
      };
    });
}
