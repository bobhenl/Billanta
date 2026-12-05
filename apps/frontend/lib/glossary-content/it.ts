import type { GlossaryTexts } from './types';

/**
 * Italian texts for every term. Shared terms explain both countries; the
 * Czech-only and Slovak-only terms explain their own country.
 */
export const IT: GlossaryTexts = {
  'vat-payer': {
    term: 'Soggetto passivo IVA e non soggetto',
    aka: 'plátce DPH (CZ), platiteľ DPH (SK)',
    definition:
      'Un soggetto passivo IVA è un’impresa registrata ai fini dell’imposta sul valore aggiunto: aggiunge l’IVA ai propri prezzi, la versa allo Stato e può detrarre l’IVA sui propri acquisti. Chi non è soggetto passivo non aggiunge l’IVA ai prezzi e non può detrarne.',
    explanation: [
      'Repubblica Ceca: la registrazione diventa obbligatoria quando il fatturato di un anno solare supera 2.000.000 CZK, dal 1° gennaio dell’anno successivo; se nel corso dell’anno si superano 2.536.500 CZK, dal giorno seguente (§ 6 della legge sull’IVA). È possibile anche la registrazione volontaria.',
      'Slovacchia: la registrazione diventa obbligatoria quando il fatturato di un anno solare supera 50.000 €, dal 1° gennaio dell’anno successivo; se nel corso dell’anno si superano 62.500 €, dall’operazione con cui la soglia è stata superata (§ 4 della legge sull’IVA).',
      'A metà strada c’è la persona identificata (CZ) o la persona registrata ai sensi del § 7a (SK): non è soggetto passivo, ma deve dichiarare e versare l’IVA su determinati servizi provenienti da altri paesi dell’UE.'
    ],
    example:
      'Una designer ceca soggetto passivo IVA chiede 10.000 CZK per un logo, aggiunge il 21 % di IVA, pari a 2.100 CZK, e fattura 12.100 CZK. Se non fosse soggetto passivo fatturerebbe 10.000 CZK.',
    match: ['soggett[oi] passiv[oi] (?:ai fini )?(?:dell[’\']|d[’\'])?IVA']
  },
  'vat-rate': {
    term: 'Aliquota IVA',
    definition:
      'L’aliquota IVA è la percentuale che si applica alla base imponibile per ottenere l’IVA. Le aliquote ceche dal 1° gennaio 2024 sono il 21 % e il 12 %; quelle slovacche dal 1° gennaio 2025 il 23 %, il 19 % e il 5 %. Alcune operazioni sono esenti.',
    explanation: [
      'Quale aliquota si applica lo stabiliscono il § 47 della legge ceca sull’IVA e il § 27 della legge slovacca sull’IVA con i relativi allegati. L’aliquota ordinaria si applica ogni volta che la legge non prevede un’aliquota ridotta o un’esenzione.',
      'La fattura di un soggetto passivo indica l’aliquota di ogni riga e un riepilogo dell’IVA per aliquota. In caso di inversione contabile il fornitore non indica l’IVA; la calcola il cliente.'
    ],
    example: 'Su 500 CZK al netto, l’IVA ceca è di 105 CZK al 21 % o di 60 CZK al 12 %. Su 100 € al netto, l’IVA slovacca è di 23 € al 23 % o di 5 € al 5 %.',
    match: ['aliquot[ae] (?:dell[’\'])?IVA']
  },
  'tax-base': {
    term: 'Base imponibile (IVA)',
    definition:
      'La base imponibile è l’importo su cui si calcola l’IVA: tutto ciò che il fornitore ha ricevuto o deve ricevere per l’operazione, esclusa l’IVA stessa.',
    explanation: [
      'Cosa vi rientra lo stabiliscono il § 36 della legge ceca sull’IVA e il § 22 di quella slovacca. Ne fanno parte le spese accessorie addebitate al cliente, come il trasporto o l’imballaggio.',
      'Per un’operazione in valuta estera la base imponibile si converte al cambio fissato dalla legge sull’IVA. Si rettifica con una nota di credito, mai riscrivendo la fattura originale.'
    ],
    example: 'Un falegname chiede 20.000 CZK per un tavolo e 1.000 CZK per la consegna, entrambi al netto dell’IVA. La base imponibile è di 21.000 CZK e il 21 % di IVA su di essa è pari a 4.410 CZK.',
    match: ['bas[ei] imponibil[ei]']
  },
  invoice: {
    term: 'Fattura',
    aka: 'faktura (CZ), faktúra (SK)',
    definition:
      'Una fattura è il documento con cui un fornitore addebita a un cliente beni o servizi e ne chiede il pagamento. La fattura di un soggetto passivo IVA deve inoltre rispettare i requisiti della legge sull’IVA.',
    explanation: [
      'Ogni impresa deve indicare sulle fatture, come su tutti i documenti commerciali, la propria denominazione, la sede e il numero identificativo (IČO) (§ 435 del codice civile ceco, § 3a del codice commerciale slovacco).',
      'Nella Repubblica Ceca il soggetto passivo emette un documento fiscale ai sensi dei § 28 e § 29 della legge sull’IVA. In Slovacchia è la fattura stessa il documento ai fini IVA, emessa ai sensi del § 71 con gli elementi del § 74.',
      'Chi non è soggetto passivo emette una fattura senza IVA. La legge sull’IVA non si applica, ma restano gli obblighi del diritto commerciale.'
    ],
    example:
      'Uno sviluppatore freelance che non è soggetto passivo fattura 30.000 CZK per un sito web. La fattura riporta il suo nome, indirizzo e IČO, i dati del cliente, il lavoro, l’importo, la scadenza e il conto bancario.',
    match: ['fattur[ae]']
  },
  'invoice-number': {
    term: 'Numero di fattura',
    definition:
      'Il numero di fattura identifica il documento in modo univoco all’interno della serie dell’emittente. Per un soggetto passivo IVA è un elemento obbligatorio e non può ripetersi nella stessa serie.',
    explanation: [
      'La legge ceca sull’IVA (§ 29(1)) richiede un numero di registrazione assegnato in una o più serie; quella slovacca (§ 74(1)) un numero progressivo che identifichi la fattura in modo univoco. Il formato lo sceglie l’emittente.',
      'Il numero di fattura viene spesso usato come simbolo variabile del pagamento, così gli incassi si possono abbinare alle fatture.'
    ],
    example: 'La serie 2026001, 2026002, 2026003… è valida. Due fatture diverse con il numero 2026002 nella stessa serie non lo sono.',
    match: ['numer[oi] (?:di|della|delle) fattur[ae]']
  },
  'advance-invoice': {
    term: 'Fattura di acconto',
    aka: 'fattura proforma, zálohová faktura',
    definition:
      'Una fattura di acconto è una richiesta di pagamento di un anticipo prima della consegna dei beni o della prestazione dei servizi. Non è un documento ai fini IVA; il soggetto passivo ne emette uno solo quando arriva il pagamento.',
    explanation: [
      'Un pagamento ricevuto prima dell’operazione fa sorgere l’obbligo di dichiarare l’IVA il giorno in cui viene incassato: § 20a(2) della legge ceca sull’IVA, § 19(4) di quella slovacca. Il soggetto passivo emette allora un documento fiscale per il pagamento ricevuto.',
      'Dopo la consegna si emette una fattura finale da cui si detrae l’acconto. Chi non è soggetto passivo gestisce solo il pagamento: prima una fattura di acconto, poi il saldo.'
    ],
    example:
      'Una fotografa chiede un acconto di 5.000 CZK prima di un matrimonio e invia una fattura di acconto. Quando arrivano i soldi, emette un documento fiscale per l’importo. Dopo il matrimonio fattura l’intero importo di 15.000 CZK meno i 5.000 CZK già pagati.',
    match: ['fattur[ae] (?:di )?acconto', 'fattur[ae] pro ?forma']
  },
  'credit-note': {
    term: 'Nota di credito',
    aka: 'dobropis, opravný daňový doklad (CZ), opravná faktúra (SK)',
    definition:
      'Una nota di credito è il documento con cui un fornitore riduce un importo fatturato in precedenza, per esempio dopo un reso, uno sconto o un errore. Per un soggetto passivo IVA rettifica anche la base imponibile e l’IVA.',
    explanation: [
      'Repubblica Ceca: la rettifica è disciplinata dal § 42 della legge sull’IVA e il documento fiscale correttivo dal § 45. Slovacchia: la modifica della base imponibile dal § 25 e, ai sensi del § 71(2), il documento correttivo è esso stesso una fattura.',
      'La nota di credito richiama la fattura originale e indica la differenza, non un nuovo totale. La fattura originale non si riscrive né si cancella mai.'
    ],
    example: 'Delle sedie sono state fatturate per 12.100 CZK IVA inclusa. Il cliente ne restituisce una, così il fornitore emette una nota di credito di −2.420 CZK IVA inclusa che richiama la fattura originale.',
    match: ['not[ae] di credito']
  },
  'reverse-charge': {
    term: 'Inversione contabile',
    aka: 'přenesená daňová povinnost (CZ), prenesenie daňovej povinnosti (SK), reverse charge',
    definition:
      'L’inversione contabile è un regime in cui l’IVA la assolve il cliente e non il fornitore. Il fornitore fattura senza IVA e il cliente calcola e dichiara l’imposta, di solito detraendola allo stesso tempo.',
    explanation: [
      'All’interno di un paese si applica solo alle operazioni elencate dalla legge, come i lavori edili o i rifiuti, e solo tra soggetti passivi: § 92a–92i della legge ceca sull’IVA (edilizia al § 92e), § 69(12) di quella slovacca. Lo stesso principio vale per servizi e beni tra imprese di paesi UE diversi.',
      'La fattura riporta il numero di partita IVA del cliente e una dicitura secondo cui l’IVA è assolta dal cliente. Le operazioni nazionali in inversione contabile vanno nella dichiarazione di controllo.'
    ],
    example:
      'Un’impresa edile esegue lavori per un altro soggetto passivo per 100.000 CZK. Fattura 100.000 CZK senza IVA con la dicitura "daň odvede zákazník", e il cliente aggiunge il 21 % di IVA e la dichiara.',
    match: ['inversion[ei] contabil[ei]', 'reverse[- ]charge']
  },
  'recapitulative-statement': {
    term: 'Elenco riepilogativo',
    aka: 'souhrnné hlášení (CZ), súhrnný výkaz (SK), EC Sales List',
    definition:
      'L’elenco riepilogativo è una comunicazione all’amministrazione finanziaria che elenca le cessioni di beni e le prestazioni di servizi a imprese di altri paesi dell’UE. I dati vengono incrociati in tutta l’UE tramite il VIES.',
    explanation: [
      'Repubblica Ceca: § 102 della legge sull’IVA, presentato per via telematica entro 25 giorni dalla fine del mese delle operazioni. Slovacchia: § 80, presentato entro 25 giorni dalla fine del mese oppure trimestralmente alle condizioni del § 80.',
      'Riporta il numero di partita IVA di ogni cliente estero, il tipo di operazione e il valore totale del periodo. Senza operazioni verso altri paesi UE non si presenta.'
    ],
    example: 'A marzo una traduttrice ha fatturato a un’azienda tedesca e a una austriaca. Entro il 25 aprile presenta un elenco riepilogativo con entrambe le partite IVA e i totali di marzo.',
    match: ['elench[oi] riepilogativ[oi]']
  },
  'vat-return': {
    term: 'Dichiarazione IVA',
    aka: 'přiznání k DPH (CZ), daňové priznanie k DPH (SK)',
    definition:
      'La dichiarazione IVA è il modulo con cui il soggetto passivo comunica, per ogni periodo d’imposta, l’IVA a debito e l’IVA a credito detraibile, e calcola l’imposta da versare o l’eccedenza detraibile.',
    explanation: [
      'Repubblica Ceca: chi la presenta lo stabilisce il § 101 della legge sull’IVA; si presenta per via telematica entro il 25° giorno successivo al periodo d’imposta, e una scadenza che cade nel fine settimana o in un giorno festivo slitta al primo giorno lavorativo successivo. Slovacchia: § 78, presentata entro 25 giorni dalla fine del periodo, con il versamento dell’imposta nello stesso termine.',
      'Insieme alla dichiarazione il soggetto passivo presenta la dichiarazione di controllo e, se dovuto, l’elenco riepilogativo.'
    ],
    example: 'Un soggetto passivo mensile presenta la dichiarazione di settembre entro il 25 ottobre. IVA a debito di 42.000 CZK meno detrazioni di 15.000 CZK danno 27.000 CZK da versare.',
    match: ['dichiarazion[ei] (?:dell[’\'])?IVA']
  },
  'tax-period': {
    term: 'Periodo d’imposta IVA',
    definition:
      'Il periodo d’imposta è l’arco di tempo coperto da una dichiarazione IVA: un mese solare oppure, alle condizioni fissate dalla legge, un trimestre solare.',
    explanation: [
      'Repubblica Ceca: la regola è il mese (§ 99 della legge sull’IVA); il soggetto passivo può passare al trimestre ai sensi del § 99a, tra l’altro con un fatturato non superiore a 15.000.000 CZK nell’anno precedente, e deve comunicarlo all’ufficio delle imposte entro la fine di gennaio. Le persone giuridiche presentano comunque la dichiarazione di controllo ogni mese.',
      'Slovacchia: il periodo d’imposta è stabilito dal § 77 della legge sull’IVA. La regola è il mese, e il soggetto passivo che ne soddisfa le condizioni può scegliere il trimestre.'
    ],
    example: 'Un soggetto passivo trimestrale presenta la dichiarazione per luglio–settembre entro il 25 ottobre. Uno mensile presenta una dichiarazione al mese.',
    match: ['period[oi] (?:d[’\']|di )imposta']
  },
  oss: {
    term: 'OSS',
    aka: 'One Stop Shop, sportello unico',
    definition:
      'L’OSS è un regime che consente a un’impresa di dichiarare l’IVA sulle vendite di beni e servizi a consumatori di altri paesi dell’UE con un’unica dichiarazione nel proprio paese, invece di registrarsi in ciascun paese.',
    explanation: [
      'Le vendite a distanza a consumatori di un altro paese UE sono tassate con l’aliquota del paese del cliente una volta superata la soglia comune dell’UE. L’OSS permette al venditore di dichiarare e versare quell’IVA tramite il proprio ufficio delle imposte: § 110a–110l della legge ceca sull’IVA, § 68–68b di quella slovacca.',
      'L’adesione è facoltativa e telematica. La dichiarazione OSS è trimestrale e riporta fatturato e IVA separatamente per ogni paese.'
    ],
    example: 'Un negozio online di Brno vende a consumatori in Slovacchia e in Polonia. Oltre la soglia applica l’IVA slovacca e quella polacca e le dichiara entrambe in un’unica dichiarazione OSS trimestrale.',
    match: ['\\bOSS\\b', 'sportello unico']
  },
  'e-invoice': {
    term: 'Fattura elettronica',
    aka: 'e-fattura',
    definition:
      'Una fattura elettronica è una fattura emessa e recapitata per via elettronica, come PDF o come file strutturato (ISDOC, Peppol UBL). Una fattura strutturata può essere letta dal software contabile senza riscriverla.',
    explanation: [
      'Entrambe le leggi sull’IVA equiparano la fattura elettronica a quella cartacea e oggi la ammettono con il consenso del cliente (§ 26(3) della legge ceca, § 71(1) di quella slovacca). Vanno garantite l’autenticità dell’origine, l’integrità del contenuto e la leggibilità.',
      'In Slovacchia, dal 1° gennaio 2027 le fatture nazionali tra imprese devono essere fatture elettroniche strutturate recapitate tramite servizi di recapito certificati, in pratica la rete Peppol. Nella Repubblica Ceca le fatture strutturate restano facoltative.'
    ],
    example: 'Un fornitore invia per e-mail una fattura PDF con un file ISDOC allegato. Il commercialista del cliente importa il file e i dati si compilano da soli.',
    match: ['fattur[ae] elettronic(?:a|he)', 'e-fattur[ae]']
  },
  peppol: {
    term: 'Peppol',
    definition:
      'Peppol è una rete internazionale e un insieme di standard per lo scambio di fatture elettroniche e altri documenti commerciali tra imprese ed enti pubblici. La fattura viaggia come file strutturato Peppol BIS (UBL) attraverso access point certificati.',
    explanation: [
      'Mittente e destinatario si collegano tramite il proprio fornitore di access point e vengono individuati con un identificativo, di solito una partita IVA o un numero identificativo dell’impresa. Peppol BIS Billing 3.0 si basa sulla norma europea EN 16931.',
      'Slovacchia: dal 1° gennaio 2027 le fatture nazionali B2B passano per servizi di recapito certificati, in pratica la rete Peppol. Repubblica Ceca: Peppol è facoltativo.'
    ],
    example: 'Un’azienda ceca fattura a un cliente belga. Invece di un PDF invia la fattura tramite Peppol, e questa compare direttamente nel sistema contabile del cliente.',
    match: ['\\bPeppol\\b']
  },
  'variable-symbol': {
    term: 'Simbolo variabile',
    aka: 'variabilní symbol, VS',
    definition:
      'Il simbolo variabile è un numero di massimo dieci cifre che chi paga indica in un bonifico perché il destinatario sappia che cosa viene pagato. In una fattura di solito coincide con il numero di fattura.',
    explanation: [
      'È una consuetudine dei pagamenti nazionali cechi e slovacchi; nessuna legge fiscale lo richiede in fattura. Senza di esso abbinare gli incassi è difficile.',
      'I codici QR di pagamento contengono il simbolo variabile, così il cliente non deve riscriverlo. Nei pagamenti SEPA viaggia nel riferimento del pagamento.'
    ],
    example: 'La fattura 2026015 riporta il simbolo variabile 2026015. Il cliente lo inserisce nel pagamento e il software del fornitore abbina l’incasso alla fattura.',
    match: ['simbol[oi] variabil[ei]']
  },
  'due-date': {
    term: 'Data di scadenza',
    aka: 'datum splatnosti (CZ), dátum splatnosti (SK)',
    definition:
      'La data di scadenza è il giorno entro cui il cliente deve pagare la fattura. Da quel momento il cliente è in mora e il fornitore può chiedere gli interessi di mora.',
    explanation: [
      'Repubblica Ceca: in assenza di un termine concordato il creditore può chiedere subito il pagamento e il debitore deve pagare senza indebito ritardo (§ 1958(2) del codice civile). Tra imprese un termine superiore a 60 giorni vale solo se concordato espressamente e non gravemente iniquo per il creditore (§ 1963).',
      'Slovacchia: tra imprese il termine concordato non può superare 60 giorni dal ricevimento della fattura o dalla prestazione, se successiva (§ 340a del codice commerciale).',
      'Il pagamento è puntuale quando il denaro è accreditato sul conto del creditore entro la scadenza, non quando il debitore lo invia.'
    ],
    example: 'Una fattura emessa il 1° giugno con pagamento a 14 giorni scade il 15 giugno. Se i soldi arrivano il 18 giugno, il cliente è in ritardo di tre giorni.',
    match: ['dat[ae] di scadenza']
  },
  'late-payment-interest': {
    term: 'Interessi di mora',
    aka: 'úrok z prodlení (CZ), úrok z omeškania (SK)',
    definition:
      'Gli interessi di mora sono ciò che il debitore paga in aggiunta alla fattura per ogni giorno di ritardo. Se le parti non hanno concordato un tasso, lo fissa un regolamento del governo.',
    explanation: [
      'Il diritto si fonda sul § 1970 del codice civile ceco e, per le obbligazioni commerciali, sul § 369 del codice commerciale slovacco.',
      'Il creditore non è obbligato a chiederli; se vuole farlo, ne indica l’importo in un sollecito o in una fattura separata. Prima di calcolarli conviene verificare il regolamento in vigore.'
    ],
    example: 'Un cliente paga con 20 giorni di ritardo. Il fornitore invia un sollecito con gli interessi per quei 20 giorni sull’importo dovuto.',
    match: ['interessi di mora', 'interessi moratori']
  },
  iban: {
    term: 'IBAN',
    aka: 'International Bank Account Number',
    definition:
      'L’IBAN è il formato internazionale del numero di conto bancario e inizia con un codice paese e due cifre di controllo. Gli IBAN cechi e slovacchi hanno 24 caratteri: codice paese, cifre di controllo, codice della banca, prefisso e numero di conto.',
    explanation: [
      'L’IBAN si usa per i pagamenti SEPA in euro, per i pagamenti dall’estero e per i pagamenti con QR; in Slovacchia anche per ogni pagamento nazionale. Le cifre di controllo intercettano la maggior parte degli errori di battitura prima che il denaro parta.',
      'Le fatture ceche riportano di solito sia il numero di conto nazionale sia l’IBAN, quelle slovacche l’IBAN.'
    ],
    example: 'Il conto ceco 19-2000145399/0800 ha l’IBAN CZ65 0800 0000 1920 0014 5399. Gli spazi servono solo alla leggibilità.',
    match: ['\\bIBAN\\b']
  },
  'qr-payment': {
    term: 'Pagamento con QR',
    aka: 'QR Platba (SPAYD), PAY by square',
    definition:
      'Un pagamento con QR è un codice QR sulla fattura che contiene il numero di conto, l’importo, il simbolo variabile e gli altri dati del pagamento. Il cliente lo inquadra con l’app della banca e non deve digitare nulla.',
    explanation: [
      'Le banche ceche usano il formato QR Platba (SPAYD) dell’Associazione bancaria ceca, quelle slovacche il formato PAY by square.',
      'Il codice non è un elemento obbligatorio della fattura, ma velocizza il pagamento ed evita errori nel numero di conto e nel simbolo variabile.'
    ],
    example: 'Una fattura di 8.470 CZK ha un codice QR nell’angolo. Il cliente lo inquadra, la banca compila conto, importo e simbolo variabile, e a lui basta confermare.',
    match: ['pagament[oi] (?:con|tramite|via) (?:codice )?QR', 'PAY by square', 'SPAYD']
  },
  vies: {
    term: 'VIES',
    aka: 'VAT Information Exchange System, sistema di scambio di informazioni sull’IVA',
    definition:
      'Il VIES è il sistema della Commissione europea per verificare se un’impresa di un altro paese UE ha una partita IVA valida per gli scambi intracomunitari. Tramite il VIES i paesi dell’UE si scambiano anche i dati degli elenchi riepilogativi.',
    explanation: [
      'Prima di fatturare in inversione contabile a un’impresa di un altro paese UE, conviene verificarne la partita IVA nel VIES. Un numero non valido significa che il cliente non è registrato ai fini IVA.',
      'Conservare l’esito con la data è una buona prova che il fornitore ha agito in buona fede.'
    ],
    example: 'Un designer fattura a un’agenzia austriaca. Il VIES conferma valida la sua partita IVA ATU12345678, quindi il designer fattura senza IVA ceca.',
    match: ['\\bVIES\\b']
  },
  'exchange-rate': {
    term: 'Tasso di cambio ai fini IVA',
    definition:
      'In una fattura in valuta estera la base imponibile e l’IVA si convertono al cambio fissato dalla legge sull’IVA. I soggetti passivi cechi usano il cambio della Banca nazionale ceca del giorno in cui sorge l’obbligo d’imposta; quelli slovacchi il cambio della BCE o della Banca nazionale di Slovacchia del giorno precedente.',
    explanation: [
      'Repubblica Ceca: § 4(8) della legge sull’IVA; al posto del cambio della ČNB si può usare l’ultimo cambio pubblicato dalla Banca centrale europea. Slovacchia: § 26(1), il cambio di riferimento valido il giorno prima del sorgere dell’obbligo d’imposta.',
      'La fattura può essere in euro o in qualsiasi valuta, ma l’IVA va indicata anche nella valuta nazionale.'
    ],
    example: 'Un soggetto passivo ceco fattura 1.000 € al netto con data dell’operazione imponibile 10 marzo e un cambio ČNB di 25,00 CZK/€ per quel giorno. La base imponibile è di 25.000 CZK e il 21 % di IVA è pari a 5.250 CZK.',
    match: ['tass[oi] di cambio']
  },
  dic: {
    term: 'DIČ (codice fiscale d’impresa)',
    aka: 'daňové identifikační číslo',
    definition:
      'Il DIČ è il numero di identificazione fiscale assegnato dall’ufficio delle imposte. Nella Repubblica Ceca è CZ seguito da 8–10 cifre e funge da partita IVA; in Slovacchia ha 10 cifre e la partita IVA è un IČ DPH separato.',
    explanation: [
      'Avere un DIČ non rende un’impresa soggetto passivo IVA: ce l’ha anche chi è registrato solo ai fini delle imposte sui redditi.',
      'Il soggetto passivo ceco indica il proprio DIČ sui documenti fiscali e, per le operazioni verso un altro soggetto passivo, anche quello del cliente. Il soggetto passivo slovacco indica l’IČ DPH. La validità per gli scambi UE si verifica nel VIES.'
    ],
    example: 'Una società ceca con IČO 12345678 ha il DIČ CZ12345678. Un lavoratore autonomo slovacco con DIČ 1023456789, registrandosi ai fini IVA, riceve l’IČ DPH SK1023456789.',
    match: ['\\bDIČ\\b']
  },
  ico: {
    term: 'IČO (numero identificativo dell’impresa)',
    aka: 'identifikační číslo osoby (CZ), identifikačné číslo organizácie (SK)',
    definition:
      'L’IČO è il numero identificativo di otto cifre di un’impresa o di un’altra organizzazione nei registri pubblici cechi e slovacchi. Compare sulle fatture e su tutti i documenti commerciali.',
    explanation: [
      'Viene assegnato alla costituzione della società o all’avvio dell’attività e non cambia mai. Si può consultare nel registro ceco ARES o nel registro slovacco delle persone giuridiche.',
      'L’IČO identifica; non è un numero fiscale. Per le imposte si usano il DIČ e, in Slovacchia, l’IČ DPH.'
    ],
    example: 'Nel software di fatturazione, inserendo l’IČO del cliente si compilano nome e indirizzo presi dal registro.',
    match: ['\\bIČO\\b']
  },
  'flat-rate-expenses': {
    term: 'Spese forfettarie',
    aka: 'výdajový paušál (CZ), paušálne výdavky (SK)',
    definition:
      'Le spese forfettarie permettono a un lavoratore autonomo di dedurre una percentuale fissa dei ricavi invece dei costi effettivi. In Slovacchia è il 60 % dei ricavi, al massimo 20.000 € l’anno; nella Repubblica Ceca la percentuale dipende dal tipo di attività.',
    explanation: [
      'Repubblica Ceca: il § 7(7) della legge sulle imposte sui redditi fissa le percentuali e il tetto. Slovacchia: § 6(10) della legge sulle imposte sui redditi.',
      'Evita di tenere la contabilità delle spese, ma per un’attività con costi alti può risultare meno conveniente dei costi effettivi.'
    ],
    example: 'Uno sviluppatore slovacco con 30.000 € di ricavi applica il 60 %, cioè 18.000 €. Con 40.000 € di ricavi sarebbero 24.000 €, quindi applica solo il tetto di 20.000 €.',
    match: ['spese forfe?ttarie']
  },

  // Czech terms.
  'taxable-supply-date': {
    term: 'DUZP (data dell’operazione imponibile)',
    aka: 'datum uskutečnění zdanitelného plnění',
    definition:
      'Il DUZP è il giorno in cui un soggetto passivo ceco ha consegnato i beni o prestato il servizio, oppure ha ricevuto il pagamento se questo è arrivato prima. In quel giorno sorge l’obbligo di dichiarare l’IVA, e da esso dipende a quale periodo d’imposta appartiene l’operazione.',
    explanation: [
      'L’obbligo di dichiarare l’IVA alla data dell’operazione, o a quella di un pagamento anticipato, è stabilito dal § 20a della legge ceca sull’IVA. Il § 21 dice quando un’operazione si considera effettuata: per i beni di solito alla consegna, per i servizi il giorno in cui sono prestati o in cui è emesso il documento fiscale, se anteriore.',
      'Il documento fiscale va emesso entro 15 giorni dal sorgere dell’obbligo (§ 28(8)). Il DUZP vi è indicato e non deve per forza coincidere con la data di emissione.'
    ],
    example: 'Un idraulico finisce un lavoro il 28 marzo ed emette la fattura il 2 aprile. Il DUZP è il 28 marzo, quindi l’IVA va nella dichiarazione di marzo.',
    match: ['\\bDUZP\\b', 'dat[ae] dell[’\']operazione imponibile']
  },
  'tax-document': {
    term: 'Documento fiscale (daňový doklad)',
    definition:
      'Il documento fiscale è il documento che un soggetto passivo ceco emette per un’operazione imponibile; il cliente ne ha bisogno per detrarre l’IVA. I suoi elementi sono fissati dal § 29 della legge ceca sull’IVA.',
    explanation: [
      'Tipi ed emissione sono disciplinati dai § 26 e § 28, il contenuto dal § 29. Tra questi ci sono il documento fiscale ordinario, quello semplificato e quello correttivo.',
      'Gli elementi obbligatori comprendono il numero di registrazione, il DIČ di entrambe le parti, la descrizione, la data di emissione, il DUZP, la base imponibile, l’aliquota e l’IVA. Una fattura che li contiene è un documento fiscale.'
    ],
    example: 'La fattura di un soggetto passivo intitolata "Faktura – daňový doklad", con numero, DUZP, il DIČ di entrambe le parti e un riepilogo dell’IVA per aliquota, è un documento fiscale.',
    match: ['document[oi] fiscal[ei]']
  },
  'simplified-tax-document': {
    term: 'Documento fiscale semplificato',
    aka: 'zjednodušený daňový doklad',
    definition:
      'Il documento fiscale semplificato è un documento fiscale ceco con meno elementi, ammesso quando il totale non supera 10.000 CZK. L’esempio tipico è lo scontrino di un negozio.',
    explanation: [
      'È disciplinato dal § 30 della legge ceca sull’IVA. Non deve identificare il cliente, e il prezzo IVA inclusa con l’aliquota può sostituire la base imponibile e l’importo dell’IVA.',
      'Non si può usare, per esempio, in inversione contabile o per una cessione di beni verso un altro paese UE.'
    ],
    example: 'Un bar soggetto passivo IVA rilascia per un caffè e una fetta di torta da 180 CZK uno scontrino con il suo DIČ, la data, il prezzo IVA inclusa e l’aliquota.',
    match: ['document[oi] fiscal[ei] semplificat[oi]']
  },
  'control-statement': {
    term: 'Dichiarazione di controllo (kontrolní hlášení)',
    aka: 'KH',
    definition:
      'La dichiarazione di controllo è una comunicazione IVA ceca che elenca i documenti fiscali emessi e ricevuti, con cui l’amministrazione finanziaria incrocia le operazioni tra fornitori e clienti. Si presenta per via telematica insieme alla dichiarazione IVA oppure ogni mese.',
    explanation: [
      'È prevista dal § 101c della legge ceca sull’IVA, con le scadenze del § 101e: le persone fisiche la presentano per lo stesso periodo della dichiarazione IVA, le persone giuridiche sempre mensilmente, entro il 25° giorno successivo al periodo.',
      'I documenti oltre 10.000 CZK IVA inclusa si riportano uno per uno con il DIČ della controparte, quelli minori in totale. La presentazione tardiva o mancata è sanzionata.'
    ],
    example: 'A ottobre un soggetto passivo ha emesso una fattura di 60.000 CZK a un altro soggetto passivo e ha ricevuto una fattura d’affitto di 24.200 CZK. Entrambe vanno singolarmente nella dichiarazione di controllo di ottobre, da presentare entro il 25 novembre.',
    match: ['dichiarazion[ei] di controllo', 'kontrolní hlášení']
  },
  'identified-person': {
    term: 'Persona identificata',
    aka: 'identifikovaná osoba',
    definition:
      'Una persona identificata è un’impresa ceca che non è soggetto passivo IVA ma è registrata ai fini IVA per servizi o beni provenienti da altri paesi dell’UE. Deve dichiarare e versare l’IVA su questi acquisti, ma non può detrarla.',
    explanation: [
      'Quando un’impresa lo diventa lo stabiliscono i § 6g–6l della legge ceca sull’IVA. Tipicamente chi non è soggetto passivo acquista un servizio da un’impresa di un altro paese UE (pubblicità, software, servizi di piattaforme) o gliene presta uno.',
      'Presenta la dichiarazione IVA solo per i mesi con un’operazione di questo tipo, e un elenco riepilogativo se ha prestato il servizio. Le sue fatture nazionali restano senza IVA.'
    ],
    example: 'Chi non è soggetto passivo acquista pubblicità per 2.000 CZK da una società irlandese. Diventa persona identificata e dichiara e versa il 21 % di IVA, pari a 420 CZK.',
    match: ['person[ae] identificat[ae]']
  },
  'flat-tax': {
    term: 'Imposta forfettaria (paušální daň)',
    aka: 'paušální režim',
    definition:
      'L’imposta forfettaria ceca è un unico versamento mensile che copre l’imposta sul reddito, la previdenza sociale e l’assicurazione sanitaria di un lavoratore autonomo. Chi aderisce al regime non presenta né la dichiarazione dei redditi né i rendiconti per le assicurazioni.',
    explanation: [
      'È disciplinata dai § 2a e § 7a della legge ceca sulle imposte sui redditi. Possono aderire i lavoratori autonomi che non sono soggetti passivi IVA e i cui ricavi restano entro il limite di legge; l’importo dipende dalla fascia di ricavi e dal tipo di attività.',
      'L’adesione avviene con una comunicazione all’ufficio delle imposte. Gli importi delle fasce cambiano ogni anno; il calcolatore dell’imposta forfettaria mostra quelli in vigore.'
    ],
    example: 'Una designer che non è soggetto passivo IVA e i cui ricavi rientrano nella prima fascia versa ogni mese un importo fisso all’ufficio delle imposte e a fine anno non presenta alcuna dichiarazione.',
    match: ['impost[ae] forfettari[ae]', 'paušální da[nň]']
  },
  isdoc: {
    term: 'ISDOC',
    definition:
      'ISDOC è il formato XML ceco per le fatture elettroniche, letto dalla maggior parte dei software contabili cechi. Si usa tra imprese e nella pubblica amministrazione.',
    explanation: [
      'È stato creato da un’associazione di produttori di software contabile. Il file si invia da solo o incorporato nel PDF (ISDOCX), così la fattura la possono leggere sia le persone sia i programmi.',
      'A differenza di Peppol, ISDOC è un formato di dati, non una rete. La legge non lo impone.'
    ],
    example: 'Un cliente chiede le fatture in ISDOC. Il fornitore allega il file all’e-mail insieme al PDF e il commercialista lo importa con un clic.',
    match: ['\\bISDOC\\b']
  },
  'unreliable-payer': {
    term: 'Soggetto passivo inaffidabile',
    aka: 'nespolehlivý plátce',
    definition:
      'Un soggetto passivo inaffidabile è un soggetto passivo IVA ceco segnalato dall’ufficio delle imposte per gravi violazioni dei suoi obblighi IVA. Chi lo paga può diventare responsabile dell’IVA che non ha versato.',
    explanation: [
      'La segnalazione è disciplinata dal § 106a della legge ceca sull’IVA, la responsabilità del cliente dal § 109. L’elenco dei soggetti passivi inaffidabili e dei conti bancari pubblicati è pubblico nel registro IVA.',
      'La responsabilità può sorgere anche pagando, oltre il limite di legge, su un conto che il soggetto passivo non ha pubblicato. Prima di un pagamento importante conviene verificare il fornitore nel registro.'
    ],
    example: 'Prima di pagare una fattura di 150.000 CZK un’azienda verifica il fornitore nel registro, scopre che è inaffidabile e versa l’IVA direttamente all’ufficio delle imposte del fornitore.',
    match: ['soggett[oi] passiv[oi] inaffidabil[ei]']
  },
  'self-employed': {
    term: 'OSVČ (lavoratore autonomo)',
    aka: 'osoba samostatně výdělečně činná',
    definition:
      'OSVČ è il termine ceco per una persona fisica che lavora in proprio, di solito con una licenza di attività. Versa da sé l’imposta sul reddito e gli acconti per la previdenza sociale e l’assicurazione sanitaria.',
    explanation: [
      'I redditi dell’attività sono tassati ai sensi del § 7 della legge ceca sulle imposte sui redditi. Le spese possono essere effettive o forfettarie, oppure si può scegliere l’imposta forfettaria.',
      'Gli acconti minimi delle assicurazioni sono fissati ogni anno dalla legge, e dopo la fine dell’anno l’OSVČ presenta i rendiconti alla previdenza sociale e alla cassa malattia.'
    ],
    example: 'Una contabile che lavora con licenza di attività è una OSVČ. Versa ogni mese gli acconti delle assicurazioni e dopo la fine dell’anno presenta la dichiarazione dei redditi e i rendiconti.',
    match: ['\\bOSVČ\\b']
  },
  'data-box': {
    term: 'Casella dati (datová schránka)',
    aka: 'ISDS',
    definition:
      'La casella dati è la casella elettronica ceca per i documenti ufficiali tra Stato, imprese e cittadini. Un messaggio recapitato lì ha lo stesso valore di una raccomandata.',
    explanation: [
      'Le società iscritte nel registro delle imprese e i lavoratori autonomi ne hanno una attivata per legge. Chi ce l’ha presenta dichiarazioni e comunicazioni fiscali per via telematica.',
      'Una dichiarazione IVA o una dichiarazione di controllo si può inviare tramite la casella dati come file XML oppure tramite il portale fiscale MOJE daně.'
    ],
    example: 'Un soggetto passivo esporta la dichiarazione IVA in XML dal software di fatturazione e la invia all’ufficio delle imposte tramite la sua casella dati.',
    match: ['casell[ae] dati']
  },

  // Slovak terms.
  'delivery-date': {
    term: 'Data di consegna (dátum dodania)',
    definition:
      'La data di consegna è il giorno in cui un soggetto passivo slovacco ha consegnato i beni o prestato un servizio. In quel giorno sorge l’obbligo d’imposta, e da esso dipende a quale periodo d’imposta appartiene l’operazione.',
    explanation: [
      'Quando sorge l’obbligo d’imposta lo stabilisce il § 19 della legge slovacca sull’IVA. Se il soggetto passivo riceve il pagamento prima dell’operazione, l’obbligo sorge il giorno del pagamento.',
      'La fattura va emessa entro 15 giorni dall’operazione o dal pagamento (§ 73). La data di consegna vi è indicata se diversa dalla data di emissione.'
    ],
    example: 'Un idraulico finisce un lavoro il 28 marzo ed emette la fattura il 2 aprile. La data di consegna è il 28 marzo, quindi l’IVA va nella dichiarazione di marzo.'
  },
  'ic-dph': {
    term: 'IČ DPH (partita IVA slovacca)',
    aka: 'identifikačné číslo pre daň z pridanej hodnoty',
    definition:
      'L’IČ DPH è il numero di identificazione IVA slovacco, assegnato ai soggetti passivi e alle persone registrate ai sensi del § 7a. È composto da SK seguito dalle dieci cifre del DIČ.',
    explanation: [
      'Lo assegna l’ufficio delle imposte alla registrazione ai fini IVA (§ 4 e § 7a della legge slovacca sull’IVA). Compare sulle fatture e si usa negli scambi intracomunitari, dove il cliente lo verifica nel VIES.',
      'DIČ e IČ DPH non sono la stessa cosa: ogni contribuente ha un DIČ, solo chi è registrato ai fini IVA ha un IČ DPH.'
    ],
    example: 'Una società con DIČ 2020123456 si registra ai fini IVA e riceve l’IČ DPH SK2020123456, che da quel momento indica sulle sue fatture.',
    match: ['IČ DPH']
  },
  'sk-control-statement': {
    term: 'Dichiarazione di controllo (kontrolný výkaz)',
    aka: 'KV DPH',
    definition:
      'Il kontrolný výkaz è la comunicazione IVA slovacca che elenca le fatture emesse e ricevute, con cui l’amministrazione finanziaria incrocia le operazioni tra fornitori e clienti. Si presenta per via telematica per ogni periodo d’imposta.',
    explanation: [
      'È previsto dal § 78a della legge slovacca sull’IVA e si presenta per lo stesso periodo della dichiarazione IVA, entro 25 giorni dalla sua fine.',
      'Le fatture si riportano con l’IČ DPH della controparte; gli scontrini di cassa di piccolo importo in totale. La presentazione tardiva o mancata è sanzionata.'
    ],
    example: 'A ottobre un soggetto passivo ha emesso una fattura a un altro soggetto passivo e ha ricevuto una fattura d’affitto. Entrambe vanno nel kontrolný výkaz di ottobre, da presentare entro il 25 novembre.',
    match: ['kontrolný výkaz']
  },
  'section-7a-registration': {
    term: 'Registrazione ai sensi del § 7a',
    aka: 'osoba registrovaná pre DPH podľa § 7a',
    definition:
      'La registrazione ai sensi del § 7a della legge slovacca sull’IVA riguarda un’impresa che non è soggetto passivo ma riceve servizi da imprese di altri paesi UE o ne presta loro. Ottiene un IČ DPH, dichiara e versa l’IVA sui servizi ricevuti, ma non può detrarla.',
    explanation: [
      'La registrazione avviene prima della prima operazione di questo tipo. Tipicamente chi non è soggetto passivo acquista pubblicità, software o servizi di piattaforme dall’estero, oppure presta un servizio a un’impresa di un altro paese UE.',
      'Presenta la dichiarazione IVA solo per i periodi con un servizio di questo tipo, e un elenco riepilogativo se lo ha prestato. Le sue fatture nazionali restano senza IVA.'
    ],
    example: 'Chi non è soggetto passivo acquista pubblicità per 100 € da una società irlandese. Registrato ai sensi del § 7a, dichiara e versa il 23 % di IVA, pari a 23 €.',
    match: ['§\\s?7a']
  },
  'sk-e-invoicing-2027': {
    term: 'Fatturazione elettronica slovacca dal 2027',
    aka: 'povinná elektronická fakturácia',
    definition:
      'Dal 1° gennaio 2027 le fatture nazionali tra imprese in Slovacchia devono essere fatture elettroniche strutturate recapitate tramite servizi di recapito certificati, in pratica la rete Peppol. Un PDF inviato per e-mail non basta più.',
    explanation: [
      'L’obbligo è stato inserito nel § 85o della legge slovacca sull’IVA dalla legge n. 385/2025. La fattura deve seguire la norma europea EN 16931, in pratica Peppol BIS Billing 3.0 (UBL 2.1), essere emessa entro 15 giorni e recapitata tramite un servizio di recapito certificato ai sensi del § 76a. Fornitore e cliente comunicano ciascuno i dati della fattura alla Direzione finanziaria entro 5 giorni.',
      'Il consenso del cliente alla fattura elettronica non serve più. L’obbligo riguarda le fatture nazionali tra imprese; le fatture ai consumatori non cambiano.'
    ],
    example: 'Una contabile fattura il suo compenso mensile a una società slovacca. Da gennaio 2027 non invia la fattura in PDF ma tramite un servizio di recapito, e la fattura compare direttamente nel software contabile del cliente.'
  },
  szco: {
    term: 'SZČO (lavoratore autonomo slovacco)',
    aka: 'samostatne zárobkovo činná osoba',
    definition:
      'SZČO è il termine slovacco per una persona fisica che lavora in proprio, di solito con una licenza di attività. Versa da sé l’imposta sul reddito e i contributi per la previdenza sociale e l’assicurazione sanitaria.',
    explanation: [
      'I redditi dell’attività sono tassati ai sensi del § 6 della legge slovacca sulle imposte sui redditi. Le spese possono essere effettive o forfettarie.',
      'La previdenza sociale scatta quando i ricavi dell’anno precedente superano la soglia di legge; l’assicurazione sanitaria si applica fin dall’inizio. Il calcolatore mostra i contributi.'
    ],
    example: 'Un designer con licenza di attività è una SZČO. Dopo la fine dell’anno presenta la dichiarazione dei redditi, applica le spese forfettarie e versa i contributi in base al risultato.',
    match: ['\\bSZČO\\b']
  }
};
