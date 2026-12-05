import type { GlossaryTexts } from './types';

/**
 * Hungarian texts for every term. They explain the Czech and Slovak rules,
 * not Hungarian law. Hungarian suffixes attach to the end of the last word,
 * so the patterns end in \p{L}* instead of listing every case.
 */
export const HU: GlossaryTexts = {
  'vat-payer': {
    term: 'Áfafizető és nem áfafizető',
    aka: 'plátce DPH (CZ), platiteľ DPH (SK)',
    definition:
      'Az áfafizető olyan vállalkozás, amely hozzáadottérték-adó alanyaként van nyilvántartva: áfát számít fel az árain, befizeti az államnak, és levonhatja a beszerzéseit terhelő áfát. A nem áfafizető nem számít fel áfát, és nem is vonhat le.',
    explanation: [
      'Csehország: a regisztráció kötelezővé válik, ha a naptári évi forgalom meghaladja a 2 000 000 CZK-t – a következő év január 1-jétől; ha év közben meghaladja a 2 536 500 CZK-t, a következő naptól (az áfatörvény 6. §-a). Önkéntes regisztráció is lehetséges.',
      'Szlovákia: a regisztráció kötelezővé válik, ha a naptári évi forgalom meghaladja az 50 000 €-t – a következő év január 1-jétől; ha év közben meghaladja a 62 500 €-t, attól az ügylettől kezdve, amellyel átlépte (az áfatörvény 4. §-a).',
      'A kettő között áll az azonosított személy (CZ), illetve a 7a. § szerint nyilvántartott személy (SK): nem áfafizető, de bizonyos, más EU-országból igénybe vett szolgáltatások után be kell vallania és meg kell fizetnie az áfát.'
    ],
    example:
      'Egy áfafizető cseh grafikus 10 000 CZK-t kér egy logóért, hozzáad 21% áfát, azaz 2 100 CZK-t, és 12 100 CZK-ról állít ki számlát. Nem áfafizetőként 10 000 CZK-ról számlázna.',
    match: ['áfafizet\\p{L}*', 'áfaalany\\p{L}*']
  },
  'vat-rate': {
    term: 'Áfakulcs',
    definition:
      'Az áfakulcs az a százalék, amelyet az adóalapra alkalmazva megkapjuk az áfát. Csehországban 2024. január 1-jétől 21% és 12%, Szlovákiában 2025. január 1-jétől 23%, 19% és 5% a kulcs. Egyes ügyletek adómentesek.',
    explanation: [
      'Hogy melyik kulcs érvényes, azt a cseh áfatörvény 47. §-a és a szlovák áfatörvény 27. §-a határozza meg a mellékleteikkel együtt. Az általános kulcs mindig érvényes, ha a törvény nem ír elő kedvezményes kulcsot vagy mentességet.',
      'Az áfafizető számláján minden tételnél szerepel a kulcs, alul pedig kulcsonkénti áfaösszesítő. Fordított adózásnál a szállító nem tüntet fel áfát, azt a vevő számítja ki.'
    ],
    example: '500 CZK nettó összeg után a cseh áfa 21%-os kulccsal 105 CZK, 12%-kal 60 CZK. 100 € nettó után a szlovák áfa 23%-kal 23 €, 5%-kal 5 €.',
    match: ['áfakulcs\\p{L}*', 'áfa-kulcs\\p{L}*']
  },
  'tax-base': {
    term: 'Adóalap (áfa)',
    definition:
      'Az adóalap az az összeg, amelyből az áfát számítják: minden, amit a szállító az ügyletért kapott vagy kapni fog, magát az áfát kivéve.',
    explanation: [
      'Hogy mi tartozik bele, azt a cseh áfatörvény 36. §-a és a szlovák 22. §-a határozza meg. Része a vevőre áthárított járulékos költség is, például a szállítás vagy a csomagolás.',
      'Devizás ügyletnél az adóalapot az áfatörvényben előírt árfolyamon kell átszámítani. Javítani jóváíró számlával lehet, sosem az eredeti számla átírásával.'
    ],
    example: 'Egy asztalos 20 000 CZK-t kér egy asztalért és 1 000 CZK-t a szállításért, mindkettőt áfa nélkül. Az adóalap 21 000 CZK, a rá eső 21% áfa 4 410 CZK.',
    match: ['adóalap\\p{L}*']
  },
  invoice: {
    term: 'Számla',
    aka: 'faktura (CZ), faktúra (SK)',
    definition:
      'A számla olyan bizonylat, amellyel a szállító áruért vagy szolgáltatásért kiszámlázza az árat a vevőnek, és fizetést kér. Az áfafizető számlájának az áfatörvény előírásainak is meg kell felelnie.',
    explanation: [
      'Minden vállalkozásnak fel kell tüntetnie a számláin, ahogy minden üzleti iratán, a nevét, a székhelyét és az azonosítószámát (IČO) (a cseh Polgári törvénykönyv 435. §-a, a szlovák Kereskedelmi törvénykönyv 3a. §-a).',
      'Csehországban az áfafizető az áfatörvény 28. és 29. §-a szerint adóügyi bizonylatot állít ki. Szlovákiában maga a számla az áfabizonylat, amelyet a 71. § szerint, a 74. § szerinti adattartalommal kell kiállítani.',
      'A nem áfafizető áfa nélküli számlát állít ki. Rá az áfatörvény nem vonatkozik, a kereskedelmi jogi adatokat viszont neki is fel kell tüntetnie.'
    ],
    example:
      'Egy nem áfafizető szabadúszó fejlesztő 30 000 CZK-ról állít ki számlát egy weboldalért. A számlán szerepel a neve, címe és IČO-ja, a megrendelő adatai, az elvégzett munka, az összeg, a fizetési határidő és a bankszámlaszám.',
    match: ['száml(?:a|ák|át|ákat|ára|ákra|án|ákon|ában|ákban|ából|ákból|ának|áknak|ával|ákkal|áról|ákról|ája|ái|áját|áit|áig|ához|ákhoz|ánál|áknál|áért|ákért)']
  },
  'invoice-number': {
    term: 'Számlaszám',
    definition:
      'A számlaszám a bizonylatot a kiállító sorozatán belül egyértelműen azonosítja. Áfafizetőnél kötelező adat, és egy sorozaton belül nem ismétlődhet.',
    explanation: [
      'A cseh áfatörvény (29. § (1) bekezdés) egy vagy több sorozatban kiosztott nyilvántartási számot ír elő, a szlovák áfatörvény (74. § (1) bekezdés) a számlát egyértelműen azonosító sorszámot. A formátumot a kiállító választja meg.',
      'A számlaszámot gyakran a fizetés változó szimbólumaként is használják, így a beérkező fizetéseket párosítani lehet a számlákkal.'
    ],
    example: 'A 2026001, 2026002, 2026003 … sorozat helyes. Két különböző számla ugyanazzal a 2026002-es számmal ugyanabban a sorozatban nem az.',
    match: ['számlaszám\\p{L}*']
  },
  'advance-invoice': {
    term: 'Előlegbekérő számla',
    aka: 'díjbekérő, proforma számla, zálohová faktura',
    definition:
      'Az előlegbekérő számla felszólítás arra, hogy a vevő az áru vagy szolgáltatás teljesítése előtt fizessen előleget. Nem áfabizonylat; az áfafizető csak a pénz beérkezése után állít ki ilyet.',
    explanation: [
      'A teljesítés előtt kapott fizetés a beérkezése napján keletkeztet áfabevallási kötelezettséget: a cseh áfatörvény 20a. § (2) bekezdése, a szlovák 19. § (4) bekezdése szerint. Az áfafizető ezután adóügyi bizonylatot állít ki a kapott összegről.',
      'A teljesítés után végszámla készül, amelyből levonják az előleget. A nem áfafizetőnek csak a fizetéssel van dolga: előbb díjbekérő, aztán elszámolás.'
    ],
    example:
      'Egy fotós egy esküvő előtt 5 000 CZK előleget kér, és előlegbekérő számlát küld. Amikor a pénz megérkezik, adóügyi bizonylatot állít ki róla. Az esküvő után a teljes 15 000 CZK-ról számlázik, levonva a már kifizetett 5 000 CZK-t.',
    match: ['előlegbekérő\\p{L}*', 'előlegszáml\\p{L}*', 'díjbekérő\\p{L}*', 'proforma száml\\p{L}*']
  },
  'credit-note': {
    term: 'Jóváíró számla',
    aka: 'dobropis, opravný daňový doklad (CZ), opravná faktúra (SK), credit note',
    definition:
      'A jóváíró számla olyan bizonylat, amellyel a szállító csökkenti a korábban kiszámlázott összeget, például visszáru, engedmény vagy hiba miatt. Áfafizetőnél az adóalapot és az áfát is helyesbíti.',
    explanation: [
      'Csehország: a helyesbítést az áfatörvény 42. §-a, a helyesbítő adóügyi bizonylatot a 45. §-a szabályozza. Szlovákia: az adóalap változását a 25. §, és a 71. § (2) bekezdése szerint a helyesbítő bizonylat maga is számla.',
      'A jóváíró számla hivatkozik az eredeti számlára, és a különbözetet mutatja, nem új végösszeget. Az eredeti számlát soha nem írják át és nem törlik.'
    ],
    example: 'Székeket számláztak 12 100 CZK értékben áfával. A vevő egyet visszavisz, ezért a szállító −2 420 CZK-s (áfával) jóváíró számlát állít ki, amely az eredeti számlára hivatkozik.',
    match: ['jóváíró száml\\p{L}*', 'helyesbítő száml\\p{L}*']
  },
  'reverse-charge': {
    term: 'Fordított adózás',
    aka: 'přenesená daňová povinnost (CZ), prenesenie daňovej povinnosti (SK), reverse charge',
    definition:
      'A fordított adózás olyan rendszer, amelyben az áfát nem a szállító, hanem a vevő vallja be. A szállító áfa nélkül számláz, a vevő pedig kiszámítja és bevallja az adót, és általában egyúttal le is vonja.',
    explanation: [
      'Egy országon belül csak a törvényben felsorolt ügyletekre vonatkozik, például építőipari munkára vagy hulladékra, és csak áfafizetők között: a cseh áfatörvény 92a–92i. §-a (az építőipar a 92e. §-ban), a szlovák 69. § (12) bekezdése. Ugyanez az elv érvényes a különböző EU-országbeli vállalkozások közötti szolgáltatásokra és árukra.',
      'A számlán szerepel a vevő közösségi adószáma és egy megjegyzés, hogy az áfát a vevő fizeti. A belföldi fordított adózású ügyletek az ellenőrző jelentésbe kerülnek.'
    ],
    example:
      'Egy építőipari cég 100 000 CZK értékű építési munkát végez egy másik áfafizetőnek. 100 000 CZK-ról áfa nélkül számláz „daň odvede zákazník” megjegyzéssel, a vevő pedig hozzáadja a 21% áfát és bevallja.',
    match: ['fordított adózás\\p{L}*', 'fordított áfa\\p{L}*', 'reverse[- ]charge']
  },
  'recapitulative-statement': {
    term: 'Összesítő nyilatkozat',
    aka: 'souhrnné hlášení (CZ), súhrnný výkaz (SK), EC Sales List',
    definition:
      'Az összesítő nyilatkozat az adóhivatalnak szóló jelentés, amely felsorolja a más EU-országbeli vállalkozásoknak teljesített áru- és szolgáltatásértékesítéseket. Az adatokat a VIES rendszeren keresztül az egész EU-ban összevetik.',
    explanation: [
      'Csehország: az áfatörvény 102. §-a, elektronikusan kell beadni az ügyletek hónapját követő 25 napon belül. Szlovákia: a 80. §, a hónapot követő 25 napon belül, vagy a 80. §-ban írt feltételekkel negyedévente.',
      'Tartalmazza minden külföldi vevő közösségi adószámát, az ügylet típusát és az időszak teljes értékét. Ha nem volt értékesítés más EU-országba, nem kell beadni.'
    ],
    example: 'Egy fordító márciusban egy német és egy osztrák cégnek számlázott. Április 25-ig beadja az összesítő nyilatkozatot mindkét közösségi adószámmal és a márciusi összegekkel.',
    match: ['összesítő nyilatkozat\\p{L}*']
  },
  'vat-return': {
    term: 'Áfabevallás',
    aka: 'přiznání k DPH (CZ), daňové priznanie k DPH (SK)',
    definition:
      'Az áfabevallás az a nyomtatvány, amelyben az áfafizető minden adómegállapítási időszakra bevallja a fizetendő és a levonható áfát, és kiszámítja a befizetendő adót vagy a visszaigényelhető többletet.',
    explanation: [
      'Csehország: hogy ki ad be bevallást, azt az áfatörvény 101. §-a határozza meg; a bevallást elektronikusan kell beadni az időszakot követő hónap 25. napjáig, és ha a határidő hétvégére vagy ünnepnapra esik, a következő munkanapra tolódik. Szlovákia: a 78. §, az időszakot követő 25 napon belül, és ugyanezen határidőn belül kell megfizetni az adót.',
      'A bevallással együtt az áfafizető beadja az ellenőrző jelentést, és ha rá vonatkozik, az összesítő nyilatkozatot is.'
    ],
    example: 'Egy havi bevalló a szeptemberi bevallást október 25-ig adja be. 42 000 CZK fizetendő áfából 15 000 CZK levonás után 27 000 CZK a befizetendő.',
    match: ['áfabevallás\\p{L}*', 'áfa-bevallás\\p{L}*']
  },
  'tax-period': {
    term: 'Áfa-bevallási időszak',
    definition:
      'Az adómegállapítási időszak az az időtartam, amelyre az áfabevallás vonatkozik: egy naptári hónap vagy a törvényben meghatározott feltételek mellett egy naptári negyedév.',
    explanation: [
      'Csehország: alapesetben a hónap (az áfatörvény 99. §-a); a 99a. § szerint az áfafizető áttérhet a negyedévre, többek között ha az előző évi forgalma legfeljebb 15 000 000 CZK volt, és ezt január végéig be kell jelentenie az adóhivatalnak. A jogi személyek az ellenőrző jelentést ekkor is havonta adják be.',
      'Szlovákia: az adómegállapítási időszakot az áfatörvény 77. §-a határozza meg. Alapesetben a hónap, és a feltételeknek megfelelő áfafizető választhatja a negyedévet.'
    ],
    example: 'Egy negyedéves bevalló a július–szeptemberi bevallást október 25-ig adja be. A havi bevalló minden hónapra egy bevallást ad be.',
    match: ['adómegállapítási időszak\\p{L}*', 'bevallási időszak\\p{L}*']
  },
  oss: {
    term: 'OSS',
    aka: 'One Stop Shop, egyablakos rendszer',
    definition:
      'Az OSS olyan rendszer, amellyel a vállalkozás a más EU-országbeli fogyasztóknak eladott áruk és szolgáltatások áfáját egyetlen bevallásban vallhatja be a saját országában, ahelyett hogy minden országban regisztrálna.',
    explanation: [
      'A más EU-országbeli fogyasztóknak történő távértékesítést az uniós értékhatár átlépése után a vevő országának kulcsával kell adóztatni. Az OSS-sel az eladó ezt az áfát a saját adóhivatalán keresztül vallhatja be és fizetheti meg: a cseh áfatörvény 110a–110l. §-a, a szlovák 68–68b. §-a.',
      'A csatlakozás önkéntes és elektronikus. Az OSS-bevallás negyedéves, és országonként külön mutatja a forgalmat és az áfát.'
    ],
    example: 'Egy brünni webáruház szlovákiai és lengyelországi fogyasztóknak is értékesít. Az értékhatár felett szlovák és lengyel áfát számít fel, és mindkettőt egy negyedéves OSS-bevallásban vallja be.',
    match: ['OSS', 'One Stop Shop']
  },
  'e-invoice': {
    term: 'Elektronikus számla',
    aka: 'e-számla',
    definition:
      'Az elektronikus számla elektronikusan kiállított és kézbesített számla, PDF-ként vagy strukturált fájlként (ISDOC, Peppol UBL). A strukturált számlát a könyvelőprogram újragépelés nélkül be tudja olvasni.',
    explanation: [
      'Mindkét áfatörvény egyenértékűnek tekinti az elektronikus számlát a papíralapúval, és ma a vevő beleegyezésével engedi (a cseh törvény 26. § (3) bekezdése, a szlovák 71. § (1) bekezdése). Biztosítani kell a származás hitelességét, a tartalom sértetlenségét és az olvashatóságot.',
      'Szlovákiában 2027. január 1-jétől a vállalkozások közötti belföldi számláknak strukturált e-számlának kell lenniük, amelyeket tanúsított kézbesítési szolgáltatón keresztül küldenek, a gyakorlatban a Peppol hálózaton. Csehországban a strukturált számla továbbra is önkéntes.'
    ],
    example: 'A szállító e-mailben PDF-számlát küld, mellékelve egy ISDOC-fájlt. A vevő könyvelője importálja a fájlt, és az adatok maguktól kitöltődnek.',
    match: ['e-száml\\p{L}*', 'elektronikus száml\\p{L}*']
  },
  peppol: {
    term: 'Peppol',
    definition:
      'A Peppol nemzetközi hálózat és szabványcsalád e-számlák és más üzleti dokumentumok cseréjére cégek és közintézmények között. A számla strukturált Peppol BIS (UBL) fájlként, tanúsított hozzáférési pontokon keresztül jut el a címzetthez.',
    explanation: [
      'A küldő és a fogadó a hozzáférésipont-szolgáltatóján keresztül csatlakozik, és egy azonosító alapján találják meg, ez általában a közösségi adószám vagy a cégazonosító. A Peppol BIS Billing 3.0 az EN 16931 európai szabványon alapul.',
      'Szlovákia: 2027. január 1-jétől a belföldi B2B számlák tanúsított kézbesítési szolgáltatókon keresztül mennek, a gyakorlatban a Peppol hálózaton. Csehország: a Peppol önkéntes.'
    ],
    example: 'Egy cseh cég belga ügyfélnek számláz. PDF helyett Peppolon küldi a számlát, és az egyenesen megjelenik az ügyfél könyvelési rendszerében.',
    match: ['Peppol\\p{L}*']
  },
  'variable-symbol': {
    term: 'Változó szimbólum',
    aka: 'variabilní symbol, VS',
    definition:
      'A változó szimbólum legfeljebb tízjegyű szám, amelyet a fizető átutaláskor megad, hogy a kedvezményezett tudja, mit fizetnek. A számlán általában a számlaszám.',
    explanation: [
      'Ez a cseh és szlovák belföldi fizetések bevett gyakorlata; egyetlen adótörvény sem írja elő a számlán. Nélküle nehéz párosítani a beérkező fizetéseket.',
      'A QR-kódos fizetés tartalmazza a változó szimbólumot, így a vevőnek nem kell begépelnie. SEPA-fizetésnél a közleményben utazik.'
    ],
    example: 'A 2026015-ös számlán a változó szimbólum 2026015. A vevő megadja a fizetésnél, a szállító programja pedig párosítja a fizetést a számlával.',
    match: ['változó szimbólum\\p{L}*']
  },
  'due-date': {
    term: 'Fizetési határidő',
    aka: 'datum splatnosti (CZ), dátum splatnosti (SK)',
    definition:
      'A fizetési határidő az a nap, ameddig a vevőnek ki kell fizetnie a számlát. Ezután a vevő késedelembe esik, és a szállító késedelmi kamatot követelhet.',
    explanation: [
      'Csehország: kikötött határidő nélkül a hitelező azonnal követelheti a fizetést, az adós pedig köteles indokolatlan késedelem nélkül fizetni (a Polgári törvénykönyv 1958. § (2) bekezdése). Vállalkozások között a 60 napnál hosszabb határidő csak akkor érvényes, ha kifejezetten kikötötték, és nem durván méltánytalan a hitelezővel szemben (1963. §).',
      'Szlovákia: vállalkozások között a kikötött határidő nem haladhatja meg a 60 napot a számla kézhezvételétől vagy a teljesítéstől számítva, attól függően, melyik a későbbi (a Kereskedelmi törvénykönyv 340a. §-a).',
      'A fizetés akkor időben teljesített, ha a pénz a határidőig jóváírásra kerül a hitelező számláján, nem akkor, amikor az adós elküldi.'
    ],
    example: 'A június 1-jén kiállított, 14 napos fizetési határidejű számla június 15-én esedékes. Ha a pénz június 18-án érkezik meg, a vevő három napot késett.',
    match: ['fizetési határid\\p{L}*']
  },
  'late-payment-interest': {
    term: 'Késedelmi kamat',
    aka: 'úrok z prodlení (CZ), úrok z omeškania (SK)',
    definition:
      'A késedelmi kamat az, amit az adós a számla összegén felül a késedelem minden napjára fizet. Ha a felek nem kötöttek ki kamatlábat, azt kormányrendelet határozza meg.',
    explanation: [
      'Az igény alapja a cseh Polgári törvénykönyv 1970. §-a, kereskedelmi kötelezettségeknél pedig a szlovák Kereskedelmi törvénykönyv 369. §-a.',
      'A hitelezőnek nem kötelező követelnie; ha igen, felszólításban vagy külön számlán tünteti fel az összeget. Számítás előtt nézze meg a hatályos rendeletet.'
    ],
    example: 'Egy vevő 20 napot késik a fizetéssel. A szállító fizetési felszólítást küld, amelyben feltünteti a tartozás után erre a 20 napra járó kamatot.',
    match: ['késedelmi kamat\\p{L}*']
  },
  iban: {
    term: 'IBAN',
    aka: 'International Bank Account Number, nemzetközi bankszámlaszám',
    definition:
      'Az IBAN a bankszámlaszám nemzetközi formátuma, amely országkóddal és két ellenőrző számjeggyel kezdődik. A cseh és szlovák IBAN 24 karakteres: országkód, ellenőrző számjegyek, bankkód, számlaszám-előtag és számlaszám.',
    explanation: [
      'Az IBAN-t euróban történő SEPA-fizetésekhez, külföldről érkező fizetésekhez és QR-kódos fizetésekhez használják, Szlovákiában minden belföldi fizetéshez is. Az ellenőrző számjegyek a legtöbb elírást még azelőtt kiszűrik, hogy a pénz elindulna.',
      'A cseh számlákon általában a belföldi számlaszám és az IBAN is szerepel, a szlovák számlákon az IBAN.'
    ],
    example: 'A 19-2000145399/0800 cseh számla IBAN-ja CZ65 0800 0000 1920 0014 5399. A szóközök csak az olvashatóságot segítik.',
    match: ['IBAN']
  },
  'qr-payment': {
    term: 'QR-kódos fizetés',
    aka: 'QR Platba (SPAYD), PAY by square',
    definition:
      'A QR-kódos fizetés egy QR-kód a számlán, amely tartalmazza a számlaszámot, az összeget, a változó szimbólumot és a további fizetési adatokat. A vevő beolvassa a banki alkalmazásával, és semmit nem kell begépelnie.',
    explanation: [
      'A cseh bankok a Cseh Bankszövetség QR Platba (SPAYD) formátumát, a szlovák bankok a PAY by square formátumot használják.',
      'A kód nem kötelező része a számlának, de gyorsítja a fizetést, és megelőzi a számlaszám és a változó szimbólum elírását.'
    ],
    example: 'Egy 8 470 CZK-ról szóló számla sarkában QR-kód van. A vevő beolvassa, a bank kitölti a számlaszámot, az összeget és a változó szimbólumot, neki csak jóvá kell hagynia.',
    match: ['QR-kódos fizetés\\p{L}*', 'QR-fizetés\\p{L}*', 'PAY by square', 'SPAYD']
  },
  vies: {
    term: 'VIES',
    aka: 'VAT Information Exchange System',
    definition:
      'A VIES az Európai Bizottság rendszere, amelyben ellenőrizhető, hogy egy más EU-országbeli vállalkozásnak van-e érvényes közösségi adószáma az EU-n belüli kereskedelemhez. Az EU-országok ezen keresztül cserélik az összesítő nyilatkozatok adatait is.',
    explanation: [
      'Mielőtt fordított adózással számlázna egy más EU-országbeli vállalkozásnak, ellenőrizze a közösségi adószámát a VIES-ben. Az érvénytelen szám azt jelenti, hogy a vevő nincs áfaalanyként nyilvántartva.',
      'A dátummal mentett eredmény jó bizonyíték arra, hogy a szállító jóhiszeműen járt el.'
    ],
    example: 'Egy grafikus egy osztrák ügynökségnek számláz. A VIES érvényesnek mutatja az ATU12345678 közösségi adószámot, így a grafikus cseh áfa nélkül számláz.',
    match: ['VIES']
  },
  'exchange-rate': {
    term: 'Átszámítási árfolyam (áfa)',
    definition:
      'Devizás számlán az adóalapot és az áfát az áfatörvényben meghatározott árfolyamon kell átszámítani. A cseh áfafizetők a Cseh Nemzeti Bank adókötelezettség keletkezése napjára érvényes árfolyamát, a szlovák áfafizetők az EKB vagy a Szlovák Nemzeti Bank előző napi árfolyamát használják.',
    explanation: [
      'Csehország: az áfatörvény 4. § (8) bekezdése; a ČNB árfolyama helyett az Európai Központi Bank által utoljára közzétett árfolyam is használható. Szlovákia: a 26. § (1) bekezdése, az adókötelezettség keletkezését megelőző napon érvényes referencia-árfolyam.',
      'A számla szólhat euróban vagy bármilyen devizában, de az áfát nemzeti pénznemben is fel kell tüntetni.'
    ],
    example: 'Egy cseh áfafizető 1 000 € nettó összegről számláz, a teljesítés napja március 10., a ČNB aznapi árfolyama 25,00 CZK/€. Az adóalap 25 000 CZK, a 21% áfa 5 250 CZK.',
    match: ['átszámítási árfolyam\\p{L}*']
  },
  dic: {
    term: 'DIČ (adószám)',
    aka: 'daňové identifikační číslo',
    definition:
      'A DIČ az adóhivatal által kiadott adóazonosító szám. Csehországban CZ betűkből és 8–10 számjegyből áll, és egyben közösségi adószám is; Szlovákiában 10 számjegyű, a közösségi adószám pedig a külön IČ DPH.',
    explanation: [
      'Attól, hogy egy vállalkozásnak van DIČ-je, még nem áfafizető: a csak jövedelemadóra regisztráltaknak is van.',
      'A cseh áfafizető az adóügyi bizonylatokon feltünteti a saját DIČ-jét, másik áfafizetőnek történő értékesítésnél a vevőét is. A szlovák áfafizető az IČ DPH-t tünteti fel. Az EU-s kereskedelemhez való érvényességet a VIES-ben ellenőrzik.'
    ],
    example: 'Egy 12345678 IČO-jú cseh cég DIČ-je CZ12345678. Egy szlovák egyéni vállalkozó, akinek a DIČ-je 1023456789, áfaregisztrációkor SK1023456789 IČ DPH-t kap.',
    match: ['DIČ']
  },
  ico: {
    term: 'IČO (cégazonosító)',
    aka: 'identifikační číslo osoby (CZ), identifikačné číslo organizácie (SK)',
    definition:
      'Az IČO egy vállalkozás vagy más szervezet nyolcjegyű azonosítószáma a cseh és szlovák állami nyilvántartásokban. Szerepel a számlákon és minden üzleti iraton.',
    explanation: [
      'A cég alapításakor vagy a vállalkozás indulásakor kapja, és soha nem változik. Kikereshető a cseh ARES nyilvántartásban vagy a szlovák jogi személyek nyilvántartásában.',
      'Az IČO azonosít, nem adószám. Az adózáshoz a DIČ, Szlovákiában az IČ DPH szolgál.'
    ],
    example: 'A számlázóprogramban elég beírni a vevő IČO-ját, és a név és a cím kitöltődik a nyilvántartásból.',
    match: ['IČO']
  },
  'flat-rate-expenses': {
    term: 'Költségátalány',
    aka: 'výdajový paušál (CZ), paušálne výdavky (SK)',
    definition:
      'A költségátalánnyal az önálló vállalkozó a tényleges költségek helyett a bevétel meghatározott százalékát vonhatja le. Szlovákiában ez a bevétel 60%-a, legfeljebb évi 20 000 €; Csehországban a százalék a tevékenység típusától függ.',
    explanation: [
      'Csehország: a jövedelemadó-törvény 7. § (7) bekezdése határozza meg a százalékokat és a felső határt. Szlovákia: a jövedelemadó-törvény 6. § (10) bekezdése.',
      'Nem kell költségnyilvántartást vezetni, de magas költségű vállalkozásnál rosszabbul jöhet ki, mint a tényleges költségek elszámolása.'
    ],
    example: 'Egy szlovák fejlesztő 30 000 € bevétel után 60%-ot, azaz 18 000 €-t érvényesít. 40 000 € bevételnél ez 24 000 € lenne, ezért csak a 20 000 €-s felső határt érvényesíti.',
    match: ['költségátalány\\p{L}*']
  },

  // Czech terms.
  'taxable-supply-date': {
    term: 'DUZP (az adóköteles teljesítés napja)',
    aka: 'datum uskutečnění zdanitelného plnění',
    definition:
      'A DUZP az a nap, amikor a cseh áfafizető leszállította az árut vagy teljesítette a szolgáltatást, illetve megkapta a fizetést, ha az korábban érkezett. Ezen a napon keletkezik az áfabevallási kötelezettség, és ez dönti el, melyik adómegállapítási időszakba tartozik az ügylet.',
    explanation: [
      'A teljesítés napján, illetve a korábbi fizetés napján keletkező bevallási kötelezettséget a cseh áfatörvény 20a. §-a írja elő. A 21. § határozza meg, mikor teljesül az ügylet: árunál általában az átadáskor, szolgáltatásnál a teljesítés vagy az adóügyi bizonylat kiállításának napján, amelyik korábbi.',
      'Az adóügyi bizonylatot a kötelezettség keletkezésétől számított 15 napon belül kell kiállítani (28. § (8) bekezdés). A DUZP szerepel rajta, és nem kell egyeznie a kiállítás dátumával.'
    ],
    example: 'Egy vízszerelő március 28-án fejezi be a munkát, és április 2-án állítja ki a számlát. A DUZP március 28., így az áfa a márciusi bevallásba kerül.',
    match: ['DUZP', 'adóköteles teljesítés napj\\p{L}*']
  },
  'tax-document': {
    term: 'Adóügyi bizonylat (daňový doklad)',
    definition:
      'Az adóügyi bizonylat az a bizonylat, amelyet a cseh áfafizető az adóköteles ügyletről állít ki; a vevőnek erre van szüksége az áfa levonásához. Kötelező adatait a cseh áfatörvény 29. §-a határozza meg.',
    explanation: [
      'Fajtáit és kiállítását a 26. és a 28. §, tartalmát a 29. § szabályozza. Ide tartozik a rendes, az egyszerűsített és a helyesbítő adóügyi bizonylat.',
      'Kötelező adat többek között a nyilvántartási szám, mindkét fél DIČ-je, az ügylet leírása, a kiállítás dátuma, a DUZP, az adóalap, a kulcs és az áfa összege. Az a számla, amely ezeket tartalmazza, adóügyi bizonylat.'
    ],
    example: 'Egy áfafizető „Faktura – daňový doklad” címet viselő számlája számlaszámmal, DUZP-vel, mindkét fél DIČ-jével és kulcsonkénti áfaösszesítővel adóügyi bizonylat.',
    match: ['adóügyi bizonylat\\p{L}*']
  },
  'simplified-tax-document': {
    term: 'Egyszerűsített adóügyi bizonylat',
    aka: 'zjednodušený daňový doklad',
    definition:
      'Az egyszerűsített adóügyi bizonylat kevesebb adatot tartalmazó cseh adóügyi bizonylat, amely akkor használható, ha a végösszeg nem haladja meg a 10 000 CZK-t. Tipikus példája a bolti blokk.',
    explanation: [
      'A cseh áfatörvény 30. §-a szabályozza. Nem kell rajta azonosítani a vevőt, és az adóalap és az áfa összege helyett elég az áfát tartalmazó ár és a kulcs.',
      'Nem használható például fordított adózásnál vagy más EU-országba történő áruértékesítésnél.'
    ],
    example: 'Egy áfafizető kávézó 180 CZK-ról ad blokkot kávéért és süteményért, rajta a DIČ-jével, a dátummal, az áfát tartalmazó árral és a kulccsal.',
    match: ['egyszerűsített adóügyi bizonylat\\p{L}*']
  },
  'control-statement': {
    term: 'Ellenőrző jelentés (kontrolní hlášení)',
    aka: 'KH',
    definition:
      'Az ellenőrző jelentés cseh áfajelentés a kiállított és befogadott adóügyi bizonylatokról, amellyel az adóhatóság összeveti a szállítók és vevők ügyleteit. Elektronikusan kell beadni a bevallással együtt vagy havonta.',
    explanation: [
      'A cseh áfatörvény 101c. §-a írja elő, a határidőket a 101e. § tartalmazza: a magánszemélyek ugyanarra az időszakra adják be, mint a bevallást, a jogi személyek mindig havonta, az időszakot követő hónap 25. napjáig.',
      'Az áfával együtt 10 000 CZK feletti bizonylatokat egyenként, a másik fél DIČ-jével kell feltüntetni, a kisebbeket összesítve. A késedelmes vagy elmaradt beadást bírsággal sújtják.'
    ],
    example: 'Októberben egy áfafizető 60 000 CZK-ról számlázott egy másik áfafizetőnek, és kapott egy 24 200 CZK-s bérleti díjszámlát. Mindkettő egyenként kerül az októberi ellenőrző jelentésbe, amelyet november 25-ig kell beadni.',
    match: ['ellenőrző jelentés\\p{L}*', 'kontrolní hlášení']
  },
  'identified-person': {
    term: 'Azonosított személy',
    aka: 'identifikovaná osoba',
    definition:
      'Az azonosított személy olyan cseh vállalkozás, amely nem áfafizető, de más EU-országból származó szolgáltatások vagy áruk miatt áfanyilvántartásba került. Ezek után be kell vallania és meg kell fizetnie az áfát, de le nem vonhatja.',
    explanation: [
      'Hogy egy vállalkozás mikor válik azonosított személlyé, azt a cseh áfatörvény 6g–6l. §-a határozza meg. Jellemzően egy nem áfafizető más EU-országbeli vállalkozástól vesz szolgáltatást (hirdetést, szoftvert, platformszolgáltatást), vagy ilyennek nyújt szolgáltatást.',
      'Áfabevallást csak azokra a hónapokra ad be, amelyekben ilyen ügylete volt, összesítő nyilatkozatot pedig akkor, ha ő nyújtotta a szolgáltatást. A belföldi számlái továbbra is áfa nélküliek.'
    ],
    example: 'Egy nem áfafizető 2 000 CZK értékben vásárol hirdetést egy ír cégtől. Azonosított személlyé válik, és bevallja és megfizeti a 21% áfát, azaz 420 CZK-t.',
    match: ['azonosított személy\\p{L}*']
  },
  'flat-tax': {
    term: 'Cseh átalányadó (paušální daň)',
    aka: 'paušální režim',
    definition:
      'A cseh átalányadó egyetlen havi befizetés, amely lefedi az önálló vállalkozó jövedelemadóját, társadalombiztosítási és egészségbiztosítási járulékát. Aki ebben a rendszerben van, nem ad be adóbevallást és biztosítói elszámolást.',
    explanation: [
      'A cseh jövedelemadó-törvény 2a. és 7a. §-a szabályozza. Azok az önálló vállalkozók választhatják, akik nem áfafizetők, és akiknek a bevétele a törvényes határon belül marad; a befizetés összege a bevételi sávtól és a tevékenység típusától függ.',
      'A belépés az adóhivatalnak tett bejelentéssel történik. A sávok összegei évente változnak; az aktuálisakat az átalányadó-kalkulátor mutatja.'
    ],
    example: 'Egy nem áfafizető grafikus, akinek a bevétele az első sávba esik, havonta egy fix összeget fizet az adóhivatalnak, és az év végén nem ad be bevallást.',
    match: ['átalányad\\p{L}*', 'paušální daň']
  },
  isdoc: {
    term: 'ISDOC',
    definition:
      'Az ISDOC az elektronikus számlák cseh XML-formátuma, amelyet a legtöbb cseh könyvelőprogram be tud olvasni. Cégek között és a közigazgatásban használják.',
    explanation: [
      'A könyvelőprogram-fejlesztők egyesülete hozta létre. A fájlt önállóan vagy a PDF-be ágyazva (ISDOCX) küldik, így a számlát ember és program is el tudja olvasni.',
      'A Peppollal ellentétben az ISDOC adatformátum, nem hálózat. A törvény nem írja elő.'
    ],
    example: 'Egy ügyfél ISDOC-formátumú számlát kér. A szállító a PDF mellé csatolja a fájlt az e-mailhez, a könyvelő pedig egy kattintással importálja.',
    match: ['ISDOC']
  },
  'unreliable-payer': {
    term: 'Megbízhatatlan áfafizető',
    aka: 'nespolehlivý plátce',
    definition:
      'A megbízhatatlan áfafizető olyan cseh áfafizető, amelyet az adóhivatal az áfakötelezettségei súlyos megsértése miatt megjelölt. Aki neki fizet, kezessé válhat a meg nem fizetett áfájáért.',
    explanation: [
      'A megjelölést a cseh áfatörvény 106a. §-a, a vevő kezességét a 109. § szabályozza. A megbízhatatlan áfafizetők listája és a közzétett bankszámlák nyilvánosak az áfanyilvántartásban.',
      'Kezesség akkor is keletkezhet, ha a vevő a törvényes határ feletti összeget olyan számlára fizet, amelyet az áfafizető nem tett közzé. Nagyobb fizetés előtt ellenőrizze a szállítót a nyilvántartásban.'
    ],
    example: 'Egy 150 000 CZK-s számla kifizetése előtt egy cég ellenőrzi a szállítót a nyilvántartásban, kiderül, hogy megbízhatatlan, ezért az áfát közvetlenül a szállító adóhivatalának fizeti meg.',
    match: ['megbízhatatlan áfafizet\\p{L}*', 'megbízhatatlan adóalany\\p{L}*']
  },
  'self-employed': {
    term: 'OSVČ (önálló vállalkozó)',
    aka: 'osoba samostatně výdělečně činná',
    definition:
      'Az OSVČ a cseh elnevezése az önálló vállalkozó magánszemélynek, aki jellemzően ipar- vagy vállalkozói engedéllyel (živnostenský list) dolgozik. Maga fizeti a jövedelemadóját, valamint a társadalombiztosítási és egészségbiztosítási előlegeit.',
    explanation: [
      'A vállalkozási jövedelmet a cseh jövedelemadó-törvény 7. §-a szerint adóztatják. A költségek elszámolhatók tényleges összegben vagy átalányban, de a cseh átalányadó is választható.',
      'A minimális járulékelőlegeket évente törvény határozza meg, az év végén pedig az OSVČ elszámolást ad be a társadalombiztosítónak és az egészségbiztosítójának.'
    ],
    example: 'Egy vállalkozói engedéllyel dolgozó könyvelő OSVČ. Havonta fizeti a járulékelőlegeket, az év végén pedig adóbevallást és elszámolásokat ad be.',
    match: ['OSVČ']
  },
  'data-box': {
    term: 'Adatdoboz (datová schránka)',
    aka: 'ISDS',
    definition:
      'Az adatdoboz az állam, a cégek és a polgárok közötti hivatalos iratok cseh elektronikus postafiókja. Az oda kézbesített üzenetnek ugyanaz a hatálya, mint az ajánlott levélnek.',
    explanation: [
      'A cégjegyzékbe bejegyzett cégeknek és az önálló vállalkozóknak a törvény alapján hozzák létre. Akinek van, az elektronikusan adja be az adóbevallásokat és a jelentéseket.',
      'Az áfabevallás vagy az ellenőrző jelentés XML-fájlként elküldhető az adatdobozon keresztül vagy a MOJE daně adóportálon.'
    ],
    example: 'Egy áfafizető XML-ben exportálja az áfabevallást a számlázóprogramból, és az adatdobozán keresztül elküldi az adóhivatalnak.',
    match: ['adatdoboz\\p{L}*', 'datov(?:á|é|ou|ých) schránk(?:a|y|u|ou|ách)']
  },

  // Slovak terms.
  'delivery-date': {
    term: 'Teljesítés napja (dátum dodania)',
    definition:
      'A teljesítés napja az a nap, amikor a szlovák áfafizető leszállította az árut vagy teljesítette a szolgáltatást. Ezen a napon keletkezik az adókötelezettség, és ez dönti el, melyik adómegállapítási időszakba tartozik az ügylet.',
    explanation: [
      'Hogy mikor keletkezik az adókötelezettség, azt a szlovák áfatörvény 19. §-a határozza meg. Ha az áfafizető a teljesítés előtt kap fizetést, a kötelezettség a fizetés napján keletkezik.',
      'A számlát a teljesítéstől vagy a fizetéstől számított 15 napon belül kell kiállítani (73. §). A teljesítés napja szerepel rajta, ha eltér a kiállítás dátumától.'
    ],
    example: 'Egy vízszerelő március 28-án fejezi be a munkát, és április 2-án állítja ki a számlát. A teljesítés napja március 28., így az áfa a márciusi bevallásba kerül.'
  },
  'ic-dph': {
    term: 'IČ DPH (szlovák közösségi adószám)',
    aka: 'identifikačné číslo pre daň z pridanej hodnoty',
    definition:
      'Az IČ DPH a szlovák áfa-azonosító szám, amelyet az áfafizetők és a 7a. § szerint nyilvántartott személyek kapnak. SK betűkből és a DIČ tíz számjegyéből áll.',
    explanation: [
      'Az adóhivatal áfaregisztrációkor adja ki (a szlovák áfatörvény 4. és 7a. §-a). Szerepel a számlákon, és az EU-n belüli kereskedelemben használják, ahol a vevő a VIES-ben ellenőrzi.',
      'A DIČ és az IČ DPH nem ugyanaz: DIČ-je minden adózónak van, IČ DPH-ja csak az áfanyilvántartásba vetteknek.'
    ],
    example: 'Egy 2020123456 DIČ-jű cég áfaregisztrációt kér, és SK2020123456 IČ DPH-t kap, amelyet ettől kezdve feltüntet a számláin.',
    match: ['IČ DPH']
  },
  'sk-control-statement': {
    term: 'Ellenőrző kimutatás (kontrolný výkaz)',
    aka: 'KV DPH',
    definition:
      'A kontrolný výkaz szlovák áfajelentés a kiállított és befogadott számlákról, amellyel az adóhatóság összeveti a szállítók és vevők ügyleteit. Elektronikusan kell beadni minden adómegállapítási időszakra.',
    explanation: [
      'A szlovák áfatörvény 78a. §-a írja elő; ugyanarra az időszakra kell beadni, mint az áfabevallást, az időszak végét követő 25 napon belül.',
      'A számlákat a másik fél IČ DPH-jával kell feltüntetni, a kisebb pénztárgépes blokkokat összesítve. A késedelmes vagy elmaradt beadást bírsággal sújtják.'
    ],
    example: 'Októberben egy áfafizető számlát állított ki egy másik áfafizetőnek, és kapott egy bérleti díjszámlát. Mindkettő az októberi ellenőrző kimutatásba kerül, amelyet november 25-ig kell beadni.',
    match: ['ellenőrző kimutatás\\p{L}*', 'kontroln(?:ý|ého|om|ým) výkaz(?:u|e|om)?']
  },
  'section-7a-registration': {
    term: 'Nyilvántartásba vétel a 7a. § szerint',
    aka: 'osoba registrovaná pre DPH podľa § 7a',
    definition:
      'A szlovák áfatörvény 7a. §-a szerinti nyilvántartásba vétel annak a vállalkozásnak szól, amely nem áfafizető, de más EU-országbeli vállalkozásoktól vesz igénybe szolgáltatást, vagy nekik nyújt szolgáltatást. IČ DPH-t kap, a kapott szolgáltatások után bevallja és megfizeti az áfát, de le nem vonhatja.',
    explanation: [
      'A nyilvántartásba vételt az első ilyen ügylet előtt kell kérni. Jellemzően egy nem áfafizető külföldről vásárol hirdetést, szoftvert vagy platformszolgáltatást, vagy egy más EU-országbeli vállalkozásnak nyújt szolgáltatást.',
      'Áfabevallást csak azokra az időszakokra ad be, amelyekben ilyen szolgáltatás volt, összesítő nyilatkozatot pedig akkor, ha ő nyújtotta. A belföldi számlái továbbra is áfa nélküliek.'
    ],
    example: 'Egy nem áfafizető 100 € értékben vásárol hirdetést egy ír cégtől. A 7a. § szerint nyilvántartott személyként bevallja és megfizeti a 23% áfát, azaz 23 €-t.',
    match: ['§\\s?7a', '7a\\. ?§']
  },
  'sk-e-invoicing-2027': {
    term: 'Kötelező e-számlázás Szlovákiában 2027-től',
    aka: 'povinná elektronická fakturácia',
    definition:
      '2027. január 1-jétől a szlovákiai vállalkozások közötti belföldi számláknak strukturált elektronikus számlának kell lenniük, amelyeket tanúsított kézbesítési szolgáltatón keresztül küldenek, a gyakorlatban a Peppol hálózaton. Az e-mailben küldött PDF már nem elég.',
    explanation: [
      'A kötelezettséget a 385/2025. számú törvény iktatta be a szlovák áfatörvény 85o. §-ába. A számlának meg kell felelnie az EN 16931 európai szabványnak, a gyakorlatban a Peppol BIS Billing 3.0-nak (UBL 2.1), 15 napon belül kell kiállítani, és a 76a. § szerinti tanúsított kézbesítési szolgáltatón keresztül kell kézbesíteni. A szállító és a vevő is 5 napon belül jelenti a számla adatait a Pénzügyi Igazgatóságnak.',
      'A vevő beleegyezésére az e-számlázáshoz már nincs szükség. A kötelezettség a vállalkozások közötti belföldi számlákra vonatkozik; a fogyasztóknak szóló számlák nem változnak.'
    ],
    example: 'Egy könyvelő havi díjáról számlát állít ki egy szlovák cégnek. 2027 januárjától nem PDF-ként, hanem kézbesítési szolgáltatón keresztül küldi, és a számla egyenesen megjelenik az ügyfél könyvelőprogramjában.'
  },
  szco: {
    term: 'SZČO (szlovák önálló vállalkozó)',
    aka: 'samostatne zárobkovo činná osoba',
    definition:
      'Az SZČO a szlovák elnevezése az önálló vállalkozó magánszemélynek, aki jellemzően vállalkozói engedéllyel (živnosť) dolgozik. Maga fizeti a jövedelemadóját, valamint a társadalombiztosítási és egészségbiztosítási járulékait.',
    explanation: [
      'A vállalkozási jövedelmet a szlovák jövedelemadó-törvény 6. §-a szerint adóztatják. A költségek elszámolhatók tényleges összegben vagy átalányban.',
      'A társadalombiztosítási kötelezettség akkor keletkezik, ha az előző évi jövedelem meghaladja a törvényes határt; az egészségbiztosítás az indulástól kötelező. A járulékokat a kalkulátor mutatja.'
    ],
    example: 'Egy vállalkozói engedéllyel dolgozó grafikus SZČO. Az év végén adóbevallást ad be, költségátalányt érvényesít, és az eredmény alapján fizeti a járulékokat.',
    match: ['SZČO']
  }
};
