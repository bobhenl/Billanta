import { describe, expect, it } from "vitest";
import { decodeBankStatement, parseBankStatementCsv } from "./csv-parser";

// Every export below is made up: invented names, accounts, references and amounts.

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("foreign bank CSV layouts", () => {
  it("reads the current N26 export", () => {
    const csv = [
      '"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)","Original Amount","Original Currency","Exchange Rate"',
      '2026-11-03,2026-11-03,"Muster GmbH",DE44500105175407324931,Credit Transfer,"Rechnung VS 2026041","Main Account",1210.50,,,',
      '2026-11-04,2026-11-04,"Kaffee Bar",,Presentment,,"Main Account",-4.20,-4.20,EUR,1.0',
    ].join("\n");
    expect(parseBankStatementCsv(csv)).toEqual([
      expect.objectContaining({
        transactionDate: day("2026-11-03"),
        amount: "1210.50",
        currency: "EUR",
        counterpartyName: "Muster GmbH",
        counterpartyAccount: "DE44500105175407324931",
        variableSymbol: "2026041",
      }),
      expect.objectContaining({ amount: "-4.20", counterpartyName: "Kaffee Bar" }),
    ]);
  });

  it("reads the older German N26 export", () => {
    const csv = ['"Datum","Empfänger","Kontonummer","Transaktionstyp","Verwendungszweck","Betrag (EUR)"', '"2026-10-01","Kunde AG","AT611904300234573201","Gutschrift","Auftrag 77","88.00"'].join("\n");
    expect(parseBankStatementCsv(csv)[0]).toMatchObject({ amount: "88.00", counterpartyName: "Kunde AG", message: "Auftrag 77" });
  });

  it("reads bunq with Dutch decimals and no currency column", () => {
    const csv = ['"Date";"Interest Date";"Amount";"Account";"Counterparty";"Name";"Description"', '"2026-11-05";"2026-11-05";"1.034,75";"NL00BUNQ0000000001";"NL91ABNA0417164300";"J de Vries";"Factuur 2026-15"'].join("\n");
    expect(parseBankStatementCsv(csv)[0]).toMatchObject({
      amount: "1034.75",
      currency: "EUR",
      counterpartyAccount: "NL91ABNA0417164300",
      counterpartyName: "J de Vries",
    });
  });

  it("reads ING NL: YYYYMMDD dates, unsigned amounts and Af/Bij", () => {
    const csv = [
      '"Datum","Naam / Omschrijving","Rekening","Tegenrekening","Code","Af Bij","Bedrag (EUR)","Mutatiesoort","Mededelingen"',
      '"20261106","Klant BV","NL20INGB0001234567","NL91ABNA0417164300","OV","Bij","250,40","Overschrijving","Naam: Klant BV Omschrijving: factuur 9"',
      '"20261107","Huur","NL20INGB0001234567","NL02RABO0123456789","IC","Af","1200,00","Incasso","huur november"',
    ].join("\n");
    const rows = parseBankStatementCsv(csv);
    expect(rows.map((r) => [r.transactionDate, r.amount])).toEqual([
      [day("2026-11-06"), "250.40"],
      [day("2026-11-07"), "-1200.00"],
    ]);
    expect(() => parseBankStatementCsv(csv.replace('"Af","1200', '"Uit","1200'))).toThrow();
  });

  it("reads ING DE after its preamble", () => {
    const csv = [
      "Umsatzanzeige;Datei erstellt am: 08.12.2026 10:00",
      "",
      "IBAN;DE89 3704 0044 0532 0130 00",
      "Kontoname;Girokonto",
      "",
      "Buchung;Valuta;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung",
      "02.12.2026;02.12.2026;Beispiel Handel GmbH;Gutschrift;RE 2026-12 VS 2026012;5.430,10;EUR;1.430,10;EUR",
    ].join("\n");
    expect(parseBankStatementCsv(csv)).toEqual([
      expect.objectContaining({ transactionDate: day("2026-12-02"), amount: "1430.10", counterpartyName: "Beispiel Handel GmbH", variableSymbol: "2026012" }),
    ]);
  });

  it("reads Deutsche Bank in German and English and skips the balance line", () => {
    const de = [
      "Umsätze Girokonto;Zeitraum: 01.11.2026 - 30.11.2026",
      "Buchungstag;Wert;Umsatzart;Begünstigter / Auftraggeber;Verwendungszweck;IBAN;BIC;Kundenreferenz;Mandatsreferenz ;Gläubiger ID;Fremde Gebühren;Betrag;Abweichender Empfänger;Anzahl der Aufträge;Anzahl der Schecks;Soll;Haben;Währung",
      "03.11.2026;03.11.2026;SEPA-Überweisung von;Kunde GmbH;Rechnung 44;DE44500105175407324931;COBADEFFXXX;;;;;;;;;;2.500,00;EUR",
      "04.11.2026;04.11.2026;SEPA-Lastschrift;Versicherung AG;Beitrag;DE02120300000000202051;BYLADEM1001;;;;;;;;;-89,90;;EUR",
      "Kontostand;30.11.2026;;;;;;;;;;;;;;;12.345,67;EUR",
    ].join("\n");
    expect(parseBankStatementCsv(de).map((r) => [r.amount, r.counterpartyName])).toEqual([
      ["2500.00", "Kunde GmbH"],
      ["-89.90", "Versicherung AG"],
    ]);

    const en = [
      "Booking date;Value date;Transaction Type;Beneficiary / Originator;Payment Details;IBAN;BIC;Customer Reference;Mandate Reference ;Creditor ID;Compensation amount;Original Amount;Ultimate creditor;Number of transactions;Number of cheques;Debit;Credit;Currency",
      "11/03/2026;11/03/2026;SEPA Credit Transfer;Client Ltd;Invoice 45;GB33BUKB20201555555555;BUKBGB22;;;;;;;;;;640.00;EUR",
    ].join("\n");
    // Month first: 11/03 is 3 November, not 11 March.
    expect(parseBankStatementCsv(en)[0]).toMatchObject({ transactionDate: day("2026-11-03"), amount: "640.00" });
  });

  it("reads Sparkasse CSV-CAMT with two-digit years and drops pending rows", () => {
    const csv = [
      '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Glaeubiger ID";"Mandatsreferenz";"Kundenreferenz (End-to-End)";"Sammlerreferenz";"Lastschrift Ursprungsbetrag";"Auslagenersatz Ruecklastschrift";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info"',
      '"DE12500105170648489890";"05.11.26";"05.11.26";"GUTSCHR. UEBERWEISUNG";"Rechnung 2026-50";"";"";"";"";"";"";"Kunde OHG";"DE44500105175407324931";"INGDDEFFXXX";"735,20";"EUR";"Umsatz gebucht"',
      '"DE12500105170648489890";"06.11.26";"06.11.26";"GUTSCHR. UEBERWEISUNG";"Rechnung 2026-51";"";"";"";"";"";"";"Kunde OHG";"DE44500105175407324931";"INGDDEFFXXX";"99,00";"EUR";"Umsatz vorgemerkt"',
    ].join("\n");
    expect(parseBankStatementCsv(csv)).toEqual([
      expect.objectContaining({ transactionDate: day("2026-11-05"), amount: "735.20", counterpartyName: "Kunde OHG", message: "Rechnung 2026-50" }),
    ]);
  });

  it("decodes a UTF-16 George export and reads it", () => {
    const text = "Buchungsdatum;Partnername;Partner IBAN;Betrag;Währung;Zahlungsreferenz\r\n07.11.2026;Österreich Kunde GmbH;AT611904300234573201;310,00;EUR;Rg 2026/7\r\n";
    const buffer = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
    const rows = parseBankStatementCsv(decodeBankStatement(buffer));
    expect(rows[0]).toMatchObject({ transactionDate: day("2026-11-07"), amount: "310.00", counterpartyName: "Österreich Kunde GmbH", message: "Rg 2026/7" });
  });

  it("reads mBank with the currency after the amount", () => {
    const preamble = Array.from({ length: 35 }, (_, i) => `#Linia ${i};`);
    const csv = [
      ...preamble,
      "#Data operacji;#Opis operacji;#Rachunek;#Kategoria;#Kwota;",
      '2026-11-08;"PRZELEW PRZYCHODZĄCY FAKTURA 12/2026";"mKonto 1234";"Wpływy";"1 230,00 EUR";',
      '2026-11-09;"ZAKUP PRZY UŻYCIU KARTY";"mKonto 1234";"Jedzenie";"-46,34 PLN";',
    ].join("\n");
    expect(parseBankStatementCsv(csv).map((r) => [r.amount, r.currency])).toEqual([
      ["1230.00", "EUR"],
      ["-46.34", "PLN"],
    ]);
  });

  it("reads Monzo with day-first dates and its transaction id", () => {
    const csv = [
      "Transaction ID,Date,Time,Type,Name,Emoji,Category,Amount,Currency,Local amount,Local currency,Notes and #tags,Address,Receipt,Description",
      "tx_0000AAAA,09/11/2026,10:15:00,Faster payment,Client Ltd,,Income,420.00,GBP,420.00,GBP,INV-9,,,CLIENT LTD",
    ].join("\n");
    expect(parseBankStatementCsv(csv)[0]).toMatchObject({
      transactionDate: day("2026-11-09"),
      amount: "420.00",
      currency: "GBP",
      externalId: "monzo:tx_0000AAAA",
    });
  });

  it("reads Starling with the currency from the amount header", () => {
    const csv = ["Date,Counter Party,Reference,Type,Amount (EUR),Balance (EUR),Spending Category,Notes", "10/11/2026,Kunde SE,Rechnung 8,FASTER PAYMENT,75.50,175.50,INCOME,"].join("\n");
    expect(parseBankStatementCsv(csv)[0]).toMatchObject({ transactionDate: day("2026-11-10"), amount: "75.50", currency: "EUR", counterpartyName: "Kunde SE" });
  });

  it("reads Chase and Bank of America with month-first dates", () => {
    const chase = ["Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #", "CREDIT,11/12/2026,ACME CORP PAYMENT,1500.00,ACH_CREDIT,2500.00,,"].join("\n");
    expect(parseBankStatementCsv(chase)[0]).toMatchObject({ transactionDate: day("2026-11-12"), amount: "1500.00", currency: "USD" });

    const boa = [
      "Description,,Summary Amt.",
      'Beginning balance as of 11/01/2026,,"1,000.00"',
      "",
      "Date,Description,Amount,Running Bal.",
      '11/01/2026,Beginning balance as of 11/01/2026,,"1,000.00"',
      '11/13/2026,"WIRE IN CLIENT LLC","2,345.67","3,345.67"',
    ].join("\n");
    expect(parseBankStatementCsv(boa)).toEqual([expect.objectContaining({ transactionDate: day("2026-11-13"), amount: "2345.67", message: "WIRE IN CLIENT LLC" })]);
  });

  it("maps generic foreign column names", () => {
    const csv = ["Fecha;Concepto;Importe;Divisa", "14.11.2026;Factura 2026-3;1.500,25;EUR"].join("\n");
    expect(parseBankStatementCsv(csv)[0]).toMatchObject({ transactionDate: day("2026-11-14"), amount: "1500.25", currency: "EUR", message: "Factura 2026-3" });
  });
});
