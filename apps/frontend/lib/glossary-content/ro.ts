import type { GlossaryTexts } from './types';

/**
 * Romanian texts for every term. Shared terms explain both countries; the
 * Czech-only and Slovak-only terms explain their own country.
 */
export const RO: GlossaryTexts = {
  'vat-payer': {
    term: 'Plătitor și neplătitor de TVA',
    aka: 'plátce DPH (CZ), platiteľ DPH (SK)',
    definition:
      'Plătitorul de TVA este o firmă înregistrată în scopuri de TVA: adaugă TVA la prețuri, îl varsă statului și poate deduce TVA-ul de pe propriile achiziții. Neplătitorul nu adaugă TVA la prețuri și nu poate deduce nimic.',
    explanation: [
      'Cehia: înregistrarea devine obligatorie când cifra de afaceri pe un an calendaristic depășește 2.000.000 CZK, de la 1 ianuarie a anului următor; dacă în cursul anului depășește 2.536.500 CZK, din ziua următoare (§ 6 din Legea TVA). Se poate face și înregistrare voluntară.',
      'Slovacia: înregistrarea devine obligatorie când cifra de afaceri pe un an calendaristic depășește 50.000 €, de la 1 ianuarie a anului următor; dacă în cursul anului depășește 62.500 €, de la livrarea prin care pragul a fost depășit (§ 4 din Legea TVA).',
      'Între cele două se află persoana identificată (CZ), respectiv persoana înregistrată conform § 7a (SK): nu este plătitor de TVA, dar trebuie să declare și să plătească TVA pentru anumite servicii din alte țări UE.'
    ],
    example:
      'O designeriță din Cehia, plătitoare de TVA, cere 10.000 CZK pentru un logo, adaugă TVA de 21 %, adică 2.100 CZK, și facturează 12.100 CZK. Dacă ar fi neplătitoare, ar factura 10.000 CZK.',
    match: [
      'plătit(?:or|orul|orului|ori|orii|orilor|oare|oarea|oarei) de TVA',
      'neplătit(?:or|orul|orului|ori|orii|orilor|oare|oarea|oarei)(?: de TVA)?'
    ]
  },
  'vat-rate': {
    term: 'Cota de TVA',
    definition:
      'Cota de TVA este procentul aplicat bazei de impozitare pentru a obține TVA-ul. În Cehia, din 1 ianuarie 2024, cotele sunt 21 % și 12 %; în Slovacia, din 1 ianuarie 2025, sunt 23 %, 19 % și 5 %. Unele livrări sunt scutite.',
    explanation: [
      'Ce cotă se aplică stabilesc § 47 din Legea TVA cehă și § 27 din Legea TVA slovacă, împreună cu anexele lor. Cota standard se aplică ori de câte ori legea nu prevede o cotă redusă sau o scutire.',
      'Factura unui plătitor de TVA arată cota pentru fiecare rând și un rezumat al TVA pe cote. La taxarea inversă furnizorul nu afișează TVA; îl calculează clientul.'
    ],
    example: 'La 500 CZK fără TVA, TVA-ul ceh este de 105 CZK la cota de 21 % sau de 60 CZK la cota de 12 %. La 100 € fără TVA, TVA-ul slovac este de 23 € la cota de 23 % sau de 5 € la cota de 5 %.',
    match: ['cot(?:a|ă|e|ele|ei|elor) de TVA']
  },
  'tax-base': {
    term: 'Baza de impozitare (TVA)',
    definition:
      'Baza de impozitare este suma din care se calculează TVA-ul: tot ce a primit sau urmează să primească furnizorul pentru livrare, fără TVA-ul propriu-zis.',
    explanation: [
      'Ce intră în ea stabilesc § 36 din Legea TVA cehă și § 22 din cea slovacă. Costurile accesorii refacturate clientului, de exemplu transportul sau ambalajul, fac parte din ea.',
      'La o livrare într-o monedă străină, baza de impozitare se convertește la cursul stabilit de Legea TVA. Se corectează printr-o notă de credit, niciodată prin rescrierea facturii inițiale.'
    ],
    example: 'Un tâmplar cere 20.000 CZK pentru o masă și 1.000 CZK pentru livrare, ambele fără TVA. Baza de impozitare este de 21.000 CZK, iar TVA-ul de 21 % aplicat ei este de 4.410 CZK.',
    match: ['baz(?:a|ă|ei|ele|elor) de impozitare']
  },
  invoice: {
    term: 'Factură',
    aka: 'faktura (CZ), faktúra (SK)',
    definition:
      'Factura este documentul prin care furnizorul îi facturează clientului bunuri sau servicii și îi cere plata. Factura unui plătitor de TVA trebuie să îndeplinească în plus cerințele Legii TVA.',
    explanation: [
      'Orice firmă trebuie să-și treacă pe facturi denumirea, sediul și codul de identificare (IČO), la fel ca pe toate documentele comerciale (§ 435 din Codul civil ceh, § 3a din Codul comercial slovac).',
      'În Cehia, plătitorul de TVA emite un document fiscal conform § 28 și § 29 din Legea TVA. În Slovacia, factura însăși este documentul de TVA, emisă conform § 71, cu elementele din § 74.',
      'Neplătitorul emite factura fără TVA. Legea TVA nu i se aplică, dar mențiunile cerute de dreptul comercial rămân obligatorii.'
    ],
    example:
      'Un programator freelancer neplătitor de TVA facturează 30.000 CZK pentru un site web. Factura conține numele, adresa și IČO-ul lui, datele clientului, lucrarea, suma, scadența și contul bancar.',
    match: ['factur(?:a|ă|i|ii|ile|ilor)']
  },
  'invoice-number': {
    term: 'Numărul facturii',
    definition:
      'Numărul facturii identifică documentul în mod unic în seria emitentului. Pentru un plătitor de TVA este o mențiune obligatorie și nu se poate repeta în cadrul aceleiași serii.',
    explanation: [
      'Legea TVA cehă (§ 29 alin. 1) cere un număr de evidență atribuit într-una sau mai multe serii; Legea TVA slovacă (§ 74 alin. 1) un număr de ordine care identifică factura în mod unic. Formatul îl alege emitentul.',
      'Numărul facturii se folosește adesea ca simbol variabil al plății, ca încasările să poată fi asociate cu facturile.'
    ],
    example: 'Seria 2026001, 2026002, 2026003 … este corectă. Două facturi diferite cu numărul 2026002 în aceeași serie nu sunt.',
    match: ['număr(?:ul)? (?:de )?factur(?:ă|ii)', 'numer(?:e|ele) (?:de )?factur(?:ă|i|ilor)']
  },
  'advance-invoice': {
    term: 'Factură de avans',
    aka: 'factură proformă, zálohová faktura',
    definition:
      'Factura de avans este o cerere de plată a unui avans înainte de livrarea bunurilor sau serviciilor. Nu este un document de TVA; plătitorul de TVA emite unul abia după ce încasează banii.',
    explanation: [
      'O plată primită înaintea livrării naște obligația de a declara TVA în ziua încasării: § 20a alin. 2 din Legea TVA cehă, § 19 alin. 4 din cea slovacă. Plătitorul emite apoi un document de TVA pentru plata primită.',
      'După livrare se emite factura finală, din care se scade avansul. Neplătitorul are de gestionat doar plata: întâi factura de avans, apoi decontarea.'
    ],
    example:
      'O fotografă cere un avans de 5.000 CZK înaintea unei nunți și trimite o factură de avans. Când primește banii, emite pentru ei un document fiscal. După nuntă facturează suma totală de 15.000 CZK minus cei 5.000 CZK deja plătiți.',
    match: ['factur(?:a|ă|i|ii|ile|ilor) de avans', 'factur(?:a|ă|i|ii|ile|ilor) pro ?form(?:a|ă|e)']
  },
  'credit-note': {
    term: 'Notă de credit',
    aka: 'dobropis, opravný daňový doklad (CZ), opravná faktúra (SK)',
    definition:
      'Nota de credit este documentul prin care furnizorul reduce o sumă facturată anterior, de exemplu după un retur, o reducere sau o greșeală. La un plătitor de TVA corectează și baza de impozitare, și TVA-ul.',
    explanation: [
      'Cehia: corecția este reglementată de § 42 din Legea TVA, iar documentul fiscal de corecție de § 45. Slovacia: modificarea bazei de impozitare de § 25, iar conform § 71 alin. 2 documentul de corecție este el însuși o factură.',
      'Nota de credit face trimitere la factura inițială și arată diferența, nu un total nou. Factura inițială nu se rescrie și nu se șterge niciodată.'
    ],
    example: 'Niște scaune au fost facturate cu 12.100 CZK cu TVA. Clientul returnează unul, așa că furnizorul emite o notă de credit de −2.420 CZK cu TVA, cu trimitere la factura inițială.',
    match: ['not(?:a|ă|e|ele|ei|elor) de credit']
  },
  'reverse-charge': {
    term: 'Taxare inversă',
    aka: 'přenesená daňová povinnost (CZ), prenesenie daňovej povinnosti (SK)',
    definition:
      'Taxarea inversă este un regim în care TVA-ul îl contabilizează clientul, nu furnizorul. Furnizorul facturează fără TVA, iar clientul calculează și declară taxa, de regulă deducând-o în același timp.',
    explanation: [
      'În interiorul unei țări se aplică doar livrărilor enumerate de lege, cum ar fi lucrările de construcții sau deșeurile, și doar între plătitori de TVA: § 92a–92i din Legea TVA cehă (construcțiile în § 92e), § 69 alin. 12 din cea slovacă. Același principiu se aplică serviciilor și bunurilor între firme din țări UE diferite.',
      'Factura arată codul de TVA al clientului și mențiunea că TVA-ul îl datorează clientul. Livrările interne cu taxare inversă intră în declarația de control.'
    ],
    example:
      'O firmă de construcții execută lucrări pentru alt plătitor de TVA în valoare de 100.000 CZK. Facturează 100.000 CZK fără TVA, cu mențiunea „daň odvede zákazník”, iar clientul adaugă TVA de 21 % și îl declară.',
    match: ['taxar(?:e|ea|ii) invers(?:ă|a|e)', 'reverse[- ]charge']
  },
  'recapitulative-statement': {
    term: 'Declarație recapitulativă',
    aka: 'souhrnné hlášení (CZ), súhrnný výkaz (SK), EC Sales List',
    definition:
      'Declarația recapitulativă este un raport către administrația fiscală care enumeră livrările de bunuri și serviciile prestate către firme din alte țări UE. Datele sunt verificate încrucișat în toată UE prin VIES.',
    explanation: [
      'Cehia: § 102 din Legea TVA, depusă electronic în termen de 25 de zile de la sfârșitul lunii în care au avut loc livrările. Slovacia: § 80, depusă în termen de 25 de zile de la sfârșitul lunii sau trimestrial, în condițiile din § 80.',
      'Conține codul de TVA al fiecărui client străin, tipul livrării și valoarea totală pe perioadă. Fără livrări către alte țări UE nu se depune.'
    ],
    example: 'O traducătoare a facturat în martie unei firme germane și uneia austriece. Până pe 25 aprilie depune declarația recapitulativă cu ambele coduri de TVA și totalurile din martie.',
    match: ['declarați(?:a|e|ei|ii|ile|ilor) recapitulativ(?:a|ă|e)']
  },
  'vat-return': {
    term: 'Decont de TVA',
    aka: 'přiznání k DPH (CZ), daňové priznanie k DPH (SK)',
    definition:
      'Decontul de TVA este formularul în care plătitorul de TVA raportează, pentru fiecare perioadă fiscală, TVA-ul colectat și TVA-ul deductibil și stabilește taxa de plată sau excedentul de deducere.',
    explanation: [
      'Cehia: cine depune stabilește § 101 din Legea TVA; decontul se depune electronic până în a 25-a zi după perioada fiscală, iar un termen care cade într-un weekend sau într-o zi de sărbătoare se mută în următoarea zi lucrătoare. Slovacia: § 78, depus în termen de 25 de zile de la sfârșitul perioadei, cu plata taxei în același termen.',
      'Odată cu decontul, plătitorul depune declarația de control și, dacă e cazul, declarația recapitulativă.'
    ],
    example: 'Un plătitor lunar depune decontul pentru septembrie până pe 25 octombrie. TVA colectat de 42.000 CZK minus deduceri de 15.000 CZK înseamnă 27.000 CZK de plată.',
    match: ['decont(?:ul|ului|uri|urile|urilor)? de TVA']
  },
  'tax-period': {
    term: 'Perioada fiscală pentru TVA',
    definition:
      'Perioada fiscală este intervalul de timp acoperit de un decont de TVA: o lună calendaristică sau, în condițiile stabilite de lege, un trimestru calendaristic.',
    explanation: [
      'Cehia: implicit este luna (§ 99 din Legea TVA); plătitorul poate trece la trimestru conform § 99a, printre altele dacă cifra de afaceri din anul anterior a fost de cel mult 15.000.000 CZK, și trebuie să anunțe administrația fiscală până la sfârșitul lunii ianuarie. Persoanele juridice depun totuși declarația de control lunar.',
      'Slovacia: perioada fiscală este stabilită de § 77 din Legea TVA. Implicit este luna, iar plătitorul care îndeplinește condițiile poate alege trimestrul.'
    ],
    example: 'Un plătitor trimestrial depune decontul pentru iulie–septembrie până pe 25 octombrie. Un plătitor lunar depune câte un decont pe lună.',
    match: ['perioad(?:a|ă|e|ele|ei|elor) fiscal(?:ă|e)']
  },
  oss: {
    term: 'OSS',
    aka: 'One Stop Shop, ghișeu unic',
    definition:
      'OSS este un regim prin care o firmă declară TVA-ul pentru vânzările de bunuri și servicii către consumatori din alte țări UE într-un singur decont în propria țară, în loc să se înregistreze în fiecare țară.',
    explanation: [
      'Vânzările la distanță către consumatori din altă țară UE se impozitează cu cota țării clientului după depășirea pragului valabil în toată UE. OSS îi permite vânzătorului să declare și să plătească acest TVA prin administrația fiscală din țara lui: § 110a–110l din Legea TVA cehă, § 68–68b din cea slovacă.',
      'Înscrierea este voluntară și se face electronic. Decontul OSS este trimestrial și arată cifra de afaceri și TVA-ul separat pentru fiecare țară.'
    ],
    example: 'Un magazin online din Brno vinde consumatorilor din Slovacia și Polonia. Peste prag aplică TVA slovac și polonez și le declară pe amândouă într-un singur decont OSS trimestrial.',
    match: ['OSS', 'One Stop Shop']
  },
  'e-invoice': {
    term: 'Factură electronică',
    aka: 'e-factură',
    definition:
      'Factura electronică este o factură emisă și transmisă electronic, ca PDF sau ca fișier structurat (ISDOC, Peppol UBL). O factură structurată poate fi citită de programul de contabilitate fără a fi retastată.',
    explanation: [
      'Ambele legi ale TVA tratează factura electronică la fel ca pe cea pe hârtie și în prezent o permit cu acordul clientului (§ 26 alin. 3 din legea cehă, § 71 alin. 1 din cea slovacă). Trebuie asigurate autenticitatea originii, integritatea conținutului și lizibilitatea.',
      'În Slovacia, de la 1 ianuarie 2027, facturile interne între firme trebuie să fie facturi electronice structurate, transmise prin servicii de livrare certificate, în practică prin rețeaua Peppol. În Cehia, facturile structurate rămân voluntare.'
    ],
    example: 'Un furnizor trimite pe e-mail o factură PDF cu un fișier ISDOC atașat. Contabilul clientului importă fișierul, iar datele se completează singure.',
    match: ['factur(?:a|ă|i|ii|ile|ilor) electronic(?:a|ă|e)', 'e-factur(?:a|ă|i|ii|ile|ilor)']
  },
  peppol: {
    term: 'Peppol',
    definition:
      'Peppol este o rețea internațională și un set de standarde pentru schimbul de facturi electronice și alte documente comerciale între firme și instituții publice. Factura circulă ca fișier structurat Peppol BIS (UBL) prin puncte de acces certificate.',
    explanation: [
      'Emitentul și destinatarul se conectează prin furnizorul lor de punct de acces și sunt găsiți după un identificator, de obicei codul de TVA sau codul de identificare al firmei. Peppol BIS Billing 3.0 se bazează pe standardul european EN 16931.',
      'Slovacia: de la 1 ianuarie 2027, facturile B2B interne trec prin servicii de livrare certificate, în practică prin rețeaua Peppol. Cehia: Peppol este voluntar.'
    ],
    example: 'O firmă cehă facturează unui client belgian. În loc de PDF trimite factura prin Peppol, iar aceasta apare direct în sistemul de contabilitate al clientului.',
    match: ['Peppol']
  },
  'variable-symbol': {
    term: 'Simbol variabil',
    aka: 'variabilní symbol, VS',
    definition:
      'Simbolul variabil este un număr de până la zece cifre pe care plătitorul îl introduce la un transfer bancar, ca destinatarul să știe ce se plătește. Pe factură este de obicei numărul facturii.',
    explanation: [
      'Este o convenție a plăților interne din Cehia și Slovacia; nicio lege fiscală nu îl cere pe factură. Fără el, asocierea încasărilor cu facturile e dificilă.',
      'Codurile QR de plată conțin simbolul variabil, așa că clientul nu trebuie să-l tasteze. La plățile SEPA el circulă în referința plății.'
    ],
    example: 'Factura 2026015 are simbolul variabil 2026015. Clientul îl introduce la plată, iar programul furnizorului asociază plata cu factura.',
    match: ['simbol(?:ul|ului|uri|urile|urilor)? variabil(?:e)?']
  },
  'due-date': {
    term: 'Data scadenței',
    aka: 'datum splatnosti (CZ), dátum splatnosti (SK)',
    definition:
      'Data scadenței este ziua până la care clientul trebuie să plătească factura. După această dată clientul este în întârziere, iar furnizorul poate cere dobânzi penalizatoare.',
    explanation: [
      'Cehia: fără un termen convenit, creditorul poate cere plata imediat, iar debitorul trebuie să plătească fără întârzieri nejustificate (§ 1958 alin. 2 din Codul civil). Între firme, un termen de peste 60 de zile se aplică doar dacă a fost convenit expres și nu este vădit inechitabil față de creditor (§ 1963).',
      'Slovacia: între firme, termenul convenit nu poate depăși 60 de zile de la primirea facturii sau de la executarea prestației, oricare este mai târziu (§ 340a din Codul comercial).',
      'Plata este la timp când banii ajung în contul creditorului până la scadență, nu când îi trimite debitorul.'
    ],
    example: 'O factură emisă pe 1 iunie cu termen de plată de 14 zile are scadența pe 15 iunie. Dacă banii sosesc pe 18 iunie, clientul întârzie trei zile.',
    match: ['dat(?:a|ă|ele) scadenței', 'scadenț(?:a|ă|e|ele|ei)']
  },
  'late-payment-interest': {
    term: 'Dobândă penalizatoare',
    aka: 'úrok z prodlení (CZ), úrok z omeškania (SK)',
    definition:
      'Dobânda penalizatoare este suma pe care debitorul o plătește în plus față de factură pentru fiecare zi de întârziere. Dacă părțile nu au convenit o rată, aceasta este stabilită prin hotărâre de guvern.',
    explanation: [
      'Dreptul la ea are la bază § 1970 din Codul civil ceh și, pentru obligațiile comerciale, § 369 din Codul comercial slovac.',
      'Creditorul nu este obligat să o ceară; dacă vrea, menționează suma într-o somație sau într-o factură separată. Verificați hotărârea în vigoare înainte de calcul.'
    ],
    example: 'Un client plătește cu 20 de zile întârziere. Furnizorul trimite o somație cu dobânda pentru cele 20 de zile, calculată la suma datorată.',
    match: ['dobân(?:dă|da|zi|zile|zii|zilor) penalizato(?:are|area)', 'dobân(?:dă|da|zi|zile|zii|zilor) de întârziere']
  },
  iban: {
    term: 'IBAN',
    aka: 'International Bank Account Number',
    definition:
      'IBAN este formatul internațional al numărului de cont bancar, care începe cu codul țării și două cifre de control. IBAN-urile cehe și slovace au 24 de caractere: codul țării, cifrele de control, codul băncii, prefixul contului și numărul contului.',
    explanation: [
      'IBAN-ul se folosește la plățile SEPA în euro, la plățile din străinătate și la plățile QR; în Slovacia și la orice plată internă. Cifrele de control prind majoritatea greșelilor de tastare înainte ca banii să plece.',
      'Facturile cehe arată de obicei atât numărul de cont intern, cât și IBAN-ul, iar cele slovace IBAN-ul.'
    ],
    example: 'Contul ceh 19-2000145399/0800 are IBAN-ul CZ65 0800 0000 1920 0014 5399. Spațiile sunt doar pentru lizibilitate.',
    match: ['IBAN']
  },
  'qr-payment': {
    term: 'Plată QR',
    aka: 'QR Platba (SPAYD), PAY by square',
    definition:
      'Plata QR este un cod QR pe factură care conține numărul de cont, suma, simbolul variabil și alte date de plată. Clientul îl scanează în aplicația băncii și nu tastează nimic.',
    explanation: [
      'Băncile cehe folosesc formatul QR Platba (SPAYD) al Asociației Bancare Cehe, iar cele slovace formatul PAY by square.',
      'Codul nu este o parte obligatorie a facturii, dar grăbește plata și previne greșelile la numărul de cont și la simbolul variabil.'
    ],
    example: 'O factură de 8.470 CZK are un cod QR în colț. Clientul îl scanează, banca completează contul, suma și simbolul variabil, iar el doar confirmă.',
    match: ['pl(?:ată|ata|ăți|ățile|ăților) QR', 'PAY by square', 'SPAYD']
  },
  vies: {
    term: 'VIES',
    aka: 'VAT Information Exchange System',
    definition:
      'VIES este sistemul Comisiei Europene prin care se verifică dacă o firmă din altă țară UE are un cod de TVA valabil pentru comerțul intracomunitar. Prin el, țările UE fac schimb și de date din declarațiile recapitulative.',
    explanation: [
      'Înainte de a factura cu taxare inversă unei firme din altă țară UE, verificați-i codul de TVA în VIES. Un cod invalid înseamnă că clientul nu este înregistrat în scopuri de TVA.',
      'Salvarea rezultatului cu dată este o dovadă bună că furnizorul a acționat cu bună-credință.'
    ],
    example: 'O designeriță facturează unei agenții austriece. VIES confirmă că acel cod de TVA ATU12345678 este valabil, așa că designerița facturează fără TVA ceh.',
    match: ['VIES']
  },
  'exchange-rate': {
    term: 'Cursul de schimb pentru TVA',
    definition:
      'La o factură în monedă străină, baza de impozitare și TVA-ul se convertesc la cursul stabilit de Legea TVA. Plătitorii cehi folosesc cursul Băncii Naționale a Cehiei din ziua în care ia naștere obligația fiscală; plătitorii slovaci cursul BCE sau al Băncii Naționale a Slovaciei din ziua precedentă.',
    explanation: [
      'Cehia: § 4 alin. 8 din Legea TVA; în locul cursului ČNB se poate folosi ultimul curs publicat de Banca Centrală Europeană. Slovacia: § 26 alin. 1, cursul de referință valabil în ziua dinaintea nașterii obligației fiscale.',
      'Factura poate fi în euro sau în orice altă monedă, dar TVA-ul trebuie arătat și în moneda națională.'
    ],
    example: 'Un plătitor ceh facturează 1.000 € fără TVA, cu data livrării taxabile 10 martie și un curs ČNB de 25,00 CZK/€ în acea zi. Baza de impozitare este de 25.000 CZK, iar TVA-ul de 21 % este de 5.250 CZK.',
    match: ['curs(?:ul|ului|uri|urile|urilor)? de schimb']
  },
  dic: {
    term: 'DIČ (cod fiscal)',
    aka: 'daňové identifikační číslo',
    definition:
      'DIČ este codul de identificare fiscală atribuit de administrația fiscală. În Cehia are forma CZ urmat de 8–10 cifre și servește drept cod de TVA; în Slovacia are 10 cifre, iar codul de TVA este separat, IČ DPH.',
    explanation: [
      'Faptul că o firmă are DIČ nu o face plătitoare de TVA: îl au și cei înregistrați doar pentru impozitul pe venit.',
      'Un plătitor de TVA ceh își trece propriul DIČ pe documentele fiscale și, la livrările către alt plătitor, și DIČ-ul clientului. Un plătitor slovac trece IČ DPH. Valabilitatea pentru comerțul în UE se verifică în VIES.'
    ],
    example: 'O firmă cehă cu IČO 12345678 are DIČ CZ12345678. Un întreprinzător individual slovac cu DIČ 1023456789 primește la înregistrarea în scopuri de TVA IČ DPH SK1023456789.',
    match: ['DIČ']
  },
  ico: {
    term: 'IČO (cod de identificare a firmei)',
    aka: 'identifikační číslo osoby (CZ), identifikačné číslo organizácie (SK)',
    definition:
      'IČO este numărul de identificare din opt cifre al unei firme sau al altei organizații în registrele de stat cehe și slovace. Apare pe facturi și pe toate documentele comerciale.',
    explanation: [
      'Se atribuie la înființarea firmei sau la începerea activității și nu se schimbă niciodată. Poate fi căutat în registrul ceh ARES sau în registrul slovac al persoanelor juridice.',
      'IČO identifică firma; nu este un cod fiscal. Pentru taxe se folosesc DIČ și, în Slovacia, IČ DPH.'
    ],
    example: 'Într-un program de facturare, după introducerea IČO-ului clientului, numele și adresa se completează din registru.',
    match: ['IČO']
  },
  'flat-rate-expenses': {
    term: 'Cheltuieli forfetare',
    aka: 'výdajový paušál (CZ), paušálne výdavky (SK)',
    definition:
      'Cheltuielile forfetare îi permit unei persoane care desfășoară o activitate independentă să deducă un procent fix din venit în locul cheltuielilor reale. În Slovacia este 60 % din venit, cel mult 20.000 € pe an; în Cehia procentul depinde de tipul activității.',
    explanation: [
      'Cehia: § 7 alin. 7 din Legea impozitului pe venit stabilește procentele și plafonul. Slovacia: § 6 alin. 10 din Legea impozitului pe venit.',
      'Scutește de ținerea evidenței cheltuielilor, dar poate ieși mai dezavantajos decât cheltuielile reale pentru o afacere cu costuri mari.'
    ],
    example: 'Un programator slovac cu un venit de 30.000 € deduce 60 %, adică 18.000 €. La un venit de 40.000 € ar fi 24.000 €, așa că deduce doar plafonul de 20.000 €.',
    match: ['cheltuiel(?:i|ile|ilor) forfetare']
  },

  // Czech terms.
  'taxable-supply-date': {
    term: 'DUZP (data livrării taxabile)',
    aka: 'datum uskutečnění zdanitelného plnění',
    definition:
      'DUZP este ziua în care un plătitor de TVA ceh a livrat bunurile sau a prestat serviciul, ori a încasat plata, dacă aceasta a venit mai devreme. În această zi ia naștere obligația de a declara TVA, iar ea decide în ce perioadă fiscală intră livrarea.',
    explanation: [
      'Obligația de a declara TVA la data livrării sau la o plată anterioară este stabilită de § 20a din Legea TVA cehă. § 21 spune când are loc livrarea: la bunuri de regulă la predare, la servicii în ziua prestării sau a emiterii documentului fiscal, oricare este mai devreme.',
      'Documentul fiscal trebuie emis în termen de 15 zile de la ziua în care a luat naștere obligația (§ 28 alin. 8). DUZP se trece pe el și nu trebuie să coincidă cu data emiterii.'
    ],
    example: 'Un instalator termină lucrarea pe 28 martie și emite factura pe 2 aprilie. DUZP este 28 martie, așa că TVA-ul intră în decontul pentru martie.',
    match: ['DUZP', 'dat(?:a|ă|ele) livrării taxabile']
  },
  'tax-document': {
    term: 'Document fiscal (daňový doklad)',
    definition:
      'Documentul fiscal este documentul pe care un plătitor de TVA ceh îl emite pentru o livrare taxabilă; clientul are nevoie de el ca să deducă TVA-ul. Elementele lui sunt stabilite de § 29 din Legea TVA cehă.',
    explanation: [
      'Tipurile și emiterea sunt reglementate de § 26 și § 28, conținutul de § 29. Printre ele se numără documentul fiscal obișnuit, cel simplificat și cel de corecție.',
      'Elementele obligatorii includ numărul de evidență, DIČ-ul ambelor părți, descrierea, data emiterii, DUZP, baza de impozitare, cota și TVA-ul. O factură care le conține este un document fiscal.'
    ],
    example: 'Factura unui plătitor intitulată „Faktura – daňový doklad”, cu număr, DUZP, DIČ-ul ambelor părți și un rezumat al TVA pe cote, este un document fiscal.',
    match: ['document(?:ul|ului|e|ele|elor)? fiscal(?:e)?', 'daňov(?:ý|ého|ým) doklad(?:u|em)?']
  },
  'simplified-tax-document': {
    term: 'Document fiscal simplificat',
    aka: 'zjednodušený daňový doklad',
    definition:
      'Documentul fiscal simplificat este un document fiscal ceh cu mai puține elemente, permis când totalul nu depășește 10.000 CZK. Exemplul tipic este bonul dintr-un magazin.',
    explanation: [
      'Este reglementat de § 30 din Legea TVA cehă. Nu trebuie să-l identifice pe client, iar prețul cu TVA împreună cu cota pot înlocui baza de impozitare și valoarea TVA.',
      'Nu poate fi folosit, de exemplu, la taxarea inversă sau la o livrare de bunuri în altă țară UE.'
    ],
    example: 'O cafenea plătitoare de TVA dă pentru o cafea și o prăjitură un bon de 180 CZK cu DIČ-ul ei, data, prețul cu TVA și cota.',
    match: ['document(?:ul|ului|e|ele|elor)? fiscal(?:e)? simplificat(?:e)?']
  },
  'control-statement': {
    term: 'Declarația de control (kontrolní hlášení)',
    aka: 'KH',
    definition:
      'Declarația de control este un raport de TVA ceh care enumeră documentele fiscale emise și primite, folosit de administrația fiscală ca să potrivească livrările între furnizori și clienți. Se depune electronic odată cu decontul sau lunar.',
    explanation: [
      'Este cerută de § 101c din Legea TVA cehă, cu termenele din § 101e: persoanele fizice o depun pentru aceeași perioadă ca decontul, persoanele juridice întotdeauna lunar, până în a 25-a zi după perioadă.',
      'Documentele de peste 10.000 CZK cu TVA se trec individual, cu DIČ-ul celeilalte părți, iar cele mai mici în total. Depunerea întârziată sau lipsa ei se sancționează.'
    ],
    example: 'În octombrie un plătitor a emis o factură de 60.000 CZK către alt plătitor și a primit o factură de chirie de 24.200 CZK. Ambele se trec individual în declarația de control pentru octombrie, depusă până pe 25 noiembrie.',
    match: ['kontrolní(?:ho|m)? hlášení', 'declarați(?:a|e|ei|ii|ile|ilor) de control']
  },
  'identified-person': {
    term: 'Persoană identificată',
    aka: 'identifikovaná osoba',
    definition:
      'Persoana identificată este o firmă cehă care nu este plătitoare de TVA, dar este înregistrată în scopuri de TVA din cauza serviciilor sau bunurilor din alte țări UE. Trebuie să declare și să plătească TVA pentru aceste achiziții, dar nu îl poate deduce.',
    explanation: [
      'Când devine o firmă persoană identificată stabilesc § 6g–6l din Legea TVA cehă. De obicei, un neplătitor cumpără un serviciu de la o firmă din altă țară UE (publicitate, software, servicii de platformă) sau prestează un serviciu pentru una.',
      'Depune decont de TVA doar pentru lunile cu astfel de operațiuni și declarație recapitulativă dacă a prestat serviciul. Facturile ei interne rămân fără TVA.'
    ],
    example: 'Un neplătitor cumpără publicitate de 2.000 CZK de la o firmă irlandeză. Devine persoană identificată și declară și plătește TVA de 21 %, adică 420 CZK.',
    match: ['persoan(?:a|ă|e|ele|ei|elor) identificat(?:a|ă|e)']
  },
  'flat-tax': {
    term: 'Impozit forfetar (paušální daň)',
    aka: 'paušální režim',
    definition:
      'Impozitul forfetar ceh este o plată lunară unică ce acoperă impozitul pe venit, asigurările sociale și asigurările de sănătate ale unei persoane care desfășoară o activitate independentă. Cine intră în acest regim nu depune declarație de impunere și nici declarații pentru asigurări.',
    explanation: [
      'Este reglementat de § 2a și § 7a din Legea impozitului pe venit cehă. Este deschis persoanelor cu activitate independentă care nu sunt plătitoare de TVA și al căror venit rămâne în limita legală; plata depinde de tranșa de venit și de tipul activității.',
      'Intrarea în regim se face printr-o notificare la administrația fiscală. Sumele pe tranșe se schimbă în fiecare an; calculatorul de impozit forfetar le arată pe cele actuale.'
    ],
    example: 'O designeriță neplătitoare de TVA, cu venitul în prima tranșă, plătește lunar o sumă fixă administrației fiscale și nu depune nicio declarație după încheierea anului.',
    match: ['impozit(?:ul|ului)? forfetar', 'paušální(?:ho|m)? (?:daň|daně|daní|režim(?:u|em)?)']
  },
  isdoc: {
    term: 'ISDOC',
    definition:
      'ISDOC este formatul XML ceh pentru facturi electronice, citit de majoritatea programelor de contabilitate cehe. Se folosește între firme și în administrația publică.',
    explanation: [
      'A fost creat de o asociație a producătorilor de software de contabilitate. Fișierul se trimite separat sau împreună cu PDF-ul (ISDOCX), astfel încât factura s-o poată citi și oamenii, și programele.',
      'Spre deosebire de Peppol, ISDOC este un format de date, nu o rețea. Legea nu îl impune.'
    ],
    example: 'Un client cere facturile în format ISDOC. Furnizorul atașează fișierul la e-mail împreună cu PDF-ul, iar contabilul îl importă dintr-un clic.',
    match: ['ISDOC']
  },
  'unreliable-payer': {
    term: 'Plătitor nesigur',
    aka: 'nespolehlivý plátce',
    definition:
      'Plătitorul nesigur este un plătitor de TVA ceh pe care administrația fiscală l-a marcat pentru încălcări grave ale obligațiilor privind TVA. Cine îi plătește poate deveni răspunzător pentru TVA-ul neachitat de acesta.',
    explanation: [
      'Marcajul este reglementat de § 106a din Legea TVA cehă, răspunderea clientului de § 109. Lista plătitorilor nesiguri și conturile bancare publicate sunt publice în registrul TVA.',
      'Răspunderea poate apărea și la o plată peste limita legală într-un cont pe care plătitorul nu l-a publicat. Înaintea unei plăți mai mari, verificați furnizorul în registru.'
    ],
    example: 'Înainte să plătească o factură de 150.000 CZK, o firmă verifică furnizorul în registru, află că este plătitor nesigur și plătește TVA-ul direct administrației fiscale a furnizorului.',
    match: ['plătit(?:or|orul|orului|ori|orii|orilor) nesigur(?:i)?', 'nespolehliv(?:ý|ého|ým|í) plátc(?:e|em|i)']
  },
  'self-employed': {
    term: 'OSVČ (persoană cu activitate independentă)',
    aka: 'osoba samostatně výdělečně činná',
    definition:
      'OSVČ este termenul ceh pentru o persoană fizică ce desfășoară o activitate independentă, de obicei pe baza unei autorizații de meserie (živnostenský list). Își plătește singură impozitul pe venit și avansurile pentru asigurările sociale și de sănătate.',
    explanation: [
      'Veniturile din activitate se impozitează conform § 7 din Legea impozitului pe venit cehă. Cheltuielile pot fi reale sau forfetare, iar persoana poate alege și impozitul forfetar.',
      'Avansurile minime pentru asigurări le stabilește legea în fiecare an, iar după încheierea anului OSVČ depune declarații la casa de asigurări sociale și la casa de asigurări de sănătate.'
    ],
    example: 'O contabilă care lucrează pe autorizație de meserie este OSVČ. Plătește lunar avansurile pentru asigurări, iar după încheierea anului depune declarația de impunere și declarațiile pentru asigurări.',
    match: ['OSVČ']
  },
  'data-box': {
    term: 'Cutie de date (datová schránka)',
    aka: 'ISDS',
    definition:
      'Cutia de date este căsuța electronică cehă pentru documente oficiale între stat, firme și cetățeni. Un mesaj livrat în ea are același efect ca o scrisoare recomandată.',
    explanation: [
      'Firmele din registrul comerțului și persoanele fizice cu activitate independentă o primesc prin lege. Cine are una depune declarațiile fiscale și rapoartele electronic.',
      'Decontul de TVA sau declarația de control se pot trimite prin cutia de date ca fișier XML sau prin portalul fiscal MOJE daně.'
    ],
    example: 'Un plătitor exportă decontul de TVA ca XML din programul de facturare și îl trimite administrației fiscale prin cutia lui de date.',
    match: ['cut(?:ie|ia|ii|iile|iei|iilor) de date', 'datov(?:á|é|ou) schránk(?:a|y|u|ou)']
  },

  // Slovak terms.
  'delivery-date': {
    term: 'Data livrării (dátum dodania)',
    definition:
      'Data livrării este ziua în care un plătitor de TVA slovac a livrat bunurile sau a prestat un serviciu. În această zi ia naștere obligația fiscală, iar ea decide în ce perioadă fiscală intră livrarea.',
    explanation: [
      'Când ia naștere obligația fiscală stabilește § 19 din Legea TVA slovacă. Dacă plătitorul încasează plata înainte de livrare, obligația ia naștere în ziua plății.',
      'Factura trebuie emisă în termen de 15 zile de la livrare sau de la plată (§ 73). Data livrării se trece pe ea dacă diferă de data emiterii.'
    ],
    example: 'Un instalator termină lucrarea pe 28 martie și emite factura pe 2 aprilie. Data livrării este 28 martie, așa că TVA-ul intră în decontul pentru martie.'
  },
  'ic-dph': {
    term: 'IČ DPH (cod de TVA slovac)',
    aka: 'identifikačné číslo pre daň z pridanej hodnoty',
    definition:
      'IČ DPH este codul slovac de identificare în scopuri de TVA, atribuit plătitorilor de TVA și persoanelor înregistrate conform § 7a. Are forma SK urmat de cele zece cifre ale DIČ.',
    explanation: [
      'Administrația fiscală îl atribuie la înregistrarea în scopuri de TVA (§ 4 și § 7a din Legea TVA slovacă). Apare pe facturi și se folosește în comerțul intracomunitar, unde clientul îl verifică în VIES.',
      'DIČ și IČ DPH nu sunt același lucru: orice contribuabil are DIČ, dar doar cei înregistrați în scopuri de TVA au IČ DPH.'
    ],
    example: 'O firmă cu DIČ 2020123456 se înregistrează în scopuri de TVA și primește IČ DPH SK2020123456, pe care de acum îl trece pe facturi.',
    match: ['IČ DPH']
  },
  'sk-control-statement': {
    term: 'Declarația de control slovacă (kontrolný výkaz)',
    aka: 'KV DPH',
    definition:
      'Kontrolný výkaz este raportul de TVA slovac care enumeră facturile emise și primite, folosit de administrația fiscală ca să potrivească livrările între furnizori și clienți. Se depune electronic pentru fiecare perioadă fiscală.',
    explanation: [
      'Este cerut de § 78a din Legea TVA slovacă și se depune pentru aceeași perioadă ca decontul de TVA, în termen de 25 de zile de la sfârșitul ei.',
      'Facturile se trec cu IČ DPH al celeilalte părți; bonurile mici de casă în total. Depunerea întârziată sau lipsa ei se sancționează.'
    ],
    example: 'În octombrie un plătitor a emis o factură către alt plătitor și a primit o factură de chirie. Ambele intră în kontrolný výkaz pentru octombrie, depus până pe 25 noiembrie.',
    match: ['kontroln(?:ý|ého|om|ým) výkaz(?:u|e|om)?']
  },
  'section-7a-registration': {
    term: 'Înregistrare conform § 7a',
    aka: 'osoba registrovaná pre DPH podľa § 7a',
    definition:
      'Înregistrarea conform § 7a din Legea TVA slovacă este destinată unei firme care nu este plătitoare de TVA, dar primește servicii de la firme din alte țări UE sau le prestează servicii. Primește IČ DPH, declară și plătește TVA pentru serviciile primite, dar nu îl poate deduce.',
    explanation: [
      'Înregistrarea se face înaintea primei astfel de operațiuni. De obicei, un neplătitor cumpără din străinătate publicitate, software sau servicii de platformă ori prestează un serviciu pentru o firmă din altă țară UE.',
      'Depune decont de TVA doar pentru perioadele cu astfel de servicii și declarație recapitulativă dacă a prestat unul. Facturile ei interne rămân fără TVA.'
    ],
    example: 'Un neplătitor cumpără publicitate de 100 € de la o firmă irlandeză. Fiind înregistrat conform § 7a, declară și plătește TVA de 23 %, adică 23 €.',
    match: ['§\\s?7a']
  },
  'sk-e-invoicing-2027': {
    term: 'Facturarea electronică în Slovacia din 2027',
    aka: 'povinná elektronická fakturácia',
    definition:
      'De la 1 ianuarie 2027, facturile interne între firme din Slovacia trebuie să fie facturi electronice structurate, transmise prin servicii de livrare certificate, în practică prin rețeaua Peppol. Un PDF trimis pe e-mail nu mai este suficient.',
    explanation: [
      'Obligația a fost introdusă în § 85o din Legea TVA slovacă prin Legea nr. 385/2025. Factura trebuie să respecte standardul european EN 16931, în practică Peppol BIS Billing 3.0 (UBL 2.1), să fie emisă în termen de 15 zile și transmisă printr-un serviciu de livrare certificat conform § 76a. Furnizorul și clientul raportează fiecare datele facturii Direcției Financiare în termen de 5 zile.',
      'Acordul clientului pentru facturarea electronică nu mai este necesar. Obligația privește facturile interne între firme; facturile către consumatori nu se schimbă.'
    ],
    example: 'O contabilă îi facturează unei firme slovace onorariul lunar. Din ianuarie 2027 nu mai trimite factura ca PDF, ci printr-un serviciu de livrare, iar aceasta apare direct în programul de contabilitate al clientului.'
  },
  szco: {
    term: 'SZČO (persoană slovacă cu activitate independentă)',
    aka: 'samostatne zárobkovo činná osoba',
    definition:
      'SZČO este termenul slovac pentru o persoană fizică ce desfășoară o activitate independentă, de obicei pe baza unei autorizații de meserie (živnostenský list). Își plătește singură impozitul pe venit și contribuțiile la asigurările sociale și de sănătate.',
    explanation: [
      'Veniturile din activitate se impozitează conform § 6 din Legea impozitului pe venit slovacă. Cheltuielile pot fi reale sau forfetare.',
      'Asigurarea socială se aplică după ce venitul din anul precedent depășește pragul legal; asigurarea de sănătate se aplică de la început. Calculatorul arată contribuțiile.'
    ],
    example: 'Un designer cu autorizație de meserie este SZČO. După încheierea anului depune declarația de impunere, deduce cheltuieli forfetare și plătește contribuțiile în funcție de rezultat.',
    match: ['SZČO']
  }
};
