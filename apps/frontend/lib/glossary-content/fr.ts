import type { GlossaryTexts } from './types';

/**
 * French texts for every term. Shared terms explain both countries; the
 * Czech-only and Slovak-only terms explain their own country.
 */
export const FR: GlossaryTexts = {
  'vat-payer': {
    term: 'Assujetti et non-assujetti à la TVA',
    aka: 'plátce DPH (CZ), platiteľ DPH (SK)',
    definition:
      'Un assujetti à la TVA est une entreprise immatriculée à la TVA : il ajoute la TVA à ses prix, la reverse à l’État et peut déduire la TVA payée sur ses achats. Un non-assujetti n’ajoute pas de TVA à ses prix et ne peut rien déduire.',
    explanation: [
      'République tchèque : l’immatriculation devient obligatoire lorsque le chiffre d’affaires d’une année civile dépasse 2 000 000 CZK, à partir du 1er janvier de l’année suivante ; s’il dépasse 2 536 500 CZK en cours d’année, dès le lendemain (§ 6 de la loi sur la TVA). L’immatriculation volontaire est aussi possible.',
      'Slovaquie : l’immatriculation devient obligatoire lorsque le chiffre d’affaires d’une année civile dépasse 50 000 €, à partir du 1er janvier de l’année suivante ; s’il dépasse 62 500 € en cours d’année, dès la livraison qui a fait franchir le seuil (§ 4 de la loi sur la TVA).',
      'Entre les deux se trouve la personne identifiée (CZ) ou la personne immatriculée au titre du § 7a (SK) : elle n’est pas assujettie à la TVA, mais doit déclarer et payer la TVA sur certains services venant d’autres pays de l’UE.'
    ],
    example:
      'Une graphiste tchèque assujettie à la TVA facture un logo 10 000 CZK, ajoute 21 % de TVA, soit 2 100 CZK, et facture 12 100 CZK. Non assujettie, elle facturerait 10 000 CZK.',
    match: ['assujetti(?:e|s|es)? à la TVA', 'non[- ]assujetti(?:e|s|es)?']
  },
  'vat-rate': {
    term: 'Taux de TVA',
    definition:
      'Le taux de TVA est le pourcentage appliqué à la base d’imposition pour obtenir la TVA. Les taux tchèques depuis le 1er janvier 2024 sont de 21 % et 12 % ; les taux slovaques depuis le 1er janvier 2025 sont de 23 %, 19 % et 5 %. Certaines livraisons sont exonérées.',
    explanation: [
      'Le taux applicable est fixé par le § 47 de la loi tchèque sur la TVA et le § 27 de la loi slovaque, avec leurs annexes. Le taux normal s’applique chaque fois que la loi ne prévoit ni taux réduit ni exonération.',
      'La facture d’un assujetti indique le taux de chaque ligne et un récapitulatif de la TVA par taux. En autoliquidation, le fournisseur n’indique pas de TVA ; c’est le client qui la calcule.'
    ],
    example: 'Sur 500 CZK HT, la TVA tchèque est de 105 CZK à 21 % ou de 60 CZK à 12 %. Sur 100 € HT, la TVA slovaque est de 23 € à 23 % ou de 5 € à 5 %.',
    match: ['taux de TVA']
  },
  'tax-base': {
    term: 'Base d’imposition (TVA)',
    definition:
      'La base d’imposition est le montant sur lequel on calcule la TVA : tout ce que le fournisseur a reçu ou doit recevoir pour la livraison, hors TVA.',
    explanation: [
      'Son contenu est fixé par le § 36 de la loi tchèque sur la TVA et le § 22 de la loi slovaque. Les frais accessoires refacturés au client, comme le transport ou l’emballage, en font partie.',
      'Pour une livraison en devise étrangère, la base d’imposition est convertie au taux que fixe la loi sur la TVA. On la corrige par un avoir, jamais en réécrivant la facture d’origine.'
    ],
    example: 'Un menuisier facture une table 20 000 CZK et la livraison 1 000 CZK, les deux HT. La base d’imposition est de 21 000 CZK et la TVA à 21 % s’élève à 4 410 CZK.',
    match: ['bases? d[’\']imposition', 'bases? imposables?']
  },
  invoice: {
    term: 'Facture',
    aka: 'faktura (CZ), faktúra (SK)',
    definition:
      'Une facture est le document par lequel un fournisseur facture des biens ou des services à son client et lui demande le paiement. La facture d’un assujetti à la TVA doit en plus respecter les exigences de la loi sur la TVA.',
    explanation: [
      'Toute entreprise doit indiquer sur ses factures sa dénomination, son siège et son numéro d’identification (IČO), comme sur tous ses documents commerciaux (§ 435 du Code civil tchèque, § 3a du Code de commerce slovaque).',
      'En République tchèque, l’assujetti émet un document fiscal selon les § 28 et § 29 de la loi sur la TVA. En Slovaquie, la facture elle-même est le document de TVA, émise selon le § 71 avec les mentions du § 74.',
      'Un non-assujetti émet une facture sans TVA. La loi sur la TVA ne s’applique pas à elle, mais les mentions du droit commercial restent obligatoires.'
    ],
    example:
      'Un développeur freelance non assujetti à la TVA facture un site web 30 000 CZK. La facture indique son nom, son adresse et son IČO, les coordonnées du client, la prestation, le montant, l’échéance et le compte bancaire.',
    match: ['factures?']
  },
  'invoice-number': {
    term: 'Numéro de facture',
    definition:
      'Le numéro de facture identifie le document de façon unique dans la série de l’émetteur. Pour un assujetti à la TVA, c’est une mention obligatoire qui ne peut pas se répéter dans une même série.',
    explanation: [
      'La loi tchèque sur la TVA (§ 29, al. 1) exige un numéro d’enregistrement attribué dans une ou plusieurs séries ; la loi slovaque (§ 74, al. 1) un numéro d’ordre qui identifie la facture de façon unique. Le format est libre.',
      'Le numéro de facture sert souvent de symbole variable du paiement, ce qui permet de rapprocher les encaissements des factures.'
    ],
    example: 'La série 2026001, 2026002, 2026003 … est valable. Deux factures différentes portant le numéro 2026002 dans la même série ne le sont pas.',
    match: ['numéros? de factures?']
  },
  'advance-invoice': {
    term: 'Facture d’acompte',
    aka: 'facture pro forma, zálohová faktura',
    definition:
      'Une facture d’acompte est une demande de paiement d’un acompte avant la livraison des biens ou des services. Ce n’est pas un document de TVA ; l’assujetti n’en émet un qu’une fois le paiement reçu.',
    explanation: [
      'Un paiement reçu avant la livraison rend la TVA exigible le jour de son encaissement : § 20a, al. 2 de la loi tchèque sur la TVA, § 19, al. 4 de la loi slovaque. L’assujetti émet alors un document de TVA pour le paiement reçu.',
      'Après la livraison, on émet la facture finale, dont on déduit l’acompte. Un non-assujetti ne gère que le paiement : d’abord la facture d’acompte, puis le solde.'
    ],
    example:
      'Une photographe demande un acompte de 5 000 CZK avant un mariage et envoie une facture d’acompte. Quand l’argent arrive, elle émet un document fiscal pour ce paiement. Après le mariage, elle facture la totalité des 15 000 CZK moins les 5 000 CZK déjà payés.',
    match: ['factures? d[’\']acompte', 'factures? pro ?forma']
  },
  'credit-note': {
    term: 'Avoir',
    aka: 'facture d’avoir, dobropis, opravný daňový doklad (CZ), opravná faktúra (SK)',
    definition:
      'Un avoir est le document par lequel un fournisseur réduit un montant facturé auparavant, par exemple après un retour, une remise ou une erreur. Pour un assujetti à la TVA, il corrige aussi la base d’imposition et la TVA.',
    explanation: [
      'République tchèque : la correction relève du § 42 de la loi sur la TVA et le document fiscal rectificatif du § 45. Slovaquie : la modification de la base d’imposition relève du § 25 et, selon le § 71, al. 2, le document rectificatif est lui-même une facture.',
      'L’avoir fait référence à la facture d’origine et indique la différence, pas un nouveau total. La facture d’origine n’est jamais réécrite ni supprimée.'
    ],
    example: 'Des chaises ont été facturées 12 100 CZK TTC. Le client en rend une, le fournisseur émet donc un avoir de −2 420 CZK TTC qui fait référence à la facture d’origine.',
    match: ['factures? d[’\']avoir', 'notes? de crédit']
  },
  'reverse-charge': {
    term: 'Autoliquidation',
    aka: 'přenesená daňová povinnost (CZ), prenesenie daňovej povinnosti (SK), reverse charge',
    definition:
      'L’autoliquidation est un régime dans lequel c’est le client, et non le fournisseur, qui déclare la TVA. Le fournisseur facture sans TVA, et le client calcule et déclare la taxe, en la déduisant en général au même moment.',
    explanation: [
      'À l’intérieur d’un pays, elle ne s’applique qu’aux livraisons énumérées par la loi, comme les travaux de construction ou les déchets, et seulement entre assujettis : § 92a à 92i de la loi tchèque sur la TVA (construction au § 92e), § 69, al. 12 de la loi slovaque. Le même principe s’applique aux services et aux biens entre entreprises de pays différents de l’UE.',
      'La facture indique le numéro de TVA du client et une mention précisant que la TVA est due par le client. Les livraisons nationales en autoliquidation figurent dans la déclaration de contrôle.'
    ],
    example:
      'Une entreprise du bâtiment réalise des travaux pour un autre assujetti pour 100 000 CZK. Elle facture 100 000 CZK sans TVA avec la mention « daň odvede zákazník », et le client ajoute 21 % de TVA et la déclare.',
    match: ['autoliquidations?', 'reverse[- ]charge']
  },
  'recapitulative-statement': {
    term: 'État récapitulatif',
    aka: 'souhrnné hlášení (CZ), súhrnný výkaz (SK), EC Sales List',
    definition:
      'L’état récapitulatif est une déclaration à l’administration fiscale qui liste les livraisons de biens et les prestations de services fournies à des entreprises d’autres pays de l’UE. Les données sont recoupées dans toute l’UE via VIES.',
    explanation: [
      'République tchèque : § 102 de la loi sur la TVA, déposé par voie électronique dans les 25 jours suivant le mois des livraisons. Slovaquie : § 80, déposé dans les 25 jours suivant le mois ou chaque trimestre, aux conditions du § 80.',
      'Il indique le numéro de TVA de chaque client étranger, le type d’opération et la valeur totale de la période. Sans opérations vers d’autres pays de l’UE, on n’en dépose pas.'
    ],
    example: 'Une traductrice a facturé une entreprise allemande et une entreprise autrichienne en mars. Avant le 25 avril, elle dépose un état récapitulatif avec les deux numéros de TVA et les totaux de mars.',
    match: ['états? récapitulatifs?']
  },
  'vat-return': {
    term: 'Déclaration de TVA',
    aka: 'přiznání k DPH (CZ), daňové priznanie k DPH (SK)',
    definition:
      'La déclaration de TVA est le formulaire dans lequel l’assujetti indique, pour chaque période d’imposition, la TVA collectée et la TVA déductible, et calcule la taxe à payer ou le crédit de TVA.',
    explanation: [
      'République tchèque : le § 101 de la loi sur la TVA fixe qui doit déclarer ; la déclaration est déposée par voie électronique au plus tard le 25e jour suivant la période, et une échéance qui tombe un week-end ou un jour férié est reportée au jour ouvré suivant. Slovaquie : § 78, déposée dans les 25 jours suivant la période, la taxe étant payée dans le même délai.',
      'Avec la déclaration, l’assujetti dépose la déclaration de contrôle et, le cas échéant, l’état récapitulatif.'
    ],
    example: 'Un assujetti mensuel dépose la déclaration de septembre avant le 25 octobre. Une TVA collectée de 42 000 CZK moins 15 000 CZK de déductions donne 27 000 CZK à payer.',
    match: ['déclarations? de TVA']
  },
  'tax-period': {
    term: 'Période d’imposition (TVA)',
    definition:
      'La période d’imposition est l’intervalle couvert par une déclaration de TVA : un mois civil ou, aux conditions fixées par la loi, un trimestre civil.',
    explanation: [
      'République tchèque : le mois est la règle (§ 99 de la loi sur la TVA) ; l’assujetti peut passer au trimestre selon le § 99a, entre autres avec un chiffre d’affaires d’au plus 15 000 000 CZK l’année précédente, et doit en informer l’administration fiscale avant la fin janvier. Les personnes morales déposent quand même la déclaration de contrôle chaque mois.',
      'Slovaquie : la période d’imposition est fixée par le § 77 de la loi sur la TVA. Le mois est la règle et l’assujetti qui remplit les conditions peut choisir le trimestre.'
    ],
    example: 'Un assujetti trimestriel dépose la déclaration de juillet à septembre avant le 25 octobre. Un assujetti mensuel dépose une déclaration par mois.',
    match: ['périodes? d[’\']imposition']
  },
  oss: {
    term: 'OSS',
    aka: 'One Stop Shop, guichet unique',
    definition:
      'L’OSS est un dispositif qui permet à une entreprise de déclarer la TVA sur ses ventes de biens et de services aux consommateurs d’autres pays de l’UE dans une seule déclaration dans son propre pays, au lieu de s’immatriculer dans chaque pays.',
    explanation: [
      'Les ventes à distance aux consommateurs d’un autre pays de l’UE sont taxées au taux du pays du client une fois le seuil européen dépassé. L’OSS permet au vendeur de déclarer et de payer cette TVA auprès de son administration fiscale : § 110a à 110l de la loi tchèque sur la TVA, § 68 à 68b de la loi slovaque.',
      'L’adhésion est volontaire et se fait en ligne. La déclaration OSS est trimestrielle et indique le chiffre d’affaires et la TVA séparément pour chaque pays.'
    ],
    example: 'Une boutique en ligne de Brno vend à des consommateurs en Slovaquie et en Pologne. Au-delà du seuil, elle applique la TVA slovaque et polonaise et déclare les deux dans une seule déclaration OSS trimestrielle.',
    match: ['OSS', 'One Stop Shop', 'guichet unique']
  },
  'e-invoice': {
    term: 'Facture électronique',
    aka: 'e-facture',
    definition:
      'Une facture électronique est une facture émise et transmise par voie électronique, en PDF ou sous forme de fichier structuré (ISDOC, Peppol UBL). Une facture structurée peut être lue par un logiciel comptable sans ressaisie.',
    explanation: [
      'Les deux lois sur la TVA placent la facture électronique sur le même plan que le papier et l’autorisent aujourd’hui avec l’accord du client (§ 26, al. 3 de la loi tchèque, § 71, al. 1 de la loi slovaque). L’authenticité de l’origine, l’intégrité du contenu et la lisibilité doivent être garanties.',
      'En Slovaquie, à partir du 1er janvier 2027, les factures nationales entre entreprises doivent être des factures électroniques structurées transmises par des services de livraison certifiés, en pratique le réseau Peppol. En République tchèque, les factures structurées restent facultatives.'
    ],
    example: 'Un fournisseur envoie par e-mail une facture PDF avec un fichier ISDOC joint. Le comptable du client importe le fichier et les données se remplissent toutes seules.',
    match: ['factures? électroniques?', 'e-factures?']
  },
  peppol: {
    term: 'Peppol',
    definition:
      'Peppol est un réseau international et un ensemble de normes pour échanger des factures électroniques et d’autres documents commerciaux entre entreprises et organismes publics. La facture circule sous forme de fichier structuré Peppol BIS (UBL) via des points d’accès certifiés.',
    explanation: [
      'L’expéditeur et le destinataire se raccordent via leur fournisseur de point d’accès et sont retrouvés grâce à un identifiant, en général un numéro de TVA ou un numéro d’entreprise. Peppol BIS Billing 3.0 repose sur la norme européenne EN 16931.',
      'Slovaquie : à partir du 1er janvier 2027, les factures B2B nationales passent par des services de livraison certifiés, en pratique le réseau Peppol. République tchèque : Peppol est facultatif.'
    ],
    example: 'Une entreprise tchèque facture un client belge. Au lieu d’un PDF, elle envoie la facture via Peppol et celle-ci apparaît directement dans le logiciel comptable du client.',
    match: ['Peppol']
  },
  'variable-symbol': {
    term: 'Symbole variable',
    aka: 'variabilní symbol, VS',
    definition:
      'Le symbole variable est un numéro de dix chiffres au plus que le payeur saisit lors d’un virement pour que le bénéficiaire sache ce qui est payé. Sur une facture, c’est en général le numéro de facture.',
    explanation: [
      'C’est un usage des paiements nationaux tchèques et slovaques ; aucune loi fiscale ne l’exige sur une facture. Sans lui, rapprocher les encaissements devient difficile.',
      'Les QR codes de paiement contiennent le symbole variable, le client n’a donc pas à le ressaisir. Dans les paiements SEPA, il est transmis dans la référence du paiement.'
    ],
    example: 'La facture 2026015 porte le symbole variable 2026015. Le client le saisit lors du paiement et le logiciel du fournisseur rapproche le paiement de la facture.',
    match: ['symboles? variables?']
  },
  'due-date': {
    term: 'Date d’échéance',
    aka: 'datum splatnosti (CZ), dátum splatnosti (SK)',
    definition:
      'La date d’échéance est le jour auquel le client doit avoir payé la facture. Passé ce jour, le client est en retard et le fournisseur peut réclamer des intérêts de retard.',
    explanation: [
      'République tchèque : sans délai convenu, le créancier peut exiger le paiement immédiatement et le débiteur doit payer sans retard injustifié (§ 1958, al. 2 du Code civil). Entre entreprises, un délai de plus de 60 jours ne s’applique que s’il a été expressément convenu et n’est pas manifestement abusif envers le créancier (§ 1963).',
      'Slovaquie : entre entreprises, le délai convenu ne peut pas dépasser 60 jours à compter de la réception de la facture ou de l’exécution de la prestation, selon la date la plus tardive (§ 340a du Code de commerce).',
      'Le paiement est dans les délais lorsque l’argent est crédité sur le compte du créancier au plus tard à l’échéance, et non lorsque le débiteur l’envoie.'
    ],
    example: 'Une facture émise le 1er juin payable à 14 jours arrive à échéance le 15 juin. Si l’argent arrive le 18 juin, le client a trois jours de retard.',
    match: ['dates? d[’\']échéance']
  },
  'late-payment-interest': {
    term: 'Intérêts de retard',
    aka: 'úrok z prodlení (CZ), úrok z omeškania (SK)',
    definition:
      'Les intérêts de retard sont ce que le débiteur paie en plus de la facture pour chaque jour de retard. Si les parties n’ont pas convenu de taux, celui-ci est fixé par règlement du gouvernement.',
    explanation: [
      'Le droit à ces intérêts repose sur le § 1970 du Code civil tchèque et, pour les obligations commerciales, sur le § 369 du Code de commerce slovaque.',
      'Le créancier n’est pas obligé de les réclamer ; s’il le souhaite, il indique le montant dans une relance ou une facture séparée. Vérifiez le règlement en vigueur avant de calculer.'
    ],
    example: 'Un client paie avec 20 jours de retard. Le fournisseur envoie une relance indiquant les intérêts de ces 20 jours sur la somme due.',
    match: ['intérêts? de retard']
  },
  iban: {
    term: 'IBAN',
    aka: 'International Bank Account Number',
    definition:
      'L’IBAN est le format international d’un numéro de compte bancaire, qui commence par un code pays et deux chiffres de contrôle. Les IBAN tchèques et slovaques comptent 24 caractères : code pays, chiffres de contrôle, code banque, préfixe et numéro de compte.',
    explanation: [
      'L’IBAN sert aux paiements SEPA en euros, aux paiements depuis l’étranger et aux paiements par QR code ; en Slovaquie aussi à tout paiement national. Les chiffres de contrôle repèrent la plupart des fautes de frappe avant que l’argent ne parte.',
      'Les factures tchèques indiquent en général le numéro de compte national et l’IBAN, les factures slovaques l’IBAN.'
    ],
    example: 'Le compte tchèque 19-2000145399/0800 a pour IBAN CZ65 0800 0000 1920 0014 5399. Les espaces servent seulement à la lisibilité.',
    match: ['IBANs?']
  },
  'qr-payment': {
    term: 'Paiement par QR code',
    aka: 'QR Platba (SPAYD), PAY by square',
    definition:
      'Le paiement par QR code est un QR code imprimé sur la facture qui contient le numéro de compte, le montant, le symbole variable et d’autres données de paiement. Le client le scanne dans son application bancaire et ne saisit rien.',
    explanation: [
      'Les banques tchèques utilisent le format QR Platba (SPAYD) de l’Association bancaire tchèque, les banques slovaques le format PAY by square.',
      'Le code n’est pas une mention obligatoire de la facture, mais il accélère le paiement et évite les erreurs dans le numéro de compte et le symbole variable.'
    ],
    example: 'Une facture de 8 470 CZK porte un QR code dans un coin. Le client le scanne, la banque remplit le compte, le montant et le symbole variable, et il n’a plus qu’à valider.',
    match: ['paiements? (?:par )?QR(?: codes?)?', 'PAY by square', 'SPAYD']
  },
  vies: {
    term: 'VIES',
    aka: 'VAT Information Exchange System',
    definition:
      'VIES est le système de la Commission européenne qui permet de vérifier si une entreprise d’un autre pays de l’UE a un numéro de TVA valable pour les échanges intracommunautaires. Les pays de l’UE s’échangent aussi par ce biais les données des états récapitulatifs.',
    explanation: [
      'Avant de facturer en autoliquidation une entreprise d’un autre pays de l’UE, vérifiez son numéro de TVA dans VIES. Un numéro non valable signifie que le client n’est pas immatriculé à la TVA.',
      'Conserver le résultat daté est une bonne preuve que le fournisseur a agi de bonne foi.'
    ],
    example: 'Une graphiste facture une agence autrichienne. VIES confirme que son numéro de TVA ATU12345678 est valable, la graphiste facture donc sans TVA tchèque.',
    match: ['VIES']
  },
  'exchange-rate': {
    term: 'Taux de change pour la TVA',
    definition:
      'Sur une facture en devise étrangère, la base d’imposition et la TVA sont converties au taux que fixe la loi sur la TVA. Les assujettis tchèques utilisent le taux de la Banque nationale tchèque du jour où la TVA devient exigible ; les assujettis slovaques le taux de la BCE ou de la Banque nationale de Slovaquie de la veille.',
    explanation: [
      'République tchèque : § 4, al. 8 de la loi sur la TVA ; au lieu du taux de la ČNB, on peut utiliser le dernier taux publié par la Banque centrale européenne. Slovaquie : § 26, al. 1, le taux de référence en vigueur la veille de l’exigibilité.',
      'La facture peut être en euros ou dans n’importe quelle devise, mais la TVA doit aussi figurer en monnaie nationale.'
    ],
    example: 'Un assujetti tchèque facture 1 000 € HT avec une date d’opération imposable au 10 mars et un taux ČNB de 25,00 CZK/€ ce jour-là. La base d’imposition est de 25 000 CZK et la TVA à 21 % de 5 250 CZK.',
    match: ['taux de change']
  },
  dic: {
    term: 'DIČ (numéro fiscal)',
    aka: 'daňové identifikační číslo',
    definition:
      'Le DIČ est le numéro d’identification fiscale attribué par l’administration fiscale. En République tchèque, il se compose de CZ suivi de 8 à 10 chiffres et sert de numéro de TVA ; en Slovaquie, il compte 10 chiffres et le numéro de TVA est distinct, l’IČ DPH.',
    explanation: [
      'Avoir un DIČ ne fait pas d’une entreprise un assujetti à la TVA : les personnes inscrites seulement pour l’impôt sur le revenu en ont un aussi.',
      'Un assujetti tchèque indique son propre DIČ sur ses documents fiscaux et, pour les livraisons à un autre assujetti, celui du client. Un assujetti slovaque indique l’IČ DPH. La validité pour les échanges dans l’UE se vérifie dans VIES.'
    ],
    example: 'Une société tchèque dont l’IČO est 12345678 a le DIČ CZ12345678. Un entrepreneur individuel slovaque avec le DIČ 1023456789 reçoit l’IČ DPH SK1023456789 lors de son immatriculation à la TVA.',
    match: ['DIČ']
  },
  ico: {
    term: 'IČO (numéro d’entreprise)',
    aka: 'identifikační číslo osoby (CZ), identifikačné číslo organizácie (SK)',
    definition:
      'L’IČO est le numéro d’identification à huit chiffres d’une entreprise ou d’une autre organisation dans les registres publics tchèques et slovaques. Il figure sur les factures et sur tous les documents commerciaux.',
    explanation: [
      'Il est attribué à la création de la société ou au début de l’activité et ne change jamais. On peut le rechercher dans le registre tchèque ARES ou dans le registre slovaque des personnes morales.',
      'L’IČO identifie l’entreprise ; ce n’est pas un numéro fiscal. Pour les impôts, on utilise le DIČ et, en Slovaquie, l’IČ DPH.'
    ],
    example: 'Dans un logiciel de facturation, saisir l’IČO du client remplit son nom et son adresse à partir du registre.',
    match: ['IČO']
  },
  'flat-rate-expenses': {
    term: 'Frais forfaitaires',
    aka: 'výdajový paušál (CZ), paušálne výdavky (SK)',
    definition:
      'Les frais forfaitaires permettent à un travailleur indépendant de déduire un pourcentage fixe de ses revenus au lieu de ses frais réels. En Slovaquie, c’est 60 % des revenus, au maximum 20 000 € par an ; en République tchèque, le pourcentage dépend du type d’activité.',
    explanation: [
      'République tchèque : le § 7, al. 7 de la loi sur l’impôt sur le revenu fixe les pourcentages et le plafond. Slovaquie : § 6, al. 10 de la loi sur l’impôt sur le revenu.',
      'Ils évitent de tenir un registre des dépenses, mais peuvent être moins avantageux que les frais réels pour une activité aux coûts élevés.'
    ],
    example: 'Un développeur slovaque avec 30 000 € de revenus déduit 60 %, soit 18 000 €. Avec 40 000 € de revenus, cela ferait 24 000 €, il ne déduit donc que le plafond de 20 000 €.',
    match: ['frais forfaitaires']
  },

  // Czech terms.
  'taxable-supply-date': {
    term: 'DUZP (date de l’opération imposable)',
    aka: 'datum uskutečnění zdanitelného plnění',
    definition:
      'Le DUZP est le jour où un assujetti tchèque a livré les biens ou fourni le service, ou a reçu le paiement si celui-ci est arrivé avant. Ce jour-là, la TVA devient exigible, et c’est lui qui détermine la période d’imposition de l’opération.',
    explanation: [
      'L’obligation de déclarer la TVA à la date de l’opération, ou d’un paiement antérieur, est fixée par le § 20a de la loi tchèque sur la TVA. Le § 21 précise quand l’opération a lieu : pour les biens en général à la livraison, pour les services le jour de la prestation ou de l’émission du document fiscal, selon ce qui arrive en premier.',
      'Le document fiscal doit être émis dans les 15 jours suivant le jour où la TVA est devenue exigible (§ 28, al. 8). Le DUZP y figure et n’a pas à coïncider avec la date d’émission.'
    ],
    example: 'Un plombier termine ses travaux le 28 mars et émet la facture le 2 avril. Le DUZP est le 28 mars, la TVA va donc dans la déclaration de mars.',
    match: ['DUZP', 'dates? de l[’\']opération imposable']
  },
  'tax-document': {
    term: 'Document fiscal (daňový doklad)',
    definition:
      'Le document fiscal est le document qu’un assujetti tchèque émet pour une opération imposable ; le client en a besoin pour déduire la TVA. Ses mentions sont fixées par le § 29 de la loi tchèque sur la TVA.',
    explanation: [
      'Les types de documents et leur émission relèvent des § 26 et § 28, leur contenu du § 29. On y trouve le document fiscal ordinaire, le document simplifié et le document rectificatif.',
      'Les mentions obligatoires comprennent le numéro d’enregistrement, le DIČ des deux parties, la description, la date d’émission, le DUZP, la base d’imposition, le taux et la TVA. Une facture qui les comporte est un document fiscal.'
    ],
    example: 'La facture d’un assujetti intitulée « Faktura – daňový doklad », avec un numéro, le DUZP, les deux DIČ et un récapitulatif de la TVA par taux, est un document fiscal.',
    match: ['documents? fiscaux', 'document fiscal', 'daňov(?:ý|ého|ým) doklad(?:u|em)?']
  },
  'simplified-tax-document': {
    term: 'Document fiscal simplifié',
    aka: 'zjednodušený daňový doklad',
    definition:
      'Le document fiscal simplifié est un document fiscal tchèque comportant moins de mentions, autorisé lorsque le total ne dépasse pas 10 000 CZK. Le ticket de caisse en est l’exemple type.',
    explanation: [
      'Il relève du § 30 de la loi tchèque sur la TVA. Il n’a pas à identifier le client, et le prix TTC accompagné du taux peut remplacer la base d’imposition et le montant de TVA.',
      'Il ne peut pas être utilisé, par exemple, en autoliquidation ou pour une livraison de biens vers un autre pays de l’UE.'
    ],
    example: 'Un café assujetti à la TVA remet pour un café et une part de gâteau un ticket de 180 CZK avec son DIČ, la date, le prix TTC et le taux.',
    match: ['document fiscal simplifié', 'documents fiscaux simplifiés']
  },
  'control-statement': {
    term: 'Déclaration de contrôle (kontrolní hlášení)',
    aka: 'KH',
    definition:
      'La déclaration de contrôle est une déclaration de TVA tchèque qui liste les documents fiscaux émis et reçus ; l’administration fiscale s’en sert pour rapprocher les opérations entre fournisseurs et clients. Elle est déposée par voie électronique avec la déclaration de TVA ou chaque mois.',
    explanation: [
      'Elle est exigée par le § 101c de la loi tchèque sur la TVA, avec les délais du § 101e : les personnes physiques la déposent pour la même période que la déclaration de TVA, les personnes morales toujours chaque mois, au plus tard le 25e jour suivant la période.',
      'Les documents de plus de 10 000 CZK TTC sont listés un par un avec le DIČ de l’autre partie, les plus petits en total. Un dépôt tardif ou manquant est sanctionné.'
    ],
    example: 'En octobre, un assujetti a émis une facture de 60 000 CZK à un autre assujetti et reçu une facture de loyer de 24 200 CZK. Les deux figurent une par une dans la déclaration de contrôle d’octobre, déposée avant le 25 novembre.',
    match: ['kontrolní(?:ho|m)? hlášení', 'déclarations? de contrôle']
  },
  'identified-person': {
    term: 'Personne identifiée',
    aka: 'identifikovaná osoba',
    definition:
      'Une personne identifiée est une entreprise tchèque qui n’est pas assujettie à la TVA mais qui est immatriculée à la TVA en raison de services ou de biens venant d’autres pays de l’UE. Elle doit déclarer et payer la TVA sur ces achats, sans pouvoir la déduire.',
    explanation: [
      'Les cas où une entreprise devient personne identifiée sont fixés par les § 6g à 6l de la loi tchèque sur la TVA. Typiquement, un non-assujetti achète un service à une entreprise d’un autre pays de l’UE (publicité, logiciel, services de plateforme) ou lui fournit un service.',
      'Elle ne dépose une déclaration de TVA que pour les mois où elle réalise une telle opération, et un état récapitulatif si elle a fourni le service. Ses factures nationales restent sans TVA.'
    ],
    example: 'Un non-assujetti achète pour 2 000 CZK de publicité à une société irlandaise. Il devient personne identifiée et déclare et paie 21 % de TVA, soit 420 CZK.',
    match: ['personnes? identifiées?']
  },
  'flat-tax': {
    term: 'Impôt forfaitaire (paušální daň)',
    aka: 'paušální režim',
    definition:
      'L’impôt forfaitaire tchèque est un versement mensuel unique qui couvre l’impôt sur le revenu, les cotisations sociales et l’assurance maladie d’un travailleur indépendant. Ceux qui ont choisi ce régime ne déposent ni déclaration de revenus ni déclarations de cotisations.',
    explanation: [
      'Il relève des § 2a et § 7a de la loi tchèque sur l’impôt sur le revenu. Il est ouvert aux indépendants non assujettis à la TVA dont les revenus restent sous la limite légale ; le montant dépend de la tranche de revenus et du type d’activité.',
      'On y entre par une notification à l’administration fiscale. Les montants des tranches changent chaque année ; le calculateur d’impôt forfaitaire affiche les montants en vigueur.'
    ],
    example: 'Une graphiste non assujettie à la TVA dont les revenus relèvent de la première tranche verse chaque mois un montant fixe à l’administration fiscale et ne dépose aucune déclaration après la fin de l’année.',
    match: ['impôts? forfaitaires?', 'paušální(?:ho|m)? (?:daň|daně|daní|režim(?:u|em)?)']
  },
  isdoc: {
    term: 'ISDOC',
    definition:
      'ISDOC est le format XML tchèque pour les factures électroniques, lu par la plupart des logiciels comptables tchèques. Il est utilisé entre entreprises et dans l’administration publique.',
    explanation: [
      'Il a été créé par une association d’éditeurs de logiciels comptables. Le fichier est envoyé seul ou intégré au PDF (ISDOCX), pour que la facture soit lisible à la fois par les personnes et par les logiciels.',
      'Contrairement à Peppol, ISDOC est un format de données, pas un réseau. La loi ne l’impose pas.'
    ],
    example: 'Un client demande ses factures au format ISDOC. Le fournisseur joint le fichier à l’e-mail avec le PDF et le comptable l’importe en un clic.',
    match: ['ISDOC']
  },
  'unreliable-payer': {
    term: 'Assujetti non fiable',
    aka: 'nespolehlivý plátce',
    definition:
      'Un assujetti non fiable est un assujetti tchèque que l’administration fiscale a signalé pour des manquements graves à ses obligations de TVA. Celui qui le paie peut devenir responsable de la TVA qu’il n’a pas versée.',
    explanation: [
      'Ce statut relève du § 106a de la loi tchèque sur la TVA, la responsabilité du client du § 109. La liste des assujettis non fiables et des comptes bancaires publiés est consultable dans le registre de la TVA.',
      'La responsabilité peut aussi naître d’un paiement, au-delà de la limite légale, sur un compte que l’assujetti n’a pas publié. Vérifiez le fournisseur dans le registre avant tout paiement important.'
    ],
    example: 'Avant de payer une facture de 150 000 CZK, une entreprise vérifie le fournisseur dans le registre, découvre qu’il est non fiable et verse la TVA directement à l’administration fiscale du fournisseur.',
    match: ['assujetti(?:e|s|es)? non fiables?', 'nespolehliv(?:ý|ého|ým|í) plátc(?:e|em|i)']
  },
  'self-employed': {
    term: 'OSVČ (travailleur indépendant)',
    aka: 'osoba samostatně výdělečně činná',
    definition:
      'OSVČ est le terme tchèque désignant une personne physique travaillant à son compte, en général avec une licence professionnelle (živnostenský list). Elle paie elle-même son impôt sur le revenu et ses acomptes de cotisations sociales et d’assurance maladie.',
    explanation: [
      'Les revenus de l’activité sont imposés selon le § 7 de la loi tchèque sur l’impôt sur le revenu. Les frais peuvent être réels ou forfaitaires, et la personne peut aussi choisir l’impôt forfaitaire.',
      'Les acomptes minimaux de cotisations sont fixés chaque année par la loi, et après la fin de l’année l’OSVČ dépose ses déclarations auprès de la sécurité sociale et de sa caisse d’assurance maladie.'
    ],
    example: 'Une comptable qui travaille avec une licence professionnelle est OSVČ. Elle paie ses acomptes de cotisations chaque mois et, après la fin de l’année, dépose sa déclaration de revenus et ses déclarations de cotisations.',
    match: ['OSVČ']
  },
  'data-box': {
    term: 'Boîte de données (datová schránka)',
    aka: 'ISDS',
    definition:
      'La boîte de données est la boîte aux lettres électronique tchèque pour les documents officiels échangés entre l’État, les entreprises et les citoyens. Un message qui y est remis a le même effet qu’un recommandé.',
    explanation: [
      'Les sociétés inscrites au registre du commerce et les travailleurs indépendants en reçoivent une d’office. Ceux qui en ont une déposent leurs déclarations fiscales par voie électronique.',
      'Une déclaration de TVA ou une déclaration de contrôle peut être envoyée par la boîte de données sous forme de fichier XML ou via le portail fiscal MOJE daně.'
    ],
    example: 'Un assujetti exporte sa déclaration de TVA au format XML depuis son logiciel de facturation et l’envoie à l’administration fiscale par sa boîte de données.',
    match: ['boîtes? de données', 'datov(?:á|é|ou) schránk(?:a|y|u|ou)']
  },

  // Slovak terms.
  'delivery-date': {
    term: 'Date de livraison (dátum dodania)',
    definition:
      'La date de livraison est le jour où un assujetti slovaque a livré les biens ou fourni un service. Ce jour-là, la TVA devient exigible, et c’est lui qui détermine la période d’imposition de l’opération.',
    explanation: [
      'Le moment où la TVA devient exigible est fixé par le § 19 de la loi slovaque sur la TVA. Si l’assujetti reçoit le paiement avant la livraison, la TVA devient exigible le jour du paiement.',
      'La facture doit être émise dans les 15 jours suivant la livraison ou le paiement (§ 73). La date de livraison y figure si elle diffère de la date d’émission.'
    ],
    example: 'Un plombier termine ses travaux le 28 mars et émet la facture le 2 avril. La date de livraison est le 28 mars, la TVA va donc dans la déclaration de mars.'
  },
  'ic-dph': {
    term: 'IČ DPH (numéro de TVA slovaque)',
    aka: 'identifikačné číslo pre daň z pridanej hodnoty',
    definition:
      'L’IČ DPH est le numéro d’identification slovaque à la TVA, attribué aux assujettis et aux personnes immatriculées au titre du § 7a. Il se compose de SK suivi des dix chiffres du DIČ.',
    explanation: [
      'L’administration fiscale l’attribue lors de l’immatriculation à la TVA (§ 4 et § 7a de la loi slovaque sur la TVA). Il figure sur les factures et sert aux échanges intracommunautaires, où le client le vérifie dans VIES.',
      'Le DIČ et l’IČ DPH ne sont pas la même chose : tout contribuable a un DIČ, seuls ceux immatriculés à la TVA ont un IČ DPH.'
    ],
    example: 'Une société dont le DIČ est 2020123456 s’immatricule à la TVA et reçoit l’IČ DPH SK2020123456, qu’elle indique désormais sur ses factures.',
    match: ['IČ DPH']
  },
  'sk-control-statement': {
    term: 'Déclaration de contrôle slovaque (kontrolný výkaz)',
    aka: 'KV DPH',
    definition:
      'Le kontrolný výkaz est la déclaration de TVA slovaque qui liste les factures émises et reçues ; l’administration fiscale s’en sert pour rapprocher les opérations entre fournisseurs et clients. Il est déposé par voie électronique pour chaque période d’imposition.',
    explanation: [
      'Il est exigé par le § 78a de la loi slovaque sur la TVA et déposé pour la même période que la déclaration de TVA, dans les 25 jours suivant sa fin.',
      'Les factures y sont listées avec l’IČ DPH de l’autre partie ; les petits tickets de caisse en total. Un dépôt tardif ou manquant est sanctionné.'
    ],
    example: 'En octobre, un assujetti a émis une facture à un autre assujetti et reçu une facture de loyer. Les deux figurent dans le kontrolný výkaz d’octobre, déposé avant le 25 novembre.',
    match: ['kontroln(?:ý|ého|om|ým) výkaz(?:u|e|om)?']
  },
  'section-7a-registration': {
    term: 'Immatriculation au titre du § 7a',
    aka: 'osoba registrovaná pre DPH podľa § 7a',
    definition:
      'L’immatriculation au titre du § 7a de la loi slovaque sur la TVA concerne une entreprise non assujettie qui reçoit des services d’entreprises d’autres pays de l’UE ou leur en fournit. Elle reçoit un IČ DPH, déclare et paie la TVA sur les services reçus, sans pouvoir la déduire.',
    explanation: [
      'L’immatriculation intervient avant la première opération de ce type. Typiquement, un non-assujetti achète à l’étranger de la publicité, un logiciel ou des services de plateforme, ou fournit un service à une entreprise d’un autre pays de l’UE.',
      'Elle ne dépose une déclaration de TVA que pour les périodes où elle a eu un tel service, et un état récapitulatif si elle en a fourni un. Ses factures nationales restent sans TVA.'
    ],
    example: 'Un non-assujetti achète pour 100 € de publicité à une société irlandaise. Immatriculé au titre du § 7a, il déclare et paie 23 % de TVA, soit 23 €.',
    match: ['§\\s?7a']
  },
  'sk-e-invoicing-2027': {
    term: 'Facturation électronique en Slovaquie dès 2027',
    aka: 'povinná elektronická fakturácia',
    definition:
      'À partir du 1er janvier 2027, les factures nationales entre entreprises en Slovaquie doivent être des factures électroniques structurées transmises par des services de livraison certifiés, en pratique le réseau Peppol. Un PDF envoyé par e-mail ne suffit plus.',
    explanation: [
      'L’obligation a été ajoutée au § 85o de la loi slovaque sur la TVA par la loi n° 385/2025. La facture doit respecter la norme européenne EN 16931, en pratique Peppol BIS Billing 3.0 (UBL 2.1), être émise dans les 15 jours et transmise par un service de livraison certifié au sens du § 76a. Le fournisseur et le client déclarent chacun les données de la facture à la Direction financière dans les 5 jours.',
      'L’accord du client à la facturation électronique n’est plus nécessaire. L’obligation concerne les factures nationales entre entreprises ; les factures aux consommateurs ne changent pas.'
    ],
    example: 'Une comptable facture ses honoraires mensuels à une société slovaque. À partir de janvier 2027, elle n’envoie plus la facture en PDF mais via un service de livraison, et celle-ci apparaît directement dans le logiciel comptable du client.'
  },
  szco: {
    term: 'SZČO (travailleur indépendant slovaque)',
    aka: 'samostatne zárobkovo činná osoba',
    definition:
      'SZČO est le terme slovaque désignant une personne physique travaillant à son compte, en général avec une licence professionnelle (živnostenský list). Elle paie elle-même son impôt sur le revenu et ses cotisations sociales et d’assurance maladie.',
    explanation: [
      'Les revenus de l’activité sont imposés selon le § 6 de la loi slovaque sur l’impôt sur le revenu. Les frais peuvent être réels ou forfaitaires.',
      'L’assurance sociale s’applique dès que les revenus de l’année précédente dépassent le seuil légal ; l’assurance maladie s’applique dès le début. Le calculateur affiche les cotisations.'
    ],
    example: 'Un graphiste titulaire d’une licence professionnelle est SZČO. Après la fin de l’année, il dépose sa déclaration de revenus, déduit des frais forfaitaires et paie ses cotisations selon le résultat.',
    match: ['SZČO']
  }
};
