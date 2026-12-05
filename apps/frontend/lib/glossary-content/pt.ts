import type { GlossaryTexts } from './types';

/**
 * Portuguese (European) texts for every term. Shared terms explain both
 * countries; the Czech-only and Slovak-only terms explain their own country.
 */
export const PT: GlossaryTexts = {
  'vat-payer': {
    term: 'Sujeito passivo de IVA e não sujeito passivo',
    aka: 'plátce DPH (CZ), platiteľ DPH (SK)',
    definition:
      'Um sujeito passivo de IVA é uma empresa registada para efeitos de IVA: acrescenta IVA aos seus preços, entrega-o ao Estado e pode deduzir o IVA das suas compras. Um não sujeito passivo não acrescenta IVA aos preços e não pode deduzir nenhum.',
    explanation: [
      'República Checa: o registo passa a ser obrigatório quando o volume de negócios de um ano civil ultrapassa 2 000 000 CZK, a partir de 1 de janeiro do ano seguinte; acima de 2 536 500 CZK durante o ano, a partir do dia seguinte (§ 6 da Lei do IVA). Também é possível o registo voluntário.',
      'Eslováquia: o registo passa a ser obrigatório quando o volume de negócios de um ano civil ultrapassa 50 000 €, a partir de 1 de janeiro do ano seguinte; acima de 62 500 € durante o ano, a partir da operação com que o limite foi ultrapassado (§ 4 da Lei do IVA).',
      'Entre os dois fica a pessoa identificada (CZ) ou a pessoa registada nos termos do § 7a (SK): não é sujeito passivo de IVA, mas tem de declarar e pagar IVA sobre certos serviços vindos de outros países da UE.'
    ],
    example:
      'Uma designer checa que é sujeito passivo de IVA cobra 10 000 CZK por um logótipo, acrescenta 21% de IVA, ou seja 2100 CZK, e fatura 12 100 CZK. Se não fosse sujeito passivo, faturaria 10 000 CZK.',
    match: ['(?:não )?sujeitos? passivos? de IVA', 'não sujeitos? passivos?']
  },
  'vat-rate': {
    term: 'Taxa de IVA',
    definition:
      'A taxa de IVA é a percentagem aplicada ao valor tributável para obter o IVA. As taxas checas desde 1 de janeiro de 2024 são 21% e 12%; as eslovacas desde 1 de janeiro de 2025 são 23%, 19% e 5%. Algumas operações estão isentas.',
    explanation: [
      'A taxa aplicável é definida pelo § 47 da Lei do IVA checa e pelo § 27 da Lei do IVA eslovaca, com os respetivos anexos. A taxa normal aplica-se sempre que a lei não preveja uma taxa reduzida ou uma isenção.',
      'A fatura de um sujeito passivo indica a taxa de cada linha e um resumo do IVA por taxa. Na autoliquidação, o fornecedor não indica IVA; é o cliente que o calcula.'
    ],
    example: 'Sobre 500 CZK sem IVA, o IVA checo é de 105 CZK à taxa de 21% ou de 60 CZK à taxa de 12%. Sobre 100 € sem IVA, o IVA eslovaco é de 23 € à taxa de 23% ou de 5 € à taxa de 5%.',
    match: ['taxas? de IVA']
  },
  'tax-base': {
    term: 'Valor tributável (IVA)',
    definition:
      'O valor tributável é o montante sobre o qual se calcula o IVA: tudo o que o fornecedor recebeu ou vai receber pela operação, sem contar o próprio IVA.',
    explanation: [
      'O que nele se inclui é definido pelo § 36 da Lei do IVA checa e pelo § 22 da eslovaca. Os custos acessórios repercutidos no cliente, como o transporte ou a embalagem, fazem parte dele.',
      'Numa operação em moeda estrangeira, o valor tributável é convertido à taxa de câmbio prevista na Lei do IVA. Corrige-se com uma nota de crédito, nunca reescrevendo a fatura original.'
    ],
    example: 'Um carpinteiro cobra 20 000 CZK por uma mesa e 1000 CZK pela entrega, ambos sem IVA. O valor tributável é de 21 000 CZK e o IVA de 21% sobre ele é de 4410 CZK.',
    match: ['valor(?:es)? tributáve(?:l|is)']
  },
  invoice: {
    term: 'Fatura',
    aka: 'faktura (CZ), faktúra (SK)',
    definition:
      'Uma fatura é um documento com que um fornecedor cobra a um cliente bens ou serviços e pede o pagamento. A fatura de um sujeito passivo de IVA tem ainda de cumprir os requisitos da Lei do IVA.',
    explanation: [
      'Todas as empresas indicam nas faturas, como em todos os documentos comerciais, a sua denominação, a sede e o número de identificação (IČO) (§ 435 do Código Civil checo, § 3a do Código Comercial eslovaco).',
      'Na República Checa, um sujeito passivo emite um documento fiscal nos termos dos §§ 28 e 29 da Lei do IVA. Na Eslováquia, a própria fatura é o documento de IVA, emitida nos termos do § 71 com os elementos do § 74.',
      'Um não sujeito passivo emite a fatura sem IVA. A Lei do IVA não se lhe aplica, mas os elementos exigidos pelo direito comercial continuam a aplicar-se.'
    ],
    example:
      'Um programador freelancer que não é sujeito passivo de IVA fatura 30 000 CZK por um site. A fatura indica o nome, a morada e o IČO dele, os dados do cliente, o trabalho, o montante, a data de vencimento e a conta bancária.',
    match: ['\\bfaturas?\\b']
  },
  'invoice-number': {
    term: 'Número da fatura',
    definition:
      'O número da fatura identifica o documento de forma única dentro da série de quem o emite. Para um sujeito passivo de IVA é um elemento obrigatório e não se pode repetir dentro de uma série.',
    explanation: [
      'A Lei do IVA checa (§ 29(1)) exige um número de registo atribuído numa ou mais séries; a eslovaca (§ 74(1)) um número sequencial que identifique a fatura de forma única. O formato fica ao critério de quem emite.',
      'O número da fatura é muitas vezes usado como símbolo variável do pagamento, para que os pagamentos recebidos possam ser associados às faturas.'
    ],
    example: 'A série 2026001, 2026002, 2026003 … é válida. Duas faturas diferentes com o número 2026002 na mesma série não são.',
    match: ['números? d[ae] faturas?']
  },
  'advance-invoice': {
    term: 'Fatura de adiantamento',
    aka: 'fatura pró-forma, zálohová faktura',
    definition:
      'Uma fatura de adiantamento é um pedido de pagamento de um sinal antes da entrega dos bens ou da prestação dos serviços. Não é um documento de IVA; o sujeito passivo só emite esse documento quando o pagamento chega.',
    explanation: [
      'Um pagamento recebido antes da operação torna o IVA exigível no dia em que é recebido: § 20a(2) da Lei do IVA checa, § 19(4) da eslovaca. O sujeito passivo emite então um documento de IVA pelo pagamento recebido.',
      'Depois da entrega emite-se uma fatura final, onde se desconta o adiantamento. Um não sujeito passivo trata apenas do pagamento: primeiro uma fatura de adiantamento, depois a liquidação.'
    ],
    example:
      'Uma fotógrafa pede um sinal de 5000 CZK antes de um casamento e envia uma fatura de adiantamento. Quando o dinheiro chega, emite um documento fiscal por esse valor. Depois do casamento, fatura os 15 000 CZK totais menos os 5000 CZK já pagos.',
    match: ['faturas? de adiantamento', 'faturas? pró-?forma']
  },
  'credit-note': {
    term: 'Nota de crédito',
    aka: 'dobropis, opravný daňový doklad (CZ), opravná faktúra (SK)',
    definition:
      'Uma nota de crédito é um documento com que o fornecedor reduz um montante faturado antes, por exemplo após uma devolução, um desconto ou um erro. Para um sujeito passivo de IVA, corrige também o valor tributável e o IVA.',
    explanation: [
      'República Checa: a correção rege-se pelo § 42 da Lei do IVA e o documento fiscal de correção pelo § 45. Eslováquia: a alteração do valor tributável rege-se pelo § 25 e, nos termos do § 71(2), o documento de correção é ele próprio uma fatura.',
      'A nota de crédito remete para a fatura original e indica a diferença, não um novo total. A fatura original nunca é reescrita nem apagada.'
    ],
    example: 'Foram faturadas cadeiras por 12 100 CZK com IVA. O cliente devolve uma, por isso o fornecedor emite uma nota de crédito de −2420 CZK com IVA que remete para a fatura original.',
    match: ['notas? de crédito']
  },
  'reverse-charge': {
    term: 'Autoliquidação',
    aka: 'přenesená daňová povinnost (CZ), prenesenie daňovej povinnosti (SK), reverse charge',
    definition:
      'A autoliquidação é um regime em que é o cliente, e não o fornecedor, quem liquida o IVA. O fornecedor fatura sem IVA e o cliente calcula e declara o imposto, normalmente deduzindo-o ao mesmo tempo.',
    explanation: [
      'Dentro de um país aplica-se apenas às operações enumeradas na lei, como obras de construção ou resíduos, e só entre sujeitos passivos: §§ 92a a 92i da Lei do IVA checa (construção no § 92e), § 69(12) da eslovaca. O mesmo princípio aplica-se a serviços e bens entre empresas de países diferentes da UE.',
      'A fatura indica o número de IVA do cliente e uma menção de que o IVA é liquidado pelo cliente. As operações internas em autoliquidação entram na declaração de controlo.'
    ],
    example:
      'Uma empresa de construção faz uma obra para outro sujeito passivo por 100 000 CZK. Fatura 100 000 CZK sem IVA com a menção "daň odvede zákazník", e o cliente acrescenta 21% de IVA e declara-o.',
    match: ['autoliquidaç(?:ão|ões)']
  },
  'recapitulative-statement': {
    term: 'Declaração recapitulativa',
    aka: 'souhrnné hlášení (CZ), súhrnný výkaz (SK)',
    definition:
      'A declaração recapitulativa é uma comunicação às Finanças com as transmissões de bens e prestações de serviços a empresas de outros países da UE. Os dados são cruzados em toda a UE através do VIES.',
    explanation: [
      'República Checa: § 102 da Lei do IVA, entregue por via eletrónica nos 25 dias seguintes ao mês das operações. Eslováquia: § 80, entregue nos 25 dias seguintes ao mês ou, nas condições do § 80, por trimestre.',
      'Indica o número de IVA de cada cliente estrangeiro, o tipo de operação e o valor total do período. Sem operações para outros países da UE, não se entrega nenhuma.'
    ],
    example: 'Uma tradutora faturou em março a uma empresa alemã e a uma austríaca. Até 25 de abril entrega uma declaração recapitulativa com os dois números de IVA e os totais de março.',
    match: ['declaraç(?:ão|ões) recapitulativas?']
  },
  'vat-return': {
    term: 'Declaração de IVA',
    aka: 'přiznání k DPH (CZ), daňové priznanie k DPH (SK)',
    definition:
      'A declaração de IVA é o formulário em que o sujeito passivo indica, para cada período, o IVA liquidado e o IVA dedutível, e apura o imposto a pagar ou o excesso a recuperar.',
    explanation: [
      'República Checa: quem a entrega é definido pelo § 101 da Lei do IVA; a declaração é entregue por via eletrónica até ao 25.º dia após o período, e um prazo que termine ao fim de semana ou num feriado passa para o dia útil seguinte. Eslováquia: § 78, entregue nos 25 dias seguintes ao período, com o imposto pago no mesmo prazo.',
      'Juntamente com a declaração, o sujeito passivo entrega a declaração de controlo e, quando aplicável, a declaração recapitulativa.'
    ],
    example: 'Um sujeito passivo mensal entrega a declaração de setembro até 25 de outubro. IVA liquidado de 42 000 CZK menos deduções de 15 000 CZK dá 27 000 CZK a pagar.',
    match: ['declaraç(?:ão|ões) (?:periódicas? )?de IVA']
  },
  'tax-period': {
    term: 'Período de imposto (IVA)',
    definition:
      'O período de imposto é o intervalo de tempo abrangido por uma declaração de IVA: um mês civil ou, nas condições previstas na lei, um trimestre civil.',
    explanation: [
      'República Checa: o mês é a regra (§ 99 da Lei do IVA); o sujeito passivo pode passar a trimestral nos termos do § 99a, entre outras condições com um volume de negócios de no máximo 15 000 000 CZK no ano anterior, e tem de o comunicar às Finanças até ao fim de janeiro. As pessoas coletivas continuam a entregar a declaração de controlo todos os meses.',
      'Eslováquia: o período de imposto é definido pelo § 77 da Lei do IVA. O mês é a regra e quem cumpre as condições pode optar pelo trimestre.'
    ],
    example: 'Um sujeito passivo trimestral entrega a declaração de julho a setembro até 25 de outubro. Um sujeito passivo mensal entrega uma declaração por mês.',
    match: ['períodos? de imposto']
  },
  oss: {
    term: 'OSS',
    aka: 'One Stop Shop, balcão único',
    definition:
      'O OSS é um regime que permite a uma empresa declarar o IVA das vendas de bens e serviços a consumidores de outros países da UE numa única declaração no seu próprio país, em vez de se registar em cada país.',
    explanation: [
      'As vendas à distância a consumidores de outro país da UE são tributadas à taxa do país do cliente assim que é ultrapassado o limiar comum da UE. O OSS permite ao vendedor declarar e pagar esse IVA nas Finanças do seu país: §§ 110a a 110l da Lei do IVA checa, §§ 68 a 68b da eslovaca.',
      'A adesão é voluntária e feita por via eletrónica. A declaração OSS é trimestral e mostra o volume de negócios e o IVA de cada país em separado.'
    ],
    example: 'Uma loja online em Brno vende a consumidores na Eslováquia e na Polónia. Acima do limiar cobra IVA eslovaco e polaco e declara ambos numa única declaração OSS trimestral.',
    match: ['\\bOSS\\b', 'balcão único']
  },
  'e-invoice': {
    term: 'Fatura eletrónica',
    aka: 'e-fatura',
    definition:
      'Uma fatura eletrónica é uma fatura emitida e enviada por via eletrónica, em PDF ou como ficheiro estruturado (ISDOC, Peppol UBL). Uma fatura estruturada pode ser lida pelo software de contabilidade sem ser preciso voltar a escrever os dados.',
    explanation: [
      'As duas Leis do IVA equiparam a fatura eletrónica à fatura em papel e hoje permitem-na com o consentimento do cliente (§ 26(3) da lei checa, § 71(1) da eslovaca). Têm de ser garantidas a autenticidade da origem, a integridade do conteúdo e a legibilidade.',
      'Na Eslováquia, a partir de 1 de janeiro de 2027 as faturas internas entre empresas têm de ser faturas eletrónicas estruturadas, entregues através de serviços de entrega certificados, na prática a rede Peppol. Na República Checa as faturas estruturadas continuam a ser voluntárias.'
    ],
    example: 'Um fornecedor envia por e-mail uma fatura em PDF com um ficheiro ISDOC em anexo. O contabilista do cliente importa o ficheiro e os dados preenchem-se sozinhos.',
    match: ['faturas? eletrónicas?', 'e-faturas?']
  },
  peppol: {
    term: 'Peppol',
    definition:
      'O Peppol é uma rede internacional e um conjunto de normas para a troca de faturas eletrónicas e outros documentos comerciais entre empresas e entidades públicas. A fatura circula como ficheiro estruturado Peppol BIS (UBL) através de pontos de acesso certificados.',
    explanation: [
      'Emissor e destinatário aderem através do seu fornecedor de ponto de acesso e são encontrados por um identificador, normalmente o número de IVA ou o número da empresa. O Peppol BIS Billing 3.0 baseia-se na norma europeia EN 16931.',
      'Eslováquia: a partir de 1 de janeiro de 2027 as faturas B2B internas passam por serviços de entrega certificados, na prática a rede Peppol. República Checa: o Peppol é voluntário.'
    ],
    example: 'Uma empresa checa fatura a um cliente belga. Em vez de um PDF, envia a fatura pelo Peppol e ela aparece diretamente no sistema de contabilidade do cliente.',
    match: ['(?:rede )?\\bPeppol\\b']
  },
  'variable-symbol': {
    term: 'Símbolo variável',
    aka: 'variabilní symbol, VS',
    definition:
      'O símbolo variável é um número com até dez algarismos que o pagador indica numa transferência bancária para que o destinatário saiba o que está a ser pago. Numa fatura, é normalmente o número da fatura.',
    explanation: [
      'É uma convenção dos pagamentos internos checos e eslovacos; nenhuma lei fiscal o exige na fatura. Sem ele, é difícil associar os pagamentos recebidos.',
      'Os códigos QR de pagamento incluem o símbolo variável, para que o cliente não o tenha de escrever. Nos pagamentos SEPA segue na referência do pagamento.'
    ],
    example: 'A fatura 2026015 indica o símbolo variável 2026015. O cliente indica-o no pagamento e o software do fornecedor associa o pagamento à fatura.',
    match: ['símbolos? variáve(?:l|is)']
  },
  'due-date': {
    term: 'Data de vencimento',
    aka: 'datum splatnosti (CZ), dátum splatnosti (SK)',
    definition:
      'A data de vencimento é o dia até ao qual o cliente tem de pagar a fatura. Depois dela, o cliente entra em mora e o fornecedor pode exigir juros de mora.',
    explanation: [
      'República Checa: sem prazo acordado, o credor pode exigir o pagamento de imediato e o devedor tem de pagar sem demora injustificada (§ 1958(2) do Código Civil). Entre empresas, um prazo superior a 60 dias só vale se tiver sido expressamente acordado e não for manifestamente injusto para o credor (§ 1963).',
      'Eslováquia: entre empresas, o prazo acordado não pode ultrapassar 60 dias a contar da receção da fatura ou da prestação, conforme o que for mais tarde (§ 340a do Código Comercial).',
      'O pagamento é feito a tempo quando o dinheiro é creditado na conta do credor até à data de vencimento, e não quando o devedor o envia.'
    ],
    example: 'Uma fatura emitida a 1 de junho com 14 dias para pagar vence a 15 de junho. Se o dinheiro chegar a 18 de junho, o cliente está três dias atrasado.',
    match: ['datas? de vencimento']
  },
  'late-payment-interest': {
    term: 'Juros de mora',
    aka: 'úrok z prodlení (CZ), úrok z omeškania (SK)',
    definition:
      'Os juros de mora são o que o devedor paga além do valor da fatura por cada dia de atraso. Se as partes não acordaram uma taxa, aplica-se a taxa fixada por regulamento do governo.',
    explanation: [
      'O direito assenta no § 1970 do Código Civil checo e, nas obrigações comerciais, no § 369 do Código Comercial eslovaco.',
      'O credor não é obrigado a exigi-los; se quiser, indica o montante num lembrete ou numa fatura separada. Confirme o regulamento em vigor antes de fazer as contas.'
    ],
    example: 'Um cliente paga com 20 dias de atraso. O fornecedor envia um lembrete com os juros desses 20 dias sobre o valor em dívida.',
    match: ['juros de mora']
  },
  iban: {
    term: 'IBAN',
    aka: 'International Bank Account Number',
    definition:
      'O IBAN é o formato internacional do número de conta bancária, que começa por um código de país e dois algarismos de controlo. Os IBAN checos e eslovacos têm 24 caracteres: código do país, algarismos de controlo, código do banco, prefixo e número da conta.',
    explanation: [
      'O IBAN é usado nos pagamentos SEPA em euros, nos pagamentos do estrangeiro e nos pagamentos por QR; na Eslováquia também em todos os pagamentos internos. Os algarismos de controlo apanham a maioria dos erros de digitação antes de o dinheiro sair.',
      'As faturas checas indicam normalmente o número de conta nacional e o IBAN; as eslovacas, o IBAN.'
    ],
    example: 'A conta checa 19-2000145399/0800 tem o IBAN CZ65 0800 0000 1920 0014 5399. Os espaços servem apenas para facilitar a leitura.',
    match: ['\\bIBAN\\b']
  },
  'qr-payment': {
    term: 'Pagamento por QR',
    aka: 'QR Platba (SPAYD), PAY by square',
    definition:
      'O pagamento por QR é um código QR na fatura com o número de conta, o montante, o símbolo variável e outros dados do pagamento. O cliente lê-o na aplicação do banco e não tem de escrever nada.',
    explanation: [
      'Os bancos checos usam o formato QR Platba (SPAYD) da Associação Bancária Checa; os eslovacos, o formato PAY by square.',
      'O código não é um elemento obrigatório da fatura, mas acelera o pagamento e evita erros no número de conta e no símbolo variável.'
    ],
    example: 'Uma fatura de 8470 CZK tem um código QR no canto. O cliente lê-o, o banco preenche a conta, o montante e o símbolo variável, e ele só tem de confirmar.',
    match: ['pagamentos? (?:por|com) (?:código )?QR', 'PAY by square', '\\bSPAYD\\b']
  },
  vies: {
    term: 'VIES',
    aka: 'VAT Information Exchange System',
    definition:
      'O VIES é o sistema da Comissão Europeia para verificar se uma empresa de outro país da UE tem um número de IVA válido para o comércio intracomunitário. Os países da UE também trocam por ele os dados das declarações recapitulativas.',
    explanation: [
      'Antes de faturar em autoliquidação a uma empresa de outro país da UE, verifique o número de IVA dela no VIES. Um número inválido significa que o cliente não está registado para efeitos de IVA.',
      'Guardar o resultado datado é uma boa prova de que o fornecedor agiu de boa-fé.'
    ],
    example: 'Um designer fatura a uma agência austríaca. O VIES confirma que o número de IVA ATU12345678 é válido, por isso o designer fatura sem IVA checo.',
    match: ['\\bVIES\\b']
  },
  'exchange-rate': {
    term: 'Taxa de câmbio para efeitos de IVA',
    definition:
      'Numa fatura em moeda estrangeira, o valor tributável e o IVA são convertidos à taxa de câmbio fixada pela Lei do IVA. Os sujeitos passivos checos usam a taxa do Banco Nacional Checo do dia em que o imposto se torna exigível; os eslovacos, a taxa do BCE ou do Banco Nacional da Eslováquia do dia anterior.',
    explanation: [
      'República Checa: § 4(8) da Lei do IVA; em vez da taxa do ČNB pode usar-se a última taxa publicada pelo Banco Central Europeu. Eslováquia: § 26(1), a taxa de referência em vigor no dia anterior àquele em que o imposto se torna exigível.',
      'A fatura pode ser em euros ou em qualquer moeda, mas o IVA tem de ser indicado também na moeda nacional.'
    ],
    example: 'Um sujeito passivo checo fatura 1000 € sem IVA com DUZP a 10 de março e uma taxa do ČNB de 25,00 CZK/€ nesse dia. O valor tributável é de 25 000 CZK e o IVA de 21% é de 5250 CZK.',
    match: ['taxas? de câmbio']
  },
  dic: {
    term: 'DIČ (número fiscal)',
    aka: 'daňové identifikační číslo',
    definition:
      'O DIČ é o número de identificação fiscal atribuído pelas Finanças. Na República Checa é CZ seguido de 8 a 10 algarismos e serve de número de IVA; na Eslováquia tem 10 algarismos e o número de IVA é um IČ DPH separado.',
    explanation: [
      'Ter DIČ não torna uma empresa sujeito passivo de IVA: quem está registado para o imposto sobre o rendimento também tem um.',
      'Um sujeito passivo checo indica nos documentos fiscais o seu DIČ e, nas operações com outro sujeito passivo, também o do cliente. Um sujeito passivo eslovaco indica o IČ DPH. A validade para o comércio na UE verifica-se no VIES.'
    ],
    example: 'Uma sociedade checa com IČO 12345678 tem o DIČ CZ12345678. Um empresário em nome individual eslovaco com DIČ 1023456789 recebe, ao registar-se para efeitos de IVA, o IČ DPH SK1023456789.',
    match: ['\\bDIČ\\b']
  },
  ico: {
    term: 'IČO (número da empresa)',
    aka: 'identifikační číslo osoby (CZ), identifikačné číslo organizácie (SK)',
    definition:
      'O IČO é o número de identificação de oito algarismos de uma empresa ou outra organização nos registos públicos checos e eslovacos. Aparece nas faturas e em todos os documentos comerciais.',
    explanation: [
      'É atribuído quando a sociedade é constituída ou a atividade começa, e nunca muda. Pode ser consultado no registo checo ARES ou no registo eslovaco de pessoas coletivas.',
      'O IČO identifica; não é um número fiscal. Para os impostos usam-se o DIČ e, na Eslováquia, o IČ DPH.'
    ],
    example: 'No software de faturação, basta introduzir o IČO do cliente para o nome e a morada serem preenchidos a partir do registo.',
    match: ['\\bIČO\\b']
  },
  'flat-rate-expenses': {
    term: 'Despesas forfetárias',
    aka: 'výdajový paušál (CZ), paušálne výdavky (SK)',
    definition:
      'As despesas forfetárias permitem a um trabalhador independente deduzir uma percentagem fixa dos rendimentos em vez das despesas reais. Na Eslováquia são 60% dos rendimentos, no máximo 20 000 € por ano; na República Checa a percentagem depende do tipo de atividade.',
    explanation: [
      'República Checa: o § 7(7) da Lei do Imposto sobre o Rendimento fixa as percentagens e o limite. Eslováquia: § 6(10) da Lei do Imposto sobre o Rendimento.',
      'Poupa o registo das despesas, mas pode sair mais caro do que as despesas reais para uma atividade com custos elevados.'
    ],
    example: 'Um programador eslovaco com 30 000 € de rendimentos deduz 60%, ou seja 18 000 €. Com 40 000 € seriam 24 000 €, por isso deduz apenas o limite de 20 000 €.',
    match: ['despesas forfetárias']
  },

  // Czech terms.
  'taxable-supply-date': {
    term: 'DUZP (data da operação tributável)',
    aka: 'datum uskutečnění zdanitelného plnění',
    definition:
      'A DUZP é o dia em que um sujeito passivo checo entregou os bens ou prestou o serviço, ou recebeu o pagamento, se este chegou primeiro. Nesse dia o IVA torna-se exigível, e a data decide a que período de imposto pertence a operação.',
    explanation: [
      'A obrigação de declarar o IVA na data da operação, ou de um pagamento anterior, é fixada pelo § 20a da Lei do IVA checa. O § 21 diz quando a operação se realiza: nos bens, normalmente na entrega; nos serviços, no dia em que são prestados ou em que o documento fiscal é emitido, o que acontecer primeiro.',
      'O documento fiscal tem de ser emitido nos 15 dias seguintes ao dia em que o imposto se tornou exigível (§ 28(8)). A DUZP é indicada nele e não tem de coincidir com a data de emissão.'
    ],
    example: 'Um canalizador termina o trabalho a 28 de março e emite a fatura a 2 de abril. A DUZP é 28 de março, por isso o IVA entra na declaração de março.',
    match: ['\\bDUZP\\b', 'datas? da operação tributável']
  },
  'tax-document': {
    term: 'Documento fiscal (daňový doklad)',
    definition:
      'Um documento fiscal é o documento que um sujeito passivo checo emite por uma operação tributável; o cliente precisa dele para deduzir o IVA. Os elementos obrigatórios são fixados pelo § 29 da Lei do IVA checa.',
    explanation: [
      'Os tipos e a emissão regem-se pelos §§ 26 e 28, o conteúdo pelo § 29. Incluem o documento fiscal normal, o simplificado e o de correção.',
      'Os elementos obrigatórios incluem o número de registo, o DIČ das duas partes, a descrição, a data de emissão, a DUZP, o valor tributável, a taxa e o IVA. Uma fatura que os tenha é um documento fiscal.'
    ],
    example: 'A fatura de um sujeito passivo com o título "Faktura – daňový doklad", com número, DUZP, os dois DIČ e um resumo do IVA por taxa, é um documento fiscal.',
    match: ['documentos? fisca(?:l|is)']
  },
  'simplified-tax-document': {
    term: 'Documento fiscal simplificado',
    aka: 'zjednodušený daňový doklad',
    definition:
      'Um documento fiscal simplificado é um documento fiscal checo com menos elementos, permitido quando o total não ultrapassa 10 000 CZK. O talão de uma loja é o exemplo típico.',
    explanation: [
      'Rege-se pelo § 30 da Lei do IVA checa. Não tem de identificar o cliente, e o preço com IVA e a taxa podem substituir o valor tributável e o montante do IVA.',
      'Não pode ser usado, por exemplo, em autoliquidação nem numa entrega de bens a outro país da UE.'
    ],
    example: 'Um café que é sujeito passivo de IVA passa um talão de 180 CZK por um café e um bolo com o seu DIČ, a data, o preço com IVA e a taxa.',
    match: ['documentos? fisca(?:l|is) simplificados?']
  },
  'control-statement': {
    term: 'Declaração de controlo (kontrolní hlášení)',
    aka: 'KH',
    definition:
      'A declaração de controlo é uma declaração de IVA checa com os documentos fiscais emitidos e recebidos, que a administração fiscal usa para cruzar as operações entre fornecedores e clientes. É entregue por via eletrónica com a declaração periódica ou todos os meses.',
    explanation: [
      'É exigida pelo § 101c da Lei do IVA checa, com os prazos do § 101e: as pessoas singulares entregam-na para o mesmo período da declaração periódica, as pessoas coletivas sempre todos os meses, até ao 25.º dia após o período.',
      'Os documentos acima de 10 000 CZK com IVA são indicados um a um com o DIČ da outra parte; os mais pequenos, em total. A entrega tardia ou a falta de entrega dá multa.'
    ],
    example: 'Em outubro, um sujeito passivo emitiu uma fatura de 60 000 CZK a outro sujeito passivo e recebeu uma fatura de renda de 24 200 CZK. Ambas entram uma a uma na declaração de controlo de outubro, entregue até 25 de novembro.',
    match: ['declaraç(?:ão|ões) de controlo', 'kontrolní hlášení']
  },
  'identified-person': {
    term: 'Pessoa identificada',
    aka: 'identifikovaná osoba',
    definition:
      'Uma pessoa identificada é uma empresa checa que não é sujeito passivo de IVA, mas está registada para efeitos de IVA por causa de serviços ou bens de outros países da UE. Tem de declarar e pagar o IVA dessas compras, mas não o pode deduzir.',
    explanation: [
      'Quando uma empresa passa a sê-lo é definido pelos §§ 6g a 6l da Lei do IVA checa. Normalmente, um não sujeito passivo compra um serviço a uma empresa de outro país da UE (publicidade, software, serviços de plataformas) ou presta-lhe um serviço.',
      'Entrega declaração de IVA apenas nos meses com uma operação deste tipo, e uma declaração recapitulativa se prestou o serviço. As suas faturas internas continuam sem IVA.'
    ],
    example: 'Um não sujeito passivo compra 2000 CZK de publicidade a uma empresa irlandesa. Passa a ser pessoa identificada e declara e paga 21% de IVA, ou seja 420 CZK.',
    match: ['pessoas? identificadas?']
  },
  'flat-tax': {
    term: 'Imposto forfetário (paušální daň)',
    aka: 'paušální režim',
    definition:
      'O imposto forfetário checo é um pagamento mensal único que cobre o imposto sobre o rendimento, a segurança social e o seguro de saúde de um trabalhador independente. Quem está no regime não entrega declaração de rendimentos nem declarações aos seguros.',
    explanation: [
      'Rege-se pelos §§ 2a e 7a da Lei do Imposto sobre o Rendimento checa. Está aberto a trabalhadores independentes que não sejam sujeitos passivos de IVA e cujos rendimentos fiquem dentro do limite legal; o valor depende do escalão de rendimento e do tipo de atividade.',
      'A adesão faz-se por comunicação às Finanças. Os montantes dos escalões mudam todos os anos; a calculadora do imposto forfetário mostra os atuais.'
    ],
    example: 'Uma designer que não é sujeito passivo de IVA e cujos rendimentos estão no primeiro escalão paga todos os meses um montante fixo às Finanças e não entrega declaração no fim do ano.',
    match: ['imposto forfetário', 'paušální daň']
  },
  isdoc: {
    term: 'ISDOC',
    definition:
      'O ISDOC é o formato XML checo para faturas eletrónicas, lido pela maioria do software de contabilidade checo. É usado entre empresas e na administração pública.',
    explanation: [
      'Foi criado por uma associação de fabricantes de software de contabilidade. O ficheiro é enviado sozinho ou incorporado com o PDF (ISDOCX), para que pessoas e software possam ler a fatura.',
      'Ao contrário do Peppol, o ISDOC é um formato de dados, não uma rede. A lei não o impõe.'
    ],
    example: 'Um cliente pede as faturas em ISDOC. O fornecedor junta o ficheiro ao e-mail com o PDF e o contabilista importa-o com um clique.',
    match: ['\\bISDOCX?\\b']
  },
  'unreliable-payer': {
    term: 'Sujeito passivo não fiável',
    aka: 'nespolehlivý plátce',
    definition:
      'Um sujeito passivo não fiável é um sujeito passivo de IVA checo que as Finanças assinalaram por violações graves das suas obrigações de IVA. Quem lhe paga pode tornar-se responsável pelo IVA que ele não pagou.',
    explanation: [
      'A designação rege-se pelo § 106a da Lei do IVA checa e a responsabilidade do cliente pelo § 109. A lista de sujeitos passivos não fiáveis e das contas bancárias publicadas é pública no registo de IVA.',
      'A responsabilidade também pode surgir quando se paga, acima do limite legal, para uma conta que o sujeito passivo não publicou. Verifique o fornecedor no registo antes de um pagamento maior.'
    ],
    example: 'Antes de pagar uma fatura de 150 000 CZK, uma empresa verifica o fornecedor no registo, descobre que não é fiável e paga o IVA diretamente às Finanças do fornecedor.',
    match: ['sujeitos? passivos? não fiáve(?:l|is)']
  },
  'self-employed': {
    term: 'OSVČ (trabalhador independente)',
    aka: 'osoba samostatně výdělečně činná',
    definition:
      'OSVČ é o termo checo para o trabalhador independente, normalmente com uma licença de atividade (živnostenský list). Paga ele próprio o imposto sobre o rendimento e os adiantamentos da segurança social e do seguro de saúde.',
    explanation: [
      'Os rendimentos da atividade são tributados nos termos do § 7 da Lei do Imposto sobre o Rendimento checa. As despesas podem ser reais ou forfetárias, ou o trabalhador pode optar pelo imposto forfetário.',
      'Os adiantamentos mínimos dos seguros são fixados por lei todos os anos e, no fim do ano, o OSVČ entrega declarações à segurança social e à seguradora de saúde.'
    ],
    example: 'Uma contabilista que trabalha com licença de atividade é OSVČ. Paga todos os meses os adiantamentos dos seguros e, no fim do ano, entrega a declaração de rendimentos e as declarações aos seguros.',
    match: ['\\bOSVČ\\b']
  },
  'data-box': {
    term: 'Caixa de dados (datová schránka)',
    aka: 'ISDS',
    definition:
      'A caixa de dados é a caixa de correio eletrónica checa para documentos oficiais entre o Estado, as empresas e os cidadãos. Uma mensagem entregue nela tem o mesmo efeito que uma carta registada.',
    explanation: [
      'As sociedades inscritas no registo comercial e os trabalhadores independentes recebem uma por força da lei. Quem a tem entrega as declarações fiscais por via eletrónica.',
      'Uma declaração de IVA ou de controlo pode ser enviada pela caixa de dados como ficheiro XML ou pelo portal fiscal MOJE daně.'
    ],
    example: 'Um sujeito passivo exporta a declaração de IVA em XML a partir do software de faturação e envia-a às Finanças pela sua caixa de dados.',
    match: ['caixas? de dados', 'datová schránka']
  },

  // Slovak terms.
  'delivery-date': {
    term: 'Data de entrega (dátum dodania)',
    definition:
      'A data de entrega é o dia em que um sujeito passivo eslovaco entregou os bens ou prestou o serviço. Nesse dia o imposto torna-se exigível, e a data decide a que período de imposto pertence a operação.',
    explanation: [
      'Quando o imposto se torna exigível é definido pelo § 19 da Lei do IVA eslovaca. Se o sujeito passivo receber o pagamento antes da operação, o imposto torna-se exigível no dia do pagamento.',
      'A fatura tem de ser emitida nos 15 dias seguintes à operação ou ao pagamento (§ 73). A data de entrega é indicada nela se for diferente da data de emissão.'
    ],
    example: 'Um canalizador termina o trabalho a 28 de março e emite a fatura a 2 de abril. A data de entrega é 28 de março, por isso o IVA entra na declaração de março.'
  },
  'ic-dph': {
    term: 'IČ DPH (número de IVA eslovaco)',
    aka: 'identifikačné číslo pre daň z pridanej hodnoty',
    definition:
      'O IČ DPH é o número de identificação para efeitos de IVA eslovaco, atribuído aos sujeitos passivos de IVA e às pessoas registadas nos termos do § 7a. É SK seguido dos dez algarismos do DIČ.',
    explanation: [
      'As Finanças atribuem-no no registo para efeitos de IVA (§§ 4 e 7a da Lei do IVA eslovaca). Aparece nas faturas e é usado no comércio intracomunitário, onde o cliente o verifica no VIES.',
      'O DIČ e o IČ DPH não são a mesma coisa: todos os contribuintes têm DIČ, só os registados para efeitos de IVA têm IČ DPH.'
    ],
    example: 'Uma sociedade com o DIČ 2020123456 regista-se para efeitos de IVA e recebe o IČ DPH SK2020123456, que passa a indicar nas faturas.',
    match: ['IČ DPH']
  },
  'sk-control-statement': {
    term: 'Declaração de controlo (kontrolný výkaz)',
    aka: 'KV DPH',
    definition:
      'O kontrolný výkaz é a declaração de IVA eslovaca com as faturas emitidas e recebidas, que a administração fiscal usa para cruzar as operações entre fornecedores e clientes. É entregue por via eletrónica para cada período de imposto.',
    explanation: [
      'É exigido pelo § 78a da Lei do IVA eslovaca e entregue para o mesmo período da declaração de IVA, nos 25 dias seguintes ao seu fim.',
      'As faturas são indicadas com o IČ DPH da outra parte; os talões de caixa de pequeno valor, em total. A entrega tardia ou a falta de entrega dá multa.'
    ],
    example: 'Em outubro, um sujeito passivo emitiu uma fatura a outro sujeito passivo e recebeu uma fatura de renda. Ambas entram no kontrolný výkaz de outubro, entregue até 25 de novembro.',
    match: ['kontrolný výkaz']
  },
  'section-7a-registration': {
    term: 'Registo nos termos do § 7a',
    aka: 'osoba registrovaná pre DPH podľa § 7a',
    definition:
      'O registo nos termos do § 7a da Lei do IVA eslovaca destina-se a uma empresa que não é sujeito passivo de IVA, mas recebe serviços de empresas de outros países da UE ou lhes presta serviços. Recebe um IČ DPH e declara e paga o IVA dos serviços recebidos, mas não o pode deduzir.',
    explanation: [
      'O registo faz-se antes da primeira operação deste tipo. Normalmente, um não sujeito passivo compra publicidade, software ou serviços de plataformas no estrangeiro, ou presta um serviço a uma empresa de outro país da UE.',
      'Entrega declaração de IVA apenas nos períodos com um serviço deste tipo, e uma declaração recapitulativa se o prestou. As suas faturas internas continuam sem IVA.'
    ],
    example: 'Um não sujeito passivo compra 100 € de publicidade a uma empresa irlandesa. Registado nos termos do § 7a, declara e paga 23% de IVA, ou seja 23 €.',
    match: ['§\\s?7a\\b']
  },
  'sk-e-invoicing-2027': {
    term: 'Faturação eletrónica na Eslováquia a partir de 2027',
    aka: 'povinná elektronická fakturácia',
    definition:
      'A partir de 1 de janeiro de 2027, as faturas internas entre empresas na Eslováquia têm de ser faturas eletrónicas estruturadas, entregues através de serviços de entrega certificados, na prática a rede Peppol. Um PDF enviado por e-mail deixa de contar.',
    explanation: [
      'A obrigação foi acrescentada ao § 85o da Lei do IVA eslovaca pela Lei n.º 385/2025. A fatura tem de seguir a norma europeia EN 16931, na prática o Peppol BIS Billing 3.0 (UBL 2.1), ser emitida em 15 dias e entregue através de um serviço de entrega certificado nos termos do § 76a. Fornecedor e cliente comunicam cada um os dados da fatura à Direção de Finanças em 5 dias.',
      'Deixa de ser preciso o consentimento do cliente para a faturação eletrónica. A obrigação abrange as faturas internas entre empresas; as faturas a consumidores não mudam.'
    ],
    example: 'Uma contabilista fatura a uma empresa eslovaca a sua avença mensal. A partir de janeiro de 2027 envia a fatura não em PDF, mas através de um serviço de entrega, e ela aparece diretamente no software de contabilidade do cliente.'
  },
  szco: {
    term: 'SZČO (trabalhador independente eslovaco)',
    aka: 'samostatne zárobkovo činná osoba',
    definition:
      'SZČO é o termo eslovaco para o trabalhador independente, normalmente com uma licença de atividade (živnostenský list). Paga ele próprio o imposto sobre o rendimento e as contribuições para a segurança social e o seguro de saúde.',
    explanation: [
      'Os rendimentos da atividade são tributados nos termos do § 6 da Lei do Imposto sobre o Rendimento eslovaca. As despesas podem ser reais ou forfetárias.',
      'A segurança social aplica-se quando os rendimentos do ano anterior ultrapassam o limiar legal; o seguro de saúde aplica-se desde o início. A calculadora mostra as contribuições.'
    ],
    example: 'Um designer com licença de atividade é SZČO. No fim do ano entrega a declaração de rendimentos, deduz despesas forfetárias e paga as contribuições com base no resultado.',
    match: ['\\bSZČO\\b']
  }
};
