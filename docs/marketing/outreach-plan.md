# Plán oslovení tvůrců na 4 týdny

Stav k 2026-12-05. Patří k [README.md](README.md). Všechno odesílá owner
osobně. Cíl prvního měsíce není hromada registrací, ale zjistit, který
segment odpovídá a co ho zajímá.

## Tracker

Šablona: [outreach-tracker.template.csv](outreach-tracker.template.csv).
Pracovní kopii si ulož do `docs/marketing/private/tracker.csv` (složka je
v `.gitignore`) nebo do Google Sheets ve svém účtu. Do gitu necommituj
nic se jmény a kontakty.

| Sloupec | Co tam patří |
|---|---|
| `id` | číslo řádku z `private/targets.csv`, ať se dá dohledat kontakt |
| `name` | název kanálu, serveru nebo firmy |
| `segment` | youtube, stream, herohero, mc_server, plugin_dev, agency, accountant, media, community |
| `language` | cs, sk, en |
| `channel` | instagram_dm, x_dm, tiktok_dm, linkedin, kick, discord_partner, email, contact_form, community_post |
| `offer` | sponsored mention, affiliate code, beta feedback, content |
| `status` | `to_contact` → `contacted` → `followed_up` → `replied` / `no_reply` → `won` / `lost` / `do_not_contact` |
| `first_contact` | datum první zprávy |
| `follow_up_due` | první kontakt + 8 dní |
| `follow_up_sent` | datum follow-upu (jen jeden) |
| `reply` | ano / ne / odmítnutí |
| `next_step` | např. „poslat kód“, „hovor 12.1.“ |
| `result` | registrace přes kód, cena zmínky, zpětná vazba |
| `notes` | krátce, bez osobních údajů navíc |

Pravidla:

- **`do_not_contact` je trvalé.** Kdo odmítne nebo napíše „neposílat“,
  už nikdy nedostane další zprávu. Řádek nech v trackeru, ať se omylem
  nevrátí do seznamu (stačí název a status, kontakt můžeš smazat).
- Řádky, kde se nic nestalo, po 6 měsících smaž (viz GDPR v
  [outreach-legal.md](outreach-legal.md)).
- Na konci každého týdne spočítej: odesláno, odpovědi, pozitivní
  odpovědi, registrace s kódem. Podle toho rozhodni, kam přidat.

## Před startem: firemní profily na sítích

Owner chce oslovovat hlavně přes DM, ne e-mailem. Profily zakládá owner
sám (já účty nezakládám). Nový prázdný profil, který hned začne psát
cizím lidem, vypadá jako spam a platformy ho omezí. Proto:

- [ ] **Instagram** (firemní účet), **X**, **TikTok**, **LinkedIn**
      (stránka firmy) a **YouTube** kanál. Kick a Twitch jen pokud
      Billanta bude sama streamovat, jinak nejsou potřeba.
- [ ] Profil vyplnit: logo, jedna věta co Billanta je, odkaz na web,
      kontakt, odkaz na zásady ochrany osobních údajů.
- [ ] **Než začneš psát DM, dej na každý profil 6–10 příspěvků**:
      krátké tipy (jak fakturovat YouTube, limit DPH 2026, kurz ČNB na
      faktuře), ukázka funkce, 1–2 videa. Lidé se před odpovědí podívají,
      kdo jim píše.
- [ ] Prvních 1–2 týdny profil „zahřívat“: sledovat tvůrce ze seznamu,
      občas věcně komentovat (bez reklamy), žádné DM.
- [ ] Na nových účtech posílat **nanejvýš 5–10 DM denně**, každou ručně
      a jinou. Hromadné DM vede k omezení účtu.

## Před startem (1–2 hodiny)

- [ ] Rozhodnout rozpočet na placené zmínky (např. strop na měsíc) a jestli
      nabídneme rok Plusu zdarma za zpětnou vazbu.
- [ ] Rozhodnout, jestli tvůrcům s vlastním kódem nabídneme i peníze
      (procento z plateb). Dnes referral dává jen kredity.
- [ ] Zkontrolovat stránku `/cs/for-creators` a `/sk/for-creators`, ať
      odpovídá tomu, co ve zprávách slibujeme.
- [ ] Připravit e-mailový podpis s odkazem na web a na
      [zásady ochrany osobních údajů](https://billanta.com/cs/legal) (kvůli
      informační povinnosti podle čl. 14 GDPR).
- [ ] Projít `private/targets.csv` a vyřadit, co se ti nelíbí.

## Týden 1: profily, obsah a partneři

Cíl: profily mají obsah a prvních 5 partnerů je osloveno přes jejich
partnerské programy. Tvůrcům zatím nepíšeš, profily se zahřívají.

- **Po:** Založit a vyplnit profily (viz výše). Vybrat z
  `private/targets.csv` prvních 15 cílů pro týden 2 a ke každému si do
  `notes` napsat jednu konkrétní věc z jejich obsahu.
- **Út–St:** 6–10 příspěvků na profily. Rozepsat článek „Jak fakturovat
  výplatu z YouTube / Twitche v Česku“ (CZ + SK + EN).
- **Čt:** Partneři s veřejným partnerským programem (hostingy, e-shop
  platformy): přihlásit se do programu nebo napsat na partnerský kontakt
  (šablony 7 a 8). B2B nabídka na adresu určenou partnerům je nejméně
  problematická forma.
- **Pá:** Sledovat tvůrce z prvních 15, věcně okomentovat 2–3 jejich
  příspěvky (žádná reklama). Napsat jeden užitečný příspěvek do
  komunity, kde to pravidla dovolují, bez odkazu, pokud se nikdo neptá
  na nástroj.

## Týden 2: první vlna tvůrcům

- **Po–Čt:** 15 osobních DM (3–4 denně), mix: 6 YouTube/stream,
  3 Herohero/Forendors, 3 MC servery, 3 média/podcasty. Kde DM nejsou
  otevřené, použít zveřejněný e-mail pro spolupráci. Follow-up
  partnerům z týdne 1 (jen jednou).
- **Pá:** Hovory s těmi, kdo odpověděli kladně. Zapsat, co tvůrci
  opravdu řeší, a poslat to do produktu (import výplat).
- **Obsah:** Vydat článek z týdne 1. Druhý článek: „Tebex a BuiltByBit:
  jak evidovat výplaty a kdy řešit DPH“.

## Týden 3: partnerství a kódy

- **Po–Út:** Domluveným tvůrcům vydat kódy, poslat jim podklady
  (krátký popis, 3 věty o funkcích, logo). Připomenout povinné označení
  reklamy.
- **St–Čt:** Agentury a účetní pro tvůrce: 5–8 zpráv s nabídkou
  partnerství. Média a podcasty: 3–5 nabídek obsahu.
- **Pá:** Follow-upy z týdne 2 (jen jednou). Dalších 10 DM do segmentu,
  který v týdnu 2 odpovídal nejlíp. Zkontrolovat v aplikaci, jestli kódy
  přivedly registrace.
- **Obsah:** Rozeslat článek do komunit, kde je sdílení užitečného obsahu
  povolené (jednou, ne opakovaně).

## Týden 4: vyhodnocení

- **Po–Út:** Poslední follow-upy, uzavřít řádky bez odpovědi
  (`no_reply`).
- **St:** Vyhodnotit podle segmentu: odpovědi / odesláno, kladné
  odpovědi, registrace, cena za registraci u placených zmínek.
- **Čt:** Rozhodnout, které 2 segmenty dostanou další měsíc. Doplnit
  seznam o dalších 30 cílů jen v nich.
- **Pá:** Smazat z trackeru kontakty, se kterými se nic nedomluvilo a
  nejsou `do_not_contact`, nebo jim nastavit datum smazání.

## Kolik času to zabere

Zhruba 3–5 hodin týdně: 15 minut na přípravu a odeslání jedné opravdu
osobní zprávy, plus hovory a obsah. Pokud to bude trvat výrazně kratší
dobu, zprávy nejsou dost osobní.

## Co měřit

| Metrika | Odkud | Cíl po 4 týdnech (odhad) |
|---|---|---|
| Odeslané zprávy | tracker | 35–45 |
| Míra odpovědí | tracker | 20–30 % |
| Domluvené spolupráce (kód, zmínka, beta) | tracker | 4–8 |
| Registrace s kódem | Nastavení → Pozvat, admin přehled | první desítky |
| Návštěvy `/for-creators` | analytika | trend nahoru |
