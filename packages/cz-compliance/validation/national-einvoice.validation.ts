/**
 * National e-invoices the company uploads itself:
 *
 * - FatturaPA (FPR12) against the official XSD, both v1.2.3 (in force) and
 *   v1.2.4 (from 2027-01-11). The SdI's own checks (codes 00xxx) have no
 *   published machine-readable form, so they are covered by the unit tests.
 * - RO e-Factura (CIUS-RO) against the UBL 2.1 XSD and the CEN EN 16931
 *   schematron. The CIUS-RO schematron is published only on
 *   mfinante.gov.ro, which was unreachable (TLS errors) when this was built;
 *   its rules are covered by `checkCiusRo` and the unit tests instead.
 *
 * All parties are fictitious. Run with `validate:peppol` (same config).
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { itCodiceFiscaleCheckChar } from '../src/countries/it/tax-ids.js';
import { generateFatturaPaXml, type FatturaPaOptions } from '../src/fatturapa-generator.js';
import type { IsdocInvoiceInput } from '../src/isdoc-generator.js';
import { generateCiusRoXml, type CiusRoOptions } from '../src/ubl-cius-ro.js';
import {
  parseSvrl,
  prepareFatturaPaSchemas,
  prepareValidator,
  validateAgainstSchema,
  validateDirectory,
  validateXsd,
  type FatturaPaSchemaVersion,
  type SvrlFinding,
  type XsdError
} from './artefacts.js';

const here = dirname(fileURLToPath(import.meta.url));
const cacheDir = join(here, '.cache');
const workDir = join(cacheDir, 'run-national');

const SELLER_VAT = '12345670587';
const BUYER_VAT = '76543210157';
const PERSON_CF = 'BNCLRA90A41H501' + itCodiceFiscaleCheckChar('BNCLRA90A41H501');

function itInvoice(overrides: Partial<IsdocInvoiceInput> = {}): IsdocInvoiceInput {
  return {
    invoiceNumber: '2027/15',
    issueDate: '2027-02-10',
    dueDate: '2027-02-24',
    taxableSupplyDate: '2027-02-10',
    currency: 'EUR',
    localCurrency: 'EUR',
    supplier: {
      legalName: 'Studio Prova S.r.l.',
      dic: `IT${SELLER_VAT}`,
      isVatPayer: true,
      address: { street: 'Via Esempio 12', city: 'Bologna', postalCode: '40121', countryCode: 'IT' },
      email: 'amministrazione@studio-prova.example'
    },
    customer: {
      legalName: 'Cliente Finto S.p.A.',
      dic: `IT${BUYER_VAT}`,
      isVatPayer: true,
      address: { street: 'Corso Immaginario 3', city: 'Torino', postalCode: '10121', countryCode: 'IT' }
    },
    lineItems: [
      { description: 'Consulenza – analisi “preliminare”', quantity: 3, unit: 'h', unitPriceWithoutVat: 60, vatRate: 'base', vatRatePercent: 22 },
      { description: 'Libro tecnico', quantity: 2, unit: 'ks', unitPriceWithoutVat: 12.5, vatRate: 'reduced', vatRatePercent: 4 }
    ],
    totals: { totalWithoutVat: 205, totalVat: 40.6, totalWithVat: 245.6, vatRecapitulation: [] },
    bankAccount: { iban: 'IT60 X054 2811 1010 0000 0123 456' },
    note: 'Grazie per la collaborazione.',
    ...overrides
  };
}

const germanBuyer = {
  legalName: 'Beispiel GmbH',
  dic: 'DE123456789',
  isVatPayer: true,
  address: { street: 'Musterweg 1', city: 'München', postalCode: '80331', countryCode: 'DE' }
};

const IT_FIXTURES: { name: string; input: IsdocInvoiceInput; options: FatturaPaOptions }[] = [
  { name: 'it-domestic-b2b', input: itInvoice(), options: { progressive: '00001', customerSdiCode: 'ABC1234' } },
  {
    name: 'it-private-person-pec',
    input: itInvoice({ customer: { legalName: 'Laura Bianchi', address: { street: 'Via Finta 1', city: 'Roma', postalCode: '00184', countryCode: 'IT' } } }),
    options: { progressive: '00002', customerIsPerson: true, customerCodiceFiscale: PERSON_CF, customerPec: 'laura@pec.esempio.example' }
  },
  {
    name: 'it-eu-services-reverse-charge',
    input: itInvoice({ customer: germanBuyer, lineItems: [{ description: 'Sviluppo software', quantity: 10, unit: 'h', unitPriceWithoutVat: 80, vatRate: 'base', vatRatePercent: 0 }] }),
    options: { progressive: '00003', reverseCharge: true, supplyKind: 'services' }
  },
  {
    name: 'it-export-goods-usd',
    input: itInvoice({
      currency: 'USD',
      exchangeRate: 0.92,
      customer: { legalName: 'Sample Corp', address: { street: '1 Example Ave', city: 'Springfield', postalCode: '62701', countryCode: 'US' } },
      lineItems: [{ description: 'Macchinario', quantity: 1, unit: 'ks', unitPriceWithoutVat: 1500, vatRate: 'zero', vatRatePercent: 0 }]
    }),
    options: { progressive: '00004', supplyKind: 'goods' }
  },
  {
    name: 'it-forfettario-bollo',
    input: itInvoice({
      supplier: { ...itInvoice().supplier, isVatPayer: false },
      lineItems: [{ description: 'Lezioni private', quantity: 5, unit: 'h', unitPriceWithoutVat: 40, vatRate: 'zero', vatRatePercent: 0 }]
    }),
    options: { progressive: '00005', supplierCodiceFiscale: PERSON_CF }
  },
  {
    name: 'it-credit-note',
    input: itInvoice({ invoiceNumber: 'NC-2027/2', lineItems: [{ description: 'Storno consulenza', quantity: -1, unit: 'h', unitPriceWithoutVat: 60, vatRate: 'base', vatRatePercent: 22 }] }),
    options: { progressive: '00006', documentType: 'credit_note', precedingInvoice: { number: '2027/15', issueDate: '2027-02-10' } }
  }
];

function roInvoice(overrides: Partial<IsdocInvoiceInput> = {}): IsdocInvoiceInput {
  return {
    invoiceNumber: 'FCT-2027-0042',
    issueDate: '2027-03-01',
    dueDate: '2027-03-31',
    taxableSupplyDate: '2027-03-01',
    currency: 'RON',
    localCurrency: 'RON',
    supplier: {
      legalName: 'Exemplu Software SRL',
      ico: '11223344',
      dic: 'RO11223344',
      isVatPayer: true,
      address: { street: 'Strada Fictivă 10', city: 'Cluj-Napoca', postalCode: '400001', countryCode: 'RO' }
    },
    customer: {
      legalName: 'Client Inventat SA',
      ico: '55667788',
      dic: 'RO55667788',
      isVatPayer: true,
      address: { street: 'Bulevardul Imaginar 5', city: 'București', postalCode: '030167', countryCode: 'RO' }
    },
    lineItems: [{ description: 'Servicii de consultanță', quantity: 4, unit: 'h', unitPriceWithoutVat: 250, vatRate: 'base', vatRatePercent: 21 }],
    totals: { totalWithoutVat: 1000, totalVat: 210, totalWithVat: 1210, vatRecapitulation: [] },
    bankAccount: { iban: 'RO49 AAAA 1B31 0075 9384 0000' },
    ...overrides
  };
}

const RO_FIXTURES: { name: string; input: IsdocInvoiceInput; options: CiusRoOptions }[] = [
  { name: 'ro-domestic-b2b', input: roInvoice(), options: {} },
  { name: 'ro-eur-invoice', input: roInvoice({ currency: 'EUR', exchangeRate: 5.0915 }), options: {} },
  {
    name: 'ro-private-person',
    input: roInvoice({ customer: { legalName: 'Ion Popescu', address: { street: 'Strada Lungă 7', city: 'Iași', postalCode: '700259', countryCode: 'RO' } } }),
    options: { customerIsPerson: true }
  },
  {
    name: 'ro-non-vat-seller',
    input: roInvoice({
      supplier: { legalName: 'Exemplu PFA', ico: '11223344', isVatPayer: false, address: { street: 'Strada Fictivă 10', city: 'Cluj-Napoca', postalCode: '400001', countryCode: 'RO' } },
      lineItems: [{ description: 'Traduceri', quantity: 2, unit: 'ks', unitPriceWithoutVat: 300, vatRate: 'zero', vatRatePercent: 0 }],
      totals: { totalWithoutVat: 600, totalVat: 0, totalWithVat: 600, vatRecapitulation: [] }
    }),
    options: {}
  },
  {
    name: 'ro-credit-note',
    input: roInvoice({ invoiceNumber: 'STORNO-2027-3', lineItems: [{ description: 'Stornare consultanță', quantity: -1, unit: 'h', unitPriceWithoutVat: 250, vatRate: 'base', vatRatePercent: 21 }] }),
    options: { documentType: 'credit_note', precedingInvoice: { number: 'FCT-2027-0042', issueDate: '2027-03-01' } }
  }
];

const firstIt = () => generateFatturaPaXml(IT_FIXTURES[0]!.input, IT_FIXTURES[0]!.options);
const firstRo = () => generateCiusRoXml(RO_FIXTURES[0]!.input, RO_FIXTURES[0]!.options);

/** Broken copies that must fail, so a pass means the schema really ran. */
const IT_CONTROLS = [
  { name: 'control-it-no-progressive', xml: () => firstIt().replace(/<ProgressivoInvio>[^<]*<\/ProgressivoInvio>/, '') },
  { name: 'control-it-bad-natura', xml: () => generateFatturaPaXml(IT_FIXTURES[2]!.input, IT_FIXTURES[2]!.options).replace(/<Natura>N2\.1<\/Natura>/g, '<Natura>N9</Natura>') }
];
const RO_CONTROLS = [
  { name: 'control-ro-wrong-payable', xml: () => firstRo().replace(/(<cbc:PayableAmount [^>]*>)[^<]*/, '$11.00'), rule: 'BR-CO-16' }
];

const itErrors = new Map<FatturaPaSchemaVersion, XsdError[]>();
let roXsd: XsdError[] = [];
const roCen = new Map<string, SvrlFinding[]>();

beforeAll(async () => {
  const [validator, schemas] = await Promise.all([prepareValidator(cacheDir), prepareFatturaPaSchemas(cacheDir)]);
  rmSync(workDir, { recursive: true, force: true });
  const itDir = join(workDir, 'it');
  const roDir = join(workDir, 'ro');
  mkdirSync(itDir, { recursive: true });
  mkdirSync(roDir, { recursive: true });

  const itDocs = [...IT_FIXTURES.map((f) => ({ name: f.name, xml: generateFatturaPaXml(f.input, f.options) })), ...IT_CONTROLS.map((c) => ({ name: c.name, xml: c.xml() }))];
  for (const doc of itDocs) writeFileSync(join(itDir, `${doc.name}.xml`), doc.xml);
  for (const version of ['1.2.3', '1.2.4'] as const) {
    itErrors.set(version, validateAgainstSchema(schemas[version], itDocs.map((d) => join(itDir, `${d.name}.xml`))));
  }

  const roDocs = [...RO_FIXTURES.map((f) => ({ name: f.name, xml: generateCiusRoXml(f.input, f.options) })), ...RO_CONTROLS.map((c) => ({ name: c.name, xml: c.xml() }))];
  for (const doc of roDocs) writeFileSync(join(roDir, `${doc.name}.xml`), doc.xml);
  roXsd = validateXsd(validator, roDocs.map((d) => join(roDir, `${d.name}.xml`)));
  const out = join(workDir, 'ro-cen');
  validateDirectory(validator, 'cen', roDir, out);
  for (const doc of roDocs) roCen.set(doc.name, parseSvrl(readFileSync(join(out, `${doc.name}.xml`), 'utf8')));
}, 600_000);

const describeFinding = (f: SvrlFinding) => `[${f.id}] ${f.text} (${f.location})`;
const fatal = (name: string) => (roCen.get(name) ?? []).filter((f) => f.flag === 'fatal');
const errorsOf = (errors: XsdError[], name: string) => errors.filter((e) => e.file === `${name}.xml`).map((e) => `${e.position} ${e.message}`);

describe.each(IT_FIXTURES.map((f) => f.name))('%s', (name) => {
  it.each(['1.2.3', '1.2.4'] as const)('is valid against FatturaPA FPR12 v%s', (version) => {
    expect(errorsOf(itErrors.get(version) ?? [], name)).toEqual([]);
  });
});

describe.each(RO_FIXTURES.map((f) => f.name))('%s', (name) => {
  it('is valid against the UBL 2.1 schema', () => {
    expect(errorsOf(roXsd, name)).toEqual([]);
  });

  it('passes the CEN EN 16931 rules without fatal errors', () => {
    const warnings = (roCen.get(name) ?? []).filter((f) => f.flag !== 'fatal');
    if (warnings.length) console.warn(`${name} warnings:\n  ${warnings.map(describeFinding).join('\n  ')}`);
    expect(fatal(name).map(describeFinding)).toEqual([]);
  });
});

describe('national negative controls', () => {
  it.each(IT_CONTROLS.map((c) => c.name))('%s is rejected by both FatturaPA schemas', (name) => {
    for (const version of ['1.2.3', '1.2.4'] as const) expect(errorsOf(itErrors.get(version) ?? [], name)).not.toEqual([]);
  });

  it.each(RO_CONTROLS)('$name is rejected', (control) => {
    expect(fatal(control.name).map((f) => f.id)).toContain(control.rule);
  });
});
