import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  capRegistryHit,
  localNumberAsVatId,
  parseHoujinXml,
  searchCountryRegister,
  splitEeAddress,
} from '../company-registers.js';

// Recorded answers, trimmed to the fields we read. No test talks to a real register.
const GLEIF_ONE = {
  data: [
    {
      attributes: {
        entity: {
          legalName: { name: 'Toyota Motor Corporation' },
          registeredAs: '1800-01-008979',
          legalAddress: { addressLines: ['1 Toyota-cho'], city: 'Toyota', postalCode: '471-8571', country: 'JP' },
        },
      },
    },
  ],
};

type Reply = { status?: number; body: unknown; raw?: boolean };
type Call = { url: string; init: RequestInit };

/** Stubs fetch with one reply per host prefix and records every call. */
function stub(replies: Record<string, Reply>) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const key = Object.keys(replies).find((k) => url.startsWith(k));
      if (!key) throw new Error(`unexpected request ${url}`);
      const r = replies[key]!;
      return new Response(r.raw ? String(r.body) : JSON.stringify(r.body), { status: r.status ?? 200 });
    }),
  );
  return calls;
}

const GLEIF = 'https://api.gleif.org/';
const VIES = 'https://ec.europa.eu/taxation_customs/vies/';

afterEach(() => vi.unstubAllGlobals());

describe('capRegistryHit', () => {
  it('caps lengths, strips control characters and refuses a strange country', () => {
    const hit = capRegistryHit({
      registry: 'EE',
      regNumber: '1'.repeat(80),
      vatId: 'NULL',
      name: `Evil\u0000 ${'x'.repeat(500)}`,
      street: 'Line\nbreak',
      city: null,
      postalCode: '1'.repeat(50),
      country: '<script>',
      isVatPayer: 'yes' as unknown as boolean,
    });
    expect(hit.regNumber).toHaveLength(40);
    expect(hit.vatId).toBeNull();
    expect(hit.name).toHaveLength(200);
    expect(hit.name.startsWith('Evil x')).toBe(true);
    expect(hit.street).toBe('Line break');
    expect(hit.postalCode).toHaveLength(20);
    expect(hit.country).toBe('XX');
    expect(hit.isVatPayer).toBeNull();
  });
});

describe('localNumberAsVatId', () => {
  it('turns a local number into the VAT ID VIES knows', () => {
    expect(localNumberAsVatId('BE', '0202.239.951')).toBe('BE0202239951');
    expect(localNumberAsVatId('BE', '0202.239.952')).toBeNull(); // checksum
    expect(localNumberAsVatId('SE', '202100-5448')).toBe('SE202100544801');
    expect(localNumberAsVatId('GR', '094014201')).toBe('EL094014201');
    expect(localNumberAsVatId('HU', '12345678-1-23')).toBe('HU12345678');
    expect(localNumberAsVatId('EE', '10137319')).toBeNull(); // registrikood, not KMKR
    expect(localNumberAsVatId('ES', 'B12345678')).toBeNull();
  });
});

describe('splitEeAddress', () => {
  it('keeps the street and the town, drops county and district', () => {
    expect(splitEeAddress('Harju maakond, Tallinn, Kristiine linnaosa, Mustamäe tee 3')).toEqual({ street: 'Mustamäe tee 3', city: 'Tallinn' });
  });
});

describe('searchCountryRegister – key-less registers', () => {
  it('EE: name goes to the e-Business Register, liquidated companies are left out', async () => {
    const calls = stub({
      'https://ariregister.rik.ee/': {
        body: {
          data: [
            { reg_code: 10137319, name: 'Telia Eesti AS', status: 'R', legal_address: 'Harju maakond, Tallinn, Lasnamäe linnaosa, Valukoja tn 8', zip_code: '11415' },
            { reg_code: 10000001, name: 'Telia Vana OÜ', status: 'L', legal_address: 'Tartu', zip_code: '50001' },
          ],
        },
      },
    });
    const hits = await searchCountryRegister('EE', 'Telia');
    expect(calls[0]!.url).toBe('https://ariregister.rik.ee/est/api/autocomplete?q=Telia');
    expect(hits).toEqual([
      { registry: 'EE', regNumber: '10137319', vatId: null, name: 'Telia Eesti AS', street: 'Valukoja tn 8', city: 'Tallinn', postalCode: '11415', country: 'EE', isVatPayer: null },
    ]);
  });

  it('EE: a registrikood that fails the pack checksum costs no request', async () => {
    const calls = stub({});
    expect(await searchCountryRegister('EE', '10137318')).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it('LV: a name becomes a prefix tsquery of letters only; a reg. nr a numeric filter', async () => {
    const calls = stub({
      'https://data.gov.lv/': {
        body: {
          result: {
            records: [
              { regcode: 40003032949, name: 'AS "Latvenergo"', address: 'Rīga, Pulkveža Brieža iela 12', index: 1230, terminated: '', closed: ' ' },
              { regcode: 40000000001, name: 'SIA Latvenergo Vecā', address: 'Rīga', index: null, terminated: '2019-01-01', closed: 'L' },
            ],
          },
        },
      },
    });
    const hits = await searchCountryRegister('LV', 'latvenergo (akc');
    const url = new URL(calls[0]!.url);
    expect(url.searchParams.get('q')).toBe(JSON.stringify({ name: 'latvenergo & akc:*' }));
    expect(url.searchParams.get('plain')).toBe('false');
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ registry: 'LV', regNumber: '40003032949', street: 'Pulkveža Brieža iela 12', city: 'Rīga', postalCode: 'LV-1230' });

    await searchCountryRegister('LV', '40003521600');
    expect(new URL(calls[1]!.url).searchParams.get('filters')).toBe('{"regcode":40003521600}');
  });

  it('LT: case-insensitive name filter of active companies, company code exactly', async () => {
    const calls = stub({
      'https://get.data.gov.lt/': { body: { _data: [{ ja_kodas: 121215434, ja_pavadinimas: 'Telia Lietuva, AB', isreg_data: null }] } },
    });
    const hits = await searchCountryRegister('LT', 'Telia "Lietuva"');
    expect(decodeURIComponent(calls[0]!.url)).toContain('?isreg_data=null&ja_pavadinimas.lower().contains("telia lietuva")&select(');
    expect(hits[0]).toMatchObject({ registry: 'LT', regNumber: '121215434', name: 'Telia Lietuva, AB', street: null });

    await searchCountryRegister('LT', '188659752');
    expect(calls[1]!.url).toContain('?ja_kodas=188659752&');
  });

  it('SG: drops deregistered entities and completes a half-typed last word', async () => {
    const records = [
      { uen: '197200078R', entity_name: 'SINGAPORE AIRLINES LIMITED', uen_status_desc: 'Registered', reg_street_name: 'AIRLINE ROAD', reg_postal_code: '819829' },
      { uen: '199999999Z', entity_name: 'SINGAPORE AIRLINES OLD PTE LTD', uen_status_desc: 'Deregistered' },
      { uen: '200000000A', entity_name: 'SINGAPORE TELECOMMUNICATIONS LIMITED', uen_status_desc: 'Registered' },
    ];
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(url);
        const q = new URL(url).searchParams.get('q');
        return new Response(JSON.stringify({ result: { records: q === '{"entity_name":"singapore"}' ? records : [] } }));
      }),
    );
    const hits = await searchCountryRegister('SG', 'singapore airl');
    expect(calls).toHaveLength(2);
    expect(hits).toEqual([
      { registry: 'SG', regNumber: '197200078R', vatId: null, name: 'Singapore Airlines Limited', street: 'Airline Road', city: 'Singapore', postalCode: '819829', country: 'SG', isVatPayer: null },
    ]);
  });

  it('HK: a name prefix; an HTML maintenance page is no result, not an error', async () => {
    const calls = stub({ 'https://data.cr.gov.hk/': { body: '<html>maintenance</html>', raw: true } });
    expect(await searchCountryRegister('HK', 'Kentucky Fried')).toEqual([]);
    const url = new URL(calls[0]!.url);
    expect(url.searchParams.get('query[0][key1]')).toBe('Comp_name');
    expect(url.searchParams.get('query[0][key2]')).toBe('begins_with');
    expect(url.searchParams.get('query[0][key3]')).toBe('Kentucky Fried');

    stub({ 'https://data.cr.gov.hk/': { body: [{ Brn: '00002345', English_Company_Name: 'CLP HOLDINGS LIMITED', Address_of_Registered_Office: '8 LAGUNA VERDE AVENUE, KOWLOON, HONG KONG' }] } });
    expect(await searchCountryRegister('HK', 'CLP')).toEqual([
      { registry: 'HK', regNumber: '00002345', vatId: null, name: 'Clp Holdings Limited', street: '8 Laguna Verde Avenue, Kowloon', city: 'Hong Kong', postalCode: null, country: 'HK', isVatPayer: null },
    ]);
  });

  it('RO: a CUI goes to ANAF with the VAT status; a name goes to GLEIF', async () => {
    const calls = stub({
      'https://webservicesp.anaf.ro/': {
        body: {
          found: [
            {
              date_generale: { cui: 4221306, denumire: 'DEDEMAN SRL', adresa: 'BACĂU', codPostal: '600093' },
              inregistrare_scop_Tva: { scpTVA: true },
              stare_inactiv: { dataRadiere: '' },
              adresa_sediu_social: { sdenumire_Strada: 'STR. ALEXEI TOLSTOI', snumar_Strada: '8', sdenumire_Localitate: 'MUN. BACĂU', scod_Postal: '600093' },
            },
          ],
        },
      },
      [GLEIF]: { body: { data: [] } },
    });
    const hits = await searchCountryRegister('RO', 'RO4221306');
    expect(calls[0]!.init.method).toBe('POST');
    expect(JSON.parse(String(calls[0]!.init.body))[0].cui).toBe(4221306);
    expect(hits[0]).toMatchObject({ registry: 'RO', regNumber: '4221306', vatId: 'RO4221306', name: 'DEDEMAN SRL', street: 'Str. Alexei Tolstoi 8', postalCode: '600093', isVatPayer: true });

    await searchCountryRegister('RO', 'Dedeman');
    expect(calls[1]!.url.startsWith(GLEIF)).toBe(true);
    expect(new URL(calls[1]!.url).searchParams.get('filter[entity.legalAddress.country]')).toBe('RO');
  });

  it('BE and SE: the company number is asked of VIES', async () => {
    const calls = stub({ [VIES]: { body: { isValid: true, name: 'AGENTSCHAP INNOVEREN', address: 'Koning Albert II-laan 35\n1030 Schaarbeek' } } });
    const hits = await searchCountryRegister('BE', '0202.239.951');
    expect(calls[0]!.url).toContain('/ms/BE/vat/0202239951');
    expect(hits[0]).toMatchObject({ registry: 'VIES', vatId: 'BE0202239951', postalCode: '1030', country: 'BE' });

    await searchCountryRegister('SE', '202100-5448');
    expect(calls[1]!.url).toContain('/ms/SE/vat/202100544801');
  });

  it('a country without a register of its own asks GLEIF of that country by name', async () => {
    const calls = stub({ [GLEIF]: { body: { data: [] } } });
    await searchCountryRegister('AE', 'Emirates');
    expect(new URL(calls[0]!.url).searchParams.get('filter[entity.legalAddress.country]')).toBe('AE');
  });
});

describe('searchCountryRegister – keyed registers', () => {
  it('without keys AU, NZ, JP, CA, IE and NL fall back to GLEIF of the country', async () => {
    for (const country of ['AU', 'NZ', 'JP', 'CA', 'IE', 'NL'] as const) {
      const calls = stub({ [GLEIF]: { body: GLEIF_ONE } });
      const hits = await searchCountryRegister(country, 'Toyota Motor');
      expect(calls).toHaveLength(1);
      expect(new URL(calls[0]!.url).searchParams.get('filter[entity.legalAddress.country]')).toBe(country);
      expect(hits[0]!.registry).toBe('GLEIF');
    }
  });

  it('AU: ABN details come as JSONP and keep the GST flag', async () => {
    const calls = stub({
      'https://abr.business.gov.au/': {
        raw: true,
        body: 'callback({"Abn":"51824753556","AbnStatus":"Active","AddressPostcode":"2600","EntityName":"AUSTRALIAN TAXATION OFFICE","Gst":"2000-07-01"})',
      },
    });
    const hits = await searchCountryRegister('AU', '51 824 753 556', { abnGuid: 'guid-1' });
    expect(calls[0]!.url).toContain('/json/AbnDetails.aspx?abn=51824753556&guid=guid-1');
    expect(hits[0]).toMatchObject({ registry: 'AU', regNumber: '51824753556', name: 'Australian Taxation Office', postalCode: '2600', isVatPayer: true });
  });

  it('AU: an ABN with a wrong checksum costs no request', async () => {
    const calls = stub({});
    expect(await searchCountryRegister('AU', '51 824 753 557', { abnGuid: 'g' })).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it('NZ: name search sends the subscription key header', async () => {
    const calls = stub({ 'https://api.business.govt.nz/': { body: { items: [{ nzbn: '9429041234563', entityName: 'Fonterra Co-operative Group Limited' }] } } });
    const hits = await searchCountryRegister('NZ', 'Fonterra', { nzbnKey: 'nz-key' });
    expect((calls[0]!.init.headers as Record<string, string>)['Ocp-Apim-Subscription-Key']).toBe('nz-key');
    expect(new URL(calls[0]!.url).searchParams.get('entity-status')).toBe('Registered');
    expect(hits[0]).toMatchObject({ registry: 'NZ', regNumber: '9429041234563' });
  });

  it('JP: a T-number goes to /num and the XML is mapped, closed corporations dropped', async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?><corporations><count>2</count>
      <corporation><corporateNumber>7000012050002</corporateNumber><name>国税庁</name><prefectureName>東京都</prefectureName><cityName>千代田区</cityName><streetNumber>霞が関３丁目１－１</streetNumber><postCode>1008978</postCode><closeDate></closeDate><latest>1</latest></corporation>
      <corporation><corporateNumber>1000000000000</corporateNumber><name>閉鎖 &amp; Co</name><closeDate>2020-01-01</closeDate><latest>1</latest></corporation>
    </corporations>`;
    const calls = stub({ 'https://api.houjin-bangou.nta.go.jp/': { raw: true, body: xml } });
    const hits = await searchCountryRegister('JP', 'T7000012050002', { houjinAppId: 'app' });
    expect(calls[0]!.url).toContain('/4/num?id=app&number=7000012050002&type=12');
    expect(hits).toEqual([
      { registry: 'JP', regNumber: '7000012050002', vatId: null, name: '国税庁', street: '霞が関３丁目１－１', city: '東京都千代田区', postalCode: '100-8978', country: 'JP', isVatPayer: null },
    ]);
  });

  it('JP: parses entities in names', () => {
    expect(parseHoujinXml('<corporation><corporateNumber>1</corporateNumber><name>A &amp; B</name><latest>1</latest></corporation>')[0]!.name).toBe('A & B');
  });

  it('CA: a corporation number with the user key; a name goes to GLEIF', async () => {
    const calls = stub({
      'https://apigateway-passerelledapi.ised-isde.canada.ca/': {
        body: { corporationNumber: 1234567, corporateName: { legalName: 'Maple Widgets Inc.' }, status: 'active', registeredOffice: { line1: '1 Main St', city: 'Ottawa', subdivision: 'ON', postalCode: 'K1A 0B1', country: 'CA' } },
      },
      [GLEIF]: { body: { data: [] } },
    });
    const hits = await searchCountryRegister('CA', '1234567', { canadaKey: 'ca-key' });
    expect((calls[0]!.init.headers as Record<string, string>).user_key).toBe('ca-key');
    expect(hits[0]).toMatchObject({ registry: 'CA', name: 'Maple Widgets Inc.', street: '1 Main St', city: 'Ottawa ON', postalCode: 'K1A 0B1' });
    await searchCountryRegister('CA', 'Maple Widgets', { canadaKey: 'ca-key' });
    expect(calls[1]!.url.startsWith(GLEIF)).toBe(true);
  });

  it('IE: CRO with basic auth by name; a VAT number goes to VIES', async () => {
    const calls = stub({
      'https://services.cro.ie/': {
        body: [
          { company_num: 123456, company_name: 'MURPHY HOLDINGS LIMITED', company_addr_1: '1 MAIN STREET', company_addr_2: 'CO. CORK', company_status_desc: 'Normal', eircode: 'T12 AB34' },
          { company_num: 99, company_name: 'MURPHY OLD LIMITED', company_status_desc: 'Dissolved' },
        ],
      },
      [VIES]: { body: { isValid: true, name: 'MURPHY HOLDINGS LIMITED', address: '1 MAIN STREET\nCORK' } },
    });
    const hits = await searchCountryRegister('IE', 'Murphy Holdings', { croEmail: 'a@b.ie', croKey: 'k' });
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from('a@b.ie:k').toString('base64')}`);
    expect(new URL(calls[0]!.url).searchParams.get('company_name')).toBe('Murphy Holdings');
    expect(hits).toEqual([
      { registry: 'IE', regNumber: '123456', vatId: null, name: 'Murphy Holdings Limited', street: '1 Main Street', city: 'Cork', postalCode: 'T12 AB34', country: 'IE', isVatPayer: null },
    ]);
    await searchCountryRegister('IE', '6433435F', { croEmail: 'a@b.ie', croKey: 'k' });
    expect(calls[1]!.url).toContain('/ms/IE/vat/6433435F');
  });

  it('NL: KvK search keeps one row per KvK number, head office first', async () => {
    const calls = stub({
      'https://api.kvk.nl/': {
        body: {
          resultaten: [
            { kvkNummer: '12345678', naam: 'Bakkerij Jansen', type: 'nevenvestiging', adres: { binnenlandsAdres: { straatnaam: 'Bijstraat', huisnummer: 2, plaats: 'Delft' } } },
            { kvkNummer: '12345678', naam: 'Bakkerij Jansen B.V.', type: 'hoofdvestiging', adres: { binnenlandsAdres: { straatnaam: 'Hoofdweg', huisnummer: 1, huisletter: 'a', postcode: '2611AB', plaats: 'Delft' } } },
          ],
        },
      },
    });
    const hits = await searchCountryRegister('NL', 'Bakkerij Jansen', { kvkKey: 'kvk' });
    expect((calls[0]!.init.headers as Record<string, string>).apikey).toBe('kvk');
    expect(hits).toEqual([
      { registry: 'NL', regNumber: '12345678', vatId: null, name: 'Bakkerij Jansen B.V.', street: 'Hoofdweg 1a', city: 'Delft', postalCode: '2611AB', country: 'NL', isVatPayer: null },
    ]);
  });

  it('an outage throws, so the caller does not cache it', async () => {
    stub({ 'https://ariregister.rik.ee/': { status: 503, body: {} } });
    await expect(searchCountryRegister('EE', 'Telia')).rejects.toThrow(/503/);
  });
});
