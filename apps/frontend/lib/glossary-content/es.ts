import type { GlossaryTexts } from './types';

/**
 * Spanish texts for every term. Shared terms explain both countries; the
 * Czech-only and Slovak-only terms explain their own country.
 */
export const ES: GlossaryTexts = {
  'vat-payer': {
    term: 'Sujeto pasivo del IVA y no sujeto pasivo',
    aka: 'plátce DPH (CZ), platiteľ DPH (SK)',
    definition:
      'Un sujeto pasivo del IVA es una empresa registrada a efectos del impuesto sobre el valor añadido: añade el IVA a sus precios, lo ingresa al Estado y puede deducir el IVA de sus compras. Quien no es sujeto pasivo no añade IVA a sus precios ni puede deducir nada.',
    explanation: [
      'República Checa: el registro es obligatorio cuando el volumen de negocios de un año natural supera 2.000.000 CZK, a partir del 1 de enero del año siguiente; si durante el año se superan 2.536.500 CZK, a partir del día siguiente (§ 6 de la Ley del IVA). También es posible el registro voluntario.',
      'Eslovaquia: el registro es obligatorio cuando el volumen de negocios de un año natural supera 50.000 €, a partir del 1 de enero del año siguiente; si durante el año se superan 62.500 €, a partir de la operación con la que se superó el límite (§ 4 de la Ley del IVA).',
      'Entre ambos se sitúa la persona identificada (CZ) o la persona registrada según el § 7a (SK): no es sujeto pasivo, pero debe declarar e ingresar el IVA de determinados servicios procedentes de otros países de la UE.'
    ],
    example:
      'Una diseñadora checa que es sujeto pasivo cobra 10.000 CZK por un logotipo, añade un 21 % de IVA, es decir 2.100 CZK, y factura 12.100 CZK. Si no fuera sujeto pasivo, facturaría 10.000 CZK.',
    match: ['sujetos? pasivos? del IVA']
  },
  'vat-rate': {
    term: 'Tipo de IVA',
    definition:
      'El tipo de IVA es el porcentaje que se aplica a la base imponible para obtener el IVA. Los tipos checos desde el 1 de enero de 2024 son el 21 % y el 12 %; los eslovacos desde el 1 de enero de 2025, el 23 %, el 19 % y el 5 %. Algunas operaciones están exentas.',
    explanation: [
      'El tipo aplicable lo fijan el § 47 de la Ley checa del IVA y el § 27 de la Ley eslovaca del IVA, junto con sus anexos. El tipo general se aplica siempre que la ley no prevea un tipo reducido o una exención.',
      'La factura de un sujeto pasivo indica el tipo de cada línea y un resumen del IVA por tipos. Con inversión del sujeto pasivo, el proveedor no indica IVA; lo calcula el cliente.'
    ],
    example: 'Sobre 500 CZK sin IVA, el IVA checo es de 105 CZK al 21 % o de 60 CZK al 12 %. Sobre 100 € sin IVA, el IVA eslovaco es de 23 € al 23 % o de 5 € al 5 %.',
    match: ['tipos? de IVA', 'tipos? del IVA']
  },
  'tax-base': {
    term: 'Base imponible (IVA)',
    definition:
      'La base imponible es el importe sobre el que se calcula el IVA: todo lo que el proveedor ha recibido o va a recibir por la operación, sin incluir el propio IVA.',
    explanation: [
      'Lo que la integra lo establecen el § 36 de la Ley checa del IVA y el § 22 de la eslovaca. Forman parte de ella los gastos accesorios que se repercuten al cliente, como el transporte o el embalaje.',
      'En una operación en moneda extranjera, la base imponible se convierte al tipo de cambio que fija la Ley del IVA. Se corrige con una nota de crédito, nunca reescribiendo la factura original.'
    ],
    example: 'Un carpintero cobra 20.000 CZK por una mesa y 1.000 CZK por la entrega, ambos sin IVA. La base imponible es de 21.000 CZK y el 21 % de IVA sobre ella son 4.410 CZK.',
    match: ['bases? imponibles?']
  },
  invoice: {
    term: 'Factura',
    aka: 'faktura (CZ), faktúra (SK)',
    definition:
      'Una factura es el documento con el que un proveedor cobra a un cliente bienes o servicios y le pide el pago. La factura de un sujeto pasivo del IVA debe cumplir además los requisitos de la Ley del IVA.',
    explanation: [
      'Toda empresa debe indicar en sus facturas, como en todos sus documentos comerciales, su nombre, su domicilio social y su número de identificación (IČO) (§ 435 del Código Civil checo, § 3a del Código de Comercio eslovaco).',
      'En la República Checa, el sujeto pasivo emite un documento fiscal según los § 28 y § 29 de la Ley del IVA. En Eslovaquia, la propia factura es el documento a efectos del IVA, emitida según el § 71 con los datos del § 74.',
      'Quien no es sujeto pasivo emite una factura sin IVA. La Ley del IVA no se le aplica, pero sí los requisitos del derecho mercantil.'
    ],
    example:
      'Un desarrollador autónomo que no es sujeto pasivo factura 30.000 CZK por una web. La factura muestra su nombre, dirección e IČO, los datos del cliente, el trabajo, el importe, la fecha de vencimiento y la cuenta bancaria.',
    match: ['facturas?']
  },
  'invoice-number': {
    term: 'Número de factura',
    definition:
      'El número de factura identifica el documento de forma única dentro de la serie del emisor. Para un sujeto pasivo del IVA es un dato obligatorio y no puede repetirse dentro de una serie.',
    explanation: [
      'La Ley checa del IVA (§ 29(1)) exige un número de registro asignado en una o varias series; la eslovaca (§ 74(1)), un número correlativo que identifique la factura de forma única. El formato lo decide el emisor.',
      'El número de factura se usa a menudo como símbolo variable del pago, de modo que los cobros puedan casarse con las facturas.'
    ],
    example: 'La serie 2026001, 2026002, 2026003… es válida. Dos facturas distintas con el número 2026002 en la misma serie no lo son.',
    match: ['números? de factura']
  },
  'advance-invoice': {
    term: 'Factura de anticipo',
    aka: 'factura proforma, zálohová faktura',
    definition:
      'Una factura de anticipo es una solicitud de pago de un anticipo antes de entregar los bienes o prestar los servicios. No es un documento a efectos del IVA; el sujeto pasivo solo emite uno cuando llega el pago.',
    explanation: [
      'Un pago recibido antes de la operación genera la obligación de declarar el IVA el día en que se recibe: § 20a(2) de la Ley checa del IVA, § 19(4) de la eslovaca. El sujeto pasivo emite entonces un documento fiscal por el pago recibido.',
      'Tras la entrega se emite una factura final y se descuenta el anticipo. Quien no es sujeto pasivo solo gestiona el pago: primero una factura de anticipo y después la liquidación.'
    ],
    example:
      'Una fotógrafa pide un anticipo de 5.000 CZK antes de una boda y envía una factura de anticipo. Cuando llega el dinero, emite un documento fiscal por él. Después de la boda factura los 15.000 CZK completos menos los 5.000 CZK ya pagados.',
    match: ['facturas? de anticipo', 'facturas? pro ?forma']
  },
  'credit-note': {
    term: 'Nota de crédito',
    aka: 'dobropis, opravný daňový doklad (CZ), opravná faktúra (SK)',
    definition:
      'Una nota de crédito es el documento con el que un proveedor reduce un importe facturado antes, por ejemplo tras una devolución, un descuento o un error. Para un sujeto pasivo del IVA corrige también la base imponible y el IVA.',
    explanation: [
      'República Checa: la corrección la regula el § 42 de la Ley del IVA y el documento fiscal rectificativo el § 45. Eslovaquia: la modificación de la base imponible la regula el § 25 y, según el § 71(2), el documento rectificativo es en sí mismo una factura.',
      'La nota de crédito hace referencia a la factura original y muestra la diferencia, no un nuevo total. La factura original nunca se reescribe ni se borra.'
    ],
    example: 'Se facturaron sillas por 12.100 CZK con IVA. El cliente devuelve una, así que el proveedor emite una nota de crédito de −2.420 CZK con IVA que remite a la factura original.',
    match: ['notas? de crédito']
  },
  'reverse-charge': {
    term: 'Inversión del sujeto pasivo',
    aka: 'přenesená daňová povinnost (CZ), prenesenie daňovej povinnosti (SK), reverse charge',
    definition:
      'La inversión del sujeto pasivo es un régimen en el que el IVA lo declara el cliente y no el proveedor. El proveedor factura sin IVA y el cliente calcula y declara el impuesto, normalmente deduciéndolo a la vez.',
    explanation: [
      'Dentro de un mismo país solo se aplica a las operaciones que enumera la ley, como obras de construcción o residuos, y solo entre sujetos pasivos: § 92a a 92i de la Ley checa del IVA (construcción en el § 92e), § 69(12) de la eslovaca. El mismo principio rige para servicios y bienes entre empresas de distintos países de la UE.',
      'La factura indica el número de IVA del cliente y una mención de que el IVA lo declara el cliente. Las operaciones nacionales con inversión del sujeto pasivo se incluyen en la declaración de control.'
    ],
    example:
      'Una constructora realiza obras para otro sujeto pasivo por 100.000 CZK. Factura 100.000 CZK sin IVA con la mención "daň odvede zákazník", y el cliente añade el 21 % de IVA y lo declara.',
    match: ['inversi(?:ón|ones) del sujeto pasivo']
  },
  'recapitulative-statement': {
    term: 'Declaración recapitulativa',
    aka: 'souhrnné hlášení (CZ), súhrnný výkaz (SK), EC Sales List',
    definition:
      'La declaración recapitulativa es un informe a la administración tributaria que enumera las entregas de bienes y prestaciones de servicios a empresas de otros países de la UE. Los datos se cruzan en toda la UE a través del VIES.',
    explanation: [
      'República Checa: § 102 de la Ley del IVA, se presenta por vía electrónica en los 25 días siguientes al mes de las operaciones. Eslovaquia: § 80, se presenta en los 25 días siguientes al mes, o trimestralmente en las condiciones del § 80.',
      'Recoge el número de IVA de cada cliente extranjero, el tipo de operación y el valor total del periodo. Si no hay operaciones con otros países de la UE, no se presenta.'
    ],
    example: 'Una traductora facturó en marzo a una empresa alemana y a otra austriaca. Antes del 25 de abril presenta una declaración recapitulativa con ambos números de IVA y los totales de marzo.',
    match: ['declaraci(?:ón|ones) recapitulativas?']
  },
  'vat-return': {
    term: 'Declaración del IVA',
    aka: 'přiznání k DPH (CZ), daňové priznanie k DPH (SK)',
    definition:
      'La declaración del IVA es el formulario en el que el sujeto pasivo comunica, por cada periodo impositivo, el IVA devengado y el IVA soportado deducible, y calcula el impuesto a ingresar o el exceso de deducción.',
    explanation: [
      'República Checa: quién la presenta lo fija el § 101 de la Ley del IVA; se presenta por vía electrónica a más tardar el día 25 tras el periodo impositivo, y un plazo que vence en fin de semana o festivo se traslada al siguiente día hábil. Eslovaquia: § 78, se presenta en los 25 días siguientes al periodo y en el mismo plazo se ingresa el impuesto.',
      'Junto con la declaración se presenta la declaración de control y, cuando corresponda, la declaración recapitulativa.'
    ],
    example: 'Un sujeto pasivo mensual presenta la declaración de septiembre antes del 25 de octubre. Un IVA devengado de 42.000 CZK menos deducciones de 15.000 CZK da 27.000 CZK a ingresar.',
    match: ['declaraci(?:ón|ones) del IVA', 'declaraci(?:ón|ones) de IVA']
  },
  'tax-period': {
    term: 'Periodo impositivo del IVA',
    definition:
      'El periodo impositivo es el lapso de tiempo que abarca una declaración del IVA: un mes natural o, en las condiciones que fija la ley, un trimestre natural.',
    explanation: [
      'República Checa: el mes es la regla general (§ 99 de la Ley del IVA); el sujeto pasivo puede pasar a trimestres según el § 99a, entre otras condiciones con un volumen de negocios de como máximo 15.000.000 CZK el año anterior, y debe comunicarlo a la administración tributaria antes de que acabe enero. Las personas jurídicas siguen presentando la declaración de control cada mes.',
      'Eslovaquia: el periodo impositivo lo fija el § 77 de la Ley del IVA. El mes es la regla general y el sujeto pasivo que cumpla sus condiciones puede optar por trimestres.'
    ],
    example: 'Un sujeto pasivo trimestral presenta la declaración de julio a septiembre antes del 25 de octubre. Uno mensual presenta una declaración por mes.',
    match: ['per[ií]odos? impositivos?']
  },
  oss: {
    term: 'OSS',
    aka: 'One Stop Shop, ventanilla única',
    definition:
      'La OSS es un régimen que permite a una empresa declarar el IVA de las ventas de bienes y servicios a consumidores de otros países de la UE en una única declaración en su propio país, en lugar de registrarse en cada uno de ellos.',
    explanation: [
      'Las ventas a distancia a consumidores de otro país de la UE tributan al tipo del país del cliente una vez superado el umbral común de la UE. La OSS permite al vendedor declarar e ingresar ese IVA a través de su propia administración tributaria: § 110a a 110l de la Ley checa del IVA, § 68 a 68b de la eslovaca.',
      'La adhesión es voluntaria y electrónica. La declaración OSS es trimestral y muestra el volumen de negocios y el IVA por separado para cada país.'
    ],
    example: 'Una tienda online de Brno vende a consumidores de Eslovaquia y Polonia. Por encima del umbral cobra el IVA eslovaco y el polaco y declara ambos en una sola declaración OSS trimestral.',
    match: ['\\bOSS\\b', 'ventanilla única']
  },
  'e-invoice': {
    term: 'Factura electrónica',
    aka: 'e-factura',
    definition:
      'Una factura electrónica es una factura emitida y entregada por vía electrónica, en PDF o como archivo estructurado (ISDOC, Peppol UBL). Una factura estructurada la puede leer el software contable sin necesidad de volver a teclearla.',
    explanation: [
      'Ambas leyes del IVA equiparan la factura electrónica a la de papel y hoy la admiten con el consentimiento del cliente (§ 26(3) de la ley checa, § 71(1) de la eslovaca). Deben garantizarse la autenticidad del origen, la integridad del contenido y la legibilidad.',
      'En Eslovaquia, a partir del 1 de enero de 2027 las facturas nacionales entre empresas deben ser facturas electrónicas estructuradas entregadas mediante servicios de entrega certificados, en la práctica la red Peppol. En la República Checa las facturas estructuradas siguen siendo voluntarias.'
    ],
    example: 'Un proveedor envía por correo una factura en PDF con un archivo ISDOC adjunto. El contable del cliente importa el archivo y los datos se rellenan solos.',
    match: ['facturas? electrónicas?', 'e-facturas?']
  },
  peppol: {
    term: 'Peppol',
    definition:
      'Peppol es una red internacional y un conjunto de estándares para intercambiar facturas electrónicas y otros documentos comerciales entre empresas y organismos públicos. La factura viaja como archivo estructurado Peppol BIS (UBL) a través de puntos de acceso certificados.',
    explanation: [
      'Emisor y receptor se conectan a través de su proveedor de punto de acceso y se localizan mediante un identificador, normalmente un número de IVA o de identificación de la empresa. Peppol BIS Billing 3.0 se basa en la norma europea EN 16931.',
      'Eslovaquia: a partir del 1 de enero de 2027 las facturas nacionales B2B pasan por servicios de entrega certificados, en la práctica la red Peppol. República Checa: Peppol es voluntario.'
    ],
    example: 'Una empresa checa factura a un cliente belga. En lugar de un PDF, envía la factura por Peppol y aparece directamente en el sistema contable del cliente.',
    match: ['\\bPeppol\\b']
  },
  'variable-symbol': {
    term: 'Símbolo variable',
    aka: 'variabilní symbol, VS',
    definition:
      'El símbolo variable es un número de hasta diez dígitos que el pagador indica en una transferencia para que el destinatario sepa qué se está pagando. En una factura suele ser el número de factura.',
    explanation: [
      'Es una costumbre de los pagos nacionales checos y eslovacos; ninguna ley tributaria lo exige en la factura. Sin él, casar los cobros resulta difícil.',
      'Los códigos QR de pago incluyen el símbolo variable para que el cliente no tenga que teclearlo. En los pagos SEPA viaja en la referencia del pago.'
    ],
    example: 'La factura 2026015 indica el símbolo variable 2026015. El cliente lo introduce al pagar y el software del proveedor asocia el cobro a la factura.',
    match: ['símbolos? variables?']
  },
  'due-date': {
    term: 'Fecha de vencimiento',
    aka: 'datum splatnosti (CZ), dátum splatnosti (SK)',
    definition:
      'La fecha de vencimiento es el día en que, como tarde, el cliente debe pagar la factura. A partir de ella el cliente incurre en mora y el proveedor puede reclamar intereses de demora.',
    explanation: [
      'República Checa: sin plazo pactado, el acreedor puede exigir el pago de inmediato y el deudor debe pagar sin demora injustificada (§ 1958(2) del Código Civil). Entre empresas, un plazo superior a 60 días solo vale si se ha pactado expresamente y no es manifiestamente abusivo para el acreedor (§ 1963).',
      'Eslovaquia: entre empresas, el plazo pactado no puede superar los 60 días desde la recepción de la factura o desde la prestación, lo que ocurra más tarde (§ 340a del Código de Comercio).',
      'El pago es puntual cuando el dinero está abonado en la cuenta del acreedor en la fecha de vencimiento, no cuando el deudor lo envía.'
    ],
    example: 'Una factura emitida el 1 de junio con 14 días de plazo vence el 15 de junio. Si el dinero llega el 18 de junio, el cliente se ha retrasado tres días.',
    match: ['fechas? de vencimiento']
  },
  'late-payment-interest': {
    term: 'Intereses de demora',
    aka: 'úrok z prodlení (CZ), úrok z omeškania (SK)',
    definition:
      'Los intereses de demora son lo que el deudor paga además de la factura por cada día de retraso. Si las partes no pactaron un tipo, lo fija un reglamento del Gobierno.',
    explanation: [
      'El derecho se basa en el § 1970 del Código Civil checo y, en las obligaciones mercantiles, en el § 369 del Código de Comercio eslovaco.',
      'El acreedor no está obligado a reclamarlos; si quiere hacerlo, indica el importe en un requerimiento de pago o en una factura aparte. Antes de calcularlos conviene comprobar el reglamento vigente.'
    ],
    example: 'Un cliente paga con 20 días de retraso. El proveedor le envía un requerimiento con los intereses de esos 20 días sobre el importe adeudado.',
    match: ['intereses de demora', 'intereses moratorios']
  },
  iban: {
    term: 'IBAN',
    aka: 'International Bank Account Number, código internacional de cuenta bancaria',
    definition:
      'El IBAN es el formato internacional del número de cuenta bancaria, que empieza con un código de país y dos dígitos de control. Los IBAN checos y eslovacos tienen 24 caracteres: código de país, dígitos de control, código del banco, prefijo y número de cuenta.',
    explanation: [
      'El IBAN se usa en los pagos SEPA en euros, en los pagos desde el extranjero y en los pagos por QR; en Eslovaquia también en cualquier pago nacional. Los dígitos de control detectan la mayoría de las erratas antes de que salga el dinero.',
      'Las facturas checas suelen mostrar tanto el número de cuenta nacional como el IBAN; las eslovacas, el IBAN.'
    ],
    example: 'La cuenta checa 19-2000145399/0800 tiene el IBAN CZ65 0800 0000 1920 0014 5399. Los espacios solo facilitan la lectura.',
    match: ['\\bIBAN\\b']
  },
  'qr-payment': {
    term: 'Pago por QR',
    aka: 'QR Platba (SPAYD), PAY by square',
    definition:
      'Un pago por QR es un código QR en la factura que contiene el número de cuenta, el importe, el símbolo variable y otros datos del pago. El cliente lo escanea con la app de su banco y no teclea nada.',
    explanation: [
      'Los bancos checos usan el formato QR Platba (SPAYD) de la Asociación Bancaria Checa; los eslovacos, el formato PAY by square.',
      'El código no es un elemento obligatorio de la factura, pero agiliza el pago y evita erratas en el número de cuenta y el símbolo variable.'
    ],
    example: 'Una factura de 8.470 CZK lleva un código QR en la esquina. El cliente lo escanea, el banco rellena la cuenta, el importe y el símbolo variable, y él solo confirma.',
    match: ['pagos? (?:por|con|mediante) (?:código )?QR', 'PAY by square', 'SPAYD']
  },
  vies: {
    term: 'VIES',
    aka: 'VAT Information Exchange System, sistema de intercambio de información sobre el IVA',
    definition:
      'El VIES es el sistema de la Comisión Europea para comprobar si una empresa de otro país de la UE tiene un número de IVA válido para el comercio intracomunitario. A través de él los países de la UE intercambian también los datos de las declaraciones recapitulativas.',
    explanation: [
      'Antes de facturar con inversión del sujeto pasivo a una empresa de otro país de la UE, conviene comprobar su número de IVA en el VIES. Un número no válido significa que el cliente no está registrado a efectos del IVA.',
      'Guardar el resultado con fecha es una buena prueba de que el proveedor actuó de buena fe.'
    ],
    example: 'Un diseñador factura a una agencia austriaca. El VIES confirma que su número de IVA ATU12345678 es válido, así que el diseñador factura sin IVA checo.',
    match: ['\\bVIES\\b']
  },
  'exchange-rate': {
    term: 'Tipo de cambio a efectos del IVA',
    definition:
      'En una factura en moneda extranjera, la base imponible y el IVA se convierten al tipo de cambio que fija la Ley del IVA. Los sujetos pasivos checos usan el tipo del Banco Nacional Checo del día en que nace la obligación tributaria; los eslovacos, el del BCE o del Banco Nacional de Eslovaquia del día anterior.',
    explanation: [
      'República Checa: § 4(8) de la Ley del IVA; en lugar del tipo del ČNB puede usarse el último tipo publicado por el Banco Central Europeo. Eslovaquia: § 26(1), el tipo de referencia vigente el día anterior al nacimiento de la obligación tributaria.',
      'La factura puede estar en euros o en cualquier moneda, pero el IVA debe indicarse también en la moneda nacional.'
    ],
    example: 'Un sujeto pasivo checo factura 1.000 € sin IVA con fecha de operación imponible el 10 de marzo y un tipo del ČNB de 25,00 CZK/€ ese día. La base imponible es de 25.000 CZK y el 21 % de IVA son 5.250 CZK.',
    match: ['tipos? de cambio']
  },
  dic: {
    term: 'DIČ (número de identificación fiscal)',
    aka: 'daňové identifikační číslo',
    definition:
      'El DIČ es el número de identificación fiscal que asigna la administración tributaria. En la República Checa es CZ seguido de 8 a 10 dígitos y sirve como número de IVA; en Eslovaquia tiene 10 dígitos y el número de IVA es un IČ DPH aparte.',
    explanation: [
      'Tener DIČ no convierte a una empresa en sujeto pasivo del IVA: también lo tienen quienes están registrados solo a efectos del impuesto sobre la renta.',
      'El sujeto pasivo checo indica su propio DIČ en los documentos fiscales y, en las operaciones con otro sujeto pasivo, también el del cliente. El sujeto pasivo eslovaco indica el IČ DPH. La validez para el comercio en la UE se comprueba en el VIES.'
    ],
    example: 'Una sociedad checa con IČO 12345678 tiene el DIČ CZ12345678. Un autónomo eslovaco con DIČ 1023456789 recibe, al registrarse en el IVA, el IČ DPH SK1023456789.',
    match: ['\\bDIČ\\b']
  },
  ico: {
    term: 'IČO (número de identificación de la empresa)',
    aka: 'identifikační číslo osoby (CZ), identifikačné číslo organizácie (SK)',
    definition:
      'El IČO es el número de identificación de ocho dígitos de una empresa u otra organización en los registros públicos checos y eslovacos. Figura en las facturas y en todos los documentos comerciales.',
    explanation: [
      'Se asigna al constituir la sociedad o al iniciar la actividad y no cambia nunca. Puede consultarse en el registro checo ARES o en el registro eslovaco de personas jurídicas.',
      'El IČO identifica; no es un número fiscal. Para los impuestos se usan el DIČ y, en Eslovaquia, el IČ DPH.'
    ],
    example: 'En el software de facturación, al introducir el IČO del cliente se rellenan su nombre y su dirección a partir del registro.',
    match: ['\\bIČO\\b']
  },
  'flat-rate-expenses': {
    term: 'Gastos a tanto alzado',
    aka: 'výdajový paušál (CZ), paušálne výdavky (SK)',
    definition:
      'Los gastos a tanto alzado permiten a un autónomo deducir un porcentaje fijo de sus ingresos en lugar de los gastos reales. En Eslovaquia es el 60 % de los ingresos, como máximo 20.000 € al año; en la República Checa el porcentaje depende del tipo de actividad.',
    explanation: [
      'República Checa: el § 7(7) de la Ley del Impuesto sobre la Renta fija los porcentajes y el límite. Eslovaquia: § 6(10) de la Ley del Impuesto sobre la Renta.',
      'Ahorra llevar el registro de gastos, pero en un negocio con costes altos puede salir peor que los gastos reales.'
    ],
    example: 'Un desarrollador eslovaco con 30.000 € de ingresos aplica el 60 %, es decir 18.000 €. Con 40.000 € de ingresos serían 24.000 €, así que solo aplica el límite de 20.000 €.',
    match: ['gastos a tanto alzado']
  },

  // Czech terms.
  'taxable-supply-date': {
    term: 'DUZP (fecha de la operación imponible)',
    aka: 'datum uskutečnění zdanitelného plnění',
    definition:
      'El DUZP es el día en que un sujeto pasivo checo entregó los bienes o prestó el servicio, o recibió el pago si este llegó antes. Ese día nace la obligación de declarar el IVA, y de él depende a qué periodo impositivo pertenece la operación.',
    explanation: [
      'La obligación de declarar el IVA en la fecha de la operación, o en la de un pago anterior, la establece el § 20a de la Ley checa del IVA. El § 21 dice cuándo se realiza una operación: en los bienes normalmente con la entrega, en los servicios el día en que se prestan o en que se emite el documento fiscal, lo que ocurra antes.',
      'El documento fiscal debe emitirse en los 15 días siguientes al nacimiento de la obligación (§ 28(8)). El DUZP figura en él y no tiene por qué coincidir con la fecha de emisión.'
    ],
    example: 'Un fontanero termina un trabajo el 28 de marzo y emite la factura el 2 de abril. El DUZP es el 28 de marzo, así que el IVA va en la declaración de marzo.',
    match: ['\\bDUZP\\b', 'fechas? de la operación imponible']
  },
  'tax-document': {
    term: 'Documento fiscal (daňový doklad)',
    definition:
      'El documento fiscal es el documento que emite un sujeto pasivo checo por una operación imponible; el cliente lo necesita para deducir el IVA. Sus datos los fija el § 29 de la Ley checa del IVA.',
    explanation: [
      'Los tipos y la emisión los regulan los § 26 y § 28, el contenido el § 29. Entre ellos están el documento fiscal ordinario, el simplificado y el rectificativo.',
      'Los datos obligatorios incluyen el número de registro, el DIČ de ambas partes, la descripción, la fecha de emisión, el DUZP, la base imponible, el tipo y el IVA. Una factura que los contiene es un documento fiscal.'
    ],
    example: 'La factura de un sujeto pasivo titulada "Faktura – daňový doklad", con número, DUZP, el DIČ de ambas partes y un resumen del IVA por tipos, es un documento fiscal.',
    match: ['documentos? fiscal(?:es)?']
  },
  'simplified-tax-document': {
    term: 'Documento fiscal simplificado',
    aka: 'zjednodušený daňový doklad',
    definition:
      'El documento fiscal simplificado es un documento fiscal checo con menos datos, admitido cuando el total no supera 10.000 CZK. El ejemplo típico es el tique de una tienda.',
    explanation: [
      'Lo regula el § 30 de la Ley checa del IVA. No tiene que identificar al cliente, y el precio con IVA junto con el tipo puede sustituir a la base imponible y a la cuota de IVA.',
      'No puede usarse, por ejemplo, con inversión del sujeto pasivo ni en una entrega de bienes a otro país de la UE.'
    ],
    example: 'Una cafetería que es sujeto pasivo entrega un tique por un café y un pastel de 180 CZK con su DIČ, la fecha, el precio con IVA y el tipo.',
    match: ['documentos? fiscal(?:es)? simplificados?']
  },
  'control-statement': {
    term: 'Declaración de control (kontrolní hlášení)',
    aka: 'KH',
    definition:
      'La declaración de control es un informe checo del IVA que enumera los documentos fiscales emitidos y recibidos, y que la administración tributaria usa para cruzar las operaciones entre proveedores y clientes. Se presenta por vía electrónica junto con la declaración del IVA o cada mes.',
    explanation: [
      'La exige el § 101c de la Ley checa del IVA, con los plazos del § 101e: las personas físicas la presentan por el mismo periodo que la declaración del IVA, las personas jurídicas siempre cada mes, a más tardar el día 25 tras el periodo.',
      'Los documentos de más de 10.000 CZK con IVA se recogen uno a uno con el DIČ de la otra parte; los menores, en total. La presentación tardía o la falta de presentación se sancionan.'
    ],
    example: 'En octubre un sujeto pasivo emitió una factura de 60.000 CZK a otro sujeto pasivo y recibió una factura de alquiler de 24.200 CZK. Ambas van una a una en la declaración de control de octubre, que presenta antes del 25 de noviembre.',
    match: ['declaraci(?:ón|ones) de control', 'kontrolní hlášení']
  },
  'identified-person': {
    term: 'Persona identificada',
    aka: 'identifikovaná osoba',
    definition:
      'Una persona identificada es una empresa checa que no es sujeto pasivo del IVA pero está registrada a efectos del IVA por servicios o bienes de otros países de la UE. Debe declarar e ingresar el IVA de esas compras, pero no puede deducirlo.',
    explanation: [
      'Cuándo una empresa pasa a serlo lo establecen los § 6g a 6l de la Ley checa del IVA. Lo típico es que quien no es sujeto pasivo compre un servicio a una empresa de otro país de la UE (publicidad, software, servicios de plataformas) o le preste uno.',
      'Presenta declaración del IVA solo en los meses con una operación de este tipo, y una declaración recapitulativa si prestó el servicio. Sus facturas nacionales siguen sin IVA.'
    ],
    example: 'Quien no es sujeto pasivo compra publicidad por 2.000 CZK a una empresa irlandesa. Se convierte en persona identificada y declara e ingresa un 21 % de IVA, es decir 420 CZK.',
    match: ['personas? identificadas?']
  },
  'flat-tax': {
    term: 'Cuota fija (paušální daň)',
    aka: 'paušální režim',
    definition:
      'La cuota fija checa es un único pago mensual que cubre el impuesto sobre la renta, la seguridad social y el seguro de salud de un autónomo. Quienes están en el régimen no presentan declaración de la renta ni resúmenes para los seguros.',
    explanation: [
      'La regulan los § 2a y § 7a de la Ley checa del Impuesto sobre la Renta. Pueden acogerse los autónomos que no son sujetos pasivos del IVA y cuyos ingresos no superan el límite legal; el pago depende del tramo de ingresos y del tipo de actividad.',
      'La entrada se hace mediante comunicación a la administración tributaria. Los importes de los tramos cambian cada año; la calculadora de la cuota fija muestra los vigentes.'
    ],
    example: 'Una diseñadora que no es sujeto pasivo y cuyos ingresos están en el primer tramo paga cada mes un importe fijo a la administración tributaria y no presenta declaración al acabar el año.',
    match: ['cuotas? fijas?', 'paušální da[nň]']
  },
  isdoc: {
    term: 'ISDOC',
    definition:
      'ISDOC es el formato XML checo para facturas electrónicas, que lee la mayoría del software contable checo. Se usa entre empresas y en la administración pública.',
    explanation: [
      'Lo creó una asociación de fabricantes de software contable. El archivo se envía solo o integrado con el PDF (ISDOCX), de modo que la factura la pueden leer tanto las personas como los programas.',
      'A diferencia de Peppol, ISDOC es un formato de datos, no una red. La ley no lo impone.'
    ],
    example: 'Un cliente pide las facturas en ISDOC. El proveedor adjunta el archivo al correo con el PDF y el contable lo importa con un clic.',
    match: ['\\bISDOC\\b']
  },
  'unreliable-payer': {
    term: 'Sujeto pasivo no fiable',
    aka: 'nespolehlivý plátce',
    definition:
      'Un sujeto pasivo no fiable es un sujeto pasivo checo del IVA al que la administración tributaria ha marcado por incumplimientos graves de sus obligaciones de IVA. Quien le paga puede acabar respondiendo de su IVA no ingresado.',
    explanation: [
      'La calificación la regula el § 106a de la Ley checa del IVA y la responsabilidad del cliente el § 109. La lista de sujetos pasivos no fiables y de cuentas bancarias publicadas es pública en el registro del IVA.',
      'La responsabilidad también puede surgir por pagar, por encima del límite legal, a una cuenta que el sujeto pasivo no ha publicado. Antes de un pago importante conviene comprobar al proveedor en el registro.'
    ],
    example: 'Antes de pagar una factura de 150.000 CZK, una empresa comprueba al proveedor en el registro, ve que es no fiable e ingresa el IVA directamente en la administración tributaria del proveedor.',
    match: ['sujetos? pasivos? no fiables?']
  },
  'self-employed': {
    term: 'OSVČ (autónomo)',
    aka: 'osoba samostatně výdělečně činná',
    definition:
      'OSVČ es el término checo para una persona física que trabaja por cuenta propia, normalmente con una licencia de actividad. Paga ella misma su impuesto sobre la renta y los anticipos de la seguridad social y del seguro de salud.',
    explanation: [
      'Los ingresos de la actividad tributan según el § 7 de la Ley checa del Impuesto sobre la Renta. Los gastos pueden ser reales o a tanto alzado, o la persona puede optar por la cuota fija.',
      'Los anticipos mínimos de los seguros los fija la ley cada año, y al acabar el año la OSVČ presenta los resúmenes a la seguridad social y a la aseguradora de salud.'
    ],
    example: 'Una contable que trabaja con licencia de actividad es OSVČ. Paga los anticipos de los seguros cada mes y al acabar el año presenta la declaración de la renta y los resúmenes.',
    match: ['\\bOSVČ\\b']
  },
  'data-box': {
    term: 'Buzón de datos (datová schránka)',
    aka: 'ISDS',
    definition:
      'El buzón de datos es el buzón electrónico checo para documentos oficiales entre el Estado, las empresas y los ciudadanos. Un mensaje entregado en él tiene el mismo efecto que un correo certificado.',
    explanation: [
      'Las sociedades inscritas en el registro mercantil y los autónomos lo tienen creado por ley. Quien lo tiene presenta las declaraciones e informes tributarios por vía electrónica.',
      'La declaración del IVA o la declaración de control pueden enviarse por el buzón de datos como archivo XML o a través del portal tributario MOJE daně.'
    ],
    example: 'Un sujeto pasivo exporta la declaración del IVA en XML desde el software de facturación y la envía a la administración tributaria por su buzón de datos.',
    match: ['buz(?:ón|ones) de datos']
  },

  // Slovak terms.
  'delivery-date': {
    term: 'Fecha de entrega (dátum dodania)',
    definition:
      'La fecha de entrega es el día en que un sujeto pasivo eslovaco entregó los bienes o prestó el servicio. Ese día nace la obligación tributaria, y de él depende a qué periodo impositivo pertenece la operación.',
    explanation: [
      'Cuándo nace la obligación tributaria lo establece el § 19 de la Ley eslovaca del IVA. Si el sujeto pasivo recibe el pago antes de la operación, la obligación nace el día del pago.',
      'La factura debe emitirse en los 15 días siguientes a la operación o al pago (§ 73). La fecha de entrega figura en ella si es distinta de la fecha de emisión.'
    ],
    example: 'Un fontanero termina un trabajo el 28 de marzo y emite la factura el 2 de abril. La fecha de entrega es el 28 de marzo, así que el IVA va en la declaración de marzo.'
  },
  'ic-dph': {
    term: 'IČ DPH (número de IVA eslovaco)',
    aka: 'identifikačné číslo pre daň z pridanej hodnoty',
    definition:
      'El IČ DPH es el número de identificación a efectos del IVA eslovaco, que reciben los sujetos pasivos y las personas registradas según el § 7a. Es SK seguido de los diez dígitos del DIČ.',
    explanation: [
      'Lo asigna la administración tributaria al registrarse en el IVA (§ 4 y § 7a de la Ley eslovaca del IVA). Figura en las facturas y se usa en el comercio intracomunitario, donde el cliente lo comprueba en el VIES.',
      'DIČ e IČ DPH no son lo mismo: todo contribuyente tiene DIČ, solo los registrados en el IVA tienen IČ DPH.'
    ],
    example: 'Una sociedad con DIČ 2020123456 se registra en el IVA y recibe el IČ DPH SK2020123456, que a partir de entonces indica en sus facturas.',
    match: ['IČ DPH']
  },
  'sk-control-statement': {
    term: 'Declaración de control (kontrolný výkaz)',
    aka: 'KV DPH',
    definition:
      'El kontrolný výkaz es el informe eslovaco del IVA que enumera las facturas emitidas y recibidas, y que la administración tributaria usa para cruzar las operaciones entre proveedores y clientes. Se presenta por vía electrónica en cada periodo impositivo.',
    explanation: [
      'Lo exige el § 78a de la Ley eslovaca del IVA y se presenta por el mismo periodo que la declaración del IVA, en los 25 días siguientes a su final.',
      'Las facturas se recogen con el IČ DPH de la otra parte; los tiques de caja de poco importe, en total. La presentación tardía o la falta de presentación se sancionan.'
    ],
    example: 'En octubre un sujeto pasivo emitió una factura a otro sujeto pasivo y recibió una factura de alquiler. Ambas van en el kontrolný výkaz de octubre, que presenta antes del 25 de noviembre.',
    match: ['kontrolný výkaz']
  },
  'section-7a-registration': {
    term: 'Registro según el § 7a',
    aka: 'osoba registrovaná pre DPH podľa § 7a',
    definition:
      'El registro según el § 7a de la Ley eslovaca del IVA es para una empresa que no es sujeto pasivo pero recibe servicios de empresas de otros países de la UE o se los presta. Obtiene un IČ DPH y declara e ingresa el IVA de los servicios recibidos, pero no puede deducirlo.',
    explanation: [
      'El registro se hace antes de la primera operación de este tipo. Lo típico es que quien no es sujeto pasivo compre publicidad, software o servicios de plataformas en el extranjero, o preste un servicio a una empresa de otro país de la UE.',
      'Presenta declaración del IVA solo en los periodos con un servicio de este tipo, y una declaración recapitulativa si lo prestó. Sus facturas nacionales siguen sin IVA.'
    ],
    example: 'Quien no es sujeto pasivo compra publicidad por 100 € a una empresa irlandesa. Registrado según el § 7a, declara e ingresa un 23 % de IVA, es decir 23 €.',
    match: ['§\\s?7a']
  },
  'sk-e-invoicing-2027': {
    term: 'Facturación electrónica eslovaca desde 2027',
    aka: 'povinná elektronická fakturácia',
    definition:
      'A partir del 1 de enero de 2027, las facturas nacionales entre empresas en Eslovaquia deben ser facturas electrónicas estructuradas entregadas mediante servicios de entrega certificados, en la práctica la red Peppol. Un PDF enviado por correo ya no vale.',
    explanation: [
      'La obligación se añadió al § 85o de la Ley eslovaca del IVA mediante la Ley n.º 385/2025. La factura debe seguir la norma europea EN 16931, en la práctica Peppol BIS Billing 3.0 (UBL 2.1), emitirse en un plazo de 15 días y entregarse a través de un servicio de entrega certificado según el § 76a. Proveedor y cliente comunican cada uno los datos de la factura a la Dirección Financiera en un plazo de 5 días.',
      'Ya no hace falta el consentimiento del cliente para la factura electrónica. La obligación afecta a las facturas nacionales entre empresas; las facturas a consumidores no cambian.'
    ],
    example: 'Una contable factura su cuota mensual a una sociedad eslovaca. Desde enero de 2027 no envía la factura en PDF, sino a través de un servicio de entrega, y aparece directamente en el software contable del cliente.'
  },
  szco: {
    term: 'SZČO (autónomo eslovaco)',
    aka: 'samostatne zárobkovo činná osoba',
    definition:
      'SZČO es el término eslovaco para una persona física que trabaja por cuenta propia, normalmente con una licencia de actividad. Paga ella misma su impuesto sobre la renta y las cotizaciones a la seguridad social y al seguro de salud.',
    explanation: [
      'Los ingresos de la actividad tributan según el § 6 de la Ley eslovaca del Impuesto sobre la Renta. Los gastos pueden ser reales o a tanto alzado.',
      'La seguridad social se aplica cuando los ingresos del año anterior superan el umbral legal; el seguro de salud, desde el principio. La calculadora muestra las cotizaciones.'
    ],
    example: 'Un diseñador con licencia de actividad es SZČO. Al acabar el año presenta la declaración de la renta, aplica los gastos a tanto alzado y paga las cotizaciones según el resultado.',
    match: ['\\bSZČO\\b']
  }
};
