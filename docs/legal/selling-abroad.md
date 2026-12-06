# Prodej Billanty do zahraničí – daně, spotřebitelé, podmínky

Stav ke dni 2026-12-06. Zdroje jsou ověřené k tomuto dni (seznam na konci).

> **Toto není právní ani daňová rada.** Je to rešerše pro majitele, aby
> věděl, na co se ptát. Body označené **[poradce]** musí potvrdit daňový
> poradce (DPH, zahraniční registrace), body **[právník]** advokát
> (obchodní podmínky, spotřebitelské právo).

Výchozí situace: OSVČ v ČR, neplátce DPH, ale **identifikovaná osoba**,
výdajový paušál 60 %, hosting OVH Kanada, platby přes Stripe, předplatné
cca 6–24 EUR měsíčně. Nové země: US, GB, AU, NZ, CA, IE, HK, SG, DE, AT,
NL, SE, DK, FI, EE, LV, LT, LU, MT, CY, CH, LI.

---

## Část 1 – Shrnutí pro majitele (česky)

### Co dnes kód dělá (důležité)

- Placené tarify a doplňky se prodávají **jen firmám**
  (`apps/backend/src/billing/business-buyer.ts`). Česká a slovenská firma
  musí mít platné IČO. Firma z jiné země EU musí mít DIČ (VAT ID), které
  potvrdí VIES. Když VIES neodpovídá, nákup se odmítne.
- **Firma mimo EU si dnes placený tarif nekoupí vůbec** – dostane
  `business_country_unsupported` („zatím prodáváme jen firmám v EU“). Pro
  GB, US, AU, NZ, CA, SG, HK, CH a LI tedy dnes nejde o daň, ale o to, že
  nemohou platit. Zdarma tarif je otevřený všem.
- Stripe Checkout vybírá adresu (`billing_address_collection: required`) a
  nabízí pole na DIČ (`tax_id_collection`), ale **Stripe Tax není zapnutý**
  (`automatic_tax` chybí). Ceny jsou „bez DPH“ a žádná daň se nepřičítá.
- Výsledek kontroly ve VIES se **nikam neukládá** a při obnově předplatného
  se znovu nekontroluje.
- V kódu není nic, co by na faktuře od Billanty (Stripe faktura) psalo
  „daň odvede zákazník“ ani DIČ Billanty. Možná je to nastavené přímo ve
  Stripe Dashboardu – **ověřit**.
- Obchodní podmínky už říkají „jen pro podnikatele (B2B)“, české právo,
  české soudy, žádné daňové poradenství, odpovědnost za obsah dokladů nese
  uživatel a strop náhrady škody = to, co zaplatil za 3 měsíce.

### 1. Daně z vlastního prodeje Billanty

#### EU (IE, DE, AT, NL, SE, DK, FI, EE, LV, LT, LU, MT, CY) – firmy (B2B)

- Místo plnění je u zákazníka. Daň si odvede zákazník (reverse charge).
  Ty DPH nepřičítáš.
- Potřebuješ: **platné DIČ zákazníka ověřené ve VIES** (to už kód dělá),
  uložit si důkaz (datum, výsledek, ideálně číslo dotazu VIES).
- Na faktuře: tvoje DIČ (máš ho jako identifikovaná osoba), DIČ zákazníka
  a text **„daň odvede zákazník“ / „Reverse charge“**. Fakturu vystavit do
  15. dne následujícího měsíce.
- Jako identifikovaná osoba podáváš **souhrnné hlášení** za každý měsíc,
  kdy jsi takovou službu poskytl, do 25. dne dalšího měsíce. **[poradce]**
  – ověř, že to už děláš (i pro dosavadní SK zákazníky).
- Pozor i na opačný směr: služby, které kupuješ ze zahraničí (Stripe z
  Irska, OVH, Google, Anthropic, OpenAI…), si jako identifikovaná osoba
  zdaňuješ sám v ČR (21 %) a **nemáš nárok na odpočet**. To platí už dnes.
  **[poradce]**

#### EU – spotřebitelé a firmy bez DIČ (B2C)

- Dokud tvoje prodeje spotřebitelům do **jiných** zemí EU nepřesáhnou
  **10 000 EUR za rok** (součet všech zemí), je místo plnění v ČR. Protože
  nejsi plátce, DPH neúčtuješ vůbec. Nad 10 000 EUR musíš účtovat DPH země
  zákazníka přes **OSS** (jedno přiznání v ČR za celou EU).
- Identifikovaná osoba na tom nic nemění – to je jen kvůli B2B službám a
  nákupům ze zahraničí. Plátcem v ČR se stáváš podle obratu v ČR
  (2 000 000 Kč za rok, okamžitě při 2 536 500 Kč). **[poradce]**: jestli se
  do obratu počítají služby s místem plnění v cizině (podle Finanční správy
  se od 2025 počítají plnění „v tuzemsku“) a jestli se lze do OSS přihlásit
  jako neplátce.
- Dnes spotřebitelům nic neprodáváš (brána B2B), takže tohle je relevantní
  až kdybys bránu otevřel.

#### Velká Británie (GB)

- Spotřebitelům: zahraniční firma **nemá žádný limit** – musí se k britské
  DPH registrovat **od první prodané koruny**. Proto v GB **neprodávat
  spotřebitelům**.
- Firmám: daň si odvede zákazník. Důkaz: britské VAT číslo. Pokud malá
  firma VAT číslo nemá (limit 90 000 GBP), HMRC dovoluje přijmout jiný důkaz
  podnikání (web, obchodní dokumenty) – je to tvoje rozhodnutí. **[poradce]**:
  jaký důkaz přijmout u živnostníka bez VAT čísla.

#### Austrálie (AU)

- Registrace k GST až od **75 000 AUD** prodejů australským spotřebitelům
  za 12 měsíců. Prodej firmám registrovaným k GST se do limitu nepočítá
  (zákazník dá ABN a prohlásí, že je registrovaný k GST).
- Při tvé velikosti reálně žádná povinnost. Ale firma bez GST registrace se
  pro tento účel bere jako spotřebitel a do limitu se počítá.

#### Nový Zéland (NZ)

- Registrace k GST od **60 000 NZD** za 12 měsíců prodejů NZ zákazníkům.
  Prodej NZ firmám registrovaným k GST se nepočítá – zákazník musí uvést GST
  číslo nebo NZBN, jinak ho máš brát jako neregistrovaného.
- Reálně žádná povinnost.

#### Kanada (CA)

- Zjednodušená registrace k federální GST/HST od **30 000 CAD** za 12
  měsíců prodejů kanadským spotřebitelům (ne firmám registrovaným k GST).
- Québec má vlastní QST se stejným limitem 30 000 CAD. Některé provincie
  (BC, Saskatchewan, Manitoba) mají vlastní PST na software s nižšími
  limity (kolem 10 000 CAD). **[poradce]** až se Kanada rozjede.
- Reálně zatím žádná povinnost, pokud prodáváš firmám.

#### Singapur (SG)

- Registrace jen když **celosvětový obrat > 1 mil. SGD a zároveň** prodej
  singapurským spotřebitelům > 100 000 SGD. Pro tebe žádná povinnost.

#### Švýcarsko a Lichtenštejnsko (CH, LI)

- **Pozor, tady je past.** Elektronické služby (SaaS) neregistrovaným
  zákazníkům ve Švýcarsku zakládají povinnost registrace, jakmile tvůj
  **celosvětový** obrat (ne jen švýcarský) dosáhne **100 000 CHF**. Pak se
  platí švýcarská DPH od prvního franku a je potřeba **daňový zástupce ve
  Švýcarsku**. LI je ve stejném systému DPH.
- „Neregistrovaný zákazník“ je i malá švýcarská firma pod limitem, ne jen
  spotřebitel. Firma registrovaná k MWST si daň odvede sama.
- Dnes jsi pod 100 000 CHF, takže povinnost není. Až se celkové tržby
  Billanty k této částce přiblíží, prodávat ve CH jen firmám s MWST číslem,
  nebo se registrovat. **[poradce]**

#### Hongkong (HK)

- Žádná DPH ani GST. Nic se neřeší.

#### USA (US)

- Neexistuje federální DPH. Každý stát má vlastní sales tax; SaaS je
  zdaněný zhruba ve dvaceti státech, **i pro firmy** (B2B výjimka jako v EU
  tu není).
- Povinnost vzniká až při „ekonomickém nexusu“ v konkrétním státě: většinou
  **100 000 USD** prodejů do toho státu za rok. Některé státy mají ještě
  alternativu **200 transakcí** – a pozor, každá měsíční platba je
  transakce, takže ~17 zákazníků s měsíčním tarifem v jednom takovém státě
  by limit překročilo. Řada států tento test v letech 2024–2026 zrušila,
  ale ne všechny.
- Reálně: dolarový limit nehrozí. Transakční limit hlídat (Stripe Tax ho
  umí hlídat). **[poradce]** až budou v jednom státě desítky zákazníků.

### 2. Co změnit v pokladně (checkout)

1. **Rozšířit bránu B2B na nové země**, jinak tam nikdo nezaplatí. Pro
   každou zemi: jaké číslo chtít a jak ho ověřit (tabulka v části 2).
2. **Ukládat důkaz** o firmě a o zemi zákazníka: DIČ, výsledek a datum
   VIES (číslo dotazu), fakturační adresa a země karty ze Stripe. EU
   pravidla chtějí mít v ruce, kde zákazník je.
3. **DIČ ve Stripe musí být to samé, co prošlo bránou.** Dnes si zákazník
   v Checkoutu může napsat jiné DIČ, než má v nastavení firmy. Lepší je
   DIČ z firmy poslat do Stripe a pole v Checkoutu vypnout.
4. **Text na faktuře**: DIČ Billanty, DIČ zákazníka, „Reverse charge – daň
   odvede zákazník“ pro EU firmy; „mimo předmět české DPH“ pro firmy mimo
   EU.
5. **Stripe Tax** – dává smysl, ale hlavně jako hlídač limitů a
   automatické poznámky o reverse charge. Platí se 0,5 % z transakce **jen
   v zemích, kde jsi registrovaný** k dani. Dokud nejsi registrovaný nikde,
   prakticky neplatíš nic a dostáváš upozornění na limity (USA, CA, AU…).
   Pozor: Stripe Tax neumí rozhodnout, jestli jsi jako identifikovaná osoba
   v ČR „nezaregistrovaný“ – nastavení musí odsouhlasit **[poradce]**.

### 3. Spotřebitelé a obchodní podmínky

- **Doporučení: zůstat jen B2B**, jako teď. Spotřebitel znamená v EU právo
  odstoupit do 14 dnů, v Německu povinné tlačítko „zrušit předplatné“, ve
  Velké Británii od roku 2027 nová pravidla pro předplatné, v GB navíc
  daňová registrace od první prodané koruny. Pro malé SaaS to nemá smysl.
- **Ale pozor, B2B nestačí všude:**
  - **Austrálie:** zákonné záruky (Australian Consumer Law) chrání i
    **firmu**, která kupuje službu za méně než 100 000 AUD. Tyto záruky nejde
    smluvně vyloučit a podmínky nesmí tvrdit, že je vylučují. Malé firmy
    navíc chrání zákaz nepřiměřených podmínek. **[právník]**
  - **Velká Británie:** omezení odpovědnosti vůči firmě musí být
    „přiměřené“ (UCTA 1977), jinak neplatí.
  - **Nový Zéland:** smluvní vyloučení záruk vůči firmě jde, ale musí to
    být výslovně napsané a „fair and reasonable“.
  - **Québec (Kanada):** standardní smlouvy (jako naše podmínky) musí mít
    zákazník z Québecu nejdřív k dispozici **ve francouzštině**. Buď
    francouzský překlad, nebo Québec zatím vynechat. **[právník]**
- **EU Data Act** (platí od 12. 9. 2025, i pro B2B SaaS a i pro malé
  firmy): smlouva musí umožnit přechod k jinému poskytovateli – výpovědní
  lhůta max. 2 měsíce, export dat, přechodné období 30 dní. Od 12. 1. 2027
  nesmí být za přechod žádný poplatek. Naše podmínky mají 30 dní na export –
  **[právník]** zkontrolovat, jestli to stačí. Týká se to i CZ/SK už teď.
- **Rozhodné právo:** české právo a české soudy u firem obecně fungují.
  Ochranu, kterou zákon dané země nedovoluje vyloučit (AU, Québec, GB
  přiměřenost), to ale nepřebije.

#### Ochrana osobních údajů

- **GB:** firma z EU, která cíleně nabízí služby lidem ve Velké Británii,
  má mít **zástupce ve Velké Británii** (UK GDPR čl. 27). Výjimka jen pro
  příležitostné zpracování s nízkým rizikem. Stojí to zhruba stovky GBP
  ročně. **[právník]** jestli výjimka platí.
- **Švýcarsko:** zástupce je potřeba jen když je zpracování současně
  rozsáhlé, pravidelné a s vysokým rizikem. Pro Billantu spíš ne. Zásady
  musí uvádět země, kam data jdou (Kanada, USA – to už je tam).
- **Austrálie:** Privacy Act se netýká firem s obratem do 3 mil. AUD.
  Dnes tedy ne.
- **Nový Zéland:** Privacy Act 2020 platí pro zahraniční firmy bez limitu,
  ale požadavky jsou podobné GDPR. Úniky dat hlásit NZ úřadu.
- **Kanada:** PIPEDA bez limitu, Québec má přísnější zákon 25. Pokud
  plníme GDPR, chybí hlavně kontakt na odpovědnou osobu.
- **Singapur:** PDPA chce jmenovanou kontaktní osobu (DPO) a její kontakt
  ve zásadách.
- **USA (CCPA a další státy):** limity (např. obrat přes ~26 mil. USD nebo
  data 100 000 lidí) – pro Billantu nereálné.
- **HK:** PDPO platí, požadavky jsou mírné.

### 4. Odpovědnost za vytvořené faktury

- Billanta tiskne doklady podle balíčků zemí, které **nekontroloval žádný
  místní účetní** (`supportLevel: 'pack'`). Chyba v sazbě nebo povinném
  údaji = zákazníkovi hrozí doměrek nebo pokuta a bude hledat viníka.
- Podmínky už mají dobrý základ (§ 5 žádné poradenství, § 6 odpovědnost za
  obsah, § 9 strop). Doplnit:
  - výslovně: „pro zemi X jsou sazby, texty a pravidla připravené bez
    kontroly místním odborníkem“ a v aplikaci u každé země štítek úrovně
    podpory;
  - že Billanta **neplní za uživatele žádné hlášení** (UK MTD, US sales
    tax, AU BAS, CA GST, NZ GST, SG InvoiceNow, DE e-faktura od 2027…);
  - výjimku pro zákonná práva, která nejde vyloučit (AU záruky).
- **Souhrny pro přiznání:** mimo CZ/SK nenazývat nic „přiznání“ ani
  „podklad pro přiznání“. Jen „součty DPH z vašich faktur, pro informaci“.
  Jakmile to zní jako hotové přiznání, roste riziko, že tě zákazník nebo
  soud bude brát jako toho, kdo radil.
- **Nová EU směrnice o odpovědnosti za vadné výrobky** (2024/2853, od
  prosince 2026) bere software jako výrobek. Hradí ale škody fyzickým
  osobám a ztrátu dat používaných **neprofesně** – u čistě B2B služby je
  dopad malý. Smluvně ji vyloučit nejde. Další důvod držet B2B bránu.

---

## Part 2 – Developer action list (English)

Ranked by urgency. **MUST** = before taking money from that country.
**LATER** = when a threshold gets close or before marketing the country.

### P0 – must before opening paid plans in any new country

1. **Extend `businessBuyerGap` to non-EU countries.**
   `apps/backend/src/billing/business-buyer.ts` returns
   `business_country_unsupported` for every country outside the EU, so GB,
   US, AU, NZ, CA, SG, HK, CH and LI cannot buy at all. Add per-country rules
   (country stays the tenant's tax country, stored ID in `ico` / `dic` /
   `tax_ids`):

   | Country | Accept as business proof | Verify | Notes |
   |---|---|---|---|
   | EU (IE, DE, AT, NL, SE, DK, FI, EE, LV, LT, LU, MT, CY) | VAT ID | VIES (done) | Keep; required for reverse charge |
   | GB | UK VAT number; or Companies House number + business declaration **[tax advisor: which fallback]** | HMRC "check a VAT number" API; Companies House API | **MUST**: never sell to UK consumers (nil threshold) |
   | AU | ABN + "registered for GST" checkbox | ABR lookup (free GUID) | Non-GST-registered counts toward AUD 75k – fine to accept, low risk |
   | NZ | GST number or NZBN | NZBN API | Same logic, NZD 60k |
   | CA | GST/HST Business Number (RT) | CRA GST/HST registry (manual/none) | Exclude Québec until French terms exist (see P1) |
   | SG | UEN (+ GST reg no. if any) | none required | No obligation below SGD 1M global |
   | CH, LI | UID (CHE-...) with MWST suffix, or LI MWST no. | UID register (CH) | Below CHF 100k worldwide anyone is fine; above it, only MWST-registered buyers or register |
   | HK | Business Registration number | none | No indirect tax |
   | US | EIN or state registration + business declaration | none | Does not change sales tax (no B2B exemption) |

   Add messages for every new code to `cs`, `sk`, `en`.
2. **Persist the evidence.** On each successful check store: ID checked,
   source (VIES/HMRC/ABR…), result, timestamp, VIES consultation number
   (request the `requesterVatNumber` variant to get one), Stripe billing
   address country and card country from the Checkout session. Needed to
   prove the customer's status and location (EU Implementing Regulation
   282/2011, Art. 18 and 24a–24f; HMRC). Currently nothing is saved.
3. **Lock the tax ID used on the Stripe invoice to the verified one.** Both
   `subscription.service.ts` and `addons.service.ts` set
   `tax_id_collection: { enabled: true }`, so the buyer can type a different
   ID in Checkout than the one the gate checked. Instead create/update the
   Stripe customer with `tax_ids` from the tenant and drop the Checkout
   field, or compare in the webhook and flag a mismatch. Also flag when the
   Checkout billing country differs from the tenant's tax country.
4. **Platform invoice wording.** Verify in the Stripe Dashboard (not in
   code) that subscription invoices carry: Billanta's CZ VAT ID (DIČ as
   identified person), the buyer's VAT ID, and for EU B2B "Reverse charge –
   VAT to be accounted for by the recipient (Art. 196 Directive
   2006/112/EC) / daň odvede zákazník". For non-EU: "Outside the scope of
   Czech VAT (place of supply outside the EU)". If missing, set per-customer
   invoice footer or enable Stripe Tax (it adds the reverse-charge note
   itself). Same for bank-transfer proformas/receipts in `bank-transfer.ts`.
5. **Monthly EC Sales List data.** Owner files a souhrnné hlášení for each
   month with EU B2B sales (due on the 25th). Add an admin export: per
   month, per buyer VAT ID, net amount in CZK (ČNB rate), for all EU B2B
   payments (Stripe + GoPay + transfers). **[tax advisor]** confirms format
   and FX rule.

### P1 – must before opening specific countries

6. **GB:** P0 #1 with a strict no-consumer rule. Privacy policy: add a UK
   GDPR Art. 27 representative (name/contact) unless a lawyer confirms the
   exemption; mention UK GDPR and the ICO as an authority.
7. **AU:** terms – add an Australian Consumer Law carve-out ("Nothing in
   these terms excludes rights under the ACL that cannot be excluded;
   where permitted, our liability for failure to meet a consumer guarantee
   is limited to resupplying the service or paying its cost"). The current
   "as is" and cap clauses must not read as excluding the guarantees.
   **[lawyer]**
8. **CA (Québec):** either block tenants with a Québec address (province
   field) or ship a French version of terms and privacy policy first
   (Charter of the French Language, contracts of adhesion). **[lawyer]**
9. **NZ:** terms – a "Consumer Guarantees Act does not apply, the service
   is acquired in trade" clause (CGA s 43 contracting-out) plus fairness
   wording. Privacy: NZ Privacy Act breach-notification line.
10. **SG:** privacy policy – name a data protection contact (PDPA DPO).
11. **CH/LI:** privacy policy – mention the Swiss FADP and FDPIC; the
    country list for transfers (CA, US) is already there.
12. **All new markets – terms text:**
    - Product support level per country: "rates, wording and rules for
      [country] were prepared without review by a local tax professional"
      shown in the app (country picker, settings, invoice form) and
      referenced from terms § 5/6.
    - "Billanta does not file or submit any return or report for you"
      (MTD, US sales tax, BAS, GST, InvoiceNow, e-invoicing mandates).
    - Rename any non-CZ/SK VAT totals view to "VAT totals from your
      invoices (for information)". No "return", "filing", "přiznání".
    - Liability cap: keep it, but add the "except where the law of your
      country does not allow it" carve-out explicitly for AU/NZ/UK.
    - Governing law stays Czech; add English as the binding language for
      non-CZ/SK users (and French for Québec if opened).

### P2 – later / threshold-driven

13. **Stripe Tax for monitoring.** Turn on Stripe Tax with no
    registrations first: it costs 0.5 % only where a registration exists
    (no-code pricing) and gives threshold alerts (US states, CA, AU, NZ,
    SG, EU OSS). Then set `automatic_tax: { enabled: true }` on both
    Checkout sessions and the subscription, with
    `customer_update.address = auto` (already set). **[tax advisor]** must
    sign off the "origin = CZ, not VAT-registered, identified person"
    setup before tax is ever collected.
14. **Re-verify VAT IDs** at least yearly and on any change of `dic`
    (`assertBusinessBuyer` is skipped on renewals); on failure warn the
    tenant and stop the next renewal instead of cutting service at once.
15. **CH worldwide CHF 100k watch.** Admin dashboard figure: total
    worldwide revenue over the last 12 months in CHF. At ~CHF 80k decide:
    register for Swiss VAT (fiscal representative needed) or require
    MWST-registered buyers in CH/LI.
16. **US 200-transaction watch.** Per-state count of paid charges over the
    last 12 months (monthly plans = 12 transactions per customer). Prefer
    yearly billing for US customers. Act when any state passes ~150.
17. **EU B2C / OSS** – only if the B2B gate is ever relaxed: count cross-
    border B2C sales; at EUR 10,000 per year charge destination VAT via
    OSS. Then also: 14-day withdrawal right with consent-to-start wording,
    the EU withdrawal function (Directive 2023/2673), German cancellation
    button (§ 312k BGB), UK DMCC subscription rules (expected 2027).
18. **EU Data Act switching clause** (applies to B2B SaaS now; no switching
    fees from 2027-01-12): terms need max 2 months notice to switch, a
    30-day transition period, a list of exportable data and formats.
    Current terms offer a 30-day export after closure. **[lawyer]**
19. **CA provincial taxes** (QST CAD 30k, BC/SK/MB PST ~CAD 10k): revisit
    with Stripe Tax data once Canada has paying customers.

### Needs a tax advisor or lawyer (summary)

- [tax] Identified-person duties: EC Sales List, self-assessing VAT on
  foreign purchases (Stripe IE, OVH, Google, Anthropic, OpenAI).
- [tax] Whether services with place of supply abroad count toward the CZ
  CZK 2M / 2,536,500 turnover; OSS registration as a non-payer.
- [tax] UK: acceptable business evidence for buyers without a VAT number.
- [tax] Stripe Tax configuration for a CZ identified person.
- [tax] CH: when to register, fiscal representative.
- [lawyer] AU ACL, NZ CGA, UK UCTA wording; Québec French; UK GDPR
  representative; Data Act switching clauses.

---

## Sources (checked 2026-12-06)

- EU OSS / place-of-supply threshold: EU Commission explanatory notes on VAT
  e-commerce rules –
  https://vat-one-stop-shop.ec.europa.eu/system/files/2021-07/vatecommerceexplanatory_notes_28102020_en.pdf ;
  Irish Revenue, electronically supplied services –
  https://www.revenue.ie/en/vat/vat-on-services/electronic-services/vat-and-electronically-supplied-services/index.aspx
- CZ registration thresholds 2025: Finanční správa –
  https://financnisprava.gov.cz/cs/financni-sprava/novinky/novinky-2025/informace-ke-zmenam-v-platcovstvi-dph-2025 ;
  souhrnné hlášení – https://portal.gov.cz/sluzby-vs/podani-souhrnneho-hlaseni-vies-S20032
- GB: VAT Notice 700/1 (NETPs, no threshold) –
  https://www.gov.uk/government/publications/vat-notice-7001-should-i-be-registered-for-vat/vat-notice-7001-should-i-be-registered-for-vat ;
  digital services to consumers (business evidence) –
  https://www.gov.uk/guidance/the-vat-rules-if-you-supply-digital-services-to-private-consumers ;
  VAT Notice 741A – https://www.gov.uk/guidance/vat-place-of-supply-of-services-notice-741a
- AU: ATO, non-resident businesses and GST –
  https://www.ato.gov.au/businesses-and-organisations/international-tax-for-business/gst-for-non-resident-businesses/how-to-charge-gst/if-you-are-a-merchant ;
  ACCC, who is protected (business under AUD 100,000) –
  https://www.accc.gov.au/business/selling-products-and-services/small-business-toolkit/consumer-rights-and-guarantees/who-is-protected
- NZ: IRD, supplying remote services into NZ –
  https://www.ird.govt.nz/gst/gst-for-overseas-businesses/supplying-remote-services-into-new-zealand
- CA: CRA, GST/HST for digital-economy businesses –
  https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/digital-economy.html ;
  register – https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/digital-economy-gsthst/register-gst-hst.html
- SG: IRAS, overseas businesses –
  https://www.iras.gov.sg/taxes/goods-services-tax-(gst)/gst-and-digital-economy/overseas-businesses
- CH/LI: ESTV, foreign businesses (worldwide CHF 100,000) –
  https://www.estv.admin.ch/en/vat-liability-foreign-companies ;
  https://www.estv.admin.ch/dam/estv/en/dokumente/mwst/publikationen/mwst-publ-foreign-businesses-en.pdf.download.pdf/mwst-publ-foreign-businesses-en.pdf
- US: economic nexus and transaction-threshold changes (secondary sources,
  verify with each state's revenue department) –
  https://www.avalara.com/us/en/blog/states-eliminating-economic-nexus-transaction-thresholds.html ;
  https://taxcloud.com/wp-content/uploads/2026/03/2026_Sales_Tax_Nexus_Thresholds_TaxCloud.pdf
- Stripe Tax pricing – https://stripe.com/tax/pricing ;
  https://support.stripe.com/questions/understanding-stripe-tax-pricing
- UK GDPR representative: ICO –
  https://ico.org.uk/for-organisations/data-protection-and-the-eu/data-protection-and-the-eu-in-detail/the-uk-gdpr/uk-representatives
- UK subscription regime timing (secondary) –
  https://www.hoganlovells.com/en/publications/uk-subscription-law-shakeup-new-rules-pushed-to-autumn-2026 ;
  https://brodies.com/insights/commercial-contracts-and-outsourcing/the-dmcca-subscription-contracts-the-timeline-just-got-shorter/
- EU Data Act switching: Bundesnetzagentur fact sheet –
  https://www.bundesnetzagentur.de/EN/Areas/Digitalisation/DataAct/DL/Factsheet4.html
- EU Product Liability Directive 2024/2853 – https://eur-lex.europa.eu/eli/dir/2024/2853/eng

Not verified against a primary source in this pass (treat as pointers):
Canadian provincial PST thresholds, Québec French-contract rule, NZ CGA
s 43, Swiss FADP Art. 14 conditions, AU Privacy Act AUD 3M exemption,
CCPA thresholds, the exact list of US states still using 200 transactions.
