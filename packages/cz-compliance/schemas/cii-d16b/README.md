# UN/CEFACT Cross Industry Invoice D16B (CII)

The XML schema of the CII syntax of EN 16931, used to check `generateCiiXml`
(ZUGFeRD / Factur-X / XRechnung CII) in the backend tests and in
`validate:peppol`. This is the "uncoupled" D16B subset that CEN publishes for
EN 16931 (the same files ZUGFeRD 2.x and Factur-X 1.0 build on). The files are
byte-for-byte copies of the originals.

| File | SHA-256 |
|---|---|
| `CrossIndustryInvoice_100pD16B.xsd` | `b9798aafcba039d0630f0015ffae5092a1758bf924d19d97b6bf0bf9d95f22a0` |
| `CrossIndustryInvoice_QualifiedDataType_100pD16B.xsd` | `a39e0662c31fbdca22237118d6b6bbfa16f69efbd1ee5b23787366349c5b924d` |
| `CrossIndustryInvoice_ReusableAggregateBusinessInformationEntity_100pD16B.xsd` | `cc682d67791ffe16c45320619ff089a1c8f3ad22691fc426e4056f2e67909fe0` |
| `CrossIndustryInvoice_UnqualifiedDataType_100pD16B.xsd` | `5d4ce8a6445caa4b7691f6fba6ad08e312e6a853cd3a422666d121ee2d13ef8c` |

Source: the CEN validation artefacts, tag `validation-1.3.17`, folder
`cii/schema/D16B SCRDM (Subset)/uncoupled clm/CII/uncefact/data/standard/` of
https://github.com/ConnectingEurope/eInvoicing-EN16931. Downloaded on
2026-12-07. The four files import only each other, so nothing is fetched at
test time.

## Licence

The schemas are © UN/CEFACT (2016). Their header allows copying and
distributing them without restriction as long as the copyright notice and
that paragraph stay in, and the files are not modified. They are kept
unchanged here, notice included. The CEN repository they come from is under
EUPL 1.2.

## Updating

EN 16931 stays on D16B until CEN publishes a new syntax binding. If it does,
replace the files from the new CEN tag, update the table and run
`pnpm --filter @faktur/backend test cii` and
`pnpm --filter @faktur/cz-compliance validate:peppol`.
