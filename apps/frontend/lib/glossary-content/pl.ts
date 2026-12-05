import type { GlossaryTexts } from './types';

/**
 * Polish texts for every term. Shared terms explain both countries; the
 * Czech-only and Slovak-only terms explain their own country.
 */
export const PL: GlossaryTexts = {
  'vat-payer': {
    term: 'Płatnik VAT i niepłatnik',
    aka: 'plátce DPH (CZ), platiteľ DPH (SK)',
    definition:
      'Płatnik VAT to firma zarejestrowana do podatku od wartości dodanej: dolicza VAT do swoich cen, odprowadza go do państwa i może odliczyć VAT od swoich zakupów. Niepłatnik nie dolicza VAT do cen i nie może go odliczać.',
    explanation: [
      'Czechy: rejestracja staje się obowiązkowa, gdy obrót za rok kalendarzowy przekroczy 2 000 000 CZK, od 1 stycznia następnego roku; po przekroczeniu 2 536 500 CZK w trakcie roku od dnia następnego (§ 6 czeskiej ustawy o VAT). Możliwa jest też rejestracja dobrowolna.',
      'Słowacja: rejestracja staje się obowiązkowa, gdy obrót za rok kalendarzowy przekroczy 50 000 €, od 1 stycznia następnego roku; po przekroczeniu 62 500 € w trakcie roku od dostawy, którą próg został przekroczony (§ 4 słowackiej ustawy o VAT).',
      'Pomiędzy nimi stoi osoba zidentyfikowana (CZ) lub osoba zarejestrowana według § 7a (SK): nie jest płatnikiem VAT, ale od niektórych usług z innych krajów UE musi wykazać i zapłacić VAT.'
    ],
    example:
      'Czeska projektantka, która jest płatniczką VAT, bierze za logo 10 000 CZK, dolicza 21% VAT w kwocie 2100 CZK i wystawia fakturę na 12 100 CZK. Jako niepłatniczka wystawiłaby fakturę na 10 000 CZK.',
    match: [
      'płatni(?:k(?:a|iem|owi|u|ów|ami|om|ach)?|cy|czk(?:a|i|ę|ą|om|ami|ach)|czek) VAT',
      'niepłatni(?:k(?:a|iem|owi|u|ów|ami|om|ach)?|cy|czk(?:a|i|ę|ą|om|ami|ach)|czek)'
    ]
  },
  'vat-rate': {
    term: 'Stawka VAT',
    definition:
      'Stawka VAT to procent, którym mnoży się podstawę opodatkowania, aby otrzymać VAT. Czeskie stawki od 1 stycznia 2024 r. to 21% i 12%; słowackie od 1 stycznia 2025 r. to 23%, 19% i 5%. Niektóre dostawy są zwolnione.',
    explanation: [
      'Którą stawkę stosować, określa § 47 czeskiej ustawy o VAT i § 27 słowackiej wraz z załącznikami. Stawka podstawowa obowiązuje zawsze, gdy ustawa nie przewiduje stawki obniżonej ani zwolnienia.',
      'Faktura płatnika VAT podaje stawkę przy każdej pozycji oraz zestawienie VAT według stawek. Przy odwrotnym obciążeniu dostawca nie wykazuje VAT; nalicza go nabywca.'
    ],
    example: 'Od 500 CZK netto czeski VAT wynosi 105 CZK przy 21% albo 60 CZK przy 12%. Od 100 € netto słowacki VAT wynosi 23 € przy 23% albo 5 € przy 5%.',
    match: ['(?:stawk(?:a|i|ę|ą|om|ach|ami)|stawek) VAT']
  },
  'tax-base': {
    term: 'Podstawa opodatkowania (VAT)',
    definition:
      'Podstawa opodatkowania to kwota, od której oblicza się VAT: wszystko, co dostawca otrzymał lub ma otrzymać za dostawę, bez samego VAT.',
    explanation: [
      'Co do niej należy, określa § 36 czeskiej ustawy o VAT i § 22 słowackiej. Należą do niej koszty dodatkowe przenoszone na nabywcę, na przykład transport czy opakowanie.',
      'Przy dostawie w walucie obcej podstawę przelicza się po kursie, który wskazuje ustawa o VAT. Koryguje się ją fakturą korygującą, nigdy przez przepisanie pierwotnej faktury.'
    ],
    example: 'Stolarz liczy 20 000 CZK za stół i 1000 CZK za dostawę, obie kwoty bez VAT. Podstawa opodatkowania wynosi 21 000 CZK, a 21% VAT od niej to 4410 CZK.',
    match: ['podstaw(?:a|y|ie|ę|ą|om|ach|ami)? opodatkowania']
  },
  invoice: {
    term: 'Faktura',
    aka: 'faktura (CZ), faktúra (SK)',
    definition:
      'Faktura to dokument, którym dostawca obciąża nabywcę za towary lub usługi i prosi o zapłatę. Faktura płatnika VAT musi dodatkowo spełniać wymogi ustawy o VAT.',
    explanation: [
      'Każda firma musi podawać na fakturach, tak jak na wszystkich dokumentach firmowych, swoją nazwę, siedzibę i numer identyfikacyjny (IČO) (§ 435 czeskiego Kodeksu cywilnego, § 3a słowackiego Kodeksu handlowego).',
      'W Czechach płatnik VAT wystawia dokument podatkowy według § 28 i § 29 ustawy o VAT. Na Słowacji dokumentem VAT jest sama faktura, wystawiana według § 71 z elementami z § 74.',
      'Niepłatnik wystawia fakturę bez VAT. Ustawa o VAT jej nie dotyczy, ale wymogi prawa handlowego już tak.'
    ],
    example:
      'Programista na własny rachunek, który nie jest płatnikiem VAT, wystawia fakturę na 30 000 CZK za stronę internetową. Na fakturze są jego imię i nazwisko, adres i IČO, dane nabywcy, opis pracy, kwota, termin płatności i numer konta.',
    match: ['faktur(?:a|y|ze|ę|ą|om|ach|ami)?']
  },
  'invoice-number': {
    term: 'Numer faktury',
    definition:
      'Numer faktury jednoznacznie identyfikuje dokument w serii wystawcy. U płatnika VAT jest elementem obowiązkowym i nie może się powtarzać w ramach jednej serii.',
    explanation: [
      'Czeska ustawa o VAT (§ 29 ust. 1) wymaga numeru ewidencyjnego nadawanego w jednej lub kilku seriach; słowacka (§ 74 ust. 1) numeru kolejnego, który jednoznacznie identyfikuje fakturę. Format zależy od wystawcy.',
      'Numer faktury często służy też jako symbol zmienny płatności, dzięki czemu wpłaty można przypisać do faktur.'
    ],
    example: 'Seria 2026001, 2026002, 2026003 … jest prawidłowa. Dwie różne faktury o numerze 2026002 w tej samej serii już nie.',
    match: ['numer(?:u|em|ze|y|ów|ami|ach)? faktur(?:y)?']
  },
  'advance-invoice': {
    term: 'Faktura zaliczkowa',
    aka: 'faktura pro forma, zálohová faktura',
    definition:
      'Faktura zaliczkowa to wezwanie do wpłaty zaliczki przed dostawą towarów lub usług. Nie jest dokumentem VAT; płatnik wystawia taki dokument dopiero po otrzymaniu wpłaty.',
    explanation: [
      'Płatność otrzymana przed dostawą rodzi obowiązek wykazania VAT w dniu jej otrzymania: § 20a ust. 2 czeskiej ustawy o VAT, § 19 ust. 4 słowackiej. Płatnik wystawia wtedy dokument VAT na otrzymaną płatność.',
      'Po dostawie wystawia się fakturę końcową i odlicza od niej zaliczkę. Niepłatnik zajmuje się tylko samą płatnością: najpierw faktura zaliczkowa, potem rozliczenie.'
    ],
    example:
      'Fotografka przed ślubem prosi o zaliczkę 5000 CZK i wysyła fakturę zaliczkową. Gdy pieniądze wpłyną, wystawia na nie dokument podatkowy. Po ślubie wystawia fakturę na pełne 15 000 CZK pomniejszone o zapłacone już 5000 CZK.',
    match: [
      'faktur(?:a|y|ze|ę|ą|om|ach|ami)? zaliczkow(?:a|ej|ą|e|ych|ym|ymi)',
      'faktur(?:a|y|ze|ę|ą|om|ach|ami)? pro ?forma',
      'proform(?:a|y|ie|ę|ą|ami|ach)?'
    ]
  },
  'credit-note': {
    term: 'Faktura korygująca',
    aka: 'dobropis, opravný daňový doklad (CZ), opravná faktúra (SK)',
    definition:
      'Faktura korygująca to dokument, którym dostawca obniża kwotę zafakturowaną wcześniej, na przykład po zwrocie, rabacie lub pomyłce. U płatnika VAT koryguje też podstawę opodatkowania i VAT.',
    explanation: [
      'Czechy: korektę reguluje § 42 ustawy o VAT, a korygujący dokument podatkowy § 45. Słowacja: zmianę podstawy opodatkowania reguluje § 25, a według § 71 ust. 2 dokument korygujący sam jest fakturą.',
      'Faktura korygująca odwołuje się do pierwotnej faktury i wykazuje różnicę, a nie nową sumę. Pierwotnej faktury nigdy się nie przepisuje ani nie usuwa.'
    ],
    example: 'Krzesła zafakturowano na 12 100 CZK z VAT. Nabywca zwraca jedno, więc dostawca wystawia fakturę korygującą na −2420 CZK z VAT, która odwołuje się do pierwotnej faktury.',
    match: ['faktur(?:a|y|ze|ę|ą|om|ach|ami)? korygując(?:a|ej|ą|e|ych|ym|ymi)', 'dobropis(?:u|em|ie|y|ów)?']
  },
  'reverse-charge': {
    term: 'Odwrotne obciążenie',
    aka: 'reverse charge, přenesená daňová povinnost (CZ), prenesenie daňovej povinnosti (SK)',
    definition:
      'Odwrotne obciążenie to mechanizm, w którym VAT rozlicza nabywca, a nie dostawca. Dostawca wystawia fakturę bez VAT, a nabywca nalicza i wykazuje podatek, zwykle jednocześnie go odliczając.',
    explanation: [
      'W kraju dotyczy tylko dostaw wymienionych w ustawie, takich jak roboty budowlane czy odpady, i tylko między płatnikami VAT: § 92a–92i czeskiej ustawy o VAT (budownictwo w § 92e), § 69 ust. 12 słowackiej. Ta sama zasada obowiązuje przy usługach i towarach między firmami z różnych krajów UE.',
      'Faktura zawiera numer VAT nabywcy i adnotację, że VAT rozlicza nabywca. Krajowe dostawy w odwrotnym obciążeniu trafiają do raportu kontrolnego.'
    ],
    example:
      'Firma budowlana wykonuje roboty budowlane dla innego płatnika VAT za 100 000 CZK. Wystawia fakturę na 100 000 CZK bez VAT z adnotacją „daň odvede zákazník”, a nabywca dolicza 21% VAT i go wykazuje.',
    match: ['odwrotn(?:e|ego|emu|ym) obciążen(?:ie|ia|iu|iem)', 'reverse[- ]charge']
  },
  'recapitulative-statement': {
    term: 'Informacja podsumowująca',
    aka: 'souhrnné hlášení (CZ), súhrnný výkaz (SK), VAT-UE',
    definition:
      'Informacja podsumowująca to zestawienie dla urzędu skarbowego, w którym firma wykazuje dostawy towarów i usług dla firm z innych krajów UE. Dane są sprawdzane w całej UE za pomocą systemu VIES.',
    explanation: [
      'Czechy: § 102 ustawy o VAT, składana elektronicznie w ciągu 25 dni po miesiącu, w którym miały miejsce dostawy. Słowacja: § 80, składana w ciągu 25 dni po miesiącu albo kwartalnie na warunkach z § 80.',
      'Zawiera numer VAT każdego zagranicznego nabywcy, rodzaj dostawy i łączną wartość za okres. Kto nie dokonywał dostaw do innych krajów UE, nie składa jej.'
    ],
    example: 'Tłumaczka wystawiła w marcu faktury firmie niemieckiej i austriackiej. Do 25 kwietnia składa informację podsumowującą z oboma numerami VAT i sumami za marzec.',
    match: ['informacj(?:a|i|ę|ą|e|om|ami|ach) podsumowując(?:a|ej|ą|e|ych|ym|ymi)', 'VAT-UE']
  },
  'vat-return': {
    term: 'Deklaracja VAT',
    aka: 'přiznání k DPH (CZ), daňové priznanie k DPH (SK)',
    definition:
      'Deklaracja VAT to formularz, w którym płatnik VAT za każdy okres rozliczeniowy wykazuje VAT należny i VAT naliczony do odliczenia oraz ustala podatek do zapłaty lub nadwyżkę odliczenia.',
    explanation: [
      'Czechy: kto ją składa, określa § 101 ustawy o VAT; deklarację składa się elektronicznie do 25. dnia po zakończeniu okresu rozliczeniowego, a termin przypadający na weekend lub święto przesuwa się na następny dzień roboczy. Słowacja: § 78, składana w ciągu 25 dni po zakończeniu okresu, a podatek płaci się w tym samym terminie.',
      'Razem z deklaracją płatnik składa raport kontrolny oraz, jeśli dotyczy, informację podsumowującą.'
    ],
    example: 'Płatnik miesięczny składa deklarację za wrzesień do 25 października. VAT należny 42 000 CZK minus odliczenia 15 000 CZK daje 27 000 CZK do zapłaty.',
    match: ['deklaracj(?:a|i|ę|ą|e|om|ami|ach) VAT']
  },
  'tax-period': {
    term: 'Okres rozliczeniowy VAT',
    definition:
      'Okres rozliczeniowy to czas, za który składa się deklarację VAT: miesiąc kalendarzowy albo, na warunkach określonych w ustawie, kwartał kalendarzowy.',
    explanation: [
      'Czechy: domyślnie jest to miesiąc (§ 99 ustawy o VAT); płatnik może przejść na kwartały według § 99a, między innymi przy obrocie nie wyższym niż 15 000 000 CZK w poprzednim roku, i musi zgłosić to urzędowi skarbowemu do końca stycznia. Osoby prawne i tak składają raport kontrolny co miesiąc.',
      'Słowacja: okres rozliczeniowy określa § 77 ustawy o VAT. Domyślnie jest to miesiąc, a płatnik spełniający warunki może wybrać kwartały.'
    ],
    example: 'Płatnik kwartalny składa deklarację za lipiec–wrzesień do 25 października. Płatnik miesięczny składa jedną deklarację co miesiąc.',
    match: ['okres(?:u|ie|em|y|ów|ami|ach|om)? rozliczeniow(?:y|ego|ym|emu|e|ych|ymi)']
  },
  oss: {
    term: 'OSS',
    aka: 'One Stop Shop, procedura unijna',
    definition:
      'OSS to procedura, dzięki której firma rozlicza VAT od sprzedaży towarów i usług konsumentom w innych krajach UE w jednej deklaracji we własnym kraju, zamiast rejestrować się w każdym z nich.',
    explanation: [
      'Sprzedaż na odległość konsumentom w innym kraju UE po przekroczeniu unijnego progu opodatkowuje się stawką kraju nabywcy. Dzięki OSS sprzedawca wykazuje i płaci ten VAT za pośrednictwem swojego urzędu skarbowego: § 110a–110l czeskiej ustawy o VAT, § 68–68b słowackiej.',
      'Przystąpienie jest dobrowolne i odbywa się elektronicznie. Deklaracja OSS jest kwartalna i wykazuje obrót oraz VAT osobno dla każdego kraju.'
    ],
    example: 'Sklep internetowy z Brna sprzedaje konsumentom na Słowacji i w Polsce. Po przekroczeniu progu dolicza słowacki i polski VAT i wykazuje oba w jednej kwartalnej deklaracji OSS.',
    match: ['\\bOSS\\b', 'One[- ]Stop[- ]Shop']
  },
  'e-invoice': {
    term: 'Faktura elektroniczna',
    aka: 'e-faktura',
    definition:
      'Faktura elektroniczna to faktura wystawiona i doręczona elektronicznie, jako PDF albo jako plik ustrukturyzowany (ISDOC, Peppol UBL). Fakturę ustrukturyzowaną program księgowy odczyta bez przepisywania.',
    explanation: [
      'Obie ustawy o VAT zrównują fakturę elektroniczną z papierową i dziś dopuszczają ją za zgodą nabywcy (§ 26 ust. 3 czeskiej ustawy, § 71 ust. 1 słowackiej). Trzeba zapewnić autentyczność pochodzenia, integralność treści i czytelność.',
      'Na Słowacji od 1 stycznia 2027 r. krajowe faktury między firmami muszą być ustrukturyzowanymi e-fakturami doręczanymi przez certyfikowane usługi doręczeń, w praktyce przez sieć Peppol. W Czechach faktury ustrukturyzowane pozostają dobrowolne.'
    ],
    example: 'Dostawca wysyła e-mailem fakturę w PDF z załączonym plikiem ISDOC. Księgowa nabywcy importuje plik, a dane uzupełniają się same.',
    match: ['e-faktur(?:a|y|ze|ę|ą|om|ach|ami)?', 'faktur(?:a|y|ze|ę|ą|om|ach|ami)? elektroniczn(?:a|ej|ą|e|ych|ym|ymi)']
  },
  peppol: {
    term: 'Peppol',
    definition:
      'Peppol to międzynarodowa sieć i zestaw standardów do wymiany e-faktur i innych dokumentów handlowych między firmami i instytucjami publicznymi. Faktura trafia do odbiorcy jako ustrukturyzowany plik Peppol BIS (UBL) przez certyfikowane punkty dostępowe.',
    explanation: [
      'Nadawca i odbiorca przyłączają się przez swojego dostawcę punktu dostępowego i są odnajdywani po identyfikatorze, zwykle numerze VAT lub numerze identyfikacyjnym firmy. Peppol BIS Billing 3.0 opiera się na europejskiej normie EN 16931.',
      'Słowacja: od 1 stycznia 2027 r. krajowe faktury B2B przechodzą przez certyfikowane usługi doręczeń, w praktyce przez sieć Peppol. Czechy: Peppol jest dobrowolny.'
    ],
    example: 'Czeska firma wystawia fakturę belgijskiemu klientowi. Zamiast PDF wysyła ją przez Peppol, a faktura pojawia się od razu w systemie księgowym klienta.',
    match: ['\\bPeppol\\b']
  },
  'variable-symbol': {
    term: 'Symbol zmienny',
    aka: 'variabilní symbol, VS',
    definition:
      'Symbol zmienny to liczba do dziesięciu cyfr, którą płacący podaje przy przelewie, aby odbiorca wiedział, za co otrzymuje pieniądze. Na fakturze jest nim zwykle numer faktury.',
    explanation: [
      'To zwyczaj czeskich i słowackich płatności krajowych; żadna ustawa podatkowa nie wymaga go na fakturze. Bez niego trudno przypisać wpłaty do faktur.',
      'Kody płatności QR zawierają symbol zmienny, więc klient nie musi go przepisywać. W płatnościach SEPA przekazuje się go w tytule płatności.'
    ],
    example: 'Faktura 2026015 podaje symbol zmienny 2026015. Klient wpisuje go przy płatności, a program dostawcy przypisuje wpłatę do faktury.',
    match: ['symbol(?:u|em|owi|e|i|ów|ami|ach)? zmienn(?:y|ego|ym|emu|e|ych|ymi)']
  },
  'due-date': {
    term: 'Termin płatności',
    aka: 'datum splatnosti (CZ), dátum splatnosti (SK)',
    definition:
      'Termin płatności to dzień, do którego nabywca musi zapłacić fakturę. Po jego upływie nabywca jest w zwłoce, a dostawca może żądać odsetek za opóźnienie.',
    explanation: [
      'Czechy: jeśli termin nie został uzgodniony, wierzyciel może żądać zapłaty od razu, a dłużnik musi zapłacić bez zbędnej zwłoki (§ 1958 ust. 2 Kodeksu cywilnego). Między przedsiębiorcami termin dłuższy niż 60 dni obowiązuje tylko wtedy, gdy wyraźnie go uzgodniono i nie jest rażąco niekorzystny dla wierzyciela (§ 1963).',
      'Słowacja: między przedsiębiorcami uzgodniony termin nie może przekraczać 60 dni od otrzymania faktury lub od wykonania świadczenia, zależnie od tego, co nastąpi później (§ 340a Kodeksu handlowego).',
      'Płatność jest terminowa, gdy pieniądze zostaną zaksięgowane na koncie wierzyciela do dnia terminu płatności, a nie gdy dłużnik je wyśle.'
    ],
    example: 'Faktura wystawiona 1 czerwca z 14-dniowym terminem płatności jest płatna 15 czerwca. Jeśli pieniądze dotrą 18 czerwca, nabywca spóźnia się trzy dni.',
    match: ['termin(?:u|ie|em|owi|y|ów|ami|ach)? płatności']
  },
  'late-payment-interest': {
    term: 'Odsetki za opóźnienie',
    aka: 'úrok z prodlení (CZ), úrok z omeškania (SK)',
    definition:
      'Odsetki za opóźnienie to kwota, którą dłużnik płaci ponad kwotę faktury za każdy dzień zwłoki. Jeśli strony nie uzgodniły stawki, określa ją rozporządzenie rządu.',
    explanation: [
      'Roszczenie opiera się na § 1970 czeskiego Kodeksu cywilnego, a w przypadku zobowiązań handlowych na § 369 słowackiego Kodeksu handlowego.',
      'Wierzyciel nie musi ich dochodzić; jeśli chce, podaje kwotę w wezwaniu do zapłaty lub osobnej fakturze. Przed obliczeniem sprawdź aktualne rozporządzenie.'
    ],
    example: 'Klient płaci z 20-dniowym opóźnieniem. Dostawca wysyła wezwanie do zapłaty z odsetkami za te 20 dni od zaległej kwoty.',
    match: ['odset(?:ki|ek|kami|kach|kom) za opóźnienie', 'odset(?:ki|ek|kami|kach|kom) za zwłokę']
  },
  iban: {
    term: 'IBAN',
    aka: 'International Bank Account Number',
    definition:
      'IBAN to międzynarodowy format numeru konta bankowego, który zaczyna się kodem kraju i dwiema cyframi kontrolnymi. Czeskie i słowackie numery IBAN mają 24 znaki: kod kraju, cyfry kontrolne, kod banku, prefiks konta i numer konta.',
    explanation: [
      'IBAN stosuje się przy płatnościach SEPA w euro, płatnościach z zagranicy i płatnościach QR, a na Słowacji także przy każdej płatności krajowej. Cyfry kontrolne wyłapują większość literówek, zanim pieniądze opuszczą konto.',
      'Czeskie faktury podają zwykle zarówno krajowy numer konta, jak i IBAN, słowackie sam IBAN.'
    ],
    example: 'Czeskie konto 19-2000145399/0800 ma IBAN CZ65 0800 0000 1920 0014 5399. Spacje służą tylko czytelności.',
    match: ['\\bIBAN(?:u|em|ie|y|ów)?\\b']
  },
  'qr-payment': {
    term: 'Płatność QR',
    aka: 'QR Platba (SPAYD), PAY by square',
    definition:
      'Płatność QR to kod QR na fakturze, który zawiera numer konta, kwotę, symbol zmienny i inne dane płatności. Klient skanuje go w aplikacji bankowej i niczego nie wpisuje.',
    explanation: [
      'Czeskie banki używają formatu QR Platba (SPAYD) Czeskiego Związku Banków, słowackie formatu PAY by square.',
      'Kod nie jest obowiązkowym elementem faktury, ale przyspiesza płatność i zapobiega literówkom w numerze konta i symbolu zmiennym.'
    ],
    example: 'Na fakturze na 8470 CZK w rogu jest kod QR. Klient go skanuje, bank uzupełnia konto, kwotę i symbol zmienny, a on tylko potwierdza.',
    match: ['płatnoś(?:ć|ci|cią|ciami|ciach) QR', 'kod(?:u|em|zie|y|ów)? QR płatności', 'PAY by square', 'SPAYD']
  },
  vies: {
    term: 'VIES',
    aka: 'VAT Information Exchange System',
    definition:
      'VIES to system Komisji Europejskiej do sprawdzania, czy firma w innym kraju UE ma ważny numer VAT do handlu wewnątrzwspólnotowego. Kraje UE wymieniają przez niego także dane z informacji podsumowujących.',
    explanation: [
      'Zanim wystawisz firmie z innego kraju UE fakturę w odwrotnym obciążeniu, sprawdź jej numer VAT w VIES. Nieważny numer oznacza, że nabywca nie jest zarejestrowany do VAT.',
      'Zapisany wynik z datą to dobry dowód, że dostawca działał w dobrej wierze.'
    ],
    example: 'Projektantka wystawia fakturę austriackiej agencji. VIES potwierdza, że jej numer VAT ATU12345678 jest ważny, więc projektantka wystawia fakturę bez czeskiego VAT.',
    match: ['\\bVIES\\b']
  },
  'exchange-rate': {
    term: 'Kurs waluty dla VAT',
    definition:
      'Przy fakturze w walucie obcej podstawę opodatkowania i VAT przelicza się po kursie, który wskazuje ustawa o VAT. Czescy płatnicy stosują kurs Czeskiego Banku Narodowego z dnia powstania obowiązku podatkowego, słowaccy kurs EBC lub Narodowego Banku Słowacji z dnia poprzedniego.',
    explanation: [
      'Czechy: § 4 ust. 8 ustawy o VAT; zamiast kursu ČNB można zastosować ostatni kurs ogłoszony przez Europejski Bank Centralny. Słowacja: § 26 ust. 1, kurs referencyjny obowiązujący w dniu poprzedzającym powstanie obowiązku podatkowego.',
      'Faktura może być wystawiona w euro lub dowolnej walucie, ale VAT trzeba podać także w walucie krajowej.'
    ],
    example: 'Czeski płatnik wystawia fakturę na 1000 € netto z datą dostawy 10 marca, a kurs ČNB z tego dnia wynosi 25,00 CZK/€. Podstawa opodatkowania to 25 000 CZK, a 21% VAT to 5250 CZK.',
    match: ['kurs(?:u|em|ie|y|ów)? walut(?:y|owy|owego|owym)?', 'kurs(?:u|em|ie|y|ów)? wymiany']
  },
  dic: {
    term: 'DIČ (numer podatkowy)',
    aka: 'daňové identifikační číslo',
    definition:
      'DIČ to numer identyfikacji podatkowej nadawany przez urząd skarbowy. W Czechach składa się z CZ i 8–10 cyfr i służy jako numer VAT; na Słowacji ma 10 cyfr, a numerem VAT jest osobny IČ DPH.',
    explanation: [
      'Posiadanie DIČ nie czyni firmy płatnikiem VAT: mają go także osoby zarejestrowane tylko do podatku dochodowego.',
      'Czeski płatnik VAT podaje na dokumentach podatkowych własny DIČ, a przy dostawach dla innego płatnika także DIČ nabywcy. Słowacki płatnik podaje IČ DPH. Ważność dla handlu w UE sprawdza się w VIES.'
    ],
    example: 'Czeska spółka z IČO 12345678 ma DIČ CZ12345678. Słowacki przedsiębiorca z DIČ 1023456789 po rejestracji do VAT otrzymuje IČ DPH SK1023456789.',
    match: ['\\bDIČ\\b']
  },
  ico: {
    term: 'IČO (numer identyfikacyjny firmy)',
    aka: 'identifikační číslo osoby (CZ), identifikačné číslo organizácie (SK)',
    definition:
      'IČO to ośmiocyfrowy numer identyfikacyjny firmy lub innej organizacji w czeskich i słowackich rejestrach państwowych. Podaje się go na fakturach i wszystkich dokumentach firmowych.',
    explanation: [
      'Nadaje się go przy założeniu spółki lub rozpoczęciu działalności i nigdy się nie zmienia. Można go sprawdzić w czeskim rejestrze ARES lub w słowackim rejestrze osób prawnych.',
      'IČO służy do identyfikacji; nie jest numerem podatkowym. Do podatków służy DIČ, a na Słowacji także IČ DPH.'
    ],
    example: 'Po wpisaniu IČO nabywcy w programie do fakturowania nazwa i adres uzupełniają się z rejestru.',
    match: ['\\bIČO\\b']
  },
  'flat-rate-expenses': {
    term: 'Ryczałtowe koszty',
    aka: 'výdajový paušál (CZ), paušálne výdavky (SK)',
    definition:
      'Ryczałtowe koszty pozwalają osobie prowadzącej działalność odliczyć stały procent przychodów zamiast rzeczywistych kosztów. Na Słowacji to 60% przychodów, maksymalnie 20 000 € rocznie; w Czechach procent zależy od rodzaju działalności.',
    explanation: [
      'Czechy: § 7 ust. 7 ustawy o podatku dochodowym określa procenty i limit. Słowacja: § 6 ust. 10 ustawy o podatku dochodowym.',
      'Oszczędza prowadzenia ewidencji wydatków, ale przy działalności z wysokimi kosztami może wyjść gorzej niż koszty rzeczywiste.'
    ],
    example: 'Słowacki programista z przychodem 30 000 € odlicza 60%, czyli 18 000 €. Przy przychodzie 40 000 € byłoby to 24 000 €, więc odlicza tylko limit 20 000 €.',
    match: ['ryczałtow(?:e|ych|ymi|ym) koszt(?:y|ów|ami|ach|om)', 'koszt(?:y|ów|ami|ach|om) ryczałtow(?:e|ych|ymi|ym)']
  },

  // Czech terms.
  'taxable-supply-date': {
    term: 'DUZP (data dokonania czynności opodatkowanej)',
    aka: 'datum uskutečnění zdanitelného plnění',
    definition:
      'DUZP to dzień, w którym czeski płatnik VAT dostarczył towar lub wykonał usługę, albo otrzymał zapłatę, jeśli nastąpiło to wcześniej. Tego dnia powstaje obowiązek wykazania VAT, a data ta decyduje, do którego okresu rozliczeniowego należy dostawa.',
    explanation: [
      'Obowiązek wykazania VAT w dniu dostawy lub wcześniejszej płatności określa § 20a czeskiej ustawy o VAT. § 21 mówi, kiedy dostawa jest dokonana: przy towarach zwykle z chwilą wydania, przy usługach w dniu ich wykonania lub wystawienia dokumentu podatkowego, zależnie od tego, co nastąpi wcześniej.',
      'Dokument podatkowy trzeba wystawić w ciągu 15 dni od dnia powstania obowiązku (§ 28 ust. 8). DUZP podaje się na nim i nie musi pokrywać się z datą wystawienia.'
    ],
    example: 'Hydraulik kończy pracę 28 marca, a fakturę wystawia 2 kwietnia. DUZP to 28 marca, więc VAT trafia do deklaracji za marzec.',
    match: ['\\bDUZP\\b', 'dat(?:a|y|ę|ą|cie) dokonania czynności opodatkowanej']
  },
  'tax-document': {
    term: 'Dokument podatkowy (daňový doklad)',
    definition:
      'Dokument podatkowy to dokument, który czeski płatnik VAT wystawia za czynność opodatkowaną; nabywca potrzebuje go do odliczenia VAT. Jego elementy określa § 29 czeskiej ustawy o VAT.',
    explanation: [
      'Rodzaje i wystawianie regulują § 26 i § 28, treść § 29. Należą do nich zwykły, uproszczony i korygujący dokument podatkowy.',
      'Obowiązkowe elementy to m.in. numer ewidencyjny, DIČ obu stron, opis, data wystawienia, DUZP, podstawa opodatkowania, stawka i VAT. Faktura, która je zawiera, jest dokumentem podatkowym.'
    ],
    example: 'Faktura płatnika zatytułowana „Faktura – daňový doklad”, z numerem, DUZP, DIČ obu stron i zestawieniem VAT według stawek, jest dokumentem podatkowym.',
    match: ['dokument(?:u|em|ie|owi|y|ów|ami|ach)? podatkow(?:y|ego|ym|emu|e|ych|ymi)']
  },
  'simplified-tax-document': {
    term: 'Uproszczony dokument podatkowy',
    aka: 'zjednodušený daňový doklad',
    definition:
      'Uproszczony dokument podatkowy to czeski dokument podatkowy z mniejszą liczbą elementów, dopuszczalny, gdy łączna kwota nie przekracza 10 000 CZK. Typowym przykładem jest paragon ze sklepu.',
    explanation: [
      'Reguluje go § 30 czeskiej ustawy o VAT. Nie musi wskazywać nabywcy, a zamiast podstawy opodatkowania i kwoty VAT może podawać cenę z VAT wraz ze stawką.',
      'Nie można go stosować na przykład przy odwrotnym obciążeniu ani przy dostawie towarów do innego kraju UE.'
    ],
    example: 'Kawiarnia, która jest płatnikiem VAT, wydaje za kawę i ciasto za 180 CZK paragon ze swoim DIČ, datą, ceną z VAT i stawką.',
    match: ['uproszczon(?:y|ego|ym|emu|e|ych|ymi) dokument(?:u|em|ie|owi|y|ów|ami|ach)? podatkow(?:y|ego|ym|emu|e|ych|ymi)']
  },
  'control-statement': {
    term: 'Raport kontrolny (kontrolní hlášení)',
    aka: 'KH',
    definition:
      'Raport kontrolny to czeskie zestawienie VAT wystawionych i otrzymanych dokumentów podatkowych, za pomocą którego administracja skarbowa porównuje transakcje między dostawcami i nabywcami. Składa się go elektronicznie razem z deklaracją lub co miesiąc.',
    explanation: [
      'Wymaga go § 101c czeskiej ustawy o VAT, a terminy określa § 101e: osoby fizyczne składają go za ten sam okres co deklarację, osoby prawne zawsze co miesiąc, do 25. dnia po zakończeniu okresu.',
      'Dokumenty powyżej 10 000 CZK z VAT wykazuje się pojedynczo z DIČ drugiej strony, mniejsze łącznie. Za spóźnione lub niezłożone zestawienie grożą kary.'
    ],
    example: 'W październiku płatnik wystawił innemu płatnikowi fakturę na 60 000 CZK i otrzymał fakturę za najem na 24 200 CZK. Obie trafiają pojedynczo do raportu kontrolnego za październik, składanego do 25 listopada.',
    match: ['raport(?:u|em|owi|cie|y|ów|ami|ach)? kontroln(?:y|ego|ym|emu|e|ych|ymi)', 'kontrolní hlášení']
  },
  'identified-person': {
    term: 'Osoba zidentyfikowana',
    aka: 'identifikovaná osoba',
    definition:
      'Osoba zidentyfikowana to czeska firma, która nie jest płatnikiem VAT, ale jest zarejestrowana do VAT z powodu usług lub towarów z innych krajów UE. Od tych zakupów musi wykazać i zapłacić VAT, ale nie może go odliczyć.',
    explanation: [
      'Kiedy firma się nią staje, określają § 6g–6l czeskiej ustawy o VAT. Typowo niepłatnik kupuje usługę od firmy z innego kraju UE (reklama, oprogramowanie, usługi platform) albo świadczy usługę takiej firmie.',
      'Deklarację VAT składa tylko za miesiące z taką transakcją, a informację podsumowującą, jeśli usługę świadczyła. Jej krajowe faktury pozostają bez VAT.'
    ],
    example: 'Niepłatnik kupuje od irlandzkiej firmy reklamę za 2000 CZK. Staje się osobą zidentyfikowaną i wykazuje oraz płaci 21% VAT w kwocie 420 CZK.',
    match: [
      '(?:osob(?:a|y|ie|ę|ą|o|om|ami|ach)?|osób) zidentyfikowan(?:a|ej|ą|e|ych|ym|ymi)',
      'zidentyfikowan(?:a|ej|ą|e|ych|ym|ymi) (?:osob(?:a|y|ie|ę|ą|o|om|ami|ach)?|osób)'
    ]
  },
  'flat-tax': {
    term: 'Podatek ryczałtowy (paušální daň)',
    aka: 'paušální režim',
    definition:
      'Czeski podatek ryczałtowy to jedna miesięczna płatność, która obejmuje podatek dochodowy, ubezpieczenie społeczne i zdrowotne osoby prowadzącej działalność. Kto jest w tym systemie, nie składa zeznania podatkowego ani rozliczeń składek.',
    explanation: [
      'Regulują go § 2a i § 7a czeskiej ustawy o podatku dochodowym. Mogą z niego korzystać osoby prowadzące działalność, które nie są płatnikami VAT i których przychody mieszczą się w limicie ustawowym; wysokość płatności zależy od przedziału przychodów i rodzaju działalności.',
      'Przystępuje się do niego przez zgłoszenie w urzędzie skarbowym. Kwoty przedziałów zmieniają się co roku; aktualne pokazuje kalkulator podatku ryczałtowego.'
    ],
    example: 'Projektantka, która nie jest płatniczką VAT i której przychody mieszczą się w pierwszym przedziale, płaci co miesiąc stałą kwotę do urzędu skarbowego i po zakończeniu roku nie składa zeznania.',
    match: ['podat(?:ek|ku|kiem|kowi|ki|ków) ryczałtow(?:y|ego|ym|emu|e|ych)', 'ryczałtow(?:y|ego|ym|emu) podat(?:ek|ku|kiem|kowi)']
  },
  isdoc: {
    term: 'ISDOC',
    definition:
      'ISDOC to czeski format XML dla faktur elektronicznych, który odczytuje większość czeskich programów księgowych. Stosuje się go między firmami i w administracji publicznej.',
    explanation: [
      'Stworzyło go stowarzyszenie producentów oprogramowania księgowego. Plik wysyła się osobno albo osadzony razem z PDF (ISDOCX), dzięki czemu fakturę mogą odczytać zarówno ludzie, jak i programy.',
      'W odróżnieniu od Peppol ISDOC to format danych, a nie sieć. Prawo go nie narzuca.'
    ],
    example: 'Klient prosi o faktury w formacie ISDOC. Dostawca dołącza plik do e-maila razem z PDF, a księgowa importuje go jednym kliknięciem.',
    match: ['\\bISDOC\\b']
  },
  'unreliable-payer': {
    term: 'Nierzetelny płatnik',
    aka: 'nespolehlivý plátce',
    definition:
      'Nierzetelny płatnik to czeski płatnik VAT, którego urząd skarbowy oznaczył z powodu poważnego naruszenia obowiązków w zakresie VAT. Kto mu płaci, może odpowiadać za jego niezapłacony VAT.',
    explanation: [
      'Oznaczenie reguluje § 106a czeskiej ustawy o VAT, a odpowiedzialność nabywcy § 109. Lista nierzetelnych płatników i opublikowanych rachunków bankowych jest publiczna w rejestrze VAT.',
      'Odpowiedzialność może też powstać przy płatności powyżej limitu ustawowego na konto, którego płatnik nie opublikował. Przed większą płatnością sprawdź dostawcę w rejestrze.'
    ],
    example: 'Przed zapłatą faktury na 150 000 CZK firma sprawdza dostawcę w rejestrze, ustala, że jest nierzetelny, i płaci VAT bezpośrednio do urzędu skarbowego dostawcy.',
    match: ['nierzeteln(?:y|ego|ym|emu|i|ych|ymi) płatni(?:k(?:a|iem|owi|u|ów|ami|om|ach)?|cy)']
  },
  'self-employed': {
    term: 'OSVČ (osoba prowadząca działalność)',
    aka: 'osoba samostatně výdělečně činná',
    definition:
      'OSVČ to czeskie określenie osoby fizycznej prowadzącej działalność na własny rachunek, zwykle na podstawie zezwolenia na działalność gospodarczą. Sama płaci podatek dochodowy i zaliczki na ubezpieczenie społeczne i zdrowotne.',
    explanation: [
      'Dochody z działalności opodatkowuje się według § 7 czeskiej ustawy o podatku dochodowym. Koszty można rozliczać rzeczywiste lub ryczałtowe, można też wybrać podatek ryczałtowy.',
      'Minimalne zaliczki na ubezpieczenia ustawa określa co roku, a po zakończeniu roku OSVČ składa rozliczenia w czeskim zakładzie ubezpieczeń społecznych (ČSSZ) i w kasie chorych.'
    ],
    example: 'Księgowa prowadząca działalność na podstawie zezwolenia to OSVČ. Co miesiąc płaci zaliczki na ubezpieczenia, a po zakończeniu roku składa zeznanie podatkowe i rozliczenia.',
    match: ['\\bOSVČ\\b']
  },
  'data-box': {
    term: 'Skrzynka danych (datová schránka)',
    aka: 'ISDS',
    definition:
      'Skrzynka danych to czeska elektroniczna skrzynka na urzędową korespondencję między państwem, firmami i obywatelami. Wiadomość doręczona do niej ma taki sam skutek jak list polecony.',
    explanation: [
      'Spółki wpisane do rejestru handlowego i osoby prowadzące działalność mają ją założoną z mocy ustawy. Kto ją ma, składa zeznania i zestawienia podatkowe elektronicznie.',
      'Deklarację VAT lub raport kontrolny można wysłać jako plik XML przez skrzynkę danych albo przez portal podatkowy MOJE daně.'
    ],
    example: 'Płatnik eksportuje deklarację VAT jako XML z programu do fakturowania i wysyła ją do urzędu skarbowego przez swoją skrzynkę danych.',
    match: ['skrzyn(?:ka|ki|ce|kę|ką|ek|kom|kami|kach) danych', 'datov(?:á|é|ou) schránk(?:a|y|u|ou)']
  },

  // Slovak terms.
  'delivery-date': {
    term: 'Data dostawy (dátum dodania)',
    definition:
      'Data dostawy to dzień, w którym słowacki płatnik VAT dostarczył towar lub wykonał usługę. Tego dnia powstaje obowiązek podatkowy, a data ta decyduje, do którego okresu rozliczeniowego należy dostawa.',
    explanation: [
      'Kiedy powstaje obowiązek podatkowy, określa § 19 słowackiej ustawy o VAT. Jeśli płatnik otrzyma zapłatę przed dostawą, obowiązek powstaje w dniu zapłaty.',
      'Fakturę trzeba wystawić w ciągu 15 dni od dostawy lub zapłaty (§ 73). Datę dostawy podaje się na niej, jeśli różni się od daty wystawienia.'
    ],
    example: 'Hydraulik kończy pracę 28 marca, a fakturę wystawia 2 kwietnia. Data dostawy to 28 marca, więc VAT trafia do deklaracji za marzec.'
  },
  'ic-dph': {
    term: 'IČ DPH (słowacki numer VAT)',
    aka: 'identifikačné číslo pre daň z pridanej hodnoty',
    definition:
      'IČ DPH to słowacki numer identyfikacyjny VAT, który otrzymują płatnicy VAT i osoby zarejestrowane według § 7a. Składa się z SK i dziesięciu cyfr DIČ.',
    explanation: [
      'Urząd skarbowy nadaje go przy rejestracji do VAT (§ 4 i § 7a słowackiej ustawy o VAT). Podaje się go na fakturach i używa w handlu wewnątrzwspólnotowym, gdzie nabywca sprawdza go w VIES.',
      'DIČ i IČ DPH to nie to samo: DIČ ma każdy podatnik, IČ DPH tylko zarejestrowani do VAT.'
    ],
    example: 'Spółka z DIČ 2020123456 rejestruje się do VAT i otrzymuje IČ DPH SK2020123456, który od teraz podaje na fakturach.',
    match: ['IČ DPH']
  },
  'sk-control-statement': {
    term: 'Raport kontrolny (kontrolný výkaz)',
    aka: 'KV DPH',
    definition:
      'Kontrolný výkaz to słowackie zestawienie VAT wystawionych i otrzymanych faktur, za pomocą którego administracja skarbowa porównuje transakcje między dostawcami i nabywcami. Składa się go elektronicznie za każdy okres rozliczeniowy.',
    explanation: [
      'Wymaga go § 78a słowackiej ustawy o VAT; składa się go za ten sam okres co deklarację VAT, w ciągu 25 dni po jego zakończeniu.',
      'Faktury wykazuje się z IČ DPH drugiej strony, drobne paragony z kasy fiskalnej łącznie. Za spóźnione lub niezłożone zestawienie grożą kary.'
    ],
    example: 'W październiku płatnik wystawił fakturę innemu płatnikowi i otrzymał fakturę za najem. Obie trafiają do kontrolnego výkazu za październik, składanego do 25 listopada.',
    match: ['kontrolný výkaz']
  },
  'section-7a-registration': {
    term: 'Rejestracja według § 7a',
    aka: 'osoba registrovaná pre DPH podľa § 7a',
    definition:
      'Rejestracja według § 7a słowackiej ustawy o VAT dotyczy firmy, która nie jest płatnikiem VAT, ale nabywa usługi od firm z innych krajów UE lub świadczy im usługi. Otrzymuje IČ DPH, wykazuje i płaci VAT od nabytych usług, ale nie może go odliczyć.',
    explanation: [
      'Rejestracja następuje przed pierwszą taką transakcją. Typowo niepłatnik kupuje z zagranicy reklamę, oprogramowanie lub usługi platform albo świadczy usługę firmie z innego kraju UE.',
      'Deklarację VAT składa tylko za okresy z taką usługą, a informację podsumowującą, jeśli usługę świadczył. Jego krajowe faktury pozostają bez VAT.'
    ],
    example: 'Niepłatnik kupuje od irlandzkiej firmy reklamę za 100 €. Jako zarejestrowany według § 7a wykazuje i płaci 23% VAT, czyli 23 €.',
    match: ['§\\s?7a']
  },
  'sk-e-invoicing-2027': {
    term: 'Obowiązkowe e-fakturowanie na Słowacji od 2027 r.',
    aka: 'povinná elektronická fakturácia',
    definition:
      'Od 1 stycznia 2027 r. krajowe faktury między firmami na Słowacji muszą być ustrukturyzowanymi fakturami elektronicznymi doręczanymi przez certyfikowane usługi doręczeń, w praktyce przez sieć Peppol. PDF wysłany e-mailem przestaje wystarczać.',
    explanation: [
      'Obowiązek wprowadziła do § 85o słowackiej ustawy o VAT ustawa nr 385/2025. Faktura musi być zgodna z europejską normą EN 16931, w praktyce z Peppol BIS Billing 3.0 (UBL 2.1), wystawiona w ciągu 15 dni i doręczona przez certyfikowaną usługę doręczeń według § 76a. Dostawca i nabywca zgłaszają dane z faktury Dyrekcji Finansowej, każdy w ciągu 5 dni.',
      'Zgoda nabywcy na e-fakturę nie jest już potrzebna. Obowiązek dotyczy krajowych faktur między firmami; faktury dla konsumentów się nie zmieniają.'
    ],
    example: 'Księgowa wystawia słowackiej firmie fakturę za miesięczną obsługę. Od stycznia 2027 r. nie wysyła jej jako PDF, tylko przez usługę doręczeń, a faktura pojawia się od razu w programie księgowym klienta.'
  },
  szco: {
    term: 'SZČO (słowacka osoba prowadząca działalność)',
    aka: 'samostatne zárobkovo činná osoba',
    definition:
      'SZČO to słowackie określenie osoby fizycznej prowadzącej działalność na własny rachunek, zwykle na podstawie zezwolenia na działalność gospodarczą. Sama płaci podatek dochodowy oraz składki na ubezpieczenie społeczne i zdrowotne.',
    explanation: [
      'Dochody z działalności opodatkowuje się według § 6 słowackiej ustawy o podatku dochodowym. Koszty można rozliczać rzeczywiste lub ryczałtowe.',
      'Ubezpieczenie społeczne staje się obowiązkowe, gdy dochód z poprzedniego roku przekroczy próg ustawowy; zdrowotne obowiązuje od początku. Kalkulator pokazuje wysokość składek.'
    ],
    example: 'Grafik prowadzący działalność na podstawie zezwolenia to SZČO. Po zakończeniu roku składa zeznanie podatkowe, odlicza ryczałtowe koszty i płaci składki od wyniku.',
    match: ['\\bSZČO\\b']
  }
};
