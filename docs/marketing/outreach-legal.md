# Právní kontrola před oslovením tvůrců

Stav k 2026-12-05. Patří k [README.md](README.md). Shrnutí z veřejných
zdrojů, ne právní rada. Tři body na konci by měl potvrdit advokát.

## Krátce

- **Česko nemá výjimku pro „jednu osobní zprávu na firemní e-mail“.**
  Nabídka spolupráce s Billantou je skoro jistě obchodní sdělení.
- **Slovensko je volnější:** e-mail zveřejněný podnikatelem (SZČO, firma)
  pro kontakt se smí oslovit bez souhlasu.
- **Nejbezpečnější je, když tvůrce nabízí službu a my ji kupujeme**
  (placená zmínka přes jeho kanál pro spolupráci), a když tvůrci přicházejí
  sami (obsah, affiliate program, stránka pro tvůrce).
- **Nikdy:** hromadné e-maily, automatické nebo hromadné DM, reklamní
  komentáře, scrapování kontaktů, nákup databází.

## Česko: zákon 480/2004 Sb., § 7

- Obchodní sdělení elektronickou poštou (e-mail, SMS) jde poslat jen se
  **předchozím souhlasem**. Výjimka platí jen pro vlastní zákazníky a
  podobné produkty.
- Každá zpráva musí být označená jako obchodní sdělení, musí z ní být
  jasné, kdo ji posílá, a musí mít funkční způsob odhlášení.
- **ÚOOÚ to vykládá široce:**
  - Chráněná je i právnická osoba a obecné adresy typu info@.
  - Obchodní sdělení je cokoli, co přímo nebo nepřímo propaguje zboží,
    služby nebo image firmy. Úřad za ně považoval i pozvánku na web,
    žádost o souhlas nebo přání k narozeninám.
  - „Nabídku spolupráce“ úřad nijak zvlášť neodlišuje.
  - Argument „adresu jsme našli na webu“ úřad nepřijímá.
  - Odpovídá firma, kterou sdělení propaguje, i když ho poslal někdo jiný.
- **Jedna zpráva:** přestupek v § 11 mluví o rozesílání „hromadně nebo
  opakovaně“. Část právníků z toho dovozuje, že jedna osobní zpráva
  trestná není. Samotný § 7 ale žádný práh nemá a úřad jedná na základě
  stížností. **Bezpečná výjimka neexistuje.**
- **Pokuty:** až 10 mil. Kč, v praxi desítky až stovky tisíc.
- **Brzy se změní:** zákon o digitální ekonomice nahradí 480/2004.
  Sněmovna ho schválila 4. 11. 2026, teď je v Senátu. Souhlas zůstává,
  pokuty mají být vyšší. Před startem ověřit finální text a účinnost.

Zdroje:
[ÚOOÚ](https://uoou.gov.cz/en/unsolicited-commercial-communications/generally-on-act-no-4802004-coll),
[Právní prostor](https://pravniprostor.cz/clanky/pravo-it/za-spam-padaji-milionove-pokuty-znate-vsechna-pravidla),
[epravo.cz](https://www.epravo.cz/top/clanky/kdo-muze-dostat-pokutu-za-spam-111205.html),
[Lupa.cz – zákon o digitální ekonomice](https://www.lupa.cz/aktuality/poslanci-schvalili-zakon-o-digitalni-ekonomice-navrh-na-snizeni-pokut-pro-online-platformy-neprosel/).

## Slovensko: zákon 452/2021 Z.z., § 116

- Přímý marketing e-mailem potřebuje prokazatelný předchozí souhlas
  (standard GDPR). Výjimka pro vlastní zákazníky platí.
- **Výjimka, kterou Česko nemá:** souhlas není potřeba pro kontakt, který
  podnikatel (firma nebo SZČO) sám zveřejnil. Soukromá osoba, která jen
  někde uvede e-mail, pod výjimku nespadá.
- Dozor má Úrad pre reguláciu elektronických komunikácií a poštových
  služieb, pokuty od 200 € do 5 % obratu.
- Přesné znění ověřit na slov-lex.sk (čerpal jsem ze sekundárních zdrojů).

Zdroj: [Podnikajte.sk](https://www.podnikajte.sk/zakonne-povinnosti-podnikatela/priamy-marketing-pravna-uprava-od-1-2-2022).

## Zprávy přes sociální sítě

Předběžně, rozbor k DM ještě nebyl dokončený:

- § 7 zákona 480/2004 mluví o elektronické poště. Jestli pod ni ÚOOÚ
  počítá i DM na sociálních sítích, jsem zatím neověřil. Bezpečnější je
  počítat s tím, že ano, a psát DM stejně opatrně jako e-mail: osobně,
  jednou, s možností odmítnout.
- Pravidla platforem jsou ve skutečnosti přísnější než zákon: hromadné
  nebo automatické DM vedou k omezení nebo zablokování firemního profilu.
- YouTube soukromé zprávy nemá.

## GDPR: seznam kontaktů

- **Právní titul:** oprávněný zájem (čl. 6 odst. 1 písm. f) pro malý,
  ručně vybraný seznam veřejných obchodních kontaktů. Sepsat krátký test
  oprávněného zájmu (proč to potřebujeme, proč to tvůrce nepoškodí).
  Nenahrazuje to souhlas podle 480/2004, platí obojí.
- **Informační povinnost (čl. 14):** při prvním kontaktu říct, kdo jsme,
  odkud kontakt máme, proč ho držíme, jak dlouho a jak vznést námitku.
  Stačí jedna věta a odkaz na zásady ochrany osobních údajů v podpisu.
  Do zásad na webu přidat odstavec o oslovování partnerů.
- **Námitka (čl. 21):** kdo nechce, toho už nikdy neoslovujeme. Vede se
  krátký seznam `do_not_contact`.
- **Minimum dat:** jméno nebo přezdívka, zveřejněný kontakt, URL zdroje,
  datum, platforma, stav. Nic soukromého, nic ze scrapování.
- **Mazání:** kontakty bez reakce po 6 měsících smazat.
- **Seznam do gitu nepatří.** `docs/marketing/private/` je v `.gitignore`.

## Pravidla platforem a komunit

| Kde | Co platí |
|---|---|
| Discord | Zakázané hromadné nevyžádané zprávy a self-boti. DM jen tam, kde to server výslovně nabízí (partnerský kanál, ticket). [Pravidla](https://discord.com/guidelines) |
| Reddit | Přiznat, že jde o vlastní produkt. Vodítko 9:1 (devět normálních příspěvků na jeden vlastní). Mnoho subredditů vlastní propagaci zakazuje, číst pravidla v postranním panelu. |
| YouTube | Nemá soukromé zprávy. Reklamní a opakované komentáře jsou spam a hrozí za ně strike. [Pravidla](https://support.google.com/youtube/answer/2801973) |
| Facebook skupiny | Pravidla určuje admin, většinou zákaz reklamy. Spam zakazují i zásady Meta. Psát jen věcné odpovědi, případně se adminů zeptat na povolení. |
| Instagram, TikTok, X | Hromadné DM, automatizace a scrapování porušují podmínky. Nové účty mají přísné filtry. |
| Twitch, Kick | Reklama ve chatu a hromadné whispery jsou spam. [Twitch](https://safety.twitch.tv/articles/en_US/Knowledge/Community-Guidelines) |
| SpigotMC, BuiltByBit | Reklama jen v určených sekcích, ne ve vláknech jiných lidí. BuiltByBit dává za porušení body. [BuiltByBit](https://builtbybit.com/wiki/warnings/) |
| Herohero, Forendors | Pravidla pro oslovování jsem nenašel. Platforma není místo pro oslovení, jen zdroj, kde tvůrce najít. |

## Co je bezpečné, co šedé, co ne

**Bezpečné:**

1. **Obsah a SEO:** návody „jak fakturovat YouTube / Twitch / Tebex“,
   kontroly influencerů finanční správou (CZ i SK je v roce 2026 hlásí),
   barterové spolupráce. Tvůrci přijdou sami.
2. **Otevřený affiliate program a stránka `/for-creators`.** Tvůrce se
   ozve sám, my mu jen odpovídáme.
3. **Placená zmínka objednaná přes kanál, který tvůrce sám nabízí**
   (agentura, formulář pro spolupráci, „business inquiries“). Kupujeme
   službu, kterou tvůrce prodává. Zmínka musí být označená jako reklama.
4. **Užitečné příspěvky** v komunitách, kde to pravidla dovolují,
   s přiznaným vztahem k Billantě.
5. **Partnerství s účetními a hostingy** přes jejich partnerské programy.

**Šedá zóna (potvrdit u advokáta):** jedna osobní zpráva s nabídkou
spolupráce na zveřejněný obchodní kontakt v Česku. Snížit riziko:
formulovat jako poptávku jejich služby (placená zmínka), ne jako reklamu
na aplikaci; poslat jednou, nanejvýš jeden follow-up; jasně se
představit; dát možnost odmítnutí a odkaz na zásady ochrany údajů.
U slovenských podnikatelů je to obhajitelnější díky výjimce v § 116.

**Ne:**

- hromadné nebo šablonovité e-maily bez osobní části,
- automatické nebo hromadné DM na jakékoli síti, self-boti,
- reklamní komentáře pod videi a ve chatu streamů,
- DM členům Discord serverů bez vyzvání,
- scrapování kontaktů a nákup databází,
- zmínka bez označení reklamy.

## Pro advokáta

1. Vztahuje se § 7 a § 11 zákona 480/2004 na jednu osobní zprávu na
   zveřejněný kontakt pro spolupráci?
2. Je poptávka placené zmínky (kupujeme službu tvůrce) obchodním
   sdělením?
3. Co změní zákon o digitální ekonomice a od kdy?
