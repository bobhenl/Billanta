/**
 * ZUGFeRD 2.x / Factur-X 1.0 hybrid invoices: a PDF/A-3b the reader prints,
 * with the CII XML (cii-generator.ts) embedded for the buyer's software.
 *
 * Both specifications are the same since ZUGFeRD 2.1 (FeRD and FNFE-MPE
 * publish them together). What a receiver checks besides the XML:
 *
 * - the file is PDF/A-3 (ISO 19005-3), all fonts embedded, an sRGB output
 *   intent, Info and XMP metadata in step;
 * - the XML is an associated file of the document (catalog /AF) and an
 *   embedded file named `factur-x.xml`, or `xrechnung.xml` for the
 *   XRECHNUNG profile, with an AFRelationship;
 * - the XMP carries the `fx` properties (document type, file name, version,
 *   conformance level) and, because PDF/A only allows known XMP schemas,
 *   their pdfaExtension description.
 *
 * pdfkit writes the PDF/A parts itself (`subset: 'PDF/A-3b'`); this module
 * adds the embedded file and the Factur-X XMP.
 */
import type { CiiProfile } from './cii-generator.js';

export const FACTUR_X_NAMESPACE = 'urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#';

/**
 * `zugferd` (Germany) relates the XML as an "Alternative" representation of
 * the PDF, as the ZUGFeRD 2.x spec asks; `facturx` (France) as "Data",
 * which the French guide prefers.
 */
export type HybridFlavor = 'zugferd' | 'facturx';

export interface HybridInvoiceAttachment {
  /** The CII XML, as generateCiiXml writes it. */
  xml: string;
  profile: CiiProfile;
  flavor: HybridFlavor;
  /** When the XML was made; defaults to now. */
  date?: Date;
}

/** The embedded file's name; receivers look it up by this name. */
export function hybridXmlFileName(profile: CiiProfile): string {
  return profile === 'xrechnung' ? 'xrechnung.xml' : 'factur-x.xml';
}

/** The `fx:ConformanceLevel` value of a profile. */
export function hybridConformanceLevel(profile: CiiProfile): string {
  return profile === 'xrechnung' ? 'XRECHNUNG' : 'EN 16931';
}

const fxProperty = (name: string, description: string) =>
  '<rdf:li rdf:parseType="Resource">' +
  `<pdfaProperty:name>${name}</pdfaProperty:name>` +
  '<pdfaProperty:valueType>Text</pdfaProperty:valueType>' +
  '<pdfaProperty:category>external</pdfaProperty:category>' +
  `<pdfaProperty:description>${description}</pdfaProperty:description>` +
  '</rdf:li>';

/** The XMP `rdf:Description`s a Factur-X / ZUGFeRD PDF needs, to append inside `rdf:RDF`. */
export function facturXXmp(profile: CiiProfile): string {
  return (
    `<rdf:Description rdf:about="" xmlns:fx="${FACTUR_X_NAMESPACE}">` +
    '<fx:DocumentType>INVOICE</fx:DocumentType>' +
    `<fx:DocumentFileName>${hybridXmlFileName(profile)}</fx:DocumentFileName>` +
    '<fx:Version>1.0</fx:Version>' +
    `<fx:ConformanceLevel>${hybridConformanceLevel(profile)}</fx:ConformanceLevel>` +
    '</rdf:Description>' +
    '<rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" ' +
    'xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">' +
    '<pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource">' +
    '<pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>' +
    `<pdfaSchema:namespaceURI>${FACTUR_X_NAMESPACE}</pdfaSchema:namespaceURI>` +
    '<pdfaSchema:prefix>fx</pdfaSchema:prefix>' +
    '<pdfaSchema:property><rdf:Seq>' +
    fxProperty('DocumentFileName', 'The name of the embedded XML document') +
    fxProperty('DocumentType', 'The type of the hybrid document in capital letters, e.g. INVOICE or ORDER') +
    fxProperty('Version', 'The actual version of the standard applying to the embedded XML document') +
    fxProperty('ConformanceLevel', 'The conformance level of the embedded XML document') +
    '</rdf:Seq></pdfaSchema:property>' +
    '</rdf:li></rdf:Bag></pdfaExtension:schemas>' +
    '</rdf:Description>'
  );
}

/**
 * XMP text is written into the metadata stream as is (pdfkit does not
 * escape it), and PDF/A wants the Info dictionary and the XMP to say the
 * same, so the title loses the characters XML would need escaped.
 */
export function xmpSafeText(value: string): string {
  return value.replace(/[<>&]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** pdfkit options that turn a document into PDF/A-3b with Info and XMP in step. */
export function hybridPdfOptions(info: { title: string; creator: string | null }) {
  // Without a credit the PDF keeps pdfkit's own default name, as the plain PDF does.
  const creator = xmpSafeText(info.creator || 'PDFKit');
  return {
    subset: 'PDF/A-3b',
    pdfVersion: '1.7',
    // pdfkit writes Info /Producer "PDFKit" but XMP pdf:Producer from Creator; PDF/A wants them equal.
    info: { Title: xmpSafeText(info.title), Creator: creator, Producer: creator },
  };
}

interface FileCapableDoc {
  file(src: ArrayBuffer, options: object): unknown;
  appendXML(xml: string, newline?: boolean): void;
}

/** Embeds the CII XML and the Factur-X XMP into a pdfkit document made with `hybridPdfOptions`. */
export function embedHybridInvoiceXml(doc: unknown, attachment: HybridInvoiceAttachment): void {
  const target = doc as FileCapableDoc;
  const bytes = new TextEncoder().encode(attachment.xml);
  const date = attachment.date ?? new Date();
  target.file(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, {
    name: hybridXmlFileName(attachment.profile),
    type: 'text/xml',
    description: attachment.flavor === 'zugferd' ? 'ZUGFeRD invoice data' : 'Factur-X invoice data',
    relationship: attachment.flavor === 'zugferd' ? 'Alternative' : 'Data',
    creationDate: date,
    modifiedDate: date,
  });
  target.appendXML(facturXXmp(attachment.profile));
}
