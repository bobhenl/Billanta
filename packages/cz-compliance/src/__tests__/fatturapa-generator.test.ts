import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import { itCodiceFiscaleCheckChar } from '../countries/it/tax-ids.js';
import { EInvoiceRefusal } from '../einvoice-refusal.js';
import {
  fatturaPaFileName,
  fatturaPaText,
  generateFatturaPaXml,
  normalizeFatturaPaRecipient,
  SDI_CODE_FOREIGN,
  SDI_CODE_UNKNOWN,
  type FatturaPaOptions,
} from '../fatturapa-generator.js';
import type { IsdocInvoiceInput } from '../isdoc-generator.js';

// Fictitious parties: valid check digits, no real companies behind them.
const SELLER_VAT = '12345670587';
const BUYER_VAT = '76543210157';
const PERSON_CF = 'BNCLRA90A41H501' + itCodiceFiscaleCheckChar('BNCLRA90A41H501');

function invoice(overrides: Partial<IsdocInvoiceInput> = {}): IsdocInvoiceInput {
  return {
    invoiceNumber: '2027/15',
    variableSymbol: '202715',
    issueDate: '2027-02-10',
    dueDate: '2027-02-24',
    taxableSupplyDate: '2027-02-10',
    currency: 'EUR',
    supplier: {
      legalName: 'Studio Prova S.r.l.',
      dic: `IT${SELLER_VAT}`,
      isVatPayer: true,
      address: { street: 'Via Esempio 12', city: 'Bologna', postalCode: '40121', countryCode: 'IT' },
    },
    customer: {
      legalName: 'Cliente Finto S.p.A.',
      dic: `IT${BUYER_VAT}`,
      isVatPayer: true,
      address: { street: 'Corso Immaginario 3', city: 'Torino', postalCode: '10121', countryCode: 'IT' },
    },
    lineItems: [
      { description: 'Consulenza', quantity: 3, unit: 'h', unitPriceWithoutVat: 60, vatRate: 'base', vatRatePercent: 22 },
      { description: 'Libro tecnico', quantity: 2, unit: 'ks', unitPriceWithoutVat: 12.5, vatRate: 'reduced', vatRatePercent: 4 },
    ],
    totals: { totalWithoutVat: 205, totalVat: 40.6, totalWithVat: 245.6, vatRecapitulation: [] },
    bankAccount: { iban: 'IT60 X054 2811 1010 0000 0123 456' },
    ...overrides,
  };
}

const opts = (o: Partial<FatturaPaOptions> = {}): FatturaPaOptions => ({ progressive: '0A1B2', ...o });

const parser = new XMLParser({ ignoreAttributes: false, removeNSPrefix: true, parseTagValue: false, isArray: (n) => ['DettaglioLinee', 'DatiRiepilogo', 'Causale'].includes(n) });

function parse(xml: string) {
  expect(XMLValidator.validate(xml)).toBe(true);
  return parser.parse(xml).FatturaElettronica;
}

function refusal(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(EInvoiceRefusal);
    return (e as EInvoiceRefusal).code;
  }
  throw new Error('expected a refusal');
}

describe('generateFatturaPaXml – header', () => {
  it('writes FPR12 with the seller as its own transmitter', () => {
    const doc = parse(generateFatturaPaXml(invoice(), opts()));
    expect(doc['@_versione']).toBe('FPR12');
    const t = doc.FatturaElettronicaHeader.DatiTrasmissione;
    expect(t.IdTrasmittente).toEqual({ IdPaese: 'IT', IdCodice: SELLER_VAT });
    expect(t.ProgressivoInvio).toBe('0A1B2');
    expect(t.FormatoTrasmissione).toBe('FPR12');
  });

  it('uses the codice fiscale as transmitter id and CodiceFiscale when given', () => {
    const doc = parse(generateFatturaPaXml(invoice(), opts({ supplierCodiceFiscale: PERSON_CF.toLowerCase() })));
    expect(doc.FatturaElettronicaHeader.DatiTrasmissione.IdTrasmittente.IdCodice).toBe(PERSON_CF);
    expect(doc.FatturaElettronicaHeader.CedentePrestatore.DatiAnagrafici.CodiceFiscale).toBe(PERSON_CF);
    expect(fatturaPaFileName(invoice(), opts({ supplierCodiceFiscale: PERSON_CF }))).toBe(`IT${PERSON_CF}_0A1B2.xml`);
  });

  it('names the file IT + id + progressive', () => {
    expect(fatturaPaFileName(invoice(), opts())).toBe(`IT${SELLER_VAT}_0A1B2.xml`);
  });

  it('sends to 0000000 without an SDI code, with the PEC when known', () => {
    const plain = parse(generateFatturaPaXml(invoice(), opts()));
    expect(plain.FatturaElettronicaHeader.DatiTrasmissione.CodiceDestinatario).toBe(SDI_CODE_UNKNOWN);
    expect(plain.FatturaElettronicaHeader.DatiTrasmissione.PECDestinatario).toBeUndefined();
    const withPec = parse(generateFatturaPaXml(invoice(), opts({ customerPec: 'fatture@pec.cliente-finto.example' })));
    expect(withPec.FatturaElettronicaHeader.DatiTrasmissione.PECDestinatario).toBe('fatture@pec.cliente-finto.example');
  });

  it('uses the SDI code and drops the PEC then', () => {
    const doc = parse(generateFatturaPaXml(invoice(), opts({ customerSdiCode: 'abc1234', customerPec: 'x@pec.example' })));
    expect(doc.FatturaElettronicaHeader.DatiTrasmissione.CodiceDestinatario).toBe('ABC1234');
    expect(doc.FatturaElettronicaHeader.DatiTrasmissione.PECDestinatario).toBeUndefined();
  });

  it('refuses a malformed SDI code and a public-body (6 character) code', () => {
    expect(refusal(() => generateFatturaPaXml(invoice(), opts({ customerSdiCode: 'AB-12' })))).toBe('fatturapa_sdi_code_invalid');
    expect(refusal(() => generateFatturaPaXml(invoice(), opts({ customerSdiCode: 'UFABCD' })))).toBe('fatturapa_public_administration');
  });

  it('sends a foreign buyer to XXXXXXX with its VAT number and CAP 00000', () => {
    const doc = parse(
      generateFatturaPaXml(
        invoice({
          customer: {
            legalName: 'Beispiel GmbH',
            dic: 'DE123456789',
            address: { street: 'Musterweg 1', city: 'München', postalCode: '80331', countryCode: 'DE' },
          },
        }),
        opts()
      )
    );
    expect(doc.FatturaElettronicaHeader.DatiTrasmissione.CodiceDestinatario).toBe(SDI_CODE_FOREIGN);
    const buyer = doc.FatturaElettronicaHeader.CessionarioCommittente;
    expect(buyer.DatiAnagrafici.IdFiscaleIVA).toEqual({ IdPaese: 'DE', IdCodice: '123456789' });
    expect(buyer.Sede.CAP).toBe('00000');
    expect(buyer.Sede.Comune).toBe('München');
  });

  it('gives a foreign private buyer the generic id', () => {
    const doc = parse(
      generateFatturaPaXml(
        invoice({ customer: { legalName: 'Jan Novák', address: { street: 'Dlouhá 1', city: 'Brno', postalCode: '60200', countryCode: 'CZ' } } }),
        opts()
      )
    );
    expect(doc.FatturaElettronicaHeader.CessionarioCommittente.DatiAnagrafici.IdFiscaleIVA).toEqual({ IdPaese: 'CZ', IdCodice: '99999999999' });
    expect(doc.FatturaElettronicaHeader.CessionarioCommittente.DatiAnagrafici.Anagrafica.Denominazione).toBe('Jan Novák');
  });

  it('identifies an Italian private buyer by codice fiscale only (00417)', () => {
    const person = invoice({ customer: { legalName: 'Laura Bianchi', dic: `IT${BUYER_VAT}`, address: invoice().customer.address } });
    expect(refusal(() => generateFatturaPaXml({ ...person, customer: { ...person.customer, dic: undefined } }, opts({ customerIsPerson: true })))).toBe(
      'fatturapa_customer_id_missing'
    );
    const doc = parse(generateFatturaPaXml(person, opts({ customerIsPerson: true, customerCodiceFiscale: PERSON_CF })));
    const data = doc.FatturaElettronicaHeader.CessionarioCommittente.DatiAnagrafici;
    expect(data.CodiceFiscale).toBe(PERSON_CF);
    expect(data.IdFiscaleIVA).toBeUndefined();
  });

  it('refuses an invalid codice fiscale', () => {
    expect(refusal(() => generateFatturaPaXml(invoice(), opts({ customerCodiceFiscale: 'BNCLRA90A41H501A' })))).toBe('fatturapa_customer_codice_fiscale_invalid');
  });

  it('refuses a seller without an Italian Partita IVA', () => {
    const s = invoice().supplier;
    expect(refusal(() => generateFatturaPaXml(invoice({ supplier: { ...s, dic: undefined } }), opts()))).toBe('fatturapa_supplier_vat_missing');
    expect(refusal(() => generateFatturaPaXml(invoice({ supplier: { ...s, dic: 'DE123456789' } }), opts()))).toBe('fatturapa_supplier_vat_missing');
  });

  it('refuses the seller as its own buyer (00471)', () => {
    const c = invoice().customer;
    expect(refusal(() => generateFatturaPaXml(invoice({ customer: { ...c, dic: SELLER_VAT } }), opts()))).toBe('fatturapa_customer_is_supplier');
  });

  it('refuses an Italian address without a valid CAP', () => {
    const s = invoice().supplier;
    expect(refusal(() => generateFatturaPaXml(invoice({ supplier: { ...s, address: { ...s.address, postalCode: '4012' } } }), opts()))).toBe(
      'fatturapa_supplier_cap_invalid'
    );
  });

  it('refuses a number without a digit (00425) and a bad progressive', () => {
    expect(refusal(() => generateFatturaPaXml(invoice({ invoiceNumber: 'ABC' }), opts()))).toBe('fatturapa_number_without_digit');
    expect(refusal(() => generateFatturaPaXml(invoice(), opts({ progressive: '123456' })))).toBe('fatturapa_progressive_invalid');
  });
});

describe('generateFatturaPaXml – lines and VAT', () => {
  it('writes lines with percent rates and one summary per rate', () => {
    const body = parse(generateFatturaPaXml(invoice(), opts())).FatturaElettronicaBody;
    const doc = body.DatiGenerali.DatiGeneraliDocumento;
    expect(doc.TipoDocumento).toBe('TD01');
    expect(doc.Divisa).toBe('EUR');
    expect(doc.Numero).toBe('2027/15');
    expect(doc.ImportoTotaleDocumento).toBe('245.60');
    expect(doc.DatiBollo).toBeUndefined();
    const [a, b] = body.DatiBeniServizi.DettaglioLinee;
    expect(a).toMatchObject({ NumeroLinea: '1', Quantita: '3.00', UnitaMisura: 'h', PrezzoUnitario: '60.00', PrezzoTotale: '180.00', AliquotaIVA: '22.00' });
    expect(b).toMatchObject({ PrezzoTotale: '25.00', AliquotaIVA: '4.00' });
    expect(a.Natura).toBeUndefined();
    expect(body.DatiBeniServizi.DatiRiepilogo).toEqual([
      { AliquotaIVA: '22.00', ImponibileImporto: '180.00', Imposta: '39.60', EsigibilitaIVA: 'I' },
      { AliquotaIVA: '4.00', ImponibileImporto: '25.00', Imposta: '1.00', EsigibilitaIVA: 'I' },
    ]);
  });

  it('pays by bank transfer with the IBAN', () => {
    const pay = parse(generateFatturaPaXml(invoice(), opts())).FatturaElettronicaBody.DatiPagamento;
    expect(pay.CondizioniPagamento).toBe('TP02');
    expect(pay.DettaglioPagamento).toMatchObject({
      ModalitaPagamento: 'MP05',
      DataScadenzaPagamento: '2027-02-24',
      ImportoPagamento: '245.60',
      IBAN: 'IT60X0542811101000000123456',
    });
    const cash = parse(generateFatturaPaXml(invoice(), opts({ paymentMethod: 'cash', prepaidAmount: 45.6 }))).FatturaElettronicaBody.DatiPagamento;
    expect(cash.DettaglioPagamento.ModalitaPagamento).toBe('MP01');
    expect(cash.DettaglioPagamento.ImportoPagamento).toBe('200.00');
    expect(cash.DettaglioPagamento.IBAN).toBeUndefined();
  });

  it('keeps PrezzoTotale = PrezzoUnitario × Quantita within a cent (00423)', () => {
    const body = parse(
      generateFatturaPaXml(
        invoice({ lineItems: [{ description: 'Energia', quantity: 1234.567, unitPriceWithoutVat: 0.123456789, vatRate: 'base', vatRatePercent: 22 }] }),
        opts()
      )
    ).FatturaElettronicaBody;
    const line = body.DatiBeniServizi.DettaglioLinee[0];
    expect(line.Quantita).toBe('1234.567');
    expect(line.PrezzoUnitario).toBe('0.12345679');
    expect(Math.abs(Number(line.PrezzoTotale) - Number(line.Quantita) * Number(line.PrezzoUnitario))).toBeLessThanOrEqual(0.01);
    const sum = body.DatiBeniServizi.DatiRiepilogo[0];
    // 00421: Imposta = Imponibile × rate.
    expect(Math.abs(Number(sum.Imposta) - (Number(sum.ImponibileImporto) * 22) / 100)).toBeLessThanOrEqual(0.01);
  });

  it('writes a discount as a positive quantity at a negative price', () => {
    const line = parse(
      generateFatturaPaXml(
        invoice({ lineItems: [...invoice().lineItems, { description: 'Sconto', quantity: 1, unitPriceWithoutVat: -20, vatRate: 'base', vatRatePercent: 22 }] }),
        opts()
      )
    ).FatturaElettronicaBody.DatiBeniServizi.DettaglioLinee[2];
    expect(line).toMatchObject({ Quantita: '1.00', PrezzoUnitario: '-20.00', PrezzoTotale: '-20.00' });
  });

  it('writes a credit note as TD04 with positive amounts and the corrected invoice', () => {
    const body = parse(
      generateFatturaPaXml(
        invoice({ lineItems: [{ description: 'Storno consulenza', quantity: -1, unitPriceWithoutVat: 100, vatRate: 'base', vatRatePercent: 22 }] }),
        opts({ documentType: 'credit_note', precedingInvoice: { number: '2027/9', issueDate: '2027-01-20' } })
      )
    ).FatturaElettronicaBody;
    expect(body.DatiGenerali.DatiGeneraliDocumento.TipoDocumento).toBe('TD04');
    expect(body.DatiGenerali.DatiGeneraliDocumento.ImportoTotaleDocumento).toBe('122.00');
    expect(body.DatiGenerali.DatiFattureCollegate).toEqual({ IdDocumento: '2027/9', Data: '2027-01-20' });
    expect(body.DatiBeniServizi.DettaglioLinee[0]).toMatchObject({ Quantita: '1.00', PrezzoTotale: '100.00' });
  });

  it('refuses a credit note without the corrected invoice', () => {
    expect(refusal(() => generateFatturaPaXml(invoice(), opts({ documentType: 'credit_note' })))).toBe('fatturapa_preceding_missing');
  });
});

describe('generateFatturaPaXml – Natura and bollo', () => {
  const forfettario = (amount: number) =>
    invoice({
      supplier: { ...invoice().supplier, isVatPayer: false },
      lineItems: [{ description: 'Progetto grafico', quantity: 1, unitPriceWithoutVat: amount, vatRate: 'zero', vatRatePercent: 0 }],
    });

  it('writes a forfettario invoice as RF19 with N2.2 and its legal reference', () => {
    const doc = parse(generateFatturaPaXml(forfettario(500), opts()));
    expect(doc.FatturaElettronicaHeader.CedentePrestatore.DatiAnagrafici.RegimeFiscale).toBe('RF19');
    const body = doc.FatturaElettronicaBody;
    expect(body.DatiBeniServizi.DettaglioLinee[0]).toMatchObject({ AliquotaIVA: '0.00', Natura: 'N2.2' });
    const sum = body.DatiBeniServizi.DatiRiepilogo[0];
    expect(sum).toMatchObject({ AliquotaIVA: '0.00', Natura: 'N2.2', ImponibileImporto: '500.00', Imposta: '0.00' });
    expect(sum.RiferimentoNormativo).toMatch(/190\/2014/);
    expect(sum.EsigibilitaIVA).toBeUndefined();
  });

  it('writes RF01 for a VAT payer', () => {
    expect(parse(generateFatturaPaXml(invoice(), opts())).FatturaElettronicaHeader.CedentePrestatore.DatiAnagrafici.RegimeFiscale).toBe('RF01');
  });

  it('adds the virtual bollo above EUR 77.47 outside VAT, not at it', () => {
    const above = parse(generateFatturaPaXml(forfettario(77.48), opts())).FatturaElettronicaBody.DatiGenerali.DatiGeneraliDocumento;
    expect(above.DatiBollo).toEqual({ BolloVirtuale: 'SI', ImportoBollo: '2.00' });
    const at = parse(generateFatturaPaXml(forfettario(77.47), opts())).FatturaElettronicaBody.DatiGenerali.DatiGeneraliDocumento;
    expect(at.DatiBollo).toBeUndefined();
  });

  it('converts another currency to euro for the bollo threshold', () => {
    const czk = { ...forfettario(2000), currency: 'CZK' as const, localCurrency: 'EUR' as const, exchangeRate: 0.04 };
    expect(parse(generateFatturaPaXml(czk, opts())).FatturaElettronicaBody.DatiGenerali.DatiGeneraliDocumento.DatiBollo).toEqual({
      BolloVirtuale: 'SI',
      ImportoBollo: '2.00',
    });
    expect(refusal(() => generateFatturaPaXml({ ...czk, exchangeRate: undefined }, opts()))).toBe('fatturapa_exchange_rate_missing');
    // 1000 CZK is 40 EUR: below the threshold although the number is above it.
    const small = { ...forfettario(1000), currency: 'CZK' as const, localCurrency: 'EUR' as const, exchangeRate: 0.04 };
    expect(parse(generateFatturaPaXml(small, opts())).FatturaElettronicaBody.DatiGenerali.DatiGeneraliDocumento.DatiBollo).toBeUndefined();
  });

  it('writes text fields in Latin-1 and maps Greece to GR', () => {
    const description = 'Analýza č. 3 – “návrh”';
    const greek = invoice({
      customer: { legalName: 'Paradeigma AE', dic: 'EL123456789', address: { street: 'Odos 1', city: 'Athina', postalCode: '10431', countryCode: 'EL' } },
      lineItems: [{ description, quantity: 1, unitPriceWithoutVat: 100, vatRate: 'zero', vatRatePercent: 0 }],
    });
    const doc = parse(generateFatturaPaXml(greek, opts({ reverseCharge: true, supplyKind: 'services' })));
    expect(doc.FatturaElettronicaBody.DatiBeniServizi.DettaglioLinee[0].Descrizione).toBe(fatturaPaText(description, 1000));
    expect(doc.FatturaElettronicaBody.DatiBeniServizi.DettaglioLinee[0].Descrizione).not.toContain('č');
    expect(doc.FatturaElettronicaHeader.CessionarioCommittente.Sede.Nazione).toBe('GR');
    expect(doc.FatturaElettronicaHeader.CessionarioCommittente.DatiAnagrafici.IdFiscaleIVA.IdPaese).toBe('GR');
  });

  const eu = () =>
    invoice({
      customer: { legalName: 'Beispiel GmbH', dic: 'DE123456789', address: { street: 'Musterweg 1', city: 'Berlin', postalCode: '10115', countryCode: 'DE' } },
      lineItems: [{ description: 'Sviluppo software', quantity: 10, unitPriceWithoutVat: 50, vatRate: 'zero', vatRatePercent: 0 }],
    });

  it('needs to know services or goods for a supply abroad', () => {
    expect(refusal(() => generateFatturaPaXml(eu(), opts({ reverseCharge: true })))).toBe('fatturapa_supply_kind_required');
  });

  it('writes EU services as N2.1 with bollo, EU goods as N3.2 without', () => {
    const services = parse(generateFatturaPaXml(eu(), opts({ reverseCharge: true, supplyKind: 'services' }))).FatturaElettronicaBody;
    expect(services.DatiBeniServizi.DatiRiepilogo[0]).toMatchObject({ Natura: 'N2.1' });
    expect(services.DatiBeniServizi.DatiRiepilogo[0].RiferimentoNormativo).toMatch(/7-ter/);
    expect(services.DatiGenerali.DatiGeneraliDocumento.DatiBollo).toBeDefined();
    const goods = parse(generateFatturaPaXml(eu(), opts({ reverseCharge: true, supplyKind: 'goods' }))).FatturaElettronicaBody;
    expect(goods.DatiBeniServizi.DatiRiepilogo[0]).toMatchObject({ Natura: 'N3.2' });
    expect(goods.DatiGenerali.DatiGeneraliDocumento.DatiBollo).toBeUndefined();
  });

  it('writes goods to a non-EU buyer as an export (N3.1)', () => {
    const ch = eu();
    ch.customer = { legalName: 'Esempio SA', address: { street: 'Rue Fictive 1', city: 'Genève', postalCode: '1201', countryCode: 'CH' } };
    const body = parse(generateFatturaPaXml(ch, opts({ supplyKind: 'goods' }))).FatturaElettronicaBody;
    expect(body.DatiBeniServizi.DettaglioLinee[0].Natura).toBe('N3.1');
  });

  it('refuses domestic reverse charge (N6.x unknown) and a domestic 0 % line', () => {
    expect(refusal(() => generateFatturaPaXml(invoice(), opts({ reverseCharge: true, supplyKind: 'services' })))).toBe('fatturapa_domestic_reverse_charge');
    const zero = invoice({ lineItems: [{ description: 'Prestazione esente', quantity: 1, unitPriceWithoutVat: 100, vatRate: 'zero', vatRatePercent: 0 }] });
    expect(refusal(() => generateFatturaPaXml(zero, opts()))).toBe('fatturapa_zero_rate_natura');
  });
});

describe('fatturaPaText', () => {
  it('keeps Latin-1 (à, ý), strips other accents (ž, ť, ů) and maps dashes', () => {
    expect(fatturaPaText('Città – Žluťoučký kůň', 100)).toBe('Città - Zlutoucký kun');
    expect(fatturaPaText('Città', 100, true)).toBe('Citta');
    expect(fatturaPaText('a\nb\tc', 100)).toBe('a b c');
    expect(fatturaPaText('日本', 100)).toBe('??');
    expect(fatturaPaText('x'.repeat(90), 80)).toHaveLength(80);
  });
});

describe('normalizeFatturaPaRecipient', () => {
  it('normalises the codice fiscale, SDI code and PEC and drops empty ones', () => {
    expect(normalizeFatturaPaRecipient({ tax: PERSON_CF.toLowerCase(), sdi: ' abc 1234 ', pec: ' fatture@pec.example.it ' })).toEqual({
      ok: true,
      value: { tax: PERSON_CF, sdi: 'ABC1234', pec: 'fatture@pec.example.it' },
    });
    expect(normalizeFatturaPaRecipient({ tax: '', sdi: ' ', pec: '' })).toEqual({ ok: true, value: {} });
  });

  it('names the first invalid value', () => {
    expect(normalizeFatturaPaRecipient({ tax: 'BNCLRA90A41H501X' })).toEqual({ ok: false, invalid: 'tax' });
    expect(normalizeFatturaPaRecipient({ sdi: 'ABC12' })).toEqual({ ok: false, invalid: 'sdi' });
    expect(normalizeFatturaPaRecipient({ sdi: 'ABC12345' })).toEqual({ ok: false, invalid: 'sdi' });
    expect(normalizeFatturaPaRecipient({ pec: 'not-an-address' })).toEqual({ ok: false, invalid: 'pec' });
  });
});
