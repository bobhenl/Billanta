import { describe, expect, it } from "vitest";
import { contactsToCsv, decodeCsvBuffer, mapContactRows, parseCsv } from "./contacts-csv.util";

describe("parseCsv", () => {
  it("detects the delimiter and strips the BOM", () => {
    expect(parseCsv("﻿a;b\r\n1;2\r\n")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsv("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("handles quotes, doubled quotes and newlines inside quotes", () => {
    expect(parseCsv('name;note\n"Alfa; s.r.o.";"řekl ""ahoj""\nnový řádek"')).toEqual([
      ["name", "note"],
      ["Alfa; s.r.o.", 'řekl "ahoj"\nnový řádek'],
    ]);
  });

  it("drops blank lines", () => {
    expect(parseCsv("a;b\n\n1;2\n;\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
});

describe("mapContactRows", () => {
  it("maps faktorio's export headers", () => {
    const rows = parseCsv("name,registration_no,vat_no,street,street2,city,zip,country,main_email\nAlfa s.r.o.,27074358,CZ27074358,Hlavní 1,budova B,Praha,110 00,CZ,a@alfa.cz");
    expect(mapContactRows(rows)).toEqual({
      contacts: [
        {
          line: 2,
          contact: {
            legalName: "Alfa s.r.o.",
            ico: "27074358",
            dic: "CZ27074358",
            email: "a@alfa.cz",
            addressStreet: "Hlavní 1, budova B",
            addressCity: "Praha",
            addressPostalCode: "110 00",
            addressCountry: "CZ",
            internalNote: null,
          },
        },
      ],
      skipped: [],
    });
  });

  it("maps Czech headers regardless of case and diacritics, normalising values", () => {
    const { contacts } = mapContactRows(parseCsv("NAZEV;ič;Dič;e-mail;Země\nBeta;123 456;sk 2020;b@beta.sk, druhy@beta.sk;Slovensko"));
    expect(contacts[0].contact).toMatchObject({ legalName: "Beta", ico: "00123456", dic: "SK2020", email: "b@beta.sk", addressCountry: "SK" });
  });

  it("reports invalid rows with their file line instead of failing", () => {
    const { contacts, skipped } = mapContactRows(parseCsv("Název;IČO;E-mail;Země\n;1;;\nA;12x;;\nB;;nope;\nC;;;Atlantida\nD;;;"));
    expect(skipped).toEqual([
      { line: 2, reason: "missing_name", name: "" },
      { line: 3, reason: "invalid_ico", name: "A" },
      { line: 4, reason: "invalid_email", name: "B" },
      { line: 5, reason: "invalid_country", name: "C" },
    ]);
    expect(contacts).toHaveLength(1);
    expect(contacts[0]).toMatchObject({ line: 6, contact: { legalName: "D", addressCountry: "CZ", ico: null } });
  });

  it("rejects a file without a name column", () => {
    expect(() => mapContactRows(parseCsv("datum;castka\n1.1.;100"))).toThrow("unknown_columns");
  });
});

/**
 * One made-up customer per app, in the header names that app's contact
 * export uses. The company's country is the importing tenant's.
 */
const PRESETS: { app: string; tenant: string; csv: string; expected: Record<string, unknown> }[] = [
  {
    app: "MYOB (cards)",
    tenant: "AU",
    csv: "Co./Last Name,First Name,Addr 1 - Line 1,Addr 1 - Line 2,City,State,Postcode,Country,Addr 1 - Email,A.B.N.\nSmith,Jo,4 Sample St,Unit 2,Ballarat,VIC,3350,Australia,jo@example.com,",
    expected: { legalName: "Jo Smith", addressStreet: "4 Sample St, Unit 2", addressCity: "Ballarat", addressPostalCode: "3350", addressCountry: "AU", email: "jo@example.com" },
  },
  {
    app: "Sage",
    tenant: "GB",
    csv: "Company Name,Main Address Line 1,Main Address Line 2,Main Address Town,Post Code,Country,Main Contact Email,VAT Number\nOakleaf Joinery Ltd,7 Mill Lane,,York,YO1 7HH,GB,office@example.co.uk,",
    expected: { legalName: "Oakleaf Joinery Ltd", addressStreet: "7 Mill Lane", addressCity: "York", addressPostalCode: "YO1 7HH", addressCountry: "GB", email: "office@example.co.uk" },
  },
  {
    app: "Spiris",
    tenant: "SE",
    csv: "Name;InvoiceAddress1;InvoicePostalCode;InvoiceCity;InvoiceCountryCode;Corp.ID no.;VatNumber;EmailAddress\nBjörkdalen AB;Storgatan 3;111 22;Stockholm;SE;;;info@example.se",
    expected: { legalName: "Björkdalen AB", addressStreet: "Storgatan 3", addressCity: "Stockholm", addressPostalCode: "111 22", addressCountry: "SE", email: "info@example.se" },
  },
  {
    app: "QuickBooks Online",
    tenant: "US",
    csv: "Customer,Email Address,Street,City,Zip,Country\nPinecone Design LLC,hello@example.com,12 Elm Street,Portland,97201,United States",
    expected: { legalName: "Pinecone Design LLC", addressStreet: "12 Elm Street", addressCity: "Portland", addressPostalCode: "97201", addressCountry: "US", email: "hello@example.com" },
  },
  {
    app: "Lexware Office",
    tenant: "DE",
    csv: "Firmenname;Vorname;Nachname;Straße 1;PLZ 1;Ort 1;Land 1;E-Mail 1;Umsatzsteuer ID\nMusterbau GmbH;;;Hauptstraße 5;10115;Berlin;Deutschland;info@example.de;",
    expected: { legalName: "Musterbau GmbH", addressStreet: "Hauptstraße 5", addressCity: "Berlin", addressPostalCode: "10115", addressCountry: "DE", email: "info@example.de" },
  },
  {
    app: "sevdesk",
    tenant: "DE",
    csv: "Organisation;Strasse;PLZ;Ort;Land;Umsatzsteuer-ID\nBeispiel Werkstatt UG;Ringweg 9;80331;München;Deutschland;",
    expected: { legalName: "Beispiel Werkstatt UG", addressStreet: "Ringweg 9", addressCity: "München", addressPostalCode: "80331", addressCountry: "DE" },
  },
  {
    app: "FreeFinance",
    tenant: "AT",
    csv: "Firmenname;Straße;Hausnummer;PLZ;Ort;Land;UIDNummer\nAlpenblick KG;Bergstraße;12;6020;Innsbruck;Österreich;",
    expected: { legalName: "Alpenblick KG", addressStreet: "Bergstraße 12", addressCity: "Innsbruck", addressPostalCode: "6020", addressCountry: "AT" },
  },
  {
    app: "AbaNinja",
    tenant: "CH",
    csv: "Unternehmensname;Strasse;PLZ;Ort;Land;MWST-Nr.\nSeeblick GmbH;Seestrasse 4;8001;Zürich;Schweiz;",
    expected: { legalName: "Seeblick GmbH", addressStreet: "Seestrasse 4", addressCity: "Zürich", addressPostalCode: "8001", addressCountry: "CH" },
  },
  {
    app: "Bokio",
    tenant: "SE",
    csv: "Namn;Postadress;Postnummer;Ort;Land;E-post;Organisationsnummer;Momsnummer\nFjällstugan AB;Kungsgatan 1;411 19;Göteborg;Sverige;hej@example.se;;",
    expected: { legalName: "Fjällstugan AB", addressStreet: "Kungsgatan 1", addressCity: "Göteborg", addressPostalCode: "411 19", addressCountry: "SE", email: "hej@example.se" },
  },
  {
    app: "Dinero",
    tenant: "DK",
    csv: "Kontaktnavn;Adresse;Postnummer;By;Landekode;CVR-nummer\nStrandvejens Café ApS;Strandvejen 2;2100;København;DK;",
    expected: { legalName: "Strandvejens Café ApS", addressStreet: "Strandvejen 2", addressCity: "København", addressPostalCode: "2100", addressCountry: "DK" },
  },
  {
    app: "freee",
    tenant: "JP",
    csv: "名前（通称）,正式名称,郵便番号,市区町村・番地,適格請求書発行事業者の登録番号\nサンプル商店,株式会社サンプル商店,100-0001,千代田区1-1,",
    expected: { legalName: "株式会社サンプル商店", addressStreet: "千代田区1-1", addressPostalCode: "100-0001", addressCountry: "JP" },
  },
];

describe.each(PRESETS)("$app contact export", ({ tenant, csv, expected }) => {
  it("maps without help, in the company's country", () => {
    const { contacts, skipped } = mapContactRows(parseCsv(csv), tenant);
    expect(skipped).toEqual([]);
    expect(contacts[0]!.contact).toMatchObject(expected);
  });
});

describe("mapContactRows – IDs abroad", () => {
  it("keeps a foreign company's register number instead of requiring an 8-digit IČO", () => {
    const { contacts } = mapContactRows(parseCsv("Name;Corp.ID no.;Country\nBjörkdalen AB;5560360793;SE"), "SE");
    expect(contacts[0]!.contact.ico).toBeTruthy();
    expect(contacts[0]!.contact.ico).not.toBe("00000000");
  });

  it("does not read the Austrian UID as a register number", () => {
    const { contacts } = mapContactRows(parseCsv("Firmenname;UID;Land\nAlpenblick KG;;AT"), "AT");
    expect(contacts[0]!.contact.ico).toBeNull();
  });
});

describe("contactsToCsv", () => {
  it("round-trips through the importer", () => {
    const csv = contactsToCsv([
      {
        legalName: 'Gama; "nejlepší"',
        ico: "27074358",
        dic: null,
        email: "g@gama.cz",
        addressStreet: "Dlouhá 5",
        addressCity: "Brno",
        addressPostalCode: "60200",
        addressCountry: "CZ",
        isVatPayer: true,
        internalNote: "Platí pozdě; volat;\npaní Nová",
      },
    ]);
    expect(csv.startsWith("﻿Název;IČO;")).toBe(true);
    const { contacts } = mapContactRows(parseCsv(csv));
    expect(contacts[0].contact).toEqual({
      legalName: 'Gama; "nejlepší"',
      ico: "27074358",
      dic: null,
      email: "g@gama.cz",
      addressStreet: "Dlouhá 5",
      addressCity: "Brno",
      addressPostalCode: "60200",
      addressCountry: "CZ",
      internalNote: "Platí pozdě; volat;\npaní Nová",
    });
  });
});

describe("contactsToCsv formula cells", () => {
  it("defuses names that start like a formula", () => {
    const csv = contactsToCsv([
      { legalName: '=HYPERLINK("https://x/","A")', ico: null, dic: null, email: null, addressStreet: null, addressCity: null, addressPostalCode: null, addressCountry: "CZ", isVatPayer: null, internalNote: "@SUM(1)" },
    ]);
    const row = csv.split("\r\n")[1];
    expect(row.startsWith(`"'=HYPERLINK(`)).toBe(true);
    expect(row.endsWith(";'@SUM(1)")).toBe(true);
  });
});

describe("decodeCsvBuffer", () => {
  it("reads UTF-8 and falls back to windows-1250", () => {
    expect(decodeCsvBuffer(Buffer.from("Název", "utf-8"))).toBe("Název");
    // "Název" in windows-1250: á = 0xE1
    expect(decodeCsvBuffer(Buffer.from([0x4e, 0xe1, 0x7a, 0x65, 0x76]))).toBe("Název");
  });
});
