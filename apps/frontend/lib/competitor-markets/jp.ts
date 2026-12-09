/**
 * Japan: the invoicing apps sole traders and small firms there choose
 * between. freee請求書 and Money Forward come with the two big cloud
 * accounting suites, Misoca is Yayoi's, board is the project-based tool
 * small firms use. MakeLeaps was left out, it aims at larger teams.
 *
 * Money Forward's pages refuse automated reading; its cells come from its
 * own pages listed in `sources` as shown by search (December 2026). Re-read
 * them by hand before changing the date.
 */
import type { CompetitorMarket, MarketText } from './types';
import { BILLANTA, LABELS, SUITS_US, SWITCH_TAIL, notStated, pick, t, entry } from './north-shared';

const LOCAL = 'ja' as const;
const NS = notStated(LOCAL);
const p = (x: Parameters<typeof pick>[0]) => pick(x, LOCAL);
const yes = t('Yes', 'Ano', 'Áno', '対応');

const exportStep = (name: string): MarketText =>
  t(
    `Export your invoices and customers from ${name} to CSV or Excel, if your plan allows it.`,
    `Vyexportujte faktury a odběratele z ${name} do CSV nebo Excelu, pokud to váš tarif umožňuje.`,
    `Vyexportujte faktúry a odberateľov z ${name} do CSV alebo Excelu, ak to váš plán umožňuje.`,
    `${name}から請求書と取引先をCSVまたはExcelで書き出します（ご利用のプランで可能な場合）。`
  );
const switchSteps = (name: string) => [exportStep(name), ...SWITCH_TAIL.map(p)];

const foreignCurrency = t(
  'You bill clients abroad in their currency and want the consumption tax shown in yen on the same invoice.',
  'Fakturujete klientům v zahraničí v jejich měně a chcete mít spotřební daň na téže faktuře i v jenech.',
  'Fakturujete klientom v zahraničí v ich mene a chcete mať spotrebnú daň na tej istej faktúre aj v jenoch.',
  '海外の取引先に外貨で請求し、同じ請求書に消費税額を円でも載せたい場合。'
);

const japaneseEverywhere = t(
  'You want prices in yen and the whole app and support in Japanese.',
  'Chcete ceny v jenech a celou aplikaci i podporu v japonštině.',
  'Chcete ceny v jenoch a celú aplikáciu aj podporu v japončine.',
  '料金を円で払い、アプリもサポートもすべて日本語で使いたい場合。'
);

export const market: CompetitorMarket = {
  country: 'JP',
  comparedAt: '2026-12',
  currency: 'JPY',
  brands: [
    {
      key: 'freee',
      name: 'freee請求書',
      pricingUrl: 'https://www.freee.co.jp/invoice/pricing/',
      sources: [
        'https://www.freee.co.jp/invoice/pricing/',
        'https://www.freee.co.jp/invoice/',
        'https://www.freee.co.jp/invoice/free/',
        'https://www.freee.co.jp/invoice/advance/features/'
      ],
      page: {
        lead: t(
          'freee請求書 is the invoicing app from freee, which also makes the freee会計 accounting software. Its free plan has no cap on invoices, and the Advance plan adds bank feeds with automatic payment matching. Billanta is a lighter invoicing app with AI and voice included, but without bookkeeping.',
          'freee請求書 je fakturační aplikace od firmy freee, která dělá i účetní software freee会計. Bezplatný tarif nemá limit faktur a tarif Advance přidává napojení na banku s automatickým párováním plateb. Billanta je jednodušší fakturační aplikace s AI a hlasem v ceně, ale bez účetnictví.',
          'freee請求書 je fakturačná aplikácia od firmy freee, ktorá robí aj účtovný softvér freee会計. Bezplatný plán nemá limit faktúr a plán Advance pridáva napojenie na banku s automatickým párovaním platieb. Billanta je jednoduchšia fakturačná aplikácia s AI a hlasom v cene, ale bez účtovníctva.',
          'freee請求書は、会計ソフトfreee会計を提供するfreeeの請求書サービスです。無料プランは発行数の上限がなく、アドバンスプランでは口座連携と自動の入金消込が使えます。Billantaは会計機能を持たない請求書専用のサービスで、AIと音声入力が料金に含まれます。'
        ),
        suitsUs: [
          p(SUITS_US.aiAndVoice),
          p(SUITS_US.history),
          foreignCurrency
        ],
        suitsThem: [
          t(
            'You want a free plan with no cap on invoices; Billanta’s free plan stops at 10 documents a month.',
            'Chcete bezplatný tarif bez limitu faktur; ten Billanty končí na 10 dokladech měsíčně.',
            'Chcete bezplatný plán bez limitu faktúr; ten Billanty končí na 10 dokladoch mesačne.',
            '発行数に上限のない無料プランを使いたい場合（Billantaの無料プランは月10件まで）。'
          ),
          t(
            'You already use freee会計 and want bank feeds, automatic matching, postal mailing and the Electronic Books Act covered in one place.',
            'Už používáte freee会計 a chcete napojení na banku, automatické párování, odesílání poštou a splnění zákona o elektronickém uchovávání na jednom místě.',
            'Už používate freee会計 a chcete napojenie na banku, automatické párovanie, odosielanie poštou a splnenie zákona o elektronickom uchovávaní na jednom mieste.',
            'すでにfreee会計を使っていて、口座連携・自動消込・郵送代行・電子帳簿保存法対応をまとめて済ませたい場合。'
          ),
          t(
            'You want a native mobile app, prices in yen and everything in Japanese.',
            'Chcete nativní mobilní aplikaci, ceny v jenech a vše v japonštině.',
            'Chcete natívnu mobilnú aplikáciu, ceny v jenoch a všetko v japončine.',
            'スマホアプリ、円建ての料金、すべて日本語の環境を求める場合。'
          )
        ],
        switchSteps: switchSteps('freee請求書')
      }
    },
    {
      key: 'moneyforward',
      name: 'マネーフォワード クラウド請求書',
      pricingUrl: 'https://biz.moneyforward.com/invoice/price/individual/',
      sources: [
        'https://biz.moneyforward.com/invoice/price/individual/',
        'https://biz.moneyforward.com/invoice/faq/',
        'https://biz.moneyforward.com/invoice/function/',
        'https://biz.moneyforward.com/support/invoice/faq/invoice/invoice001.html',
        'https://biz.moneyforward.com/support/plan/news/20250203.html',
        'https://biz.moneyforward.com/support/invoice/guide/document-send/doc02.html',
        'https://biz.moneyforward.com/support/plan/news/20261201.html'
      ],
      page: {
        lead: t(
          'Money Forward Cloud Invoice comes with Money Forward’s cloud plans for sole traders, next to its bookkeeping. It sends invoices over Peppol and mails paper copies, but bills only in yen and counts customers on its cheaper plans. Billanta focuses on invoicing, with AI and voice on every plan.',
          'Money Forward Cloud Invoice je součástí cloudových tarifů Money Forward pro OSVČ, vedle jeho účetnictví. Posílá faktury přes Peppol a papírové kopie poštou, ale fakturuje jen v jenech a v levnějších tarifech počítá odběratele. Billanta se soustředí na fakturaci, s AI a hlasem v každém tarifu.',
          'Money Forward Cloud Invoice je súčasťou cloudových plánov Money Forward pre živnostníkov, popri jeho účtovníctve. Posiela faktúry cez Peppol a papierové kópie poštou, ale fakturuje len v jenoch a v lacnejších plánoch počíta odberateľov. Billanta sa sústreďuje na fakturáciu, s AI a hlasom v každom pláne.',
          'マネーフォワード クラウド請求書は、個人事業主向けのマネーフォワード クラウドのプランに会計と一緒に含まれています。Peppolでの送信や郵送代行に対応する一方、請求は円のみで、安いプランでは取引先数に上限があります。Billantaは請求書に絞ったサービスで、AIと音声入力は全プランで使えます。'
        ),
        suitsUs: [
          p(SUITS_US.freeNoCustomerLimit),
          p(SUITS_US.aiAndVoice),
          foreignCurrency,
          p(SUITS_US.history)
        ],
        suitsThem: [
          t(
            'You want bookkeeping in the same subscription; Money Forward’s plans for sole traders include its cloud accounting.',
            'Chcete účetnictví v tomtéž předplatném; tarify Money Forward pro OSVČ zahrnují jeho cloudové účetnictví.',
            'Chcete účtovníctvo v tom istom predplatnom; plány Money Forward pre živnostníkov zahŕňajú jeho cloudové účtovníctvo.',
            '同じ契約で会計まで済ませたい場合（個人事業主向けプランにクラウド会計を含む）。'
          ),
          t(
            'You need to send invoices over Peppol, have paper invoices mailed for you and keep copies under the Electronic Books Act.',
            'Potřebujete posílat faktury přes Peppol, nechat za sebe odesílat papírové faktury poštou a uchovávat kopie podle zákona o elektronickém uchovávání.',
            'Potrebujete posielať faktúry cez Peppol, nechať za seba odosielať papierové faktúry poštou a uchovávať kópie podľa zákona o elektronickom uchovávaní.',
            'Peppolでの送信、郵送代行、電子帳簿保存法に沿った控えの保存が必要な場合。'
          ),
          japaneseEverywhere
        ],
        switchSteps: switchSteps('マネーフォワード クラウド請求書')
      }
    },
    {
      key: 'misoca',
      name: 'Misoca',
      pricingUrl: 'https://www.yayoi-kk.co.jp/products/misoca/price/',
      sources: [
        'https://www.yayoi-kk.co.jp/products/misoca/price/',
        'https://www.yayoi-kk.co.jp/seikyusho/',
        'https://www.yayoi-kk.co.jp/seikyusho/function/invoice/',
        'https://www.yayoi-kk.co.jp/seikyusho/function/management/',
        'https://www.yayoi-kk.co.jp/seikyusho/function/sending/'
      ],
      page: {
        lead: t(
          'Misoca is Yayoi’s invoicing app for sole traders and small firms, with a free plan of 10 invoices a month, mobile apps and a link to Yayoi accounting. Billanta has a similar free allowance and adds AI receipt reading and invoicing by voice.',
          'Misoca je fakturační aplikace firmy Yayoi pro OSVČ a malé firmy, s bezplatným tarifem na 10 faktur měsíčně, mobilními aplikacemi a propojením s účetnictvím Yayoi. Billanta má podobný bezplatný limit a přidává AI čtení účtenek a fakturaci hlasem.',
          'Misoca je fakturačná aplikácia firmy Yayoi pre živnostníkov a malé firmy, s bezplatným plánom na 10 faktúr mesačne, mobilnými aplikáciami a prepojením s účtovníctvom Yayoi. Billanta má podobný bezplatný limit a pridáva AI čítanie bločkov a fakturáciu hlasom.',
          'Misocaは弥生が提供する個人事業主・小規模法人向けの請求書サービスで、月10通までの無料プラン、スマホアプリ、弥生会計との連携があります。Billantaも同程度の無料枠があり、AIによるレシート読み取りと音声での請求書作成が加わります。'
        ),
        suitsUs: [
          p(SUITS_US.aiAndVoice),
          foreignCurrency,
          p(SUITS_US.history)
        ],
        suitsThem: [
          t(
            'You want a native iPhone or Android app rather than a web app on your home screen.',
            'Chcete nativní aplikaci pro iPhone nebo Android, ne webovou aplikaci na ploše.',
            'Chcete natívnu aplikáciu pre iPhone alebo Android, nie webovú aplikáciu na ploche.',
            'ホーム画面に置くWebアプリではなく、iPhone・Androidのネイティブアプリを使いたい場合。'
          ),
          t(
            'You want paper invoices mailed for you and copies kept under the Electronic Books Act; Billanta does neither.',
            'Chcete, aby za vás někdo posílal papírové faktury poštou a kopie se uchovávaly podle zákona o elektronickém uchovávání; Billanta nedělá ani jedno.',
            'Chcete, aby za vás papierové faktúry niekto odoslal poštou a kópie sa uchovávali podľa zákona o elektronickom uchovávaní; Billanta nerobí ani jedno.',
            '郵送代行と電子帳簿保存法に沿った控えの保存を使いたい場合（Billantaはどちらも非対応）。'
          ),
          t(
            'You keep your books in Yayoi and want invoices to flow straight into it.',
            'Vedete účetnictví v Yayoi a chcete, aby do něj faktury šly rovnou.',
            'Vediete účtovníctvo v Yayoi a chcete, aby doň faktúry išli priamo.',
            '弥生会計で帳簿をつけていて、請求書をそのまま連携したい場合。'
          )
        ],
        switchSteps: switchSteps('Misoca')
      }
    },
    {
      key: 'board',
      name: 'board',
      pricingUrl: 'https://the-board.jp/helps/help_about_price/',
      sources: [
        'https://the-board.jp/helps/help_about_price/',
        'https://the-board.jp/',
        'https://the-board.jp/helps/faq_for_personal/',
        'https://the-board.jp/helps/help-peppol-send/',
        'https://the-board.jp/movies/tutorial-invoice-timing-periodical/',
        'https://the-board.jp/helps/tips_what_features_are_available_for_credit_management/'
      ],
      page: {
        lead: t(
          'board is built for small firms that track quotes, orders, invoices and payments per project. It has no free plan and bills monthly; foreign currencies are a paid add-on. Billanta is a simpler invoicing app with a free plan and AI included.',
          'board je stavěný pro malé firmy, které vedou nabídky, objednávky, faktury a platby po zakázkách. Nemá bezplatný tarif a účtuje měsíčně; cizí měny jsou placený doplněk. Billanta je jednodušší fakturační aplikace s bezplatným tarifem a AI v ceně.',
          'board je stavaný pre malé firmy, ktoré vedú cenové ponuky, objednávky, faktúry a platby po zákazkách. Nemá bezplatný plán a účtuje mesačne; cudzie meny sú platený doplnok. Billanta je jednoduchšia fakturačná aplikácia s bezplatným plánom a AI v cene.',
          'boardは、見積・受注・請求・入金を案件ごとに管理する小規模企業向けのサービスです。無料プランはなく月払いのみで、外貨は有料オプションです。Billantaは無料プランとAIを備えた、よりシンプルな請求書サービスです。'
        ),
        suitsUs: [
          t(
            'You want a free plan; board offers only a 30-day trial.',
            'Chcete bezplatný tarif; board nabízí jen 30denní zkušební verzi.',
            'Chcete bezplatný plán; board ponúka len 30-dňovú skúšobnú verziu.',
            '無料プランを使いたい場合（boardは30日間のトライアルのみ）。'
          ),
          p(SUITS_US.aiAndVoice),
          t(
            'You invoice in foreign currencies and do not want a monthly add-on for it.',
            'Fakturujete v cizích měnách a nechcete za to platit měsíční doplněk.',
            'Fakturujete v cudzích menách a nechcete za to platiť mesačný doplnok.',
            '外貨で請求するのに、月額オプションを追加したくない場合。'
          )
        ],
        suitsThem: [
          t(
            'You manage quotes, orders, projects and expected sales in one place, not just invoices.',
            'Chcete na jednom místě nabídky, objednávky, zakázky a očekávané tržby, ne jen faktury.',
            'Chcete na jednom mieste cenové ponuky, objednávky, zákazky a očakávané tržby, nie len faktúry.',
            '請求書だけでなく、見積・受注・案件・売上見込みをまとめて管理したい場合。'
          ),
          t(
            'You need Peppol sending, postal mailing and the Electronic Books Act covered today.',
            'Potřebujete už dnes odesílání přes Peppol, odeslání poštou a splnění zákona o elektronickém uchovávání.',
            'Potrebujete už dnes odosielanie cez Peppol, odoslanie poštou a splnenie zákona o elektronickom uchovávaní.',
            'Peppol送信、郵送代行、電子帳簿保存法への対応が今すぐ必要な場合。'
          ),
          t(
            'Your accountant uses freee, Money Forward, Yayoi or Kanjo Bugyo and you want a ready-made link to it.',
            'Váš účetní používá freee, Money Forward, Yayoi nebo Kanjo Bugyo a chcete hotové propojení.',
            'Váš účtovník používa freee, Money Forward, Yayoi alebo Kanjo Bugyo a chcete hotové prepojenie.',
            '税理士がfreee・マネーフォワード・弥生・勘定奉行を使っていて、既存の連携を使いたい場合。'
          )
        ],
        switchSteps: switchSteps('board')
      }
    }
  ],
  rows: [
    {
      key: 'free',
      label: p(LABELS.free),
      cells: {
        billanta: p(BILLANTA.free),
        freee: t('Yes, unlimited invoices, 1–3 users', 'Ano, faktury bez omezení, 1–3 uživatelé', 'Áno, faktúry bez obmedzenia, 1–3 používatelia', 'あり（発行数無制限、ユーザー1〜3人）'),
        moneyforward: t('Free while you have up to 3 customers', 'Zdarma, dokud máte nejvýš 3 odběratele', 'Zadarmo, kým máte najviac 3 odberateľov', '取引先3件まで無料'),
        misoca: t(
          '10 invoices/mo; quotes and delivery notes unlimited',
          '10 faktur/měs.; nabídky a dodací listy bez omezení',
          '10 faktúr/mes.; cenové ponuky a dodacie listy bez obmedzenia',
          '請求書は月10通まで。見積書・納品書は無制限'
        ),
        board: t('No, 30-day trial', 'Ne, 30denní zkušební verze', 'Nie, 30-dňová skúšobná verzia', 'なし（30日間の無料トライアル）')
      },
      good: ['freee']
    },
    {
      key: 'entry',
      label: p(LABELS.entry),
      cells: {
        billanta: p(entry('EUR')),
        freee: t('¥1,980/mo, yearly billing (Standard)', '1 980 ¥/měs. při ročním placení (Standard)', '1 980 ¥/mes. pri ročnej platbe (Standard)', '月1,980円（スタンダード、年払い）'),
        moneyforward: t(
          '¥900/mo, yearly billing (Personal Mini, up to 15 customers)',
          '900 ¥/měs. při ročním placení (Personal Mini, nejvýš 15 odběratelů)',
          '900 ¥/mes. pri ročnej platbe (Personal Mini, najviac 15 odberateľov)',
          '月900円（パーソナルミニ、年払い、取引先15件まで）'
        ),
        misoca: t(
          '¥8,800/yr (Plan 15: 15 invoices/mo); first year free if you apply by 31 Mar 2027',
          '8 800 ¥/rok (Plan 15: 15 faktur/měs.); první rok zdarma při přihlášení do 31. 3. 2027',
          '8 800 ¥/rok (Plan 15: 15 faktúr/mes.); prvý rok zadarmo pri prihlásení do 31. 3. 2027',
          '年8,800円（プラン15：月15通）。2027年3月31日までの申込で初年度無料'
        ),
        board: t(
          '¥1,200/mo (Personal, sole traders only, monthly billing)',
          '1 200 ¥/měs. (Personal, jen pro OSVČ, měsíční platba)',
          '1 200 ¥/mes. (Personal, len pre živnostníkov, mesačná platba)',
          '月1,200円（Personal、個人事業主のみ、月払い）'
        )
      },
      good: []
    },
    {
      key: 'qualified',
      label: t('Qualified invoice (インボイス制度)', 'Kvalifikovaná faktura (インボイス制度)', 'Kvalifikovaná faktúra (インボイス制度)', '適格請求書（インボイス制度）'),
      cells: {
        billanta: t(
          'Yes: T number checked, tax per rate rounded down once per invoice, 8 % reduced-rate mark',
          'Ano: kontrola čísla T, daň za každou sazbu zaokrouhlená dolů jednou za fakturu, označení snížené sazby 8 %',
          'Áno: kontrola čísla T, daň za každú sadzbu zaokrúhlená nadol raz za faktúru, označenie zníženej sadzby 8 %',
          '対応：登録番号（T＋13桁）をチェック、税率ごとに請求書単位で1回切り捨て、軽減税率（8％）の記号と注記'
        ),
        freee: yes,
        moneyforward: t('Yes, once you enter your registration number', 'Ano, po zadání registračního čísla', 'Áno, po zadaní registračného čísla', '対応（登録番号を設定）'),
        misoca: t('Yes, tax totals per rate', 'Ano, součty daně podle sazeb', 'Áno, súčty dane podľa sadzieb', '対応（税率ごとの消費税額を自動集計）'),
        board: t('Yes, qualified credit notes too', 'Ano, i opravné doklady (適格返還請求書)', 'Áno, aj opravné doklady (適格返還請求書)', '対応（適格返還請求書も）')
      },
      good: ['billanta', 'freee', 'moneyforward', 'misoca', 'board']
    },
    {
      key: 'denchoho',
      label: t('Electronic Books Act (電子帳簿保存法)', 'Zákon o elektronickém uchovávání (電子帳簿保存法)', 'Zákon o elektronickom uchovávaní (電子帳簿保存法)', '電子帳簿保存法'),
      cells: {
        billanta: t(
          'Not covered: issued invoices are kept, but the Act’s search and storage rules are not built in',
          'Neřeší: vystavené faktury se uchovávají, ale požadavky zákona na vyhledávání a ukládání nejsou zabudované',
          'Nerieši: vystavené faktúry sa uchovávajú, ale požiadavky zákona na vyhľadávanie a ukladanie nie sú zabudované',
          '非対応：発行した請求書は保存されますが、法の検索・保存要件には対応していません'
        ),
        freee: yes,
        moneyforward: t('Yes, together with MF Cloud Box', 'Ano, spolu s MF Cloud Box', 'Áno, spolu s MF Cloud Box', '対応（マネーフォワード クラウドBoxと連携）'),
        misoca: t(
          'Yes, issued copies stored with search',
          'Ano, kopie vystavených dokladů se ukládají s vyhledáváním',
          'Áno, kópie vystavených dokladov sa ukladajú s vyhľadávaním',
          '対応（発行控えを自動保存、検索要件に対応）'
        ),
        board: t('Yes, for documents you issue', 'Ano, pro vystavené doklady', 'Áno, pre vystavené doklady', '対応（自社発行書類の保存）')
      },
      good: ['freee', 'moneyforward', 'misoca', 'board']
    },
    {
      key: 'mailing',
      label: t('Postal mailing service (郵送代行)', 'Odeslání poštou za vás (郵送代行)', 'Odoslanie poštou za vás (郵送代行)', '郵送代行'),
      cells: {
        billanta: t('No', 'Ne', 'Nie', 'なし'),
        freee: t(
          'Paid plans; price per letter not on the price list',
          'Placené tarify; cena za dopis v ceníku není',
          'Platené plány; cena za list v cenníku nie je',
          '有料プラン（1通あたりの料金は料金表に記載なし）'
        ),
        moneyforward: t(
          '¥210 per letter excl. tax, ordinary mail, up to 6 pages',
          '210 ¥ za dopis bez daně, obyčejná pošta, max. 6 stran',
          '210 ¥ za list bez dane, obyčajná pošta, max. 6 strán',
          '1通210円（税抜）、普通郵便、6ページまで'
        ),
        misoca: t('¥210 per letter excl. tax, paid plans', '210 ¥ za dopis bez daně, placené tarify', '210 ¥ za list bez dane, platené plány', '1通210円（税抜）、有料プラン'),
        board: t(
          '¥195 per letter incl. tax and postage, up to 6 pages',
          '195 ¥ za dopis vč. daně a poštovného, max. 6 stran',
          '195 ¥ za list vrátane dane a poštovného, max. 6 strán',
          '1通195円（税込・切手代込）、6ページまで'
        )
      },
      good: ['moneyforward', 'misoca', 'board']
    },
    {
      key: 'bank',
      label: p(LABELS.bank),
      cells: {
        billanta: p(BILLANTA.bank),
        freee: t(
          'Bank feed with automatic matching on Advance (¥10,000/mo); manual otherwise',
          'Napojení na banku s automatickým párováním v tarifu Advance (10 000 ¥/měs.); jinak ručně',
          'Napojenie na banku s automatickým párovaním v pláne Advance (10 000 ¥/mes.); inak ručne',
          'アドバンス（月10,000円）で口座連携と自動消込。それ以外は手動'
        ),
        moneyforward: t(
          'Manual; bank feeds are in MF Cloud Accounting',
          'Ručně; napojení na banku je v MF Cloud účetnictví',
          'Ručne; napojenie na banku je v MF Cloud účtovníctve',
          '手動（銀行連携はクラウド会計側）'
        ),
        misoca: t(
          'Payment status per document; matching not stated',
          'Stav úhrady u každého dokladu; párování neuvádí',
          'Stav úhrady pri každom doklade; párovanie neuvádza',
          '書類ごとに入金ステータスを管理（消込の記載なし）'
        ),
        board: t('Manual, in a per-customer payments list', 'Ručně, v přehledu plateb podle odběratele', 'Ručne, v prehľade platieb podľa odberateľa', '手動（顧客別入金一覧）')
      },
      good: ['freee']
    },
    {
      key: 'recurring',
      label: p(LABELS.recurring),
      cells: {
        billanta: p(BILLANTA.recurring),
        freee: t('1 on free, unlimited on paid plans', '1 zdarma, v placených bez omezení', '1 zadarmo, v platených bez obmedzenia', '無料は1件、有料は無制限'),
        moneyforward: t('Yes, scheduled auto-creation', 'Ano, plánované automatické vystavení', 'Áno, plánované automatické vystavenie', 'あり（自動作成予約）'),
        misoca: t('Yes, auto-creation on every plan', 'Ano, automatické vytváření v každém tarifu', 'Áno, automatické vytváranie v každom pláne', 'あり（全プランで自動作成）'),
        board: t('Yes, periodic billing per project', 'Ano, pravidelná fakturace u zakázky', 'Áno, pravidelná fakturácia pri zákazke', 'あり（案件ごとの定期請求）')
      },
      good: ['billanta', 'misoca']
    },
    {
      key: 'einvoice',
      label: t('E-invoice (Peppol / JP PINT)', 'E-faktura (Peppol / JP PINT)', 'E-faktúra (Peppol / JP PINT)', 'デジタルインボイス（Peppol）'),
      cells: {
        billanta: t(
          'Peppol BIS 3.0 (UBL) file only; no JP PINT, no sending over Peppol',
          'Jen soubor Peppol BIS 3.0 (UBL); bez JP PINT a bez odesílání přes Peppol',
          'Len súbor Peppol BIS 3.0 (UBL); bez JP PINT a bez odosielania cez Peppol',
          'Peppol BIS 3.0（UBL）ファイルのみ。JP PINT・Peppolでの送信は非対応'
        ),
        freee: NS,
        moneyforward: t('Yes, sending over Peppol', 'Ano, odesílání přes Peppol', 'Áno, odosielanie cez Peppol', 'あり（Peppolで送信）'),
        misoca: NS,
        board: t(
          'Sending over Peppol after your first payment; no receiving',
          'Odesílání přes Peppol po první platbě; příjem ne',
          'Odosielanie cez Peppol po prvej platbe; príjem nie',
          'Peppolで送信可（初回支払い後）。受信は非対応'
        )
      },
      good: ['moneyforward', 'board']
    },
    {
      key: 'currencies',
      label: p(LABELS.currencies),
      cells: {
        billanta: t(
          'Yes, ECB cross rate; consumption tax also shown in yen',
          'Ano, křížový kurz ECB; spotřební daň i v jenech',
          'Áno, krížový kurz ECB; spotrebná daň aj v jenoch',
          'あり（ECBクロスレート）。消費税額は円でも表示'
        ),
        freee: NS,
        moneyforward: t('No, yen only (English template available)', 'Ne, jen jeny (anglická šablona je)', 'Nie, len jeny (anglická šablóna je)', 'なし（円のみ。英文テンプレートあり）'),
        misoca: NS,
        board: t(
          'Add-on ¥500/mo: English documents in 12 currencies',
          'Doplněk za 500 ¥/měs.: anglické doklady ve 12 měnách',
          'Doplnok za 500 ¥/mes.: anglické doklady v 12 menách',
          'オプション月500円（英語書類・外貨12通貨）'
        )
      },
      good: ['billanta', 'board']
    },
    {
      key: 'accounting',
      label: p(LABELS.accounting),
      cells: {
        billanta: p(BILLANTA.accountingNone),
        freee: t(
          'Separate app (freee会計); Advance creates journal entries',
          'Samostatná aplikace (freee会計); Advance vytváří účetní zápisy',
          'Samostatná aplikácia (freee会計); Advance vytvára účtovné zápisy',
          'freee会計は別サービス。アドバンスは仕訳を自動作成'
        ),
        moneyforward: t(
          'Plans for sole traders include MF Cloud bookkeeping',
          'Tarify pro OSVČ zahrnují účetnictví MF Cloud',
          'Plány pre živnostníkov zahŕňajú účtovníctvo MF Cloud',
          '個人向けプランにクラウド会計を含む'
        ),
        misoca: t('Separate app (Yayoi accounting), linked', 'Samostatná aplikace (účetnictví Yayoi), propojená', 'Samostatná aplikácia (účtovníctvo Yayoi), prepojená', '弥生会計（別サービス）と連携'),
        board: t(
          'No; links to freee, MF, Yayoi and Kanjo Bugyo',
          'Ne; propojení s freee, MF, Yayoi a Kanjo Bugyo',
          'Nie; prepojenie s freee, MF, Yayoi a Kanjo Bugyo',
          'なし（freee会計・MFクラウド会計・弥生会計・勘定奉行と連携）'
        )
      },
      good: ['moneyforward']
    },
    {
      key: 'ai',
      label: p(LABELS.ai),
      cells: {
        billanta: p(BILLANTA.ai),
        freee: NS,
        moneyforward: NS,
        misoca: t(
          'Not stated; links to AI chat tools (MCP) from Plan 15',
          'Neuvádí; od Plan 15 propojení s AI chaty (MCP)',
          'Neuvádza; od Plan 15 prepojenie s AI chatmi (MCP)',
          '記載なし（プラン15以上でAIチャットツールとMCP連携）'
        ),
        board: NS
      },
      good: ['billanta']
    },
    {
      key: 'voice',
      label: p(LABELS.voice),
      cells: { billanta: p(BILLANTA.voice), freee: NS, moneyforward: NS, misoca: NS, board: NS },
      good: ['billanta']
    },
    {
      key: 'mobile',
      label: p(LABELS.mobile),
      cells: {
        billanta: p(BILLANTA.mobile),
        freee: t('Mobile app (since Sept 2023)', 'Mobilní aplikace (od září 2023)', 'Mobilná aplikácia (od septembra 2023)', 'スマホアプリあり（2023年9月〜）'),
        moneyforward: t(
          'No native app; invoice list for phones since July 2026',
          'Bez nativní aplikace; seznam faktur pro mobil od července 2026',
          'Bez natívnej aplikácie; zoznam faktúr pre mobil od júla 2026',
          '専用アプリなし（2026年7月からスマホ用の請求書一覧）'
        ),
        misoca: t('iPhone and Android app', 'Aplikace pro iPhone a Android', 'Aplikácia pre iPhone a Android', 'iPhone・Androidアプリあり'),
        board: NS
      },
      good: ['freee', 'misoca']
    },
    {
      key: 'api',
      label: p(LABELS.api),
      cells: {
        billanta: p(BILLANTA.paidPlans),
        freee: NS,
        moneyforward: t('Listed; details not stated', 'Uvádí; podrobnosti ne', 'Uvádza; podrobnosti nie', 'API連携あり（詳細の記載なし）'),
        misoca: NS,
        board: t('Yes, for your own development', 'Ano, pro vlastní vývoj', 'Áno, na vlastný vývoj', 'あり（要開発）')
      },
      good: ['billanta', 'board']
    }
  ],
  notes: [
    t(
      'Prices per month excl. consumption tax, yearly billing where offered (board bills monthly only), read in December 2026. board’s mailing fee includes tax.',
      'Ceny za měsíc bez spotřební daně, při ročním placení, kde je nabízené (board účtuje jen měsíčně), ověřeno v prosinci 2026. Poplatek boardu za odeslání poštou je včetně daně.',
      'Ceny za mesiac bez spotrebnej dane, pri ročnej platbe, kde sa ponúka (board účtuje len mesačne), overené v decembri 2026. Poplatok boardu za odoslanie poštou je vrátane dane.',
      '料金は税抜の月額で、年払いがある場合は年払いの金額です（boardは月払いのみ）。2026年12月時点。boardの郵送料金のみ税込です。'
    ),
    t(
      'Billanta has no yen price yet; its plans are billed in euro.',
      'Billanta zatím nemá cenu v jenech; tarify se platí v eurech.',
      'Billanta zatiaľ nemá cenu v jenoch; plány sa platia v eurách.',
      'Billantaにはまだ円建ての料金がなく、プランはユーロで請求されます。'
    ),
    t(
      'Billanta prints invoices in Japanese and English; the app itself is only partly translated into Japanese.',
      'Billanta tiskne faktury v japonštině i angličtině; samotná aplikace je do japonštiny přeložená jen zčásti.',
      'Billanta tlačí faktúry v japončine aj angličtine; samotná aplikácia je do japončiny preložená len sčasti.',
      'Billantaは日本語と英語で請求書を作成できますが、アプリ画面の日本語化は一部のみです。'
    )
  ]
};
