"""Bot replies in the company's document language.

Kept free of FastAPI/httpx imports so the wording and the language pick can
be tested on their own. The settings path uses the dashboard's own labels;
keep them in step with `settings.title`, `settings.channels.title` and
`settings.channels.linkTelegram` in apps/frontend/messages.
"""

from __future__ import annotations

REPLY_KEYS = ("linked", "already_linked", "invalid", "conflict", "unlinked", "error")

REPLIES: dict[str, dict[str, str]] = {
    "cs": {
        "linked": "Hotovo, tento chat je propojený s vaší firmou v Billantě. Pošlete hlasovou zprávu a připravím z ní koncept faktury.",
        "already_linked": "Tento chat už je s vaší firmou propojený.",
        "invalid": "Kód pro propojení je neplatný nebo vypršel. Vygenerujte nový v Nastavení → Propojené kanály.",
        "conflict": "Tento účet je už propojený s jinou firmou. Nejdřív ho tam odpojte v Nastavení → Propojené kanály.",
        "unlinked": "Tento chat zatím není propojený. V Billantě otevřete Nastavení → Propojené kanály a klikněte na Propojit Telegram.",
        "error": "Propojení se teď nepovedlo, zkuste to prosím za chvíli znovu.",
    },
    "sk": {
        "linked": "Hotovo, tento chat je prepojený s vašou firmou v Billante. Pošlite hlasovú správu a pripravím z nej koncept faktúry.",
        "already_linked": "Tento chat už je s vašou firmou prepojený.",
        "invalid": "Kód na prepojenie je neplatný alebo vypršal. Vygenerujte nový v Nastaveniach → Prepojené kanály.",
        "conflict": "Tento účet je už prepojený s inou firmou. Najprv ho tam odpojte v Nastaveniach → Prepojené kanály.",
        "unlinked": "Tento chat zatiaľ nie je prepojený. V Billante otvorte Nastavenia → Prepojené kanály a kliknite na Prepojiť Telegram.",
        "error": "Prepojenie sa teraz nepodarilo, skúste to, prosím, o chvíľu znova.",
    },
    "en": {
        "linked": "Done, this chat is now linked to your business in Billanta. Send a voice message and I'll turn it into an invoice draft.",
        "already_linked": "This chat is already linked to your business.",
        "invalid": "This linking code is invalid or has expired. Create a new one in Settings → Linked channels.",
        "conflict": "This account is already linked to another business. Unlink it there first in Settings → Linked channels.",
        "unlinked": "This chat isn't linked yet. In Billanta, open Settings → Linked channels and click Link Telegram.",
        "error": "Linking didn't work just now. Please try again in a moment.",
    },
    "de": {
        "linked": "Fertig, dieser Chat ist jetzt mit Ihrem Unternehmen in Billanta verknüpft. Senden Sie eine Sprachnachricht, und ich erstelle daraus einen Rechnungsentwurf.",
        "already_linked": "Dieser Chat ist bereits mit Ihrem Unternehmen verknüpft.",
        "invalid": "Der Verknüpfungscode ist ungültig oder abgelaufen. Erstellen Sie einen neuen unter Einstellungen → Verknüpfte Kanäle.",
        "conflict": "Dieses Konto ist bereits mit einem anderen Unternehmen verknüpft. Heben Sie die Verknüpfung dort zuerst unter Einstellungen → Verknüpfte Kanäle auf.",
        "unlinked": "Dieser Chat ist noch nicht verknüpft. Öffnen Sie in Billanta Einstellungen → Verknüpfte Kanäle und klicken Sie auf Telegram verknüpfen.",
        "error": "Die Verknüpfung hat gerade nicht geklappt. Bitte versuchen Sie es gleich noch einmal.",
    },
    "fr": {
        "linked": "C’est fait, ce chat est associé à votre entreprise dans Billanta. Envoyez un message vocal et j’en ferai un brouillon de facture.",
        "already_linked": "Ce chat est déjà associé à votre entreprise.",
        "invalid": "Ce code d’association n’est pas valide ou a expiré. Créez-en un nouveau dans Paramètres → Canaux associés.",
        "conflict": "Ce compte est déjà associé à une autre entreprise. Dissociez-le d’abord dans Paramètres → Canaux associés.",
        "unlinked": "Ce chat n’est pas encore associé. Dans Billanta, ouvrez Paramètres → Canaux associés et cliquez sur Associer Telegram.",
        "error": "L’association n’a pas fonctionné. Réessayez dans un instant.",
    },
    "nl": {
        "linked": "Klaar, deze chat is nu gekoppeld aan je bedrijf in Billanta. Stuur een spraakbericht en ik maak er een conceptfactuur van.",
        "already_linked": "Deze chat is al gekoppeld aan je bedrijf.",
        "invalid": "Deze koppelcode is ongeldig of verlopen. Maak een nieuwe aan via Instellingen → Gekoppelde kanalen.",
        "conflict": "Dit account is al gekoppeld aan een ander bedrijf. Ontkoppel het daar eerst via Instellingen → Gekoppelde kanalen.",
        "unlinked": "Deze chat is nog niet gekoppeld. Open in Billanta Instellingen → Gekoppelde kanalen en klik op Telegram koppelen.",
        "error": "Koppelen lukte nu niet. Probeer het zo nog eens.",
    },
    "pl": {
        "linked": "Gotowe, ten czat jest połączony z Twoją firmą w Billancie. Wyślij wiadomość głosową, a przygotuję z niej szkic faktury.",
        "already_linked": "Ten czat jest już połączony z Twoją firmą.",
        "invalid": "Kod połączenia jest nieprawidłowy albo wygasł. Wygeneruj nowy w Ustawienia → Połączone kanały.",
        "conflict": "To konto jest już połączone z inną firmą. Najpierw odłącz je tam w Ustawienia → Połączone kanały.",
        "unlinked": "Ten czat nie jest jeszcze połączony. W Billancie otwórz Ustawienia → Połączone kanały i kliknij Połącz Telegram.",
        "error": "Połączenie się teraz nie udało. Spróbuj ponownie za chwilę.",
    },
    "sv": {
        "linked": "Klart, den här chatten är nu kopplad till ditt företag i Billanta. Skicka ett röstmeddelande så gör jag ett fakturautkast av det.",
        "already_linked": "Den här chatten är redan kopplad till ditt företag.",
        "invalid": "Kopplingskoden är ogiltig eller har gått ut. Skapa en ny under Inställningar → Länkade kanaler.",
        "conflict": "Det här kontot är redan kopplat till ett annat företag. Koppla bort det där först under Inställningar → Länkade kanaler.",
        "unlinked": "Den här chatten är inte kopplad än. Öppna Inställningar → Länkade kanaler i Billanta och klicka på Länka Telegram.",
        "error": "Kopplingen gick inte just nu. Försök igen om en stund.",
    },
    "da": {
        "linked": "Færdig, denne chat er nu koblet til din virksomhed i Billanta. Send en talebesked, så laver jeg et fakturaudkast ud fra den.",
        "already_linked": "Denne chat er allerede koblet til din virksomhed.",
        "invalid": "Koblingskoden er ugyldig eller udløbet. Opret en ny under Indstillinger → Forbundne kanaler.",
        "conflict": "Denne konto er allerede koblet til en anden virksomhed. Fjern koblingen der først under Indstillinger → Forbundne kanaler.",
        "unlinked": "Denne chat er ikke koblet endnu. Åbn Indstillinger → Forbundne kanaler i Billanta, og klik på Forbind Telegram.",
        "error": "Koblingen lykkedes ikke lige nu. Prøv igen om lidt.",
    },
    "fi": {
        "linked": "Valmista, tämä keskustelu on nyt yhdistetty yritykseesi Billantassa. Lähetä ääniviesti, niin teen siitä laskuluonnoksen.",
        "already_linked": "Tämä keskustelu on jo yhdistetty yritykseesi.",
        "invalid": "Yhdistämiskoodi on virheellinen tai vanhentunut. Luo uusi kohdassa Asetukset → Yhdistetyt kanavat.",
        "conflict": "Tämä tili on jo yhdistetty toiseen yritykseen. Poista yhteys ensin siellä kohdassa Asetukset → Yhdistetyt kanavat.",
        "unlinked": "Tätä keskustelua ei ole vielä yhdistetty. Avaa Billantassa Asetukset → Yhdistetyt kanavat ja valitse Yhdistä Telegram.",
        "error": "Yhdistäminen ei onnistunut juuri nyt. Yritä hetken päästä uudelleen.",
    },
    "et": {
        "linked": "Valmis, see vestlus on nüüd sinu ettevõttega Billantas seotud. Saada häälsõnum ja teen sellest arve mustandi.",
        "already_linked": "See vestlus on sinu ettevõttega juba seotud.",
        "invalid": "Sidumiskood on vale või aegunud. Loo uus jaotises Seaded → Ühendatud kanalid.",
        "conflict": "See konto on juba seotud teise ettevõttega. Eemalda seal esmalt seos jaotises Seaded → Ühendatud kanalid.",
        "unlinked": "See vestlus pole veel seotud. Ava Billantas Seaded → Ühendatud kanalid ja klõpsa Ühenda Telegram.",
        "error": "Sidumine ei õnnestunud praegu. Proovi mõne aja pärast uuesti.",
    },
    "lv": {
        "linked": "Gatavs, šī tērzēšana tagad ir sasaistīta ar tavu uzņēmumu Billanta. Nosūti balss ziņu, un es no tās sagatavošu rēķina melnrakstu.",
        "already_linked": "Šī tērzēšana jau ir sasaistīta ar tavu uzņēmumu.",
        "invalid": "Sasaistes kods nav derīgs vai ir beidzies. Izveido jaunu sadaļā Iestatījumi → Piesaistītie kanāli.",
        "conflict": "Šis konts jau ir sasaistīts ar citu uzņēmumu. Vispirms atsaisti to tur sadaļā Iestatījumi → Piesaistītie kanāli.",
        "unlinked": "Šī tērzēšana vēl nav sasaistīta. Billanta atver Iestatījumi → Piesaistītie kanāli un noklikšķini Piesaistīt Telegram.",
        "error": "Sasaiste šobrīd neizdevās. Lūdzu, mēģini vēlreiz pēc brīža.",
    },
    "lt": {
        "linked": "Atlikta, šis pokalbis dabar susietas su jūsų įmone Billantoje. Atsiųskite balso žinutę, ir paruošiu iš jos sąskaitos juodraštį.",
        "already_linked": "Šis pokalbis jau susietas su jūsų įmone.",
        "invalid": "Susiejimo kodas neteisingas arba nebegalioja. Sukurkite naują skiltyje Nustatymai → Susieti kanalai.",
        "conflict": "Ši paskyra jau susieta su kita įmone. Pirmiausia atsiekite ją ten skiltyje Nustatymai → Susieti kanalai.",
        "unlinked": "Šis pokalbis dar nesusietas. Billantoje atidarykite Nustatymai → Susieti kanalai ir spustelėkite Susieti Telegram.",
        "error": "Susieti šiuo metu nepavyko. Pabandykite dar kartą po akimirkos.",
    },
    "ja": {
        "linked": "完了しました。このチャットは Billanta のあなたの事業と連携されました。音声メッセージを送ると、請求書の下書きを作成します。",
        "already_linked": "このチャットはすでにあなたの事業と連携されています。",
        "invalid": "連携コードが無効か、有効期限が切れています。設定 → 連携チャネル で新しいコードを作成してください。",
        "conflict": "このアカウントはすでに別の事業と連携されています。先にそちらの 設定 → 連携チャネル で連携を解除してください。",
        "unlinked": "このチャットはまだ連携されていません。Billanta で 設定 → 連携チャネル を開き、「Telegram を連携」をクリックしてください。",
        "error": "連携できませんでした。しばらくしてからもう一度お試しください。",
    },
}

REPLY_LANGUAGES = frozenset(REPLIES)

# Without a company there is no document language; Billanta's home market is
# Czech, which is also what every reply used to be.
NO_COMPANY_FALLBACK = "cs"


def _base(code: str | None) -> str | None:
    if not code:
        return None
    return code.strip().replace("_", "-").split("-")[0].lower() or None


def reply_language(
    document_language: str | None = None,
    country: str | None = None,
    sender_language: str | None = None,
) -> str:
    """Pick the reply language.

    With a known company: its document language when there is a reply set
    for it, else Czech for a CZ company, Slovak for SK and English for the
    rest. Without one (unlinked chat, bad code), the sender's own Telegram
    language when we have a reply set for it, English when the sender's
    language is known but has none (a Spanish user should not get Czech),
    and Czech only when Telegram tells us nothing.
    """
    own = _base(document_language)
    if own in REPLY_LANGUAGES:
        return own
    company_country = (country or "").strip().upper()
    if company_country:
        return {"CZ": "cs", "SK": "sk"}.get(company_country, "en")
    sender = _base(sender_language)
    if sender in REPLY_LANGUAGES:
        return sender
    return "en" if sender else NO_COMPANY_FALLBACK


def reply(key: str, language: str) -> str:
    return REPLIES.get(language, REPLIES["en"])[key]
