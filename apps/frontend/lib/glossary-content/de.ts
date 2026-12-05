import type { GlossaryTexts } from './types';

/**
 * German texts for every term. Shared terms explain both countries; the
 * Czech-only and Slovak-only terms explain their own country.
 */
export const DE: GlossaryTexts = {
  'vat-payer': {
    term: 'MwSt.-Zahler und Nichtzahler',
    aka: 'plátce DPH (CZ), platiteľ DPH (SK)',
    definition:
      'Ein MwSt.-Zahler ist ein Unternehmen, das für die Mehrwertsteuer registriert ist: Es schlägt die MwSt. auf seine Preise auf, führt sie an den Staat ab und kann die MwSt. auf seine Einkäufe abziehen. Ein Nichtzahler schlägt keine MwSt. auf und kann auch keine abziehen.',
    explanation: [
      'Tschechien: Die Registrierung wird Pflicht, wenn der Umsatz in einem Kalenderjahr 2.000.000 CZK übersteigt, und zwar ab dem 1. Januar des Folgejahres; wird im Laufe des Jahres die Grenze von 2.536.500 CZK überschritten, ab dem folgenden Tag (§ 6 des tschechischen MwSt.-Gesetzes). Eine freiwillige Registrierung ist ebenfalls möglich.',
      'Slowakei: Die Registrierung wird Pflicht, wenn der Umsatz in einem Kalenderjahr 50.000 € übersteigt, und zwar ab dem 1. Januar des Folgejahres; wird im Laufe des Jahres die Grenze von 62.500 € überschritten, ab der Leistung, mit der sie überschritten wurde (§ 4 des slowakischen MwSt.-Gesetzes).',
      'Dazwischen steht die identifizierte Person (CZ) bzw. die nach § 7a registrierte Person (SK): Sie ist kein MwSt.-Zahler, muss aber auf bestimmte Leistungen aus anderen EU-Ländern MwSt. erklären und abführen.'
    ],
    example:
      'Eine tschechische Designerin, die MwSt.-Zahlerin ist, verlangt für ein Logo 10.000 CZK, schlägt 21 % MwSt. in Höhe von 2.100 CZK auf und stellt 12.100 CZK in Rechnung. Als Nichtzahlerin würde sie 10.000 CZK berechnen.',
    match: ['MwSt\\.?-Zahler(?:in|innen|n|s)?', 'Mehrwertsteuerzahler(?:in|innen|n|s)?', 'Nichtzahler(?:in|innen|n|s)?']
  },
  'vat-rate': {
    term: 'MwSt.-Satz',
    definition:
      'Der MwSt.-Satz ist der Prozentsatz, mit dem aus der Bemessungsgrundlage die MwSt. berechnet wird. In Tschechien gelten seit dem 1. Januar 2024 die Sätze 21 % und 12 %, in der Slowakei seit dem 1. Januar 2025 die Sätze 23 %, 19 % und 5 %. Manche Leistungen sind steuerfrei.',
    explanation: [
      'Welcher Satz gilt, regeln § 47 des tschechischen und § 27 des slowakischen MwSt.-Gesetzes samt Anlagen. Der Normalsatz gilt immer dann, wenn das Gesetz keinen ermäßigten Satz und keine Befreiung vorsieht.',
      'Die Rechnung eines MwSt.-Zahlers nennt den Satz für jede Position und eine Übersicht der MwSt. nach Sätzen. Bei Reverse Charge weist der Lieferant keine MwSt. aus; der Kunde berechnet sie selbst.'
    ],
    example: 'Auf 500 CZK netto beträgt die tschechische MwSt. 105 CZK bei 21 % oder 60 CZK bei 12 %. Auf 100 € netto beträgt die slowakische MwSt. 23 € bei 23 % oder 5 € bei 5 %.',
    match: ['MwSt\\.?-S(?:atz|atzes|ätze|ätzen)', 'Mehrwertsteuers(?:atz|atzes|ätze|ätzen)']
  },
  'tax-base': {
    term: 'Bemessungsgrundlage (MwSt.)',
    definition:
      'Die Bemessungsgrundlage ist der Betrag, aus dem die MwSt. berechnet wird: alles, was der Lieferant für die Leistung erhalten hat oder erhalten soll, ohne die MwSt. selbst.',
    explanation: [
      'Was dazugehört, regeln § 36 des tschechischen und § 22 des slowakischen MwSt.-Gesetzes. Nebenkosten, die an den Kunden weiterberechnet werden, etwa Transport oder Verpackung, gehören dazu.',
      'Bei einer Leistung in Fremdwährung wird die Bemessungsgrundlage zu dem Kurs umgerechnet, den das MwSt.-Gesetz vorgibt. Korrigiert wird sie mit einer Gutschrift, nie durch Umschreiben der ursprünglichen Rechnung.'
    ],
    example: 'Ein Tischler berechnet 20.000 CZK für einen Tisch und 1.000 CZK für die Lieferung, beides ohne MwSt. Die Bemessungsgrundlage beträgt 21.000 CZK, die MwSt. von 21 % darauf 4.410 CZK.',
    match: ['Bemessungsgrundlagen?']
  },
  invoice: {
    term: 'Rechnung',
    aka: 'faktura (CZ), faktúra (SK)',
    definition:
      'Eine Rechnung ist ein Dokument, mit dem ein Lieferant einem Kunden Waren oder Leistungen in Rechnung stellt und um Zahlung bittet. Die Rechnung eines MwSt.-Zahlers muss zusätzlich die Anforderungen des MwSt.-Gesetzes erfüllen.',
    explanation: [
      'Jedes Unternehmen muss auf seinen Rechnungen, wie auf allen Geschäftsdokumenten, seinen Namen, Sitz und seine Identifikationsnummer (IČO) angeben (§ 435 des tschechischen Zivilgesetzbuchs, § 3a des slowakischen Handelsgesetzbuchs).',
      'In Tschechien stellt ein MwSt.-Zahler einen Steuerbeleg nach § 28 und § 29 des MwSt.-Gesetzes aus. In der Slowakei ist die Rechnung selbst der MwSt.-Beleg; sie wird nach § 71 mit den Angaben aus § 74 ausgestellt.',
      'Ein Nichtzahler stellt eine Rechnung ohne MwSt. aus. Das MwSt.-Gesetz gilt für sie nicht, die handelsrechtlichen Angaben aber schon.'
    ],
    example:
      'Ein freiberuflicher Entwickler, der kein MwSt.-Zahler ist, stellt 30.000 CZK für eine Website in Rechnung. Die Rechnung enthält seinen Namen, seine Adresse und IČO, die Daten des Kunden, die Leistung, den Betrag, das Fälligkeitsdatum und die Bankverbindung.',
    match: ['Rechnung(?:en)?']
  },
  'invoice-number': {
    term: 'Rechnungsnummer',
    definition:
      'Die Rechnungsnummer kennzeichnet das Dokument innerhalb der Nummernreihe des Ausstellers eindeutig. Für einen MwSt.-Zahler ist sie Pflichtangabe und darf sich innerhalb einer Reihe nicht wiederholen.',
    explanation: [
      'Das tschechische MwSt.-Gesetz (§ 29 Abs. 1) verlangt eine Evidenznummer, die in einer oder mehreren Reihen vergeben wird; das slowakische (§ 74 Abs. 1) eine fortlaufende Nummer, die die Rechnung eindeutig kennzeichnet. Das Format bestimmt der Aussteller.',
      'Die Rechnungsnummer dient oft auch als variables Symbol der Zahlung, damit sich eingehende Zahlungen den Rechnungen zuordnen lassen.'
    ],
    example: 'Die Reihe 2026001, 2026002, 2026003 … ist zulässig. Zwei verschiedene Rechnungen mit der Nummer 2026002 in derselben Reihe sind es nicht.',
    match: ['Rechnungsnummer(?:n)?']
  },
  'advance-invoice': {
    term: 'Anzahlungsrechnung',
    aka: 'Proforma-Rechnung, zálohová faktura',
    definition:
      'Eine Anzahlungsrechnung ist die Aufforderung, vor der Lieferung von Waren oder Leistungen eine Anzahlung zu leisten. Sie ist kein MwSt.-Beleg; ein MwSt.-Zahler stellt einen solchen erst aus, wenn die Zahlung eingegangen ist.',
    explanation: [
      'Eine vor der Leistung erhaltene Zahlung begründet die Pflicht, am Tag des Eingangs MwSt. zu erklären: § 20a Abs. 2 des tschechischen, § 19 Abs. 4 des slowakischen MwSt.-Gesetzes. Der Zahler stellt dann einen MwSt.-Beleg über die erhaltene Zahlung aus.',
      'Nach der Lieferung wird eine Schlussrechnung ausgestellt, von der die Anzahlung abgezogen wird. Ein Nichtzahler kümmert sich nur um die Zahlung: zuerst die Anzahlungsrechnung, dann die Abrechnung.'
    ],
    example:
      'Eine Fotografin verlangt vor einer Hochzeit eine Anzahlung von 5.000 CZK und schickt eine Anzahlungsrechnung. Sobald das Geld eingeht, stellt sie einen Steuerbeleg darüber aus. Nach der Hochzeit berechnet sie die vollen 15.000 CZK abzüglich der bereits gezahlten 5.000 CZK.',
    match: ['Anzahlungsrechnung(?:en)?', 'Vorschussrechnung(?:en)?', 'Pro-?forma-Rechnung(?:en)?']
  },
  'credit-note': {
    term: 'Gutschrift (Korrekturbeleg)',
    aka: 'dobropis, opravný daňový doklad (CZ), opravná faktúra (SK)',
    definition:
      'Eine Gutschrift ist ein Dokument, mit dem ein Lieferant einen früher berechneten Betrag mindert, etwa nach einer Rücksendung, einem Rabatt oder einem Fehler. Bei einem MwSt.-Zahler korrigiert sie auch die Bemessungsgrundlage und die MwSt.',
    explanation: [
      'Tschechien: Die Korrektur regelt § 42 des MwSt.-Gesetzes, den korrigierenden Steuerbeleg § 45. Slowakei: Die Änderung der Bemessungsgrundlage regelt § 25, und nach § 71 Abs. 2 ist der Korrekturbeleg selbst eine Rechnung.',
      'Die Gutschrift verweist auf die ursprüngliche Rechnung und weist die Differenz aus, keinen neuen Gesamtbetrag. Die ursprüngliche Rechnung wird nie umgeschrieben oder gelöscht.'
    ],
    example: 'Stühle wurden für 12.100 CZK inklusive MwSt. berechnet. Der Kunde schickt einen zurück, also stellt der Lieferant eine Gutschrift über −2.420 CZK inklusive MwSt. aus, die auf die ursprüngliche Rechnung verweist.',
    match: ['Gutschrift(?:en)?', 'Korrekturrechnung(?:en)?']
  },
  'reverse-charge': {
    term: 'Reverse Charge',
    aka: 'Umkehr der Steuerschuldnerschaft, přenesená daňová povinnost (CZ), prenesenie daňovej povinnosti (SK)',
    definition:
      'Reverse Charge ist ein Verfahren, bei dem nicht der Lieferant, sondern der Kunde die MwSt. abführt. Der Lieferant stellt ohne MwSt. in Rechnung, der Kunde berechnet und erklärt die Steuer und zieht sie in der Regel gleichzeitig wieder ab.',
    explanation: [
      'Im Inland gilt es nur für Leistungen, die das Gesetz aufzählt, etwa Bauleistungen oder Abfall, und nur zwischen MwSt.-Zahlern: § 92a bis 92i des tschechischen MwSt.-Gesetzes (Bauleistungen in § 92e), § 69 Abs. 12 des slowakischen. Dasselbe Prinzip gilt für Leistungen und Waren zwischen Unternehmen in verschiedenen EU-Ländern.',
      'Die Rechnung nennt die MwSt.-Nummer des Kunden und einen Hinweis, dass der Kunde die MwSt. abführt. Inländische Reverse-Charge-Leistungen gehören in die Kontrollmeldung.'
    ],
    example:
      'Eine Baufirma führt für einen anderen MwSt.-Zahler Bauarbeiten für 100.000 CZK aus. Sie stellt 100.000 CZK ohne MwSt. in Rechnung mit dem Hinweis „daň odvede zákazník“, und der Kunde schlägt 21 % MwSt. auf und erklärt sie.',
    match: ['Reverse[- ]Charge', 'Umkehr der Steuerschuldnerschaft']
  },
  'recapitulative-statement': {
    term: 'Zusammenfassende Meldung',
    aka: 'souhrnné hlášení (CZ), súhrnný výkaz (SK)',
    definition:
      'Die Zusammenfassende Meldung ist ein Bericht an das Finanzamt, der Lieferungen von Waren und Leistungen an Unternehmen in anderen EU-Ländern auflistet. Die Daten werden EU-weit über VIES abgeglichen.',
    explanation: [
      'Tschechien: § 102 des MwSt.-Gesetzes, elektronisch einzureichen innerhalb von 25 Tagen nach Ende des Monats der Lieferungen. Slowakei: § 80, einzureichen innerhalb von 25 Tagen nach Monatsende oder unter den Bedingungen des § 80 vierteljährlich.',
      'Sie nennt die MwSt.-Nummer jedes ausländischen Kunden, die Art der Leistung und den Gesamtwert für den Zeitraum. Ohne Lieferungen in andere EU-Länder wird keine eingereicht.'
    ],
    example: 'Eine Übersetzerin hat im März einer deutschen und einer österreichischen Firma Rechnungen gestellt. Bis zum 25. April reicht sie eine Zusammenfassende Meldung mit beiden MwSt.-Nummern und den Summen für März ein.',
    match: ['zusammenfassend(?:e|en|er) Meldung(?:en)?']
  },
  'vat-return': {
    term: 'MwSt.-Erklärung',
    aka: 'přiznání k DPH (CZ), daňové priznanie k DPH (SK)',
    definition:
      'Die MwSt.-Erklärung ist das Formular, in dem ein MwSt.-Zahler für jeden Besteuerungszeitraum die geschuldete MwSt. und die abziehbare Vorsteuer meldet und daraus die Zahllast oder den Überschuss ermittelt.',
    explanation: [
      'Tschechien: Wer sie einreicht, regelt § 101 des MwSt.-Gesetzes; die Erklärung wird bis zum 25. Tag nach Ende des Besteuerungszeitraums elektronisch eingereicht, und eine Frist, die auf ein Wochenende oder einen Feiertag fällt, verschiebt sich auf den nächsten Werktag. Slowakei: § 78, einzureichen innerhalb von 25 Tagen nach Ende des Zeitraums, die Steuer ist in derselben Frist zu zahlen.',
      'Zusammen mit der Erklärung reicht der Zahler die Kontrollmeldung und gegebenenfalls die Zusammenfassende Meldung ein.'
    ],
    example: 'Ein monatlicher Zahler reicht die Erklärung für September bis zum 25. Oktober ein. Geschuldete MwSt. von 42.000 CZK abzüglich Vorsteuer von 15.000 CZK ergibt eine Zahllast von 27.000 CZK.',
    match: ['MwSt\\.?-Erklärung(?:en)?', 'Mehrwertsteuererklärung(?:en)?']
  },
  'tax-period': {
    term: 'Besteuerungszeitraum (MwSt.)',
    definition:
      'Der Besteuerungszeitraum ist der Zeitabschnitt, den eine MwSt.-Erklärung abdeckt: ein Kalendermonat oder, unter gesetzlichen Bedingungen, ein Kalenderquartal.',
    explanation: [
      'Tschechien: Standard ist der Monat (§ 99 des MwSt.-Gesetzes); nach § 99a kann ein Zahler auf Quartale wechseln, unter anderem bei einem Umsatz von höchstens 15.000.000 CZK im Vorjahr, und muss das dem Finanzamt bis Ende Januar mitteilen. Juristische Personen reichen die Kontrollmeldung trotzdem monatlich ein.',
      'Slowakei: Den Besteuerungszeitraum regelt § 77 des MwSt.-Gesetzes. Standard ist der Monat, ein Zahler, der die Bedingungen erfüllt, kann Quartale wählen.'
    ],
    example: 'Ein vierteljährlicher Zahler reicht die Erklärung für Juli bis September bis zum 25. Oktober ein. Ein monatlicher Zahler reicht jeden Monat eine Erklärung ein.',
    match: ['Besteuerungszeitr(?:aum|aums|äume|äumen)']
  },
  oss: {
    term: 'OSS',
    aka: 'One-Stop-Shop',
    definition:
      'OSS ist ein Verfahren, mit dem ein Unternehmen die MwSt. auf Verkäufe von Waren und Leistungen an Verbraucher in anderen EU-Ländern in einer einzigen Erklärung im eigenen Land meldet, statt sich in jedem Land zu registrieren.',
    explanation: [
      'Fernverkäufe an Verbraucher in einem anderen EU-Land werden nach Überschreiten der EU-weiten Schwelle mit dem Satz des Landes des Kunden besteuert. Über OSS meldet und zahlt der Verkäufer diese MwSt. bei seinem heimischen Finanzamt: § 110a bis 110l des tschechischen, § 68 bis 68b des slowakischen MwSt.-Gesetzes.',
      'Die Teilnahme ist freiwillig und läuft elektronisch. Die OSS-Erklärung ist vierteljährlich und weist Umsatz und MwSt. für jedes Land getrennt aus.'
    ],
    example: 'Ein Onlineshop aus Brünn verkauft an Verbraucher in der Slowakei und in Polen. Oberhalb der Schwelle berechnet er slowakische und polnische MwSt. und meldet beide in einer vierteljährlichen OSS-Erklärung.',
    match: ['\\bOSS\\b', 'One[- ]Stop[- ]Shop']
  },
  'e-invoice': {
    term: 'Elektronische Rechnung',
    aka: 'E-Rechnung',
    definition:
      'Eine elektronische Rechnung wird elektronisch ausgestellt und zugestellt, als PDF oder als strukturierte Datei (ISDOC, Peppol UBL). Eine strukturierte Rechnung kann die Buchhaltungssoftware ohne Abtippen einlesen.',
    explanation: [
      'Beide MwSt.-Gesetze stellen die elektronische Rechnung der Papierrechnung gleich und erlauben sie heute mit Zustimmung des Kunden (§ 26 Abs. 3 des tschechischen, § 71 Abs. 1 des slowakischen Gesetzes). Echtheit der Herkunft, Unversehrtheit des Inhalts und Lesbarkeit müssen gewährleistet sein.',
      'In der Slowakei müssen inländische Rechnungen zwischen Unternehmen ab dem 1. Januar 2027 strukturierte E-Rechnungen sein, die über zertifizierte Zustelldienste zugestellt werden, in der Praxis über das Peppol-Netz. In Tschechien bleiben strukturierte Rechnungen freiwillig.'
    ],
    example: 'Ein Lieferant schickt per E-Mail eine PDF-Rechnung mit angehängter ISDOC-Datei. Die Buchhalterin des Kunden importiert die Datei, und die Daten füllen sich von selbst aus.',
    match: ['E-Rechnung(?:en)?', 'elektronisch(?:e|en|er) Rechnung(?:en)?']
  },
  peppol: {
    term: 'Peppol',
    definition:
      'Peppol ist ein internationales Netz und ein Satz von Standards für den Austausch von E-Rechnungen und anderen Geschäftsdokumenten zwischen Unternehmen und Behörden. Eine Rechnung reist als strukturierte Peppol-BIS-Datei (UBL) über zertifizierte Access Points.',
    explanation: [
      'Absender und Empfänger werden über ihren Access-Point-Anbieter angeschlossen und anhand einer Kennung gefunden, meist der MwSt.-Nummer oder der Firmen-ID. Peppol BIS Billing 3.0 beruht auf der europäischen Norm EN 16931.',
      'Slowakei: Ab dem 1. Januar 2027 laufen inländische B2B-Rechnungen über zertifizierte Zustelldienste, in der Praxis über das Peppol-Netz. Tschechien: Peppol ist freiwillig.'
    ],
    example: 'Eine tschechische Firma stellt einem belgischen Kunden eine Rechnung. Statt eines PDFs schickt sie die Rechnung über Peppol, und sie erscheint direkt im Buchhaltungssystem des Kunden.',
    match: ['\\bPeppol\\b']
  },
  'variable-symbol': {
    term: 'Variables Symbol',
    aka: 'variabilní symbol, VS',
    definition:
      'Das variable Symbol ist eine bis zu zehnstellige Zahl, die der Zahlende bei einer Überweisung angibt, damit der Empfänger weiß, wofür gezahlt wird. Auf einer Rechnung ist es meist die Rechnungsnummer.',
    explanation: [
      'Es ist eine Gepflogenheit des tschechischen und slowakischen Inlandszahlungsverkehrs; kein Steuergesetz schreibt es auf der Rechnung vor. Ohne es lassen sich eingehende Zahlungen nur schwer zuordnen.',
      'QR-Zahlungscodes enthalten das variable Symbol, sodass der Kunde es nicht abtippen muss. Bei SEPA-Zahlungen steht es im Verwendungszweck.'
    ],
    example: 'Die Rechnung 2026015 nennt das variable Symbol 2026015. Der Kunde gibt es bei der Zahlung an, und die Software des Lieferanten ordnet die Zahlung der Rechnung zu.',
    match: ['variabl(?:e|en|es|em) Symbols?']
  },
  'due-date': {
    term: 'Fälligkeitsdatum',
    aka: 'datum splatnosti (CZ), dátum splatnosti (SK)',
    definition:
      'Das Fälligkeitsdatum ist der Tag, bis zu dem der Kunde die Rechnung bezahlen muss. Danach ist er im Verzug, und der Lieferant kann Verzugszinsen verlangen.',
    explanation: [
      'Tschechien: Ist keine Frist vereinbart, kann der Gläubiger sofortige Zahlung verlangen, und der Schuldner muss ohne unnötigen Aufschub zahlen (§ 1958 Abs. 2 des Zivilgesetzbuchs). Zwischen Unternehmen gilt eine Frist von mehr als 60 Tagen nur, wenn sie ausdrücklich vereinbart und gegenüber dem Gläubiger nicht grob unfair ist (§ 1963).',
      'Slowakei: Zwischen Unternehmen darf eine vereinbarte Frist 60 Tage ab Erhalt der Rechnung oder ab der Leistung nicht überschreiten, je nachdem, was später eintritt (§ 340a des Handelsgesetzbuchs).',
      'Pünktlich gezahlt ist, wenn das Geld bis zum Fälligkeitsdatum auf dem Konto des Gläubigers gutgeschrieben ist, nicht wenn der Schuldner es absendet.'
    ],
    example: 'Eine am 1. Juni ausgestellte Rechnung mit 14 Tagen Zahlungsziel ist am 15. Juni fällig. Kommt das Geld am 18. Juni an, ist der Kunde drei Tage im Verzug.',
    match: ['Fälligkeitsdat(?:um|ums|en)']
  },
  'late-payment-interest': {
    term: 'Verzugszinsen',
    aka: 'úrok z prodlení (CZ), úrok z omeškania (SK)',
    definition:
      'Verzugszinsen zahlt ein Schuldner zusätzlich zur Rechnung für jeden Tag, den er im Rückstand ist. Haben die Parteien keinen Satz vereinbart, legt ihn eine Regierungsverordnung fest.',
    explanation: [
      'Der Anspruch beruht auf § 1970 des tschechischen Zivilgesetzbuchs und, bei Handelsgeschäften, auf § 369 des slowakischen Handelsgesetzbuchs.',
      'Der Gläubiger muss sie nicht geltend machen; will er es, nennt er den Betrag in einer Mahnung oder einer eigenen Rechnung. Prüfen Sie vor der Berechnung die aktuelle Verordnung.'
    ],
    example: 'Ein Kunde zahlt 20 Tage zu spät. Der Lieferant schickt eine Mahnung mit den Zinsen für diese 20 Tage auf den geschuldeten Betrag.',
    match: ['Verzugszins(?:en|es)?']
  },
  iban: {
    term: 'IBAN',
    aka: 'International Bank Account Number',
    definition:
      'Die IBAN ist das internationale Format einer Kontonummer und beginnt mit einem Ländercode und zwei Prüfziffern. Tschechische und slowakische IBANs haben 24 Zeichen: Ländercode, Prüfziffern, Bankleitzahl, Kontonummer-Präfix und Kontonummer.',
    explanation: [
      'Die IBAN wird für SEPA-Zahlungen in Euro, Zahlungen aus dem Ausland und QR-Zahlungen verwendet, in der Slowakei auch für jede Inlandszahlung. Die Prüfziffern fangen die meisten Tippfehler ab, bevor das Geld das Konto verlässt.',
      'Tschechische Rechnungen nennen meist sowohl die inländische Kontonummer als auch die IBAN, slowakische die IBAN.'
    ],
    example: 'Das tschechische Konto 19-2000145399/0800 hat die IBAN CZ65 0800 0000 1920 0014 5399. Die Leerzeichen dienen nur der Lesbarkeit.',
    match: ['\\bIBANs?\\b']
  },
  'qr-payment': {
    term: 'QR-Zahlung',
    aka: 'QR Platba (SPAYD), PAY by square',
    definition:
      'Eine QR-Zahlung ist ein QR-Code auf der Rechnung, der Kontonummer, Betrag, variables Symbol und weitere Zahlungsangaben enthält. Der Kunde scannt ihn in seiner Banking-App und muss nichts eintippen.',
    explanation: [
      'Tschechische Banken verwenden das Format QR Platba (SPAYD) der Tschechischen Bankenvereinigung, slowakische Banken das Format PAY by square.',
      'Der Code ist keine Pflichtangabe einer Rechnung, beschleunigt aber die Zahlung und verhindert Tippfehler bei Kontonummer und variablem Symbol.'
    ],
    example: 'Auf einer Rechnung über 8.470 CZK ist in der Ecke ein QR-Code. Der Kunde scannt ihn, die Bank füllt Konto, Betrag und variables Symbol aus, und er bestätigt nur noch.',
    match: ['QR-Zahlung(?:en)?', 'PAY by square', 'SPAYD']
  },
  vies: {
    term: 'VIES',
    aka: 'MwSt.-Informationsaustauschsystem (VAT Information Exchange System)',
    definition:
      'VIES ist das System der Europäischen Kommission, mit dem man prüft, ob ein Unternehmen in einem anderen EU-Land eine gültige MwSt.-Nummer für den innergemeinschaftlichen Handel hat. Über VIES tauschen die EU-Länder auch die Daten der Zusammenfassenden Meldungen aus.',
    explanation: [
      'Bevor Sie einem Unternehmen in einem anderen EU-Land im Reverse-Charge-Verfahren eine Rechnung stellen, prüfen Sie seine MwSt.-Nummer in VIES. Eine ungültige Nummer bedeutet, dass der Kunde nicht für die MwSt. registriert ist.',
      'Das gespeicherte, datierte Ergebnis ist ein guter Nachweis, dass der Lieferant in gutem Glauben gehandelt hat.'
    ],
    example: 'Eine Designerin stellt einer österreichischen Agentur eine Rechnung. VIES bestätigt deren MwSt.-Nummer ATU12345678 als gültig, also rechnet die Designerin ohne tschechische MwSt. ab.',
    match: ['\\bVIES\\b']
  },
  'exchange-rate': {
    term: 'Wechselkurs für die MwSt.',
    definition:
      'Bei einer Rechnung in Fremdwährung werden Bemessungsgrundlage und MwSt. zu dem Kurs umgerechnet, den das MwSt.-Gesetz vorgibt. Tschechische Zahler verwenden den Kurs der Tschechischen Nationalbank für den Tag, an dem die Steuerpflicht entsteht, slowakische Zahler den Kurs der EZB bzw. der Slowakischen Nationalbank vom Vortag.',
    explanation: [
      'Tschechien: § 4 Abs. 8 des MwSt.-Gesetzes; statt des ČNB-Kurses darf der zuletzt von der Europäischen Zentralbank veröffentlichte Kurs verwendet werden. Slowakei: § 26 Abs. 1, der Referenzkurs, der am Tag vor Entstehung der Steuerpflicht gilt.',
      'Die Rechnung darf auf Euro oder jede andere Währung lauten, die MwSt. muss aber auch in der Landeswährung angegeben werden.'
    ],
    example: 'Ein tschechischer Zahler stellt 1.000 € netto in Rechnung, Datum der steuerpflichtigen Leistung ist der 10. März, der ČNB-Kurs an diesem Tag 25,00 CZK/€. Die Bemessungsgrundlage beträgt 25.000 CZK, die MwSt. von 21 % 5.250 CZK.',
    match: ['Wechselkurs(?:e|es|en)?']
  },
  dic: {
    term: 'DIČ (Steuernummer)',
    aka: 'daňové identifikační číslo',
    definition:
      'Die DIČ ist die Steuer-Identifikationsnummer, die das Finanzamt vergibt. In Tschechien besteht sie aus CZ und 8 bis 10 Ziffern und dient als MwSt.-Nummer; in der Slowakei hat sie 10 Ziffern, und die MwSt.-Nummer ist eine eigene IČ DPH.',
    explanation: [
      'Eine DIČ zu haben, macht ein Unternehmen noch nicht zum MwSt.-Zahler: Auch wer nur für die Einkommensteuer registriert ist, hat eine.',
      'Ein tschechischer MwSt.-Zahler gibt auf Steuerbelegen seine eigene DIČ an und bei Leistungen an einen anderen Zahler auch die des Kunden. Ein slowakischer Zahler gibt die IČ DPH an. Die Gültigkeit für den EU-Handel wird in VIES geprüft.'
    ],
    example: 'Eine tschechische Firma mit der IČO 12345678 hat die DIČ CZ12345678. Ein slowakischer Einzelunternehmer mit der DIČ 1023456789 erhält bei der MwSt.-Registrierung die IČ DPH SK1023456789.',
    match: ['\\bDIČ\\b']
  },
  ico: {
    term: 'IČO (Identifikationsnummer)',
    aka: 'identifikační číslo osoby (CZ), identifikačné číslo organizácie (SK)',
    definition:
      'Die IČO ist die achtstellige Identifikationsnummer eines Unternehmens oder einer anderen Organisation in den tschechischen und slowakischen staatlichen Registern. Sie steht auf Rechnungen und allen Geschäftsdokumenten.',
    explanation: [
      'Sie wird bei der Gründung der Gesellschaft oder bei Aufnahme der Geschäftstätigkeit vergeben und ändert sich nie. Nachschlagen lässt sie sich im tschechischen Register ARES oder im slowakischen Register der juristischen Personen.',
      'Die IČO dient der Identifikation; sie ist keine Steuernummer. Für Steuern gelten die DIČ und in der Slowakei die IČ DPH.'
    ],
    example: 'Gibt man in einer Rechnungssoftware die IČO des Kunden ein, werden Name und Adresse aus dem Register ausgefüllt.',
    match: ['\\bIČO\\b']
  },
  'flat-rate-expenses': {
    term: 'Ausgabenpauschale',
    aka: 'výdajový paušál (CZ), paušálne výdavky (SK)',
    definition:
      'Mit der Ausgabenpauschale zieht ein Selbstständiger statt der tatsächlichen Kosten einen festen Prozentsatz seiner Einnahmen ab. In der Slowakei sind es 60 % der Einnahmen, höchstens 20.000 € im Jahr; in Tschechien hängt der Prozentsatz von der Art der Tätigkeit ab.',
    explanation: [
      'Tschechien: § 7 Abs. 7 des Einkommensteuergesetzes legt die Prozentsätze und die Obergrenze fest. Slowakei: § 6 Abs. 10 des Einkommensteuergesetzes.',
      'Sie erspart die Aufzeichnung der Ausgaben, kann aber bei einem Unternehmen mit hohen Kosten schlechter ausfallen als die tatsächlichen Kosten.'
    ],
    example: 'Ein slowakischer Entwickler mit 30.000 € Einnahmen setzt 60 % an, also 18.000 €. Bei 40.000 € Einnahmen wären es 24.000 €, deshalb setzt er nur die Obergrenze von 20.000 € an.',
    match: ['Ausgabenpauschal(?:e|en)', 'pauschal(?:e|en) Ausgaben']
  },

  // Czech terms.
  'taxable-supply-date': {
    term: 'DUZP (Datum der steuerpflichtigen Leistung)',
    aka: 'datum uskutečnění zdanitelného plnění',
    definition:
      'Das DUZP ist der Tag, an dem ein tschechischer MwSt.-Zahler die Ware geliefert oder die Leistung erbracht hat, oder an dem er die Zahlung erhalten hat, falls diese früher kam. An diesem Tag entsteht die Pflicht, die MwSt. zu erklären, und er entscheidet, in welchen Besteuerungszeitraum die Leistung gehört.',
    explanation: [
      'Die Pflicht, die MwSt. am Tag der Leistung oder einer früheren Zahlung zu erklären, regelt § 20a des tschechischen MwSt.-Gesetzes. § 21 bestimmt, wann eine Leistung ausgeführt ist: bei Waren meist mit der Übergabe, bei Dienstleistungen am Tag ihrer Erbringung oder der Ausstellung des Steuerbelegs, je nachdem, was früher ist.',
      'Der Steuerbeleg muss innerhalb von 15 Tagen nach dem Tag ausgestellt werden, an dem die Pflicht entstanden ist (§ 28 Abs. 8). Das DUZP steht darauf und muss nicht mit dem Ausstellungsdatum übereinstimmen.'
    ],
    example: 'Ein Installateur beendet die Arbeit am 28. März und stellt die Rechnung am 2. April aus. Das DUZP ist der 28. März, also gehört die MwSt. in die Erklärung für März.',
    match: ['\\bDUZP\\b', 'Datum der steuerpflichtigen Leistung', 'Datum der steuerbaren Leistung']
  },
  'tax-document': {
    term: 'Steuerbeleg (daňový doklad)',
    definition:
      'Ein Steuerbeleg ist das Dokument, das ein tschechischer MwSt.-Zahler über eine steuerpflichtige Leistung ausstellt; der Kunde braucht ihn für den Vorsteuerabzug. Seine Angaben regelt § 29 des tschechischen MwSt.-Gesetzes.',
    explanation: [
      'Arten und Ausstellung regeln § 26 und § 28, den Inhalt § 29. Dazu gehören der normale, der vereinfachte und der korrigierende Steuerbeleg.',
      'Pflichtangaben sind unter anderem die Evidenznummer, die DIČ beider Parteien, die Beschreibung, das Ausstellungsdatum, das DUZP, die Bemessungsgrundlage, der Satz und die MwSt. Eine Rechnung mit diesen Angaben ist ein Steuerbeleg.'
    ],
    example: 'Die Rechnung eines Zahlers mit dem Titel „Faktura – daňový doklad“, mit Nummer, DUZP, beiden DIČ und einer MwSt.-Übersicht nach Sätzen ist ein Steuerbeleg.',
    match: ['Steuerbeleg(?:e|es|en|s)?']
  },
  'simplified-tax-document': {
    term: 'Vereinfachter Steuerbeleg',
    aka: 'zjednodušený daňový doklad',
    definition:
      'Ein vereinfachter Steuerbeleg ist ein tschechischer Steuerbeleg mit weniger Angaben, zulässig, wenn der Gesamtbetrag 10.000 CZK nicht übersteigt. Der typische Fall ist der Kassenbon im Laden.',
    explanation: [
      'Er ist in § 30 des tschechischen MwSt.-Gesetzes geregelt. Der Kunde muss nicht genannt werden, und statt Bemessungsgrundlage und MwSt.-Betrag genügt der Preis inklusive MwSt. mit dem Satz.',
      'Nicht verwendet werden darf er zum Beispiel bei Reverse Charge oder bei einer Warenlieferung in ein anderes EU-Land.'
    ],
    example: 'Ein Café, das MwSt.-Zahler ist, gibt für Kaffee und Kuchen über 180 CZK einen Bon mit seiner DIČ, dem Datum, dem Preis inklusive MwSt. und dem Satz aus.',
    match: ['vereinfacht(?:e|er|en|em) Steuerbeleg(?:e|es|en|s)?']
  },
  'control-statement': {
    term: 'Kontrollmeldung (kontrolní hlášení)',
    aka: 'KH',
    definition:
      'Die Kontrollmeldung ist ein tschechischer MwSt.-Bericht, der ausgestellte und erhaltene Steuerbelege auflistet; die Finanzverwaltung gleicht damit Leistungen zwischen Lieferanten und Kunden ab. Sie wird elektronisch zusammen mit der Erklärung oder monatlich eingereicht.',
    explanation: [
      'Vorgeschrieben ist sie in § 101c des tschechischen MwSt.-Gesetzes, die Fristen stehen in § 101e: Natürliche Personen reichen sie für denselben Zeitraum wie die Erklärung ein, juristische Personen immer monatlich, jeweils bis zum 25. Tag nach Ende des Zeitraums.',
      'Belege über 10.000 CZK inklusive MwSt. werden einzeln mit der DIČ der Gegenpartei aufgeführt, kleinere als Summe. Verspätete oder fehlende Einreichung wird sanktioniert.'
    ],
    example: 'Im Oktober hat ein Zahler einem anderen Zahler eine Rechnung über 60.000 CZK gestellt und eine Mietrechnung über 24.200 CZK erhalten. Beide kommen einzeln in die Kontrollmeldung für Oktober, die bis zum 25. November eingereicht wird.',
    match: ['Kontrollmeldung(?:en)?', 'kontrolní hlášení']
  },
  'identified-person': {
    term: 'Identifizierte Person',
    aka: 'identifikovaná osoba',
    definition:
      'Eine identifizierte Person ist ein tschechisches Unternehmen, das kein MwSt.-Zahler ist, aber wegen Leistungen oder Waren aus anderen EU-Ländern für die MwSt. registriert ist. Es muss auf diese Einkäufe MwSt. erklären und zahlen, kann sie aber nicht abziehen.',
    explanation: [
      'Wann ein Unternehmen dazu wird, regeln § 6g bis 6l des tschechischen MwSt.-Gesetzes. Typisch ist, dass ein Nichtzahler eine Dienstleistung von einem Unternehmen in einem anderen EU-Land kauft (Werbung, Software, Plattformdienste) oder einem solchen eine Dienstleistung erbringt.',
      'Eine MwSt.-Erklärung reicht sie nur für Monate mit einer solchen Leistung ein, und eine Zusammenfassende Meldung, wenn sie die Dienstleistung erbracht hat. Ihre inländischen Rechnungen bleiben ohne MwSt.'
    ],
    example: 'Ein Nichtzahler kauft bei einer irischen Firma Werbung für 2.000 CZK. Er wird zur identifizierten Person und erklärt und zahlt 21 % MwSt., also 420 CZK.',
    match: ['identifiziert(?:e|en) Person(?:en)?']
  },
  'flat-tax': {
    term: 'Pauschalsteuer (paušální daň)',
    aka: 'paušální režim',
    definition:
      'Die tschechische Pauschalsteuer ist eine einzige monatliche Zahlung, die Einkommensteuer, Sozialversicherung und Krankenversicherung eines Selbstständigen abdeckt. Wer im Pauschalregime ist, reicht weder Steuererklärung noch Versicherungsübersichten ein.',
    explanation: [
      'Sie ist in § 2a und § 7a des tschechischen Einkommensteuergesetzes geregelt. Offen steht sie Selbstständigen, die keine MwSt.-Zahler sind und deren Einnahmen innerhalb der gesetzlichen Grenze bleiben; die Zahlung hängt von der Einnahmenstufe und der Art der Tätigkeit ab.',
      'Der Einstieg erfolgt per Mitteilung an das Finanzamt. Die Beträge der Stufen ändern sich jedes Jahr; der Pauschalsteuer-Rechner zeigt die aktuellen.'
    ],
    example: 'Eine Designerin, die keine MwSt.-Zahlerin ist und deren Einnahmen in der ersten Stufe liegen, zahlt jeden Monat einen festen Betrag ans Finanzamt und reicht nach Jahresende keine Erklärung ein.',
    match: ['Pauschalsteuer', 'Pauschalregime(?:s)?']
  },
  isdoc: {
    term: 'ISDOC',
    definition:
      'ISDOC ist das tschechische XML-Format für elektronische Rechnungen, das die meisten tschechischen Buchhaltungsprogramme lesen. Es wird zwischen Unternehmen und in der öffentlichen Verwaltung verwendet.',
    explanation: [
      'Entwickelt hat es ein Verband von Herstellern von Buchhaltungssoftware. Die Datei wird allein verschickt oder zusammen mit dem PDF eingebettet (ISDOCX), sodass Menschen und Software die Rechnung gleichermaßen lesen können.',
      'Anders als Peppol ist ISDOC ein Datenformat, kein Netz. Das Gesetz schreibt es nicht vor.'
    ],
    example: 'Ein Kunde möchte Rechnungen im ISDOC-Format. Der Lieferant hängt die Datei mit dem PDF an die E-Mail, und die Buchhalterin importiert sie mit einem Klick.',
    match: ['\\bISDOC\\b']
  },
  'unreliable-payer': {
    term: 'Unzuverlässiger Zahler',
    aka: 'nespolehlivý plátce',
    definition:
      'Ein unzuverlässiger Zahler ist ein tschechischer MwSt.-Zahler, den das Finanzamt wegen schwerer Verstöße gegen seine MwSt.-Pflichten gekennzeichnet hat. Wer an ihn zahlt, kann für seine unbezahlte MwSt. haften.',
    explanation: [
      'Die Kennzeichnung regelt § 106a des tschechischen MwSt.-Gesetzes, die Haftung des Kunden § 109. Die Liste der unzuverlässigen Zahler und der veröffentlichten Bankkonten ist im MwSt.-Register öffentlich.',
      'Haften kann man auch, wenn man oberhalb der gesetzlichen Grenze auf ein Konto zahlt, das der Zahler nicht veröffentlicht hat. Prüfen Sie den Lieferanten vor einer größeren Zahlung im Register.'
    ],
    example: 'Vor der Zahlung einer Rechnung über 150.000 CZK prüft eine Firma den Lieferanten im Register, stellt fest, dass er unzuverlässig ist, und zahlt die MwSt. direkt an das Finanzamt des Lieferanten.',
    match: ['unzuverlässig(?:e|er|en|em) (?:MwSt\\.?-)?Zahler(?:n|s)?']
  },
  'self-employed': {
    term: 'OSVČ (Selbstständiger)',
    aka: 'osoba samostatně výdělečně činná',
    definition:
      'OSVČ ist die tschechische Bezeichnung für eine selbstständig tätige natürliche Person, typischerweise mit Gewerbeschein. Sie zahlt ihre Einkommensteuer und Vorauszahlungen auf Sozial- und Krankenversicherung selbst.',
    explanation: [
      'Einkünfte aus der Geschäftstätigkeit werden nach § 7 des tschechischen Einkommensteuergesetzes besteuert. Ausgaben können tatsächlich oder pauschal angesetzt werden, oder die Person wählt die Pauschalsteuer.',
      'Die Mindestvorauszahlungen für die Versicherungen legt das Gesetz jedes Jahr fest, und nach Jahresende reicht die OSVČ Übersichten bei der Sozialversicherung und der Krankenkasse ein.'
    ],
    example: 'Eine Buchhalterin mit Gewerbeschein ist eine OSVČ. Sie zahlt jeden Monat Versicherungsvorauszahlungen und reicht nach Jahresende eine Steuererklärung und die Übersichten ein.',
    match: ['\\bOSVČ\\b']
  },
  'data-box': {
    term: 'Datenbox (datová schránka)',
    aka: 'ISDS',
    definition:
      'Die Datenbox ist das tschechische elektronische Postfach für amtliche Dokumente zwischen Staat, Unternehmen und Bürgern. Eine dort zugestellte Nachricht hat dieselbe Wirkung wie ein Einschreiben.',
    explanation: [
      'Gesellschaften im Handelsregister und Selbstständige bekommen eine von Gesetzes wegen eingerichtet. Wer eine hat, reicht Steuererklärungen und Meldungen elektronisch ein.',
      'Eine MwSt.-Erklärung oder Kontrollmeldung lässt sich als XML-Datei über die Datenbox oder über das Steuerportal MOJE daně verschicken.'
    ],
    example: 'Ein Zahler exportiert die MwSt.-Erklärung als XML aus der Rechnungssoftware und schickt sie über seine Datenbox an das Finanzamt.',
    match: ['Datenbox(?:en)?', 'datov(?:á|é|ou) schránk(?:a|y|u|ou)']
  },

  // Slovak terms.
  'delivery-date': {
    term: 'Lieferdatum (dátum dodania)',
    definition:
      'Das Lieferdatum ist der Tag, an dem ein slowakischer MwSt.-Zahler Waren geliefert oder eine Dienstleistung erbracht hat. An diesem Tag entsteht die Steuerpflicht, und er entscheidet, in welchen Besteuerungszeitraum die Leistung gehört.',
    explanation: [
      'Wann die Steuerpflicht entsteht, regelt § 19 des slowakischen MwSt.-Gesetzes. Erhält der Zahler die Zahlung vor der Leistung, entsteht die Pflicht am Tag der Zahlung.',
      'Die Rechnung muss innerhalb von 15 Tagen nach der Leistung oder Zahlung ausgestellt werden (§ 73). Das Lieferdatum steht darauf, wenn es vom Ausstellungsdatum abweicht.'
    ],
    example: 'Ein Installateur beendet die Arbeit am 28. März und stellt die Rechnung am 2. April aus. Das Lieferdatum ist der 28. März, also gehört die MwSt. in die Erklärung für März.'
  },
  'ic-dph': {
    term: 'IČ DPH (slowakische MwSt.-Nummer)',
    aka: 'identifikačné číslo pre daň z pridanej hodnoty',
    definition:
      'Die IČ DPH ist die slowakische Umsatzsteuer-Identifikationsnummer, die MwSt.-Zahler und nach § 7a registrierte Personen erhalten. Sie besteht aus SK und den zehn Ziffern der DIČ.',
    explanation: [
      'Das Finanzamt vergibt sie bei der MwSt.-Registrierung (§ 4 und § 7a des slowakischen MwSt.-Gesetzes). Sie steht auf Rechnungen und wird im innergemeinschaftlichen Handel verwendet, wo der Kunde sie in VIES prüft.',
      'DIČ und IČ DPH sind nicht dasselbe: Jeder Steuerpflichtige hat eine DIČ, eine IČ DPH nur, wer für die MwSt. registriert ist.'
    ],
    example: 'Eine Firma mit der DIČ 2020123456 registriert sich für die MwSt. und erhält die IČ DPH SK2020123456, die sie ab sofort auf ihren Rechnungen angibt.',
    match: ['IČ DPH']
  },
  'sk-control-statement': {
    term: 'Kontrollmeldung (kontrolný výkaz)',
    aka: 'KV DPH',
    definition:
      'Der kontrolný výkaz ist der slowakische MwSt.-Bericht, der ausgestellte und erhaltene Rechnungen auflistet; die Finanzverwaltung gleicht damit Leistungen zwischen Lieferanten und Kunden ab. Er wird für jeden Besteuerungszeitraum elektronisch eingereicht.',
    explanation: [
      'Vorgeschrieben ist er in § 78a des slowakischen MwSt.-Gesetzes; er wird für denselben Zeitraum wie die MwSt.-Erklärung innerhalb von 25 Tagen nach dessen Ende eingereicht.',
      'Rechnungen werden mit der IČ DPH der Gegenpartei aufgeführt, kleine Kassenbelege als Summe. Verspätete oder fehlende Einreichung wird sanktioniert.'
    ],
    example: 'Im Oktober hat ein Zahler einem anderen Zahler eine Rechnung gestellt und eine Mietrechnung erhalten. Beide kommen in den kontrolný výkaz für Oktober, der bis zum 25. November eingereicht wird.',
    match: ['kontrolný výkaz']
  },
  'section-7a-registration': {
    term: 'Registrierung nach § 7a',
    aka: 'osoba registrovaná pre DPH podľa § 7a',
    definition:
      'Die Registrierung nach § 7a des slowakischen MwSt.-Gesetzes gilt für ein Unternehmen, das kein MwSt.-Zahler ist, aber Dienstleistungen von Unternehmen in anderen EU-Ländern bezieht oder für sie erbringt. Es erhält eine IČ DPH, erklärt und zahlt MwSt. auf bezogene Dienstleistungen, kann sie aber nicht abziehen.',
    explanation: [
      'Die Registrierung erfolgt vor dem ersten solchen Geschäft. Typisch ist, dass ein Nichtzahler Werbung, Software oder Plattformdienste aus dem Ausland kauft oder einem Unternehmen in einem anderen EU-Land eine Dienstleistung erbringt.',
      'Eine MwSt.-Erklärung reicht es nur für Zeiträume mit einer solchen Dienstleistung ein, und eine Zusammenfassende Meldung, wenn es eine erbracht hat. Seine inländischen Rechnungen bleiben ohne MwSt.'
    ],
    example: 'Ein Nichtzahler kauft bei einer irischen Firma Werbung für 100 €. Als nach § 7a registrierte Person erklärt und zahlt er 23 % MwSt., also 23 €.',
    match: ['§\\s?7a']
  },
  'sk-e-invoicing-2027': {
    term: 'Slowakische E-Rechnungspflicht ab 2027',
    aka: 'povinná elektronická fakturácia',
    definition:
      'Ab dem 1. Januar 2027 müssen inländische Rechnungen zwischen Unternehmen in der Slowakei strukturierte elektronische Rechnungen sein, die über zertifizierte Zustelldienste zugestellt werden, in der Praxis über das Peppol-Netz. Ein per E-Mail verschicktes PDF reicht dann nicht mehr.',
    explanation: [
      'Die Pflicht wurde mit dem Gesetz Nr. 385/2025 in § 85o des slowakischen MwSt.-Gesetzes aufgenommen. Die Rechnung muss der europäischen Norm EN 16931 entsprechen, in der Praxis Peppol BIS Billing 3.0 (UBL 2.1), innerhalb von 15 Tagen ausgestellt und über einen zertifizierten Zustelldienst nach § 76a zugestellt werden. Lieferant und Kunde melden die Rechnungsdaten jeweils innerhalb von 5 Tagen an die Finanzdirektion.',
      'Die Zustimmung des Kunden zur elektronischen Rechnung ist nicht mehr nötig. Die Pflicht betrifft inländische Rechnungen zwischen Unternehmen; Rechnungen an Verbraucher ändern sich nicht.'
    ],
    example: 'Eine Buchhalterin stellt einer slowakischen Firma ihr monatliches Honorar in Rechnung. Ab Januar 2027 schickt sie die Rechnung nicht als PDF, sondern über einen Zustelldienst, und sie erscheint direkt in der Buchhaltungssoftware des Kunden.'
  },
  szco: {
    term: 'SZČO (slowakischer Selbstständiger)',
    aka: 'samostatne zárobkovo činná osoba',
    definition:
      'SZČO ist die slowakische Bezeichnung für eine selbstständig tätige natürliche Person, typischerweise mit Gewerbeschein. Sie zahlt ihre Einkommensteuer sowie Sozial- und Krankenversicherungsbeiträge selbst.',
    explanation: [
      'Einkünfte aus der Geschäftstätigkeit werden nach § 6 des slowakischen Einkommensteuergesetzes besteuert. Ausgaben können tatsächlich oder pauschal angesetzt werden.',
      'Sozialversicherungspflicht besteht, sobald die Einkünfte des Vorjahres die gesetzliche Schwelle übersteigen; Krankenversicherungspflicht von Anfang an. Der Rechner zeigt die Beiträge.'
    ],
    example: 'Ein Designer mit Gewerbeschein ist eine SZČO. Nach Jahresende reicht er eine Steuererklärung ein, setzt die Ausgabenpauschale an und zahlt Beiträge auf Grundlage des Ergebnisses.',
    match: ['\\bSZČO\\b']
  }
};
