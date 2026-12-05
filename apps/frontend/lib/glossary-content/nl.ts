import type { GlossaryTexts } from './types';

/**
 * Dutch texts for every term. Shared terms explain both countries; the
 * Czech-only and Slovak-only terms explain their own country.
 */
export const NL: GlossaryTexts = {
  'vat-payer': {
    term: 'Btw-plichtige en niet-btw-plichtige',
    aka: 'plátce DPH (CZ), platiteľ DPH (SK)',
    definition:
      'Een btw-plichtige is een onderneming die voor de btw is geregistreerd: ze rekent btw op haar prijzen, draagt die af aan de staat en mag de btw op haar inkopen aftrekken. Een niet-btw-plichtige rekent geen btw en mag ook niets aftrekken.',
    explanation: [
      'Tsjechië: registratie wordt verplicht als de omzet in een kalenderjaar hoger is dan CZK 2.000.000, vanaf 1 januari van het volgende jaar; boven CZK 2.536.500 in de loop van het jaar al vanaf de dag erna (§ 6 van de btw-wet). Vrijwillige registratie kan ook.',
      'Slowakije: registratie wordt verplicht als de omzet in een kalenderjaar hoger is dan € 50.000, vanaf 1 januari van het volgende jaar; boven € 62.500 in de loop van het jaar vanaf de levering waarmee die grens werd overschreden (§ 4 van de btw-wet).',
      'Daartussen staat de geïdentificeerde persoon (CZ) of de persoon die volgens § 7a is geregistreerd (SK): geen btw-plichtige, maar wel verplicht om btw aan te geven en te betalen op bepaalde diensten uit andere EU-landen.'
    ],
    example:
      'Een Tsjechische ontwerpster die btw-plichtig is, rekent CZK 10.000 voor een logo, telt daar 21% btw van CZK 2.100 bij op en factureert CZK 12.100. Als niet-btw-plichtige zou ze CZK 10.000 factureren.',
    match: ['(?:niet-)?btw-plichtigen?']
  },
  'vat-rate': {
    term: 'Btw-tarief',
    definition:
      'Het btw-tarief is het percentage dat over de maatstaf van heffing wordt berekend om de btw te krijgen. De Tsjechische tarieven zijn sinds 1 januari 2024 21% en 12%; de Slowaakse sinds 1 januari 2025 23%, 19% en 5%. Sommige leveringen zijn vrijgesteld.',
    explanation: [
      'Welk tarief geldt, staat in § 47 van de Tsjechische btw-wet en § 27 van de Slowaakse btw-wet met hun bijlagen. Het algemene tarief geldt telkens als de wet geen verlaagd tarief of vrijstelling noemt.',
      'Op de factuur van een btw-plichtige staat per regel het tarief en een btw-overzicht per tarief. Bij verlegging vermeldt de leverancier geen btw; de afnemer berekent die zelf.'
    ],
    example: 'Over CZK 500 exclusief btw is de Tsjechische btw CZK 105 tegen 21% of CZK 60 tegen 12%. Over € 100 exclusief btw is de Slowaakse btw € 23 tegen 23% of € 5 tegen 5%.',
    match: ['btw-tarie(?:f|ven)']
  },
  'tax-base': {
    term: 'Maatstaf van heffing (btw)',
    definition:
      'De maatstaf van heffing is het bedrag waarover de btw wordt berekend: alles wat de leverancier voor de levering heeft ontvangen of nog zal ontvangen, zonder de btw zelf.',
    explanation: [
      'Wat erbij hoort, staat in § 36 van de Tsjechische en § 22 van de Slowaakse btw-wet. Bijkomende kosten die aan de klant worden doorberekend, zoals transport of verpakking, horen erbij.',
      'Bij een levering in vreemde valuta wordt de maatstaf van heffing omgerekend tegen de koers die de btw-wet voorschrijft. Hij wordt gecorrigeerd met een creditnota, nooit door de oorspronkelijke factuur te herschrijven.'
    ],
    example: 'Een meubelmaker rekent CZK 20.000 voor een tafel en CZK 1.000 voor de bezorging, beide exclusief btw. De maatstaf van heffing is CZK 21.000 en de btw van 21% daarover is CZK 4.410.',
    match: ['maatsta(?:f|ven) van heffing']
  },
  invoice: {
    term: 'Factuur',
    aka: 'faktura (CZ), faktúra (SK)',
    definition:
      'Een factuur is een document waarmee een leverancier een klant goederen of diensten in rekening brengt en om betaling vraagt. De factuur van een btw-plichtige moet ook aan de eisen van de btw-wet voldoen.',
    explanation: [
      'Elke onderneming vermeldt op haar facturen, net als op al haar zakelijke documenten, haar naam, statutaire adres en ondernemingsnummer (IČO) (§ 435 van het Tsjechische Burgerlijk Wetboek, § 3a van het Slowaakse Handelswetboek).',
      'In Tsjechië geeft een btw-plichtige een belastingdocument uit volgens § 28 en § 29 van de btw-wet. In Slowakije is de factuur zelf het btw-document, uitgegeven volgens § 71 met de gegevens uit § 74.',
      'Een niet-btw-plichtige maakt een factuur zonder btw. De btw-wet is er niet op van toepassing, de handelsrechtelijke gegevens wel.'
    ],
    example:
      'Een freelance ontwikkelaar die niet btw-plichtig is, factureert CZK 30.000 voor een website. Op de factuur staan zijn naam, adres en IČO, de gegevens van de klant, het werk, het bedrag, de vervaldatum en het bankrekeningnummer.',
    match: ['\\bfactu(?:ur|ren)\\b']
  },
  'invoice-number': {
    term: 'Factuurnummer',
    definition:
      'Het factuurnummer identificeert het document uniek binnen de reeks van de uitgever. Voor een btw-plichtige is het een verplicht gegeven en het mag binnen een reeks niet twee keer voorkomen.',
    explanation: [
      'De Tsjechische btw-wet (§ 29(1)) vraagt om een registratienummer dat in een of meer reeksen wordt toegekend; de Slowaakse btw-wet (§ 74(1)) om een volgnummer dat de factuur uniek identificeert. De opmaak bepaalt de uitgever zelf.',
      'Het factuurnummer wordt vaak gebruikt als variabel symbool van de betaling, zodat binnenkomende betalingen aan facturen kunnen worden gekoppeld.'
    ],
    example: 'De reeks 2026001, 2026002, 2026003 … is geldig. Twee verschillende facturen met nummer 2026002 in dezelfde reeks niet.',
    match: ['factuurnummers?']
  },
  'advance-invoice': {
    term: 'Voorschotfactuur',
    aka: 'proformafactuur, zálohová faktura',
    definition:
      'Een voorschotfactuur is een verzoek om een voorschot te betalen voordat de goederen of diensten worden geleverd. Het is geen btw-document; een btw-plichtige maakt dat pas als de betaling binnen is.',
    explanation: [
      'Een betaling die vóór de levering wordt ontvangen, maakt de btw verschuldigd op de dag van ontvangst: § 20a(2) van de Tsjechische btw-wet, § 19(4) van de Slowaakse. De btw-plichtige geeft dan een btw-document uit voor de ontvangen betaling.',
      'Na de levering volgt een eindfactuur waarop het voorschot in mindering wordt gebracht. Een niet-btw-plichtige heeft alleen met de betaling te maken: eerst een voorschotfactuur, daarna de afrekening.'
    ],
    example:
      'Een fotografe vraagt vóór een bruiloft een voorschot van CZK 5.000 en stuurt een voorschotfactuur. Zodra het geld binnen is, maakt ze er een belastingdocument voor. Na de bruiloft factureert ze de volle CZK 15.000 min de al betaalde CZK 5.000.',
    match: ['voorschotfactu(?:ur|ren)', 'pro ?forma-?factu(?:ur|ren)']
  },
  'credit-note': {
    term: 'Creditnota',
    aka: 'dobropis, opravný daňový doklad (CZ), opravná faktúra (SK)',
    definition:
      'Een creditnota is een document waarmee een leverancier een eerder gefactureerd bedrag verlaagt, bijvoorbeeld na een retour, een korting of een vergissing. Bij een btw-plichtige corrigeert ze ook de maatstaf van heffing en de btw.',
    explanation: [
      'Tsjechië: de correctie valt onder § 42 van de btw-wet en het corrigerende belastingdocument onder § 45. Slowakije: de wijziging van de maatstaf van heffing valt onder § 25, en volgens § 71(2) is het corrigerende document zelf een factuur.',
      'De creditnota verwijst naar de oorspronkelijke factuur en toont het verschil, geen nieuw totaal. De oorspronkelijke factuur wordt nooit herschreven of verwijderd.'
    ],
    example: 'Er zijn stoelen gefactureerd voor CZK 12.100 inclusief btw. De klant stuurt er één terug, dus de leverancier maakt een creditnota van −CZK 2.420 inclusief btw die naar de oorspronkelijke factuur verwijst.',
    match: ['creditnota(?:\'s)?']
  },
  'reverse-charge': {
    term: 'Verlegging van de btw',
    aka: 'přenesená daňová povinnost (CZ), prenesenie daňovej povinnosti (SK), reverse charge',
    definition:
      'Bij verlegging rekent niet de leverancier maar de afnemer de btw af. De leverancier factureert zonder btw en de afnemer berekent en geeft de btw aan, en trekt die meestal tegelijk weer af.',
    explanation: [
      'Binnen één land geldt de verlegging alleen voor leveringen die de wet noemt, zoals bouwwerkzaamheden of afval, en alleen tussen btw-plichtigen: § 92a tot 92i van de Tsjechische btw-wet (bouw in § 92e), § 69(12) van de Slowaakse. Hetzelfde principe geldt voor diensten en goederen tussen ondernemingen in verschillende EU-landen.',
      'Op de factuur staan het btw-nummer van de afnemer en een vermelding dat de afnemer de btw afdraagt. Binnenlandse leveringen met verlegging gaan in het controleoverzicht.'
    ],
    example:
      'Een bouwbedrijf voert voor CZK 100.000 bouwwerk uit voor een andere btw-plichtige. Het factureert CZK 100.000 zonder btw met de vermelding "daň odvede zákazník", en de afnemer rekent 21% btw en geeft die aan.',
    match: ['btw-verlegging', 'verlegging van de btw', 'verleggingsregeling']
  },
  'recapitulative-statement': {
    term: 'Opgaaf intracommunautaire prestaties',
    aka: 'souhrnné hlášení (CZ), súhrnný výkaz (SK), ICP-opgaaf',
    definition:
      'De opgaaf intracommunautaire prestaties is een melding aan de belastingdienst met de leveringen van goederen en diensten aan ondernemingen in andere EU-landen. De gegevens worden in de hele EU via VIES met elkaar vergeleken.',
    explanation: [
      'Tsjechië: § 102 van de btw-wet, elektronisch in te dienen binnen 25 dagen na de maand van de leveringen. Slowakije: § 80, in te dienen binnen 25 dagen na de maand, of per kwartaal onder de voorwaarden van § 80.',
      'Erin staan per buitenlandse afnemer het btw-nummer, het soort levering en de totale waarde over de periode. Zonder leveringen aan andere EU-landen hoeft er geen te worden ingediend.'
    ],
    example: 'Een vertaalster heeft in maart een Duits en een Oostenrijks bedrijf gefactureerd. Uiterlijk 25 april dient ze een opgaaf in met beide btw-nummers en de totalen van maart.',
    match: ['opga(?:af|ven) intracommunautaire prestaties', 'ICP-opga(?:af|ven)', 'opgaaf ICP']
  },
  'vat-return': {
    term: 'Btw-aangifte',
    aka: 'přiznání k DPH (CZ), daňové priznanie k DPH (SK)',
    definition:
      'De btw-aangifte is het formulier waarin een btw-plichtige per tijdvak de verschuldigde btw en de aftrekbare voorbelasting opgeeft en uitrekent hoeveel btw hij moet betalen of terugkrijgt.',
    explanation: [
      'Tsjechië: wie aangifte doet, staat in § 101 van de btw-wet; de aangifte wordt elektronisch ingediend uiterlijk de 25e dag na het tijdvak, en valt die termijn in een weekend of op een feestdag, dan schuift hij op naar de volgende werkdag. Slowakije: § 78, in te dienen binnen 25 dagen na het tijdvak, waarbij de btw binnen dezelfde termijn wordt betaald.',
      'Samen met de aangifte dient de btw-plichtige het controleoverzicht in en, waar dat geldt, de opgaaf intracommunautaire prestaties.'
    ],
    example: 'Een maandaangever dient de aangifte over september in uiterlijk 25 oktober. Verschuldigde btw van CZK 42.000 min een aftrek van CZK 15.000 geeft CZK 27.000 te betalen.',
    match: ['btw-aangifte[ns]?']
  },
  'tax-period': {
    term: 'Btw-tijdvak',
    definition:
      'Het tijdvak is de periode waarover een btw-aangifte gaat: een kalendermaand of, onder voorwaarden uit de wet, een kalenderkwartaal.',
    explanation: [
      'Tsjechië: de maand is de standaard (§ 99 van de btw-wet); een btw-plichtige mag volgens § 99a overstappen op kwartalen, onder meer bij een omzet van ten hoogste CZK 15.000.000 in het vorige jaar, en moet dat uiterlijk eind januari aan de belastingdienst melden. Rechtspersonen dienen het controleoverzicht dan nog steeds maandelijks in.',
      'Slowakije: het tijdvak staat in § 77 van de btw-wet. De maand is de standaard en wie aan de voorwaarden voldoet, kan voor kwartalen kiezen.'
    ],
    example: 'Een kwartaalaangever dient de aangifte over juli tot en met september in uiterlijk 25 oktober. Een maandaangever dient elke maand een aangifte in.',
    match: ['btw-tijdvak(?:ken)?', 'aangiftetijdvak(?:ken)?']
  },
  oss: {
    term: 'OSS',
    aka: 'One Stop Shop, éénloketsysteem',
    definition:
      'OSS is een regeling waarmee een onderneming de btw op verkopen van goederen en diensten aan consumenten in andere EU-landen in één aangifte in haar eigen land opgeeft, in plaats van zich in elk land te registreren.',
    explanation: [
      'Afstandsverkopen aan consumenten in een ander EU-land worden belast tegen het tarief van het land van de klant zodra de EU-brede drempel is overschreden. Via OSS geeft de verkoper die btw aan en betaalt hij die bij zijn eigen belastingdienst: § 110a tot 110l van de Tsjechische btw-wet, § 68 tot 68b van de Slowaakse.',
      'Aanmelden is vrijwillig en gaat elektronisch. De OSS-aangifte is per kwartaal en toont omzet en btw per land apart.'
    ],
    example: 'Een webwinkel in Brno verkoopt aan consumenten in Slowakije en Polen. Boven de drempel rekent hij Slowaakse en Poolse btw en geeft hij beide op in één OSS-aangifte per kwartaal.',
    match: ['\\bOSS\\b', 'éénloketsysteem']
  },
  'e-invoice': {
    term: 'Elektronische factuur',
    aka: 'e-factuur',
    definition:
      'Een elektronische factuur is een factuur die elektronisch wordt uitgegeven en verstuurd, als pdf of als gestructureerd bestand (ISDOC, Peppol UBL). Een gestructureerde factuur kan de boekhoudsoftware inlezen zonder overtypen.',
    explanation: [
      'Beide btw-wetten stellen een elektronische factuur gelijk aan een papieren en staan die nu toe met instemming van de afnemer (§ 26(3) van de Tsjechische wet, § 71(1) van de Slowaakse). De echtheid van de herkomst, de integriteit van de inhoud en de leesbaarheid moeten gewaarborgd zijn.',
      'In Slowakije moeten binnenlandse facturen tussen ondernemingen vanaf 1 januari 2027 gestructureerde e-facturen zijn die via gecertificeerde bezorgdiensten worden afgeleverd, in de praktijk via het Peppol-netwerk. In Tsjechië blijven gestructureerde facturen vrijwillig.'
    ],
    example: 'Een leverancier mailt een pdf-factuur met een ISDOC-bestand als bijlage. De boekhouder van de klant importeert het bestand en de gegevens vullen zichzelf in.',
    match: ['e-factu(?:ur|ren)', 'elektronische factu(?:ur|ren)']
  },
  peppol: {
    term: 'Peppol',
    definition:
      'Peppol is een internationaal netwerk met standaarden voor het uitwisselen van e-facturen en andere zakelijke documenten tussen bedrijven en overheden. Een factuur gaat als gestructureerd Peppol BIS-bestand (UBL) via gecertificeerde access points.',
    explanation: [
      'Verzender en ontvanger sluiten zich aan via hun access point-provider en worden gevonden aan de hand van een identificatie, meestal een btw-nummer of ondernemingsnummer. Peppol BIS Billing 3.0 is gebaseerd op de Europese norm EN 16931.',
      'Slowakije: vanaf 1 januari 2027 gaan binnenlandse B2B-facturen via gecertificeerde bezorgdiensten, in de praktijk het Peppol-netwerk. Tsjechië: Peppol is vrijwillig.'
    ],
    example: 'Een Tsjechisch bedrijf factureert een Belgische klant. In plaats van een pdf stuurt het de factuur via Peppol en die komt direct in het boekhoudsysteem van de klant terecht.',
    match: ['\\bPeppol(?:-netwerk)?\\b']
  },
  'variable-symbol': {
    term: 'Variabel symbool',
    aka: 'variabilní symbol, VS',
    definition:
      'Het variabel symbool is een getal van maximaal tien cijfers dat de betaler bij een overschrijving invult, zodat de ontvanger weet waarvoor er wordt betaald. Op een factuur is het meestal het factuurnummer.',
    explanation: [
      'Het is een gewoonte bij binnenlandse betalingen in Tsjechië en Slowakije; geen enkele belastingwet schrijft het op een factuur voor. Zonder variabel symbool is het lastig om binnenkomende betalingen te koppelen.',
      'QR-betaalcodes bevatten het variabel symbool, zodat de klant het niet hoeft over te typen. Bij SEPA-betalingen gaat het mee in het betalingskenmerk.'
    ],
    example: 'Factuur 2026015 vermeldt variabel symbool 2026015. De klant vult het in bij de betaling en de software van de leverancier koppelt de betaling aan de factuur.',
    match: ['variabele? symbo(?:ol|len)']
  },
  'due-date': {
    term: 'Vervaldatum',
    aka: 'datum splatnosti (CZ), dátum splatnosti (SK)',
    definition:
      'De vervaldatum is de dag waarop de klant de factuur uiterlijk moet betalen. Daarna is de klant in verzuim en mag de leverancier vertragingsrente vragen.',
    explanation: [
      'Tsjechië: zonder afgesproken termijn mag de schuldeiser direct betaling vragen en moet de schuldenaar zonder onnodige vertraging betalen (§ 1958(2) van het Burgerlijk Wetboek). Tussen ondernemingen geldt een termijn van meer dan 60 dagen alleen als die uitdrukkelijk is afgesproken en niet grof onredelijk is voor de schuldeiser (§ 1963).',
      'Slowakije: tussen ondernemingen mag een afgesproken termijn niet langer zijn dan 60 dagen na ontvangst van de factuur of na de levering, afhankelijk van wat later is (§ 340a van het Handelswetboek).',
      'Er is op tijd betaald als het geld uiterlijk op de vervaldatum op de rekening van de schuldeiser staat, niet als de schuldenaar het dan pas verstuurt.'
    ],
    example: 'Een factuur van 1 juni met een betalingstermijn van 14 dagen vervalt op 15 juni. Komt het geld op 18 juni binnen, dan is de klant drie dagen te laat.',
    match: ['vervaldat(?:um|ums|a)']
  },
  'late-payment-interest': {
    term: 'Vertragingsrente',
    aka: 'úrok z prodlení (CZ), úrok z omeškania (SK)',
    definition:
      'Vertragingsrente is wat een schuldenaar bovenop het factuurbedrag betaalt voor elke dag dat hij te laat is. Hebben de partijen geen rente afgesproken, dan geldt het tarief uit een regeringsbesluit.',
    explanation: [
      'De vordering is gebaseerd op § 1970 van het Tsjechische Burgerlijk Wetboek en, voor handelsverbintenissen, op § 369 van het Slowaakse Handelswetboek.',
      'De schuldeiser hoeft de rente niet te vorderen; wil hij dat wel, dan noemt hij het bedrag in een aanmaning of op een aparte factuur. Controleer het actuele besluit voordat u de rente berekent.'
    ],
    example: 'Een klant betaalt 20 dagen te laat. De leverancier stuurt een aanmaning met de rente over die 20 dagen op het openstaande bedrag.',
    match: ['vertragingsrente']
  },
  iban: {
    term: 'IBAN',
    aka: 'International Bank Account Number',
    definition:
      'IBAN is de internationale notatie van een bankrekeningnummer, die begint met een landcode en twee controlecijfers. Tsjechische en Slowaakse IBAN\'s hebben 24 tekens: landcode, controlecijfers, bankcode, voorvoegsel van het rekeningnummer en het rekeningnummer.',
    explanation: [
      'De IBAN wordt gebruikt voor SEPA-betalingen in euro, betalingen uit het buitenland en QR-betalingen; in Slowakije ook voor elke binnenlandse betaling. De controlecijfers vangen de meeste tikfouten op voordat het geld vertrekt.',
      'Tsjechische facturen vermelden meestal zowel het binnenlandse rekeningnummer als de IBAN, Slowaakse facturen de IBAN.'
    ],
    example: 'De Tsjechische rekening 19-2000145399/0800 heeft IBAN CZ65 0800 0000 1920 0014 5399. De spaties zijn er alleen voor de leesbaarheid.',
    match: ['\\bIBAN(?:\'s)?\\b']
  },
  'qr-payment': {
    term: 'QR-betaling',
    aka: 'QR Platba (SPAYD), PAY by square',
    definition:
      'Een QR-betaling is een QR-code op een factuur met het rekeningnummer, het bedrag, het variabel symbool en andere betaalgegevens. De klant scant de code in zijn bankapp en hoeft niets in te typen.',
    explanation: [
      'Tsjechische banken gebruiken het QR Platba-formaat (SPAYD) van de Tsjechische Bankenvereniging, Slowaakse banken het formaat PAY by square.',
      'De code is geen verplicht onderdeel van een factuur, maar versnelt de betaling en voorkomt tikfouten in het rekeningnummer en het variabel symbool.'
    ],
    example: 'Op een factuur van CZK 8.470 staat in de hoek een QR-code. De klant scant die, de bank vult rekening, bedrag en variabel symbool in en hij hoeft alleen te bevestigen.',
    match: ['QR-betaling(?:en)?', 'PAY by square', '\\bSPAYD\\b']
  },
  vies: {
    term: 'VIES',
    aka: 'VAT Information Exchange System',
    definition:
      'VIES is het systeem van de Europese Commissie waarmee u controleert of een onderneming in een ander EU-land een geldig btw-nummer voor intracommunautaire handel heeft. De EU-landen wisselen er ook de gegevens van de opgaaf intracommunautaire prestaties mee uit.',
    explanation: [
      'Controleer het btw-nummer van een onderneming in een ander EU-land in VIES voordat u haar met verlegging factureert. Een ongeldig nummer betekent dat de afnemer niet voor de btw is geregistreerd.',
      'Het gedateerde resultaat bewaren is goed bewijs dat de leverancier te goeder trouw heeft gehandeld.'
    ],
    example: 'Een ontwerper factureert een Oostenrijks bureau. VIES bevestigt dat het btw-nummer ATU12345678 geldig is, dus de ontwerper factureert zonder Tsjechische btw.',
    match: ['\\bVIES(?:-database)?\\b']
  },
  'exchange-rate': {
    term: 'Wisselkoers voor de btw',
    definition:
      'Op een factuur in vreemde valuta worden de maatstaf van heffing en de btw omgerekend tegen de koers die de btw-wet voorschrijft. Tsjechische btw-plichtigen gebruiken de koers van de Tsjechische Nationale Bank op de dag dat de btw verschuldigd wordt; Slowaakse de koers van de ECB of de Nationale Bank van Slowakije van de dag ervoor.',
    explanation: [
      'Tsjechië: § 4(8) van de btw-wet; in plaats van de ČNB-koers mag ook de laatst gepubliceerde koers van de Europese Centrale Bank worden gebruikt. Slowakije: § 26(1), de referentiekoers die geldt op de dag vóór de dag waarop de btw verschuldigd wordt.',
      'De factuur mag in euro of een andere valuta zijn, maar de btw moet ook in de nationale munt worden vermeld.'
    ],
    example: 'Een Tsjechische btw-plichtige factureert € 1.000 exclusief btw met DUZP 10 maart en een ČNB-koers van CZK 25,00/€ voor die dag. De maatstaf van heffing is CZK 25.000 en de btw van 21% is CZK 5.250.',
    match: ['wisselkoers(?:en)?']
  },
  dic: {
    term: 'DIČ (fiscaal nummer)',
    aka: 'daňové identifikační číslo',
    definition:
      'DIČ is het fiscale identificatienummer dat de belastingdienst toekent. In Tsjechië is het CZ gevolgd door 8 tot 10 cijfers en geldt het als btw-nummer; in Slowakije bestaat het uit 10 cijfers en is het btw-nummer een apart IČ DPH.',
    explanation: [
      'Een DIČ hebben maakt een onderneming nog geen btw-plichtige: wie voor de inkomstenbelasting is geregistreerd, heeft er ook een.',
      'Een Tsjechische btw-plichtige vermeldt op belastingdocumenten zijn eigen DIČ en, bij leveringen aan een andere btw-plichtige, ook dat van de afnemer. Een Slowaakse btw-plichtige vermeldt het IČ DPH. De geldigheid voor EU-handel wordt in VIES gecontroleerd.'
    ],
    example: 'Een Tsjechisch bedrijf met IČO 12345678 heeft DIČ CZ12345678. Een Slowaakse eenmanszaak met DIČ 1023456789 krijgt bij btw-registratie IČ DPH SK1023456789.',
    match: ['\\bDIČ\\b']
  },
  ico: {
    term: 'IČO (ondernemingsnummer)',
    aka: 'identifikační číslo osoby (CZ), identifikačné číslo organizácie (SK)',
    definition:
      'IČO is het achtcijferige identificatienummer van een onderneming of andere organisatie in de Tsjechische en Slowaakse overheidsregisters. Het staat op facturen en op alle zakelijke documenten.',
    explanation: [
      'Het wordt toegekend bij de oprichting van het bedrijf of de start van de onderneming en verandert nooit. U kunt het opzoeken in het Tsjechische register ARES of het Slowaakse register van rechtspersonen.',
      'Het IČO identificeert; het is geen fiscaal nummer. Voor belastingen worden het DIČ en in Slowakije het IČ DPH gebruikt.'
    ],
    example: 'Wie in factuursoftware het IČO van de klant invult, krijgt naam en adres automatisch uit het register.',
    match: ['\\bIČO\\b']
  },
  'flat-rate-expenses': {
    term: 'Forfaitaire kostenaftrek',
    aka: 'výdajový paušál (CZ), paušálne výdavky (SK)',
    definition:
      'Met de forfaitaire kostenaftrek trekt een zelfstandige een vast percentage van zijn inkomsten af in plaats van de werkelijke kosten. In Slowakije is dat 60% van de inkomsten, maximaal € 20.000 per jaar; in Tsjechië hangt het percentage af van het soort activiteit.',
    explanation: [
      'Tsjechië: § 7(7) van de wet op de inkomstenbelasting bepaalt de percentages en het maximum. Slowakije: § 6(10) van de wet op de inkomstenbelasting.',
      'Het scheelt een kostenadministratie, maar kan voor een onderneming met hoge kosten slechter uitvallen dan de werkelijke kosten.'
    ],
    example: 'Een Slowaakse ontwikkelaar met € 30.000 aan inkomsten trekt 60% af, dus € 18.000. Bij € 40.000 aan inkomsten zou dat € 24.000 zijn, dus trekt hij alleen het maximum van € 20.000 af.',
    match: ['forfaitaire kosten(?:aftrek)?']
  },

  // Czech terms.
  'taxable-supply-date': {
    term: 'DUZP (datum van de belastbare handeling)',
    aka: 'datum uskutečnění zdanitelného plnění',
    definition:
      'DUZP is de dag waarop een Tsjechische btw-plichtige de goederen of de dienst heeft geleverd, of de betaling heeft ontvangen als die eerder kwam. Op die dag wordt de btw verschuldigd, en de datum bepaalt in welk tijdvak de levering valt.',
    explanation: [
      'Dat de btw verschuldigd wordt op de datum van levering of van een eerdere betaling, staat in § 20a van de Tsjechische btw-wet. § 21 bepaalt wanneer een levering plaatsvindt: bij goederen meestal bij aflevering, bij diensten op de dag dat ze worden verricht of het belastingdocument wordt uitgegeven, afhankelijk van wat eerder is.',
      'Het belastingdocument moet binnen 15 dagen na de dag waarop de btw verschuldigd werd, worden uitgegeven (§ 28(8)). De DUZP staat erop en hoeft niet gelijk te zijn aan de uitgiftedatum.'
    ],
    example: 'Een loodgieter rondt zijn werk af op 28 maart en maakt de factuur op 2 april. De DUZP is 28 maart, dus de btw gaat in de aangifte over maart.',
    match: ['\\bDUZP\\b', 'datum van de belastbare handeling']
  },
  'tax-document': {
    term: 'Belastingdocument (daňový doklad)',
    definition:
      'Een belastingdocument is het document dat een Tsjechische btw-plichtige voor een belastbare levering uitgeeft; de afnemer heeft het nodig om de btw af te trekken. De verplichte gegevens staan in § 29 van de Tsjechische btw-wet.',
    explanation: [
      'Soorten en uitgifte vallen onder § 26 en § 28, de inhoud onder § 29. Er zijn onder meer het gewone, het vereenvoudigde en het corrigerende belastingdocument.',
      'Verplichte gegevens zijn onder meer het registratienummer, het DIČ van beide partijen, de omschrijving, de uitgiftedatum, de DUZP, de maatstaf van heffing, het tarief en de btw. Een factuur met deze gegevens is een belastingdocument.'
    ],
    example: 'De factuur van een btw-plichtige met de titel "Faktura – daňový doklad", met een nummer, de DUZP, beide DIČ-nummers en een btw-overzicht per tarief, is een belastingdocument.',
    match: ['belastingdocument(?:en)?']
  },
  'simplified-tax-document': {
    term: 'Vereenvoudigd belastingdocument',
    aka: 'zjednodušený daňový doklad',
    definition:
      'Een vereenvoudigd belastingdocument is een Tsjechisch belastingdocument met minder gegevens, toegestaan als het totaal niet hoger is dan CZK 10.000. Een kassabon in een winkel is het typische voorbeeld.',
    explanation: [
      'Het valt onder § 30 van de Tsjechische btw-wet. De afnemer hoeft er niet op te staan, en de prijs inclusief btw met het tarief mag de maatstaf van heffing en het btw-bedrag vervangen.',
      'Het mag bijvoorbeeld niet worden gebruikt bij verlegging of bij een levering van goederen aan een ander EU-land.'
    ],
    example: 'Een café dat btw-plichtig is, geeft voor koffie met gebak van CZK 180 een bon met zijn DIČ, de datum, de prijs inclusief btw en het tarief.',
    match: ['vereenvoudigde? belastingdocument(?:en)?']
  },
  'control-statement': {
    term: 'Controleoverzicht (kontrolní hlášení)',
    aka: 'KH',
    definition:
      'Het controleoverzicht is een Tsjechische btw-melding met de uitgegeven en ontvangen belastingdocumenten, waarmee de belastingdienst leveringen tussen leveranciers en afnemers op elkaar afstemt. Het wordt elektronisch ingediend, samen met de aangifte of maandelijks.',
    explanation: [
      'Het is verplicht op grond van § 101c van de Tsjechische btw-wet, met de termijnen in § 101e: natuurlijke personen dienen het in over hetzelfde tijdvak als de aangifte, rechtspersonen altijd maandelijks, uiterlijk de 25e dag na het tijdvak.',
      'Documenten boven CZK 10.000 inclusief btw worden afzonderlijk vermeld met het DIČ van de andere partij, kleinere als totaal. Te laat of niet indienen wordt beboet.'
    ],
    example: 'In oktober heeft een btw-plichtige een factuur van CZK 60.000 aan een andere btw-plichtige gestuurd en een huurfactuur van CZK 24.200 ontvangen. Beide gaan afzonderlijk in het controleoverzicht over oktober, in te dienen uiterlijk 25 november.',
    match: ['controleoverzicht(?:en)?', 'kontrolní hlášení']
  },
  'identified-person': {
    term: 'Geïdentificeerde persoon',
    aka: 'identifikovaná osoba',
    definition:
      'Een geïdentificeerde persoon is een Tsjechische onderneming die geen btw-plichtige is, maar wel voor de btw is geregistreerd vanwege diensten of goederen uit andere EU-landen. Ze moet de btw op die aankopen aangeven en betalen, maar mag hem niet aftrekken.',
    explanation: [
      'Wanneer een onderneming dat wordt, staat in § 6g tot 6l van de Tsjechische btw-wet. Meestal koopt een niet-btw-plichtige een dienst bij een onderneming in een ander EU-land (reclame, software, platformdiensten) of verleent ze er een dienst aan.',
      'Ze dient alleen een btw-aangifte in over maanden met zo\'n levering, en een opgaaf intracommunautaire prestaties als ze de dienst zelf heeft verleend. Haar binnenlandse facturen blijven zonder btw.'
    ],
    example: 'Een niet-btw-plichtige koopt voor CZK 2.000 aan advertenties bij een Iers bedrijf. Ze wordt geïdentificeerde persoon en geeft 21% btw van CZK 420 aan en betaalt die.',
    match: ['geïdentificeerde perso(?:on|nen)']
  },
  'flat-tax': {
    term: 'Forfaitaire belasting (paušální daň)',
    aka: 'paušální režim',
    definition:
      'De Tsjechische forfaitaire belasting is één maandelijkse betaling die de inkomstenbelasting, de sociale verzekering en de ziektekostenverzekering van een zelfstandige dekt. Wie eraan meedoet, dient geen belastingaangifte en geen overzichten voor de verzekeringen in.',
    explanation: [
      'De regeling valt onder § 2a en § 7a van de Tsjechische wet op de inkomstenbelasting. Ze staat open voor zelfstandigen die niet btw-plichtig zijn en van wie de inkomsten binnen de wettelijke grens blijven; het bedrag hangt af van de inkomensschijf en het soort activiteit.',
      'Aanmelden gaat met een melding aan de belastingdienst. De bedragen per schijf veranderen elk jaar; de rekenhulp voor de forfaitaire belasting toont de actuele.'
    ],
    example: 'Een ontwerpster die niet btw-plichtig is en met haar inkomsten in de eerste schijf valt, betaalt elke maand één vast bedrag aan de belastingdienst en dient na afloop van het jaar geen aangifte in.',
    match: ['forfaitaire belasting', 'paušální daň']
  },
  isdoc: {
    term: 'ISDOC',
    definition:
      'ISDOC is het Tsjechische XML-formaat voor elektronische facturen, dat de meeste Tsjechische boekhoudprogramma\'s kunnen lezen. Het wordt gebruikt tussen bedrijven en bij de overheid.',
    explanation: [
      'Het formaat is ontwikkeld door een vereniging van leveranciers van boekhoudsoftware. Het bestand wordt los verstuurd of samen met de pdf verpakt (ISDOCX), zodat zowel mensen als software de factuur kunnen lezen.',
      'Anders dan Peppol is ISDOC een gegevensformaat, geen netwerk. De wet schrijft het niet voor.'
    ],
    example: 'Een klant vraagt om facturen in ISDOC. De leverancier stuurt het bestand met de pdf mee in de e-mail en de boekhouder importeert het met één klik.',
    match: ['\\bISDOCX?\\b']
  },
  'unreliable-payer': {
    term: 'Onbetrouwbare btw-plichtige',
    aka: 'nespolehlivý plátce',
    definition:
      'Een onbetrouwbare btw-plichtige is een Tsjechische btw-plichtige die de belastingdienst heeft aangemerkt vanwege ernstige schendingen van zijn btw-verplichtingen. Wie hem betaalt, kan aansprakelijk worden voor zijn onbetaalde btw.',
    explanation: [
      'De aanmerking valt onder § 106a van de Tsjechische btw-wet, de aansprakelijkheid van de afnemer onder § 109. De lijst van onbetrouwbare btw-plichtigen en de gepubliceerde bankrekeningen is openbaar in het btw-register.',
      'Aansprakelijkheid kan ook ontstaan door boven de wettelijke grens te betalen op een rekening die de btw-plichtige niet heeft gepubliceerd. Controleer de leverancier in het register voor een grotere betaling.'
    ],
    example: 'Voordat een bedrijf een factuur van CZK 150.000 betaalt, controleert het de leverancier in het register, ziet dat hij onbetrouwbaar is en betaalt de btw rechtstreeks aan de belastingdienst van de leverancier.',
    match: ['onbetrouwbare btw-plichtigen?']
  },
  'self-employed': {
    term: 'OSVČ (zelfstandige)',
    aka: 'osoba samostatně výdělečně činná',
    definition:
      'OSVČ is de Tsjechische term voor een zelfstandige, meestal met een vergunning voor een vrij beroep of ambacht (živnostenský list). Een OSVČ betaalt zelf inkomstenbelasting en voorschotten voor de sociale verzekering en de ziektekostenverzekering.',
    explanation: [
      'Inkomsten uit onderneming worden belast volgens § 7 van de Tsjechische wet op de inkomstenbelasting. De kosten kunnen werkelijk of forfaitair zijn, of de zelfstandige kiest voor de forfaitaire belasting.',
      'De minimale voorschotten voor de verzekeringen worden elk jaar bij wet vastgesteld, en na afloop van het jaar dient de OSVČ overzichten in bij de sociale verzekering en de zorgverzekeraar.'
    ],
    example: 'Een boekhoudster die met een vergunning werkt, is een OSVČ. Ze betaalt elke maand voorschotten voor de verzekeringen en dient na afloop van het jaar een aangifte en de overzichten in.',
    match: ['\\bOSVČ\\b']
  },
  'data-box': {
    term: 'Databox (datová schránka)',
    aka: 'ISDS',
    definition:
      'Een databox is de Tsjechische elektronische brievenbus voor officiële documenten tussen de overheid, bedrijven en burgers. Een bericht dat daar wordt bezorgd, heeft dezelfde werking als een aangetekende brief.',
    explanation: [
      'Bedrijven in het handelsregister en zelfstandigen krijgen er van rechtswege een. Wie er een heeft, dient belastingaangiften en meldingen elektronisch in.',
      'Een btw-aangifte of controleoverzicht kan als XML-bestand via de databox worden verstuurd of via het belastingportaal MOJE daně.'
    ],
    example: 'Een btw-plichtige exporteert de btw-aangifte als XML uit de factuursoftware en stuurt die via zijn databox naar de belastingdienst.',
    match: ['databox(?:en)?', 'datová schránka']
  },

  // Slovak terms.
  'delivery-date': {
    term: 'Leveringsdatum (dátum dodania)',
    definition:
      'De leveringsdatum is de dag waarop een Slowaakse btw-plichtige goederen heeft geleverd of een dienst heeft verricht. Op die dag wordt de btw verschuldigd, en de datum bepaalt in welk tijdvak de levering valt.',
    explanation: [
      'Wanneer de btw verschuldigd wordt, staat in § 19 van de Slowaakse btw-wet. Ontvangt de btw-plichtige de betaling vóór de levering, dan wordt de btw verschuldigd op de dag van betaling.',
      'De factuur moet binnen 15 dagen na de levering of betaling worden uitgegeven (§ 73). De leveringsdatum staat erop als die afwijkt van de uitgiftedatum.'
    ],
    example: 'Een loodgieter rondt zijn werk af op 28 maart en maakt de factuur op 2 april. De leveringsdatum is 28 maart, dus de btw gaat in de aangifte over maart.'
  },
  'ic-dph': {
    term: 'IČ DPH (Slowaaks btw-nummer)',
    aka: 'identifikačné číslo pre daň z pridanej hodnoty',
    definition:
      'IČ DPH is het Slowaakse btw-identificatienummer, dat btw-plichtigen en personen die volgens § 7a zijn geregistreerd krijgen. Het bestaat uit SK gevolgd door de tien cijfers van het DIČ.',
    explanation: [
      'De belastingdienst kent het toe bij de btw-registratie (§ 4 en § 7a van de Slowaakse btw-wet). Het staat op facturen en wordt gebruikt voor handel binnen de EU, waarbij de afnemer het in VIES controleert.',
      'DIČ en IČ DPH zijn niet hetzelfde: elke belastingplichtige heeft een DIČ, alleen wie voor de btw is geregistreerd heeft een IČ DPH.'
    ],
    example: 'Een bedrijf met DIČ 2020123456 registreert zich voor de btw en krijgt IČ DPH SK2020123456, dat het voortaan op zijn facturen vermeldt.',
    match: ['IČ DPH']
  },
  'sk-control-statement': {
    term: 'Controleoverzicht (kontrolný výkaz)',
    aka: 'KV DPH',
    definition:
      'De kontrolný výkaz is de Slowaakse btw-melding met de uitgegeven en ontvangen facturen, waarmee de belastingdienst leveringen tussen leveranciers en afnemers op elkaar afstemt. Hij wordt per tijdvak elektronisch ingediend.',
    explanation: [
      'Hij is verplicht op grond van § 78a van de Slowaakse btw-wet en wordt ingediend over hetzelfde tijdvak als de btw-aangifte, binnen 25 dagen na afloop ervan.',
      'Facturen worden vermeld met het IČ DPH van de andere partij; kleine kassabonnen als totaal. Te laat of niet indienen wordt beboet.'
    ],
    example: 'In oktober heeft een btw-plichtige een factuur aan een andere btw-plichtige gestuurd en een huurfactuur ontvangen. Beide gaan in de kontrolný výkaz over oktober, in te dienen uiterlijk 25 november.',
    match: ['kontrolný výkaz']
  },
  'section-7a-registration': {
    term: 'Registratie volgens § 7a',
    aka: 'osoba registrovaná pre DPH podľa § 7a',
    definition:
      'Registratie volgens § 7a van de Slowaakse btw-wet is bedoeld voor een onderneming die geen btw-plichtige is, maar diensten afneemt van of verleent aan ondernemingen in andere EU-landen. Ze krijgt een IČ DPH en geeft btw aan en betaalt die op afgenomen diensten, maar mag hem niet aftrekken.',
    explanation: [
      'De registratie gebeurt vóór de eerste zo\'n transactie. Meestal koopt een niet-btw-plichtige reclame, software of platformdiensten in het buitenland, of verleent ze een dienst aan een onderneming in een ander EU-land.',
      'Ze dient alleen een btw-aangifte in over tijdvakken met zo\'n dienst, en een opgaaf intracommunautaire prestaties als ze er zelf een heeft verleend. Haar binnenlandse facturen blijven zonder btw.'
    ],
    example: 'Een niet-btw-plichtige koopt voor € 100 aan advertenties bij een Iers bedrijf. Geregistreerd volgens § 7a geeft ze 23% btw van € 23 aan en betaalt die.',
    match: ['§\\s?7a\\b']
  },
  'sk-e-invoicing-2027': {
    term: 'Slowaakse e-facturatie vanaf 2027',
    aka: 'povinná elektronická fakturácia',
    definition:
      'Vanaf 1 januari 2027 moeten binnenlandse facturen tussen ondernemingen in Slowakije gestructureerde elektronische facturen zijn die via gecertificeerde bezorgdiensten worden afgeleverd, in de praktijk via het Peppol-netwerk. Een pdf per e-mail telt dan niet meer.',
    explanation: [
      'De verplichting is door Wet nr. 385/2025 in § 85o van de Slowaakse btw-wet opgenomen. De factuur moet voldoen aan de Europese norm EN 16931, in de praktijk Peppol BIS Billing 3.0 (UBL 2.1), binnen 15 dagen worden uitgegeven en via een gecertificeerde bezorgdienst volgens § 76a worden afgeleverd. Leverancier en afnemer melden de factuurgegevens elk binnen 5 dagen aan de Financiële Directie.',
      'De instemming van de afnemer met e-facturatie is niet meer nodig. De verplichting geldt voor binnenlandse facturen tussen ondernemingen; voor facturen aan consumenten verandert er niets.'
    ],
    example: 'Een boekhoudster factureert een Slowaaks bedrijf haar maandelijkse vergoeding. Vanaf januari 2027 stuurt ze de factuur niet als pdf maar via een bezorgdienst, en die komt direct in de boekhoudsoftware van de klant terecht.'
  },
  szco: {
    term: 'SZČO (Slowaakse zelfstandige)',
    aka: 'samostatne zárobkovo činná osoba',
    definition:
      'SZČO is de Slowaakse term voor een zelfstandige, meestal met een vergunning voor een vrij beroep of ambacht (živnostenský list). Een SZČO betaalt zelf inkomstenbelasting en premies voor de sociale verzekering en de ziektekostenverzekering.',
    explanation: [
      'Inkomsten uit onderneming worden belast volgens § 6 van de Slowaakse wet op de inkomstenbelasting. De kosten kunnen werkelijk of forfaitair zijn.',
      'De sociale verzekering geldt zodra de inkomsten van het vorige jaar boven de wettelijke drempel liggen; de ziektekostenverzekering geldt vanaf het begin. De rekenhulp toont de premies.'
    ],
    example: 'Een ontwerper met een vergunning is een SZČO. Na afloop van het jaar dient hij een aangifte in, trekt hij forfaitaire kosten af en betaalt hij premies op basis van de uitkomst.',
    match: ['\\bSZČO\\b']
  }
};
