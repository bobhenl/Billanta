import { BadRequestException } from "@nestjs/common";
import type { BankStatementEntry } from "@faktur/cz-compliance";
import { describe, expect, it } from "vitest";
import { hasStatementExtension, parseUploadedStatement, statementToRows } from "./statement-upload";

function entry(overrides: Partial<BankStatementEntry> = {}): BankStatementEntry {
  return {
    bookingDate: "2026-09-30",
    amount: "1210.00",
    direction: "credit",
    currency: "CZK",
    variableSymbol: "2026001",
    constantSymbol: null,
    specificSymbol: null,
    counterpartyAccount: "19-123457/0800",
    counterpartyName: "Odběratel s.r.o.",
    message: "Faktura 2026001",
    bankReference: "REF-1",
    ...overrides,
  };
}

const camt = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt>
<Acct><Id><IBAN>CZ6508000000192000145399</IBAN></Id></Acct>
<Ntry><NtryRef>N1</NtryRef><Amt Ccy="CZK">500.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>BOOK</Sts>
<BookgDt><Dt>2026-09-30</Dt></BookgDt><AcctSvcrRef>A1</AcctSvcrRef>
<NtryDtls><TxDtls><RmtInf><Strd><CdtrRefInf><Ref>2026005</Ref></CdtrRefInf></Strd></RmtInf></TxDtls></NtryDtls></Ntry>
<Ntry><NtryRef>N2</NtryRef><Amt Ccy="CZK">80.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>BOOK</Sts>
<BookgDt><Dt>2026-09-30</Dt></BookgDt><AcctSvcrRef>A2</AcctSvcrRef></Ntry>
</Stmt></BkToCstmrStmt></Document>`;

describe("statementToRows", () => {
  it("keeps incoming payments only, as UTC days with an id namespaced by format and account", () => {
    const rows = statementToRows({
      format: "gpc",
      accountNumber: "19-2000145399/0800",
      entries: [entry(), entry({ direction: "debit", bankReference: "REF-2" })],
    });
    expect(rows).toEqual([
      {
        transactionDate: new Date(Date.UTC(2026, 8, 30)),
        amount: "1210.00",
        currency: "CZK",
        variableSymbol: "2026001",
        counterpartyAccount: "19-123457/0800",
        counterpartyName: "Odběratel s.r.o.",
        message: "Faktura 2026001",
        constantSymbol: null,
        specificSymbol: null,
        externalId: "gpc:19-2000145399/0800:REF-1",
      },
    ]);
  });

  it("leaves the id empty when the file has none, so the fingerprint decides", () => {
    const [row] = statementToRows({ format: "camt053", accountNumber: null, entries: [entry({ bankReference: null })] });
    expect(row!.externalId).toBeNull();
  });

  it("caps the id at the column length", () => {
    const [row] = statementToRows({ format: "camt053", accountNumber: "x", entries: [entry({ bankReference: "r".repeat(400) })] });
    expect(row!.externalId).toHaveLength(300);
  });
});

describe("parseUploadedStatement", () => {
  it("parses a camt.053 file", () => {
    const { source, rows } = parseUploadedStatement("vypis.xml", Buffer.from(camt, "utf8"));
    expect(source).toBe("camt053");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ amount: "500.00", variableSymbol: "2026005" });
  });

  it("keeps CSV on the existing parser", () => {
    const csv = "datum;castka;mena;vs;protiucet;nazev protiuctu\n30.09.2026;1210,00;CZK;2026001;19-123457/0800;Odběratel\n";
    const { source, rows } = parseUploadedStatement("vypis.csv", Buffer.from(csv, "utf8"));
    expect(source).toBe("csv");
    expect(rows[0]).toMatchObject({ amount: "1210.00", externalId: null, fee: null });
  });

  it("passes the id and fee of a Revolut export on to the import", () => {
    const csv = [
      "Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance",
      "TOPUP,Current,2026-09-30 10:00:00,2026-09-30 10:00:01,Payment from Odběratel,1210.00,1.50,EUR,COMPLETED,1210.00",
    ].join("\n");
    const business = [
      '"Date started (UTC)","Date completed (UTC)","ID","Type","State","Description","Reference","Payment currency","Amount","Fee"',
      '"2026-09-30","2026-09-30","abc-1","TRANSFER","COMPLETED","Payment from Odběratel","2026001","EUR","1210.00","0.00"',
    ].join("\n");

    expect(parseUploadedStatement("revolut.csv", Buffer.from(csv, "utf8")).rows[0]).toMatchObject({
      amount: "1210.00",
      fee: "1.50",
      externalId: null,
    });
    expect(parseUploadedStatement("revolut.csv", Buffer.from(business, "utf8")).rows[0]).toMatchObject({
      variableSymbol: "2026001",
      fee: null,
      externalId: "revolut:abc-1:EUR",
    });
  });

  it("answers 400 with stable codes for an unknown or broken file", () => {
    expect(() => parseUploadedStatement("vypis.pdf", Buffer.from("%PDF-1.7"))).toThrow(BadRequestException);
    try {
      parseUploadedStatement("vypis.xml", Buffer.from("<Document><BkToCstmrStmt>", "utf8"));
      expect.unreachable();
    } catch (error) {
      expect((error as BadRequestException).getResponse()).toMatchObject({ message: "bank_statement_invalid" });
    }
  });

  it("stores camt.052 under the camt053 source and id, so it dedupes against the statement", () => {
    const report = camt.replace("camt.053.001.02", "camt.052.001.08").replace(/BkToCstmrStmt/g, "BkToCstmrAcctRpt").replace(/Stmt>/g, "Rpt>");
    const fromReport = parseUploadedStatement("intraday.xml", Buffer.from(report, "utf8"));
    const fromStatement = parseUploadedStatement("vypis.xml", Buffer.from(camt, "utf8"));
    expect(fromReport.source).toBe("camt053");
    expect(fromReport.rows.map((r) => r.externalId)).toEqual(fromStatement.rows.map((r) => r.externalId));
    expect(fromReport.rows[0]!.externalId).toBe("camt053:CZ6508000000192000145399:A1");
  });

  it("parses MT940 and OFX uploads, also a .txt MT940", () => {
    const mt940 = ":20:X\r\n:25:DE89370400440532013000\r\n:60F:C261130EUR0,00\r\n:61:2612011201C250,00NTRFNONREF//B1\r\n:86:Rechnung VS 2026009\r\n:61:2612011201D9,00NTRFNONREF//B2\r\n-";
    const parsed = parseUploadedStatement("umsaetze.txt", Buffer.from(mt940, "utf8"));
    expect(parsed.source).toBe("mt940");
    expect(parsed.rows).toEqual([
      expect.objectContaining({ amount: "250.00", currency: "EUR", variableSymbol: "2026009", externalId: "mt940:DE89370400440532013000:B1" }),
    ]);

    const ofx = "OFXHEADER:100\n<OFX><STMTRS><CURDEF>GBP<BANKACCTFROM><ACCTID>12345678</BANKACCTFROM><STMTTRN><DTPOSTED>20261202<TRNAMT>99.10<FITID>T1<NAME>Client Ltd</STMTTRN></STMTRS></OFX>";
    const fromOfx = parseUploadedStatement("bank.qfx", Buffer.from(ofx, "utf8"));
    expect(fromOfx.source).toBe("ofx");
    expect(fromOfx.rows[0]).toMatchObject({ amount: "99.10", currency: "GBP", counterpartyName: "Client Ltd", externalId: "ofx:12345678:T1" });
  });

  it("knows the accepted extensions", () => {
    expect(["a.CSV", "a.xml", "a.gpc", "a.ABO", "a.sta", "a.STA", "a.mt940", "a.940", "a.txt", "a.ofx", "a.QFX"].every(hasStatementExtension)).toBe(true);
    expect(hasStatementExtension("a.pdf")).toBe(false);
  });
});
