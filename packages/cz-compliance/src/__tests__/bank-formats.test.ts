import { describe, expect, it } from 'vitest';
import { BankStatementParseError, detectBankStatementFormat, parseCamt053 } from '../bank-statements.js';
import { parseMt940 } from '../mt940.js';
import { parseOfx } from '../ofx.js';

// All fixtures below are made up by hand: invented accounts, names and amounts.

const camtEntry = (amount: string, ref: string) => `
      <Ntry>
        <Amt Ccy="EUR">${amount}</Amt>
        <CdtDbtInd>CRDT</CdtDbtInd>
        <Sts>BOOK</Sts>
        <BookgDt><Dt>2026-11-03</Dt></BookgDt>
        <AcctSvcrRef>${ref}</AcctSvcrRef>
        <NtryDtls><TxDtls>
          <RltdPties><Dbtr><Nm>Muster GmbH</Nm></Dbtr></RltdPties>
          <RmtInf><Ustrd>VS 2026044</Ustrd></RmtInf>
        </TxDtls></NtryDtls>
      </Ntry>`;

describe('camt.052 and camt.054', () => {
  it('reads an intraday account report (camt.052)', () => {
    const xml = `<?xml version="1.0"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.052.001.08">
  <BkToCstmrAcctRpt>
    <Rpt><Acct><Id><IBAN>DE89370400440532013000</IBAN></Id><Ccy>EUR</Ccy></Acct>${camtEntry('310.40', 'R-52')}
    </Rpt>
  </BkToCstmrAcctRpt>
</Document>`;
    const parsed = parseCamt053(xml);
    expect(parsed.format).toBe('camt052');
    expect(parsed.accountNumber).toBe('DE89370400440532013000');
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0]).toMatchObject({ amount: '310.40', currency: 'EUR', variableSymbol: '2026044', bankReference: 'R-52' });
    expect(detectBankStatementFormat('report.xml', xml)).toBe('camt052');
  });

  it('reads a debit/credit notification (camt.054)', () => {
    const xml = `<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.054.001.08">
  <BkToCstmrDbtCdtNtfctn>
    <Ntfctn><Acct><Id><IBAN>AT611904300234573201</IBAN></Id></Acct>${camtEntry('55.00', 'N-1')}${camtEntry('12.34', 'N-2')}
    </Ntfctn>
  </BkToCstmrDbtCdtNtfctn>
</Document>`;
    const parsed = parseCamt053(xml);
    expect(parsed.format).toBe('camt054');
    expect(parsed.entries.map((e) => e.amount)).toEqual(['55.00', '12.34']);
    expect(detectBankStatementFormat('avis.xml', xml)).toBe('camt054');
  });
});

const germanMt940 = [
  ':20:STARTUMSE',
  ':25:37040044/0532013000',
  ':28C:00045/001',
  ':60F:C261130EUR1000,00',
  ':61:2612011201C1234,56NTRFNONREF//BANKREF-1',
  ':86:166?00GUTSCHR. UEBERWEISUNG?20EREF+INV-77?21SVWZ+Rechnung 2026',
  '?22077 VS 2026077?30COBADEFFXXX?31DE44500105175407324931?32Beispiel',
  '?33 Handel GmbH',
  ':61:2612020102D45,10NDDTNONREF//BANKREF-2',
  ':86:105?00LASTSCHRIFT?20Strom Dezember?32Stadtwerke Muster',
  ':61:2612311231RC10,00NTRFNONREF//BANKREF-3',
  ':86:Storno',
  ':61:2612310102C0,99NTRFNONREF',
  ':86:Zinsen',
  ':62F:C261231EUR2190,45',
  '-',
].join('\r\n');

describe('parseMt940', () => {
  it('reads German ?nn details, debits, reversals and the year change', () => {
    const parsed = parseMt940(germanMt940);
    expect(parsed.format).toBe('mt940');
    expect(parsed.accountNumber).toBe('37040044/0532013000');
    expect(parsed.entries).toHaveLength(3);

    const [credit, debit, interest] = parsed.entries;
    expect(credit).toMatchObject({
      bookingDate: '2026-12-01',
      amount: '1234.56',
      direction: 'credit',
      currency: 'EUR',
      counterpartyName: 'Beispiel Handel GmbH',
      counterpartyAccount: 'DE44500105175407324931',
      message: 'Rechnung 2026077 VS 2026077',
      variableSymbol: '2026077',
      bankReference: 'BANKREF-1',
    });
    // Valued 2 Dec, booked 2 Jan: the booking date and so its year win.
    expect(debit).toMatchObject({ bookingDate: '2027-01-02', amount: '45.10', direction: 'debit', counterpartyName: 'Stadtwerke Muster' });
    // Valued 31 Dec, booked 2 Jan of the next year; amount "0,99".
    expect(interest).toMatchObject({ bookingDate: '2027-01-02', amount: '0.99', message: 'Zinsen', bankReference: null });
  });

  it('reads Dutch /KEY/ details inside a SWIFT envelope', () => {
    const text = [
      '{1:F01INGBNL2AXXXX0000000000}{2:I940INGBNL2AXXXN}{4:',
      ':20:P261105000000001',
      ':25:NL20INGB0001234567EUR',
      ':28C:1',
      ':60F:C261104EUR500,00',
      ':61:261105C75,25NTRFNONREF//0019283',
      ':86:/TRTP/SEPA OVERBOEKING/IBAN/NL91ABNA0417164300/BIC/ABNANL2A/NAME/J',
      ' de Vries/REMI/USTD//Factuur 2026-15 VS 202615/EREF/NOTPROVIDED',
      ':62F:C261105EUR575,25',
      '-}',
    ].join('\n');
    const parsed = parseMt940(text);
    expect(parsed.accountNumber).toBe('NL20INGB0001234567EUR');
    expect(parsed.entries).toEqual([
      expect.objectContaining({
        bookingDate: '2026-11-05',
        amount: '75.25',
        counterpartyName: 'J de Vries',
        counterpartyAccount: 'NL91ABNA0417164300',
        message: 'Factuur 2026-15 VS 202615',
        variableSymbol: '202615',
        bankReference: '0019283',
      }),
    ]);
    expect(detectBankStatementFormat('export.txt', text)).toBe('mt940');
  });

  it('reports unreadable movements and refuses non-MT940 text', () => {
    expect(() => parseMt940(':20:X\n:60F:C261130EUR1,00\n:61:garbage\n')).toThrow(BankStatementParseError);
    expect(() => parseMt940('hello')).toThrow(BankStatementParseError);
  });
});

const ofxSgml = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
ENCODING:USASCII

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<CURDEF>USD
<BANKACCTFROM><BANKID>121000358<ACCTID>000123456789<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20261101<DTEND>20261130
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261103120000[-5:EST]<TRNAMT>1500.00<FITID>F-1<NAME>Acme Widgets &amp; Co<MEMO>Invoice 2026-031</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261104<TRNAMT>-23.45<FITID>F-2<NAME>Coffee Shop</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261105<TRNAMT>0.00<FITID>F-3<NAME>Zero</STMTTRN>
</BANKTRANLIST>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;

describe('parseOfx', () => {
  it('reads OFX 1.x SGML with unclosed leaf tags', () => {
    const parsed = parseOfx(ofxSgml);
    expect(parsed.format).toBe('ofx');
    expect(parsed.accountNumber).toBe('000123456789');
    expect(parsed.entries).toEqual([
      expect.objectContaining({ bookingDate: '2026-11-03', amount: '1500.00', direction: 'credit', currency: 'USD', counterpartyName: 'Acme Widgets & Co', message: 'Invoice 2026-031', bankReference: 'F-1' }),
      expect.objectContaining({ bookingDate: '2026-11-04', amount: '23.45', direction: 'debit', bankReference: 'F-2' }),
    ]);
    expect(detectBankStatementFormat('download.qfx', ofxSgml)).toBe('ofx');
    expect(detectBankStatementFormat('download', ofxSgml)).toBe('ofx');
  });

  it('reads OFX 2 XML card statements with a decimal comma and a per-movement currency', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?OFX OFXHEADER="200" VERSION="220"?>
<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS>
<CURDEF>GBP</CURDEF>
<CCACCTFROM><ACCTID>XXXX1111</ACCTID></CCACCTFROM>
<BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20261210</DTPOSTED><TRNAMT>89,90</TRNAMT><FITID>C-9</FITID>
<CURRENCY><CURRATE>1.17</CURRATE><CURSYM>EUR</CURSYM></CURRENCY>
<PAYEE><NAME>Kunde SE</NAME></PAYEE></STMTTRN>
</BANKTRANLIST></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`;
    const parsed = parseOfx(xml);
    expect(parsed.accountNumber).toBe('XXXX1111');
    expect(parsed.entries[0]).toMatchObject({ amount: '89.90', currency: 'EUR', counterpartyName: 'Kunde SE', direction: 'credit' });
    // OFX 2 is XML too: it must win over the camt sniffing.
    expect(detectBankStatementFormat('statement.xml', xml)).toBe('ofx');
  });

  it('reports a movement without a date', () => {
    const bad = ofxSgml.replace('<DTPOSTED>20261104', '<DTPOSTED>2026-11');
    expect(() => parseOfx(bad)).toThrow(/invalid movements/);
    expect(() => parseOfx('<OFX></OFX>')).toThrow(BankStatementParseError);
  });
});
