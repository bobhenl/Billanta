-- Public changelog (/changelog, RSS, the dashboard's "Novinky" panel).
--
--   * changelog_entries: GLOBAL table like blog_posts. What shipped is the
--     same for every company, so there is no tenant_id and no RLS; staff
--     write it from /admin/changelog, everyone reads the published rows.
--     One row per locale; rows of the same change share series_key so a
--     locale without its own row can fall back (requested, cs/sk/en, en).
--   * users.last_seen_changelog_at: when the user last opened the panel.
--     Entries published after it light the dot. NULL means "never opened",
--     which the API treats as the account's creation time, so a new user
--     does not start with a year of unread entries.
--   * Seed: the changes of the last two weeks, written from the git history.
CREATE TABLE IF NOT EXISTS "changelog_entries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "series_key" varchar(100) NOT NULL,
  "locale" varchar(2) NOT NULL,
  "slug" varchar(100) NOT NULL,
  "title" text NOT NULL,
  "body" text NOT NULL,
  "kind" varchar(16) NOT NULL DEFAULT 'new',
  "published_at" timestamp with time zone,
  "published" boolean NOT NULL DEFAULT false,
  "announced_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "changelog_entries" DROP CONSTRAINT IF EXISTS "changelog_entries_kind_check";
--> statement-breakpoint
ALTER TABLE "changelog_entries" ADD CONSTRAINT "changelog_entries_kind_check" CHECK ("kind" IN ('new', 'improved', 'fixed'));
--> statement-breakpoint
ALTER TABLE "changelog_entries" DROP CONSTRAINT IF EXISTS "changelog_entries_locale_check";
--> statement-breakpoint
ALTER TABLE "changelog_entries" ADD CONSTRAINT "changelog_entries_locale_check" CHECK ("locale" IN ('cs', 'sk', 'en', 'de', 'pl', 'uk', 'hu', 'ro', 'fr', 'es', 'it', 'nl', 'pt'));
--> statement-breakpoint
ALTER TABLE "changelog_entries" DROP CONSTRAINT IF EXISTS "changelog_entries_published_at_check";
--> statement-breakpoint
ALTER TABLE "changelog_entries" ADD CONSTRAINT "changelog_entries_published_at_check" CHECK (NOT "published" OR "published_at" IS NOT NULL);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "changelog_entries_locale_slug_unique" ON "changelog_entries" ("locale", "slug");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "changelog_entries_series_locale_unique" ON "changelog_entries" ("series_key", "locale");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "changelog_entries_published_idx" ON "changelog_entries" ("published_at" DESC) WHERE "published";
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_seen_changelog_at" timestamp with time zone;
--> statement-breakpoint
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'faktur_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "changelog_entries" TO faktur_app;
  END IF;
END $$;
--> statement-breakpoint
INSERT INTO "changelog_entries" ("series_key", "locale", "slug", "title", "body", "kind", "published_at", "published", "announced_at") VALUES
('marketplace-connectors', 'cs', 'marketplace-connectors', 'Napojení na Allegro, Kaufland a eMAG',
$t$Objednávky z Allegra, Kauflandu a eMAGu se teď mohou stahovat do Billanty. Z každé objednávky vznikne koncept faktury, který zkontrolujete a vystavíte sami.

Automatické vystavení je volitelné a má denní limit. Napojení najdete v Nastavení → Marketplace.$t$,
'new', '2026-12-05T12:00:00+01:00', false, NULL),
('marketplace-connectors', 'sk', 'marketplace-connectors', 'Napojenie na Allegro, Kaufland a eMAG',
$t$Objednávky z Allegra, Kauflandu a eMAGu sa teraz môžu sťahovať do Billanty. Z každej objednávky vznikne koncept faktúry, ktorý skontrolujete a vystavíte sami.

Automatické vystavenie je voliteľné a má denný limit. Napojenie nájdete v sekcii Nastavenia → Marketplace.$t$,
'new', '2026-12-05T12:00:00+01:00', false, NULL),
('marketplace-connectors', 'en', 'marketplace-connectors', 'Allegro, Kaufland and eMAG connectors',
$t$Orders from Allegro, Kaufland and eMAG can now flow into Billanta. Each order becomes a draft invoice that you check and issue yourself.

Automatic issuing is opt-in and capped per day. You'll find the connectors under Settings → Marketplaces.$t$,
'new', '2026-12-05T12:00:00+01:00', false, NULL),

('connect-billanta', 'cs', 'connect-billanta', 'Přihlášení přes Billantu pro další platformy',
$t$E-shopy a další služby se teď mohou napojit na váš účet přes „Connect Billanta“ (OAuth). Uvidíte, co aplikace žádá, a přístup můžete kdykoli odebrat v Nastavení → Propojené aplikace.

Faktury za objednávky zůstávají koncepty, dokud to aplikace nemá v oprávnění a vy to nezapnete ve firmě.$t$,
'new', '2026-12-05T10:00:00+01:00', true, now()),
('connect-billanta', 'sk', 'connect-billanta', 'Prihlásenie cez Billantu pre ďalšie platformy',
$t$E-shopy a ďalšie služby sa teraz môžu napojiť na váš účet cez „Connect Billanta“ (OAuth). Vidíte, o čo aplikácia žiada, a prístup môžete kedykoľvek odobrať v sekcii Nastavenia → Prepojené aplikácie.

Faktúry za objednávky zostávajú konceptmi, kým to aplikácia nemá v oprávnení a vy to nezapnete vo firme.$t$,
'new', '2026-12-05T10:00:00+01:00', true, now()),
('connect-billanta', 'en', 'connect-billanta', 'Connect Billanta for other platforms',
$t$Shops and other services can now connect to your account with "Connect Billanta" (OAuth). You see what an app asks for and can remove its access any time under Settings → Connected apps.

Order invoices stay drafts unless the app has that permission and you switch it on for the company.$t$,
'new', '2026-12-05T10:00:00+01:00', true, now()),

('platform-payout-imports', 'cs', 'platform-payout-imports', 'Import výplat z platforem pro tvůrce',
$t$Exporty výplat z Tebexu, BuiltByBitu, voxel.shopu, Herohera a Forendors nahrajete a Billanta z nich připraví měsíční koncepty dokladů.

U samofakturace (doklad vystavuje platforma) zapíšete její číslo dokladu a takový koncept se nedá vystavit jako vaše faktura.$t$,
'new', '2026-12-05T08:00:00+01:00', true, now()),
('platform-payout-imports', 'sk', 'platform-payout-imports', 'Import výplat z platforiem pre tvorcov',
$t$Exporty výplat z Tebexu, BuiltByBitu, voxel.shopu, Herohera a Forendors nahráte a Billanta z nich pripraví mesačné koncepty dokladov.

Pri samofakturácii (doklad vystavuje platforma) zapíšete jej číslo dokladu a taký koncept sa nedá vystaviť ako vaša faktúra.$t$,
'new', '2026-12-05T08:00:00+01:00', true, now()),
('platform-payout-imports', 'en', 'platform-payout-imports', 'Payout imports from creator platforms',
$t$Upload payout exports from Tebex, BuiltByBit, voxel.shop, Herohero and Forendors, and Billanta prepares monthly draft documents from them.

For self-billing (the platform issues the document) you record the platform's document number, and such a draft can't be issued as your own invoice.$t$,
'new', '2026-12-05T08:00:00+01:00', true, now()),

('phone-fixes-december', 'cs', 'phone-fixes-december', 'Pohodlnější práce na telefonu',
$t$- Pole formulářů mají 16px písmo, takže se stránka při psaní nepřibližuje.
- Seznamy ukazují na telefonu kratší štítek stavu.
- Položky faktury mají na telefonu popisky polí a chyba ve formuláři dostane fokus.
- Souhlas při registraci má větší zaškrtávací pole.
- Tabulka ceníku naznačuje, že jde posunout do strany.$t$,
'improved', '2026-12-05T07:00:00+01:00', true, now()),
('phone-fixes-december', 'sk', 'phone-fixes-december', 'Pohodlnejšia práca na telefóne',
$t$- Polia formulárov majú 16px písmo, takže sa stránka pri písaní nepribližuje.
- Zoznamy ukazujú na telefóne kratší štítok stavu.
- Položky faktúry majú na telefóne popisy polí a chyba vo formulári dostane fokus.
- Súhlas pri registrácii má väčšie zaškrtávacie pole.
- Tabuľka cenníka naznačuje, že sa dá posunúť do strany.$t$,
'improved', '2026-12-05T07:00:00+01:00', true, now()),
('phone-fixes-december', 'en', 'phone-fixes-december', 'Easier to use on a phone',
$t$- Form inputs use 16px text, so the page no longer zooms in while you type.
- Lists show a compact status badge on phones.
- Invoice items have field labels on phones, and a form error gets focus.
- The signup consent checkbox is bigger.
- The pricing table shows that it can be swiped sideways.$t$,
'improved', '2026-12-05T07:00:00+01:00', true, now()),

('404-and-cold-cache', 'cs', '404-and-cold-cache', 'Stránka 404 v jazyce webu a opravené chybějící stránky',
$t$Neexistující adresa teď ukáže stránku 404 v jazyce webu, s hlavičkou a patičkou.

Opravili jsme chybu, kdy stránky funkcí, slovníku, srovnání a šablon po nasazení občas vracely 404, dokud se znovu nevygenerovaly.$t$,
'fixed', '2026-12-05T06:00:00+01:00', true, now()),
('404-and-cold-cache', 'sk', '404-and-cold-cache', 'Stránka 404 v jazyku webu a opravené chýbajúce stránky',
$t$Neexistujúca adresa teraz ukáže stránku 404 v jazyku webu, s hlavičkou a pätičkou.

Opravili sme chybu, keď stránky funkcií, slovníka, porovnaní a šablón po nasadení občas vracali 404, kým sa znova nevygenerovali.$t$,
'fixed', '2026-12-05T06:00:00+01:00', true, now()),
('404-and-cold-cache', 'en', '404-and-cold-cache', 'Localized 404 page and missing pages fixed',
$t$An address that doesn't exist now shows a 404 page in the site's language, with the header and footer.

We fixed a bug where feature, glossary, comparison and template pages sometimes answered 404 after a deploy until they were generated again.$t$,
'fixed', '2026-12-05T06:00:00+01:00', true, now()),

('all-ui-languages', 'cs', 'all-ui-languages', 'Billanta ve 13 jazycích',
$t$Rozhraní je teď kromě češtiny, slovenštiny a angličtiny také v němčině, polštině, ukrajinštině, maďarštině, rumunštině, francouzštině, španělštině, italštině, nizozemštině a portugalštině. Jazyk přepnete v hlavičce.$t$,
'new', '2026-12-02T12:00:00+01:00', false, NULL),
('all-ui-languages', 'sk', 'all-ui-languages', 'Billanta v 13 jazykoch',
$t$Rozhranie je teraz okrem češtiny, slovenčiny a angličtiny aj v nemčine, poľštine, ukrajinčine, maďarčine, rumunčine, francúzštine, španielčine, taliančine, holandčine a portugalčine. Jazyk prepnete v hlavičke.$t$,
'new', '2026-12-02T12:00:00+01:00', false, NULL),
('all-ui-languages', 'en', 'all-ui-languages', 'Billanta in 13 languages',
$t$Besides Czech, Slovak and English, the interface is now also in German, Polish, Ukrainian, Hungarian, Romanian, French, Spanish, Italian, Dutch and Portuguese. Switch the language in the header.$t$,
'new', '2026-12-02T12:00:00+01:00', false, NULL),

('expense-from-bank-payment', 'cs', 'expense-from-bank-payment', 'Výdaj přímo z odchozí platby',
$t$Z odchozí platby na bankovním účtu teď jedním krokem založíte výdaj a platba se s ním rovnou spáruje. Pokud jste u stejné protistrany už výdaj měli, převezme se z něj dodavatel, sazba DPH a režim přenesení daňové povinnosti. Výdaj pak jen zkontrolujete.$t$,
'new', '2026-12-02T10:00:00+01:00', true, now()),
('expense-from-bank-payment', 'sk', 'expense-from-bank-payment', 'Výdavok priamo z odchádzajúcej platby',
$t$Z odchádzajúcej platby na bankovom účte teraz jedným krokom založíte výdavok a platba sa s ním hneď spáruje. Ak ste pri rovnakej protistrane už výdavok mali, prevezme sa z neho dodávateľ, sadzba DPH a režim prenesenia daňovej povinnosti. Výdavok potom len skontrolujete.$t$,
'new', '2026-12-02T10:00:00+01:00', true, now()),
('expense-from-bank-payment', 'en', 'expense-from-bank-payment', 'Create an expense from a bank payment',
$t$You can now create an expense straight from an outgoing bank payment, and the payment is matched to it right away. If you had an expense from the same counterparty before, the supplier, VAT rate and reverse charge are copied from it. You then just review the expense.$t$,
'new', '2026-12-02T10:00:00+01:00', true, now()),

('vat-filing-date-fixes', 'cs', 'vat-filing-date-fixes', 'Přesnější přiznání k DPH',
$t$Koruny v přiznání k DPH se zaokrouhlují z přesné částky, ne ze součtu už zaokrouhlených řádků. Datum podání se počítá podle pražského kalendářního dne, takže podání krátce po půlnoci už nespadne do předchozího dne.$t$,
'fixed', '2026-11-28T14:00:00+01:00', true, now()),
('vat-filing-date-fixes', 'sk', 'vat-filing-date-fixes', 'Presnejšie priznanie k DPH',
$t$Koruny v priznaní k DPH sa zaokrúhľujú z presnej sumy, nie zo súčtu už zaokrúhlených riadkov. Dátum podania sa počíta podľa pražského kalendárneho dňa, takže podanie krátko po polnoci už nespadne do predchádzajúceho dňa.$t$,
'fixed', '2026-11-28T14:00:00+01:00', true, now()),
('vat-filing-date-fixes', 'en', 'vat-filing-date-fixes', 'More accurate VAT returns',
$t$Crowns in the VAT return are rounded from the exact amount, not from a sum of already rounded lines. The filing date follows the Prague calendar day, so a filing just after midnight no longer lands on the previous day.$t$,
'fixed', '2026-11-28T14:00:00+01:00', true, now()),

('mcp-for-ai-assistants', 'cs', 'mcp-for-ai-assistants', 'Napojení AI asistentů přes MCP',
$t$AI asistenti, kteří podporují MCP, se mohou připojit k Billantě přes MCP s vaším API klíčem. Umí číst data a zakládat koncepty, ale nic nevystaví, neodešlou ani nesmažou.

Návod je v dokumentaci pro vývojáře.$t$,
'new', '2026-11-28T10:00:00+01:00', true, now()),
('mcp-for-ai-assistants', 'sk', 'mcp-for-ai-assistants', 'Napojenie AI asistentov cez MCP',
$t$AI asistenti, ktorí podporujú MCP, sa môžu pripojiť k Billante cez MCP s vaším API kľúčom. Vedia čítať údaje a zakladať koncepty, ale nič nevystavia, neodošlú ani nezmažú.

Návod je v dokumentácii pre vývojárov.$t$,
'new', '2026-11-28T10:00:00+01:00', true, now()),
('mcp-for-ai-assistants', 'en', 'mcp-for-ai-assistants', 'Connect AI assistants over MCP',
$t$AI assistants that support MCP can connect to Billanta over MCP with your API key. They can read data and create drafts, but they can't issue, send or delete anything.

The guide is in the developer docs.$t$,
'new', '2026-11-28T10:00:00+01:00', true, now()),

('eet-2-cash-payments', 'cs', 'eet-2-cash-payments', 'Evidence hotovostních plateb v EET 2.0',
$t$Kdo potřebuje evidovat tržby, může zapnout EET 2.0 v Nastavení → EET 2.0. Hotovostní platby se odešlou k evidenci, a když spojení selže, Billanta to zkusí znovu. Kód POK se vytiskne na fakturu.

Funkce je volitelná a ve výchozím stavu míří na testovací prostředí.$t$,
'new', '2026-11-27T16:00:00+01:00', true, now()),
('eet-2-cash-payments', 'sk', 'eet-2-cash-payments', 'Evidencia hotovostných platieb v EET 2.0',
$t$Kto potrebuje evidovať tržby v Česku, môže zapnúť EET 2.0 v sekcii Nastavenia → EET 2.0. Hotovostné platby sa odošlú na evidenciu, a keď spojenie zlyhá, Billanta to skúsi znova. Kód POK sa vytlačí na faktúru.

Funkcia je voliteľná a v predvolenom stave mieri na testovacie prostredie.$t$,
'new', '2026-11-27T16:00:00+01:00', true, now()),
('eet-2-cash-payments', 'en', 'eet-2-cash-payments', 'Record cash payments in EET 2.0',
$t$If you need to record sales, you can switch on EET 2.0 under Settings → EET 2.0. Cash payments are sent for recording, and Billanta retries when the connection fails. The POK code is printed on the invoice.

The feature is opt-in and points at the test environment by default.$t$,
'new', '2026-11-27T16:00:00+01:00', true, now()),

('vat-deadline-reminders', 'cs', 'vat-deadline-reminders', 'Připomínky termínů DPH e-mailem',
$t$Billanta vám pošle e-mail tři dny před termínem přiznání k DPH, kontrolního hlášení nebo souhrnného hlášení a pak ještě v den termínu. Když za dané období není co podat, e-mail nepřijde. Vypnout ho můžete v nastavení e-mailových upozornění.$t$,
'new', '2026-11-27T12:00:00+01:00', true, now()),
('vat-deadline-reminders', 'sk', 'vat-deadline-reminders', 'Pripomienky termínov DPH e-mailom',
$t$Billanta vám pošle e-mail tri dni pred termínom priznania k DPH, kontrolného výkazu alebo súhrnného výkazu a potom ešte v deň termínu. Keď za dané obdobie nie je čo podať, e-mail nepríde. Vypnúť ho môžete v nastaveniach e-mailových upozornení.$t$,
'new', '2026-11-27T12:00:00+01:00', true, now()),
('vat-deadline-reminders', 'en', 'vat-deadline-reminders', 'VAT deadline reminders by e-mail',
$t$Billanta e-mails you three days before a VAT return, control statement or EC sales list is due, and again on the day itself. If there is nothing to file for the period, no e-mail is sent. You can switch it off in the email notification settings.$t$,
'new', '2026-11-27T12:00:00+01:00', true, now()),

('yearly-payment-audit', 'cs', 'yearly-payment-audit', 'Roční přehled plateb ke kontrole',
$t$Nový report v Přehledech porovná každou fakturu roku s penězi, které za ni skutečně přišly, a vypíše příchozí platby bez faktury. Hodí se před uzávěrkou roku.$t$,
'new', '2026-11-27T10:00:00+01:00', true, now()),
('yearly-payment-audit', 'sk', 'yearly-payment-audit', 'Ročný prehľad platieb na kontrolu',
$t$Nový report v Prehľadoch porovná každú faktúru roka s peniazmi, ktoré za ňu naozaj prišli, a vypíše prichádzajúce platby bez faktúry. Hodí sa pred uzávierkou roka.$t$,
'new', '2026-11-27T10:00:00+01:00', true, now()),
('yearly-payment-audit', 'en', 'yearly-payment-audit', 'Yearly payment audit report',
$t$A new report under Reports checks each invoice of the year against the money that actually arrived for it, and lists incoming payments without an invoice. Useful before closing the year.$t$,
'new', '2026-11-27T10:00:00+01:00', true, now())
ON CONFLICT DO NOTHING;
