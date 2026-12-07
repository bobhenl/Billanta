/**
 * CII (ZUGFeRD / Factur-X / XRechnung CII) against the official rules:
 *
 * - the UN/CEFACT CII D16B XSD vendored in schemas/cii-d16b;
 * - the CEN EN 16931 CII schematron (both profiles);
 * - the KoSIT XRechnung 3.0.2 CII schematron (the `xrechnung` profile).
 *
 * All parties are fictitious. Run with `validate:peppol` (same config).
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { generateCiiXml, type CiiOptions } from '../src/cii-generator.js';
import type { IsdocInvoiceInput } from '../src/isdoc-generator.js';
import { parseSvrl, prepareCiiValidator, validateAgainstSchema, validateCiiDirectory, type SvrlFinding, type XsdError } from './artefacts.js';

const here = dirname(fileURLToPath(import.meta.url));
const cacheDir = join(here, '.cache');
const workDir = join(cacheDir, 'run-cii');
const XSD = join(here, '../schemas/cii-d16b/CrossIndustryInvoice_100pD16B.xsd');

function deInvoice(overrides: Partial<IsdocInvoiceInput> = {}): IsdocInvoiceInput {
  return {
    invoiceNumber: 'RE-2027-0042',
    issueDate: '2027-03-10',
    dueDate: '2027-03-24',
    taxableSupplyDate: '2027-03-05',
    currency: 'EUR',
    supplier: {
      legalName: 'Muster Webdesign GmbH',
      ico: 'HRB 99999',
      dic: 'DE999999999',
      isVatPayer: true,
      address: { street: 'Beispielweg', houseNumber: '7', city: 'Leipzig', postalCode: '04109', countryCode: 'DE' },
      email: 'rechnung@muster-webdesign.example',
      phone: '+49 341 0000000',
      contactName: 'Erika Beispiel'
    },
    customer: {
      legalName: 'Fiktiv Handels AG',
      dic: 'DE888888888',
      isVatPayer: true,
      address: { street: 'Testallee 3', city: 'Köln', postalCode: '50667', countryCode: 'DE' },
      email: 'einkauf@fiktiv.example'
    },
    lineItems: [
      { description: 'Website-Relaunch', quantity: 10, unit: 'hod', unitPriceWithoutVat: 95, vatRate: 'base', vatRatePercent: 19 },
      { description: 'Fachbuch', quantity: 1, unit: 'ks', unitPriceWithoutVat: 40, vatRate: 'reduced', vatRatePercent: 7 }
    ],
    totals: { totalWithoutVat: 990, totalVat: 183.3, totalWithVat: 1173.3, vatRecapitulation: [] },
    bankAccount: { iban: 'DE02 1203 0000 0000 2020 51', bic: 'BYLADEM1001' },
    note: 'Vielen Dank für Ihren Auftrag.',
    ...overrides
  };
}

const kleinunternehmer = deInvoice({
  supplier: { ...deInvoice().supplier, legalName: 'Erika Beispiel Fotografie e.K.', ico: 'HRA 12345', dic: undefined, isVatPayer: false },
  customer: { ...deInvoice().customer, isVatPayer: false },
  lineItems: [{ description: 'Fotoshooting', quantity: 1, unit: 'ks', unitPriceWithoutVat: 450, vatRate: 'zero', vatRatePercent: 0 }],
  totals: { totalWithoutVat: 450, totalVat: 0, totalWithVat: 450, vatRecapitulation: [] }
});

const FIXTURES: { name: string; input: IsdocInvoiceInput; options: CiiOptions }[] = [
  { name: 'de-b2b-en16931', input: deInvoice(), options: { profile: 'en16931' } },
  { name: 'de-b2b-xrechnung', input: deInvoice({ orderNumber: 'PO-4711' }), options: { profile: 'xrechnung' } },
  { name: 'de-b2g-leitweg', input: deInvoice(), options: { profile: 'xrechnung', leitwegId: '991-33333TEST-33' } },
  { name: 'de-kleinunternehmer', input: kleinunternehmer, options: { profile: 'xrechnung', sellerTaxNumber: '231/123/45678' } },
  {
    name: 'de-reverse-charge-at',
    input: deInvoice({ customer: { ...deInvoice().customer, dic: 'ATU99999999', address: { ...deInvoice().customer.address, city: 'Wien', postalCode: '1010', countryCode: 'AT' } } }),
    options: { profile: 'xrechnung', reverseCharge: true }
  },
  {
    name: 'de-discount-rounding-prepaid',
    input: deInvoice({
      lineItems: [
        { description: 'Beratung', quantity: 3, unit: 'hod', unitPriceWithoutVat: 33.33, vatRate: 'base', vatRatePercent: 19 },
        { description: 'Rabatt', quantity: 1, unit: 'ks', unitPriceWithoutVat: -10, vatRate: 'base', vatRatePercent: 19 }
      ],
      totals: { totalWithoutVat: 89.99, totalVat: 17.1, totalWithVat: 107, vatRecapitulation: [] }
    }),
    options: { profile: 'en16931', prepaidAmount: 50 }
  },
  {
    name: 'de-credit-note',
    input: deInvoice({
      invoiceNumber: 'GS-2027-0003',
      lineItems: [{ description: 'Gutschrift Website-Relaunch', quantity: -2, unit: 'hod', unitPriceWithoutVat: 95, vatRate: 'base', vatRatePercent: 19 }],
      totals: { totalWithoutVat: -190, totalVat: -36.1, totalWithVat: -226.1, vatRecapitulation: [] }
    }),
    options: { profile: 'xrechnung', documentType: 'credit_note', precedingInvoice: { number: 'RE-2027-0042', issueDate: '2027-03-10' } }
  }
];

const first = () => generateCiiXml(FIXTURES[0]!.input, FIXTURES[0]!.options);
const xr = () => generateCiiXml(FIXTURES[1]!.input, FIXTURES[1]!.options);

/** Broken copies that must fail, so a pass means each check really ran. */
const CONTROLS = [
  { name: 'control-wrong-payable', xml: () => first().replace(/<ram:DuePayableAmount>[^<]*/, '<ram:DuePayableAmount>1.00'), set: 'cen' as const, rule: 'BR-CO-16' },
  { name: 'control-no-seller-phone', xml: () => xr().replace(/<ram:TelephoneUniversalCommunication>[\s\S]*?<\/ram:TelephoneUniversalCommunication>/, ''), set: 'xrechnung' as const, rule: 'BR-DE-6' },
  { name: 'control-no-buyer-reference', xml: () => xr().replace(/<ram:BuyerReference>[^<]*<\/ram:BuyerReference>/, ''), set: 'xrechnung' as const, rule: 'BR-DE-15' }
];
/** Element order the XSD must reject. */
const XSD_CONTROL = {
  name: 'control-xsd-order',
  xml: () => first().replace(/(<ram:PaymentReference>[^<]*<\/ram:PaymentReference>)(<ram:InvoiceCurrencyCode>[^<]*<\/ram:InvoiceCurrencyCode>)/, '$2$1')
};

let xsdErrors: XsdError[] = [];
const cen = new Map<string, SvrlFinding[]>();
const kosit = new Map<string, SvrlFinding[]>();

beforeAll(async () => {
  const validator = await prepareCiiValidator(cacheDir);
  rmSync(workDir, { recursive: true, force: true });
  const inDir = join(workDir, 'in');
  mkdirSync(inDir, { recursive: true });
  const docs = [
    ...FIXTURES.map((f) => ({ name: f.name, xml: generateCiiXml(f.input, f.options) })),
    ...CONTROLS.map((c) => ({ name: c.name, xml: c.xml() })),
    { name: XSD_CONTROL.name, xml: XSD_CONTROL.xml() }
  ];
  for (const doc of docs) writeFileSync(join(inDir, `${doc.name}.xml`), doc.xml);
  xsdErrors = validateAgainstSchema(XSD, docs.map((d) => join(inDir, `${d.name}.xml`)));
  for (const [set, map] of [['cen', cen], ['xrechnung', kosit]] as const) {
    const out = join(workDir, set);
    validateCiiDirectory(validator, set, inDir, out);
    for (const doc of docs) {
      const report = join(out, `${doc.name}.xml`);
      if (existsSync(report)) map.set(doc.name, parseSvrl(readFileSync(report, 'utf8')));
    }
  }
}, 600_000);

const describeFinding = (f: SvrlFinding) => `[${f.id}] ${f.text} (${f.location})`;
const fatal = (map: Map<string, SvrlFinding[]>, name: string) => (map.get(name) ?? []).filter((f) => f.flag === 'fatal' || f.flag === 'error');
const errorsOf = (name: string) => xsdErrors.filter((e) => e.file === `${name}.xml`).map((e) => `${e.position} ${e.message}`);

describe.each(FIXTURES)('$name', ({ name, options }) => {
  it('is valid against the CII D16B schema', () => {
    expect(errorsOf(name)).toEqual([]);
  });

  it('passes the CEN EN 16931 CII rules', () => {
    expect(cen.has(name)).toBe(true);
    const warnings = (cen.get(name) ?? []).filter((f) => !fatal(cen, name).includes(f));
    if (warnings.length) console.warn(`${name} CEN warnings:\n  ${warnings.map(describeFinding).join('\n  ')}`);
    expect(fatal(cen, name).map(describeFinding)).toEqual([]);
  });

  it.runIf(options.profile === 'xrechnung')('passes the KoSIT XRechnung CII rules', () => {
    expect(kosit.has(name)).toBe(true);
    const warnings = (kosit.get(name) ?? []).filter((f) => !fatal(kosit, name).includes(f));
    if (warnings.length) console.warn(`${name} KoSIT warnings:\n  ${warnings.map(describeFinding).join('\n  ')}`);
    expect(fatal(kosit, name).map(describeFinding)).toEqual([]);
  });
});

describe('CII negative controls', () => {
  it.each(CONTROLS)('$name is rejected with $rule', (control) => {
    const map = control.set === 'cen' ? cen : kosit;
    expect(fatal(map, control.name).map((f) => f.id)).toContain(control.rule);
  });

  it('rejects elements out of XSD order', () => {
    expect(errorsOf(XSD_CONTROL.name)).not.toEqual([]);
  });
});
