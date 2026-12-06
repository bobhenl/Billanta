# KSeF FA(3) schema (Poland)

The official XML schema of the structured invoice FA(3), used to check
`generateKsefFa3Xml` in tests. The files are byte-for-byte copies of the
originals. Only the main schema was renamed (`schemat.xsd` to
`FA3_schemat.xsd`). Tests point the `http://crd.gov.pl/...` imports at the
local copies in memory, so nothing is downloaded at test time.

| File | Source | SHA-256 |
|---|---|---|
| `FA3_schemat.xsd` | https://crd.gov.pl/wzor/2025/06/25/13775/schemat.xsd | `b646b6b525f51adf1bb2545f111fc8ca6e7aa6dd2f98948f1667d3695c06d958` |
| `StrukturyDanych_v10-0E.xsd` | https://crd.gov.pl/xml/schematy/dziedzinowe/mf/2022/01/05/eD/DefinicjeTypy/StrukturyDanych_v10-0E.xsd | `1137ce6e3c11c2b9ef3f05e4e72d6dcd6b4fa94908ea558f2ba15de0259bb2aa` |
| `ElementarneTypyDanych_v10-0E.xsd` | https://crd.gov.pl/xml/schematy/dziedzinowe/mf/2022/01/05/eD/DefinicjeTypy/ElementarneTypyDanych_v10-0E.xsd | `8a531cb181d3e298d11b28766655ae91fee2d7851440095932ffc82137ed2be1` |
| `KodyKrajow_v10-0E.xsd` | https://crd.gov.pl/xml/schematy/dziedzinowe/mf/2022/01/05/eD/DefinicjeTypy/KodyKrajow_v10-0E.xsd | `1d41a1b3184188f2d20a51d3afde26204dda182ec5dacf018204dcc9870dc644` |

Downloaded on 2026-12-06. Schema `FA (3)`, `wersjaSchemy` `1-0E`, namespace
`http://crd.gov.pl/wzor/2025/06/25/13775/`. Overview and documentation:
https://ksef.podatki.gov.pl/informacje-ogolne-ksef-20/struktura-logiczna-fa-3/

## Licence

The Polish Ministry of Finance publishes these files in the Central Repository
of Electronic Document Templates (CRWDE) as official templates. Under art. 4
pt 2 of the Polish Copyright Act (ustawa z dnia 4 lutego 1994 r. o prawie
autorskim i prawach pokrewnych), official documents, materials, signs and
symbols are not subject to copyright, so they can be copied here unchanged.

## Updating

When the MF publishes a new FA version, download the new files, replace these
ones, update the table and run `pnpm --filter @faktur/backend test ksef`.
