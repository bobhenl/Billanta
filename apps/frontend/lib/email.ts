/**
 * The frontend's own account e-mails: the password-reset link
 * (`app/api/auth/forgot-password/route.ts`) and the confirmation of a new
 * sign-in address (`settings/profile/actions.ts`), and the address check
 * after signup (`lib/email-verification.ts`).
 *
 * They are queued in the backend's `email_outbox` and delivered by its
 * worker, like every other e-mail, so a Resend 429 or 5xx is retried instead
 * of losing the link. The frontend has no tenant, so it cannot insert into
 * the tenant-scoped table; it calls the SECURITY DEFINER
 * `enqueue_account_email` (backend migration 0059) instead. That function
 * queues the mail as transactional (no batching, no quiet hours), the worker
 * claims it before tenant mail, and it dies unsent once the link inside has
 * expired. The daily caps in the backend's `src/abuse/` limit a company's
 * mail to its customers and do not apply here.
 *
 * Without RESEND_API_KEY on the backend the row just waits in the outbox,
 * so queuing succeeds even where nothing is sent (local dev).
 */
import { sql } from 'drizzle-orm';
import type { AppLocale } from '../i18n/locales';
import { db } from './db';

type AccountEmailKind = 'password_reset' | 'email_change' | 'email_verify';

/** E-mails are written in cs, sk and en; any other UI language reads English (same rule as the backend's `emailLocaleOf`). */
export type EmailLocale = 'cs' | 'sk' | 'en';

export function emailLocaleOf(value: string | null | undefined): EmailLocale {
  const code = value?.trim().slice(0, 2).toLowerCase();
  if (!code) return 'cs';
  return code === 'cs' || code === 'sk' ? code : 'en';
}

async function enqueueAccountEmail(email: {
  kind: AccountEmailKind;
  to: string;
  subject: string;
  html: string;
  text: string;
  userId: string | null;
  validMinutes: number;
}): Promise<void> {
  await db.execute(
    sql`SELECT enqueue_account_email(${email.kind}, ${email.to}, ${email.subject}, ${email.html}, ${email.text}, ${email.userId}::uuid, ${email.validMinutes}::integer)`
  );
}

interface AccountEmailText {
  subject: string;
  intro: string;
  button: string;
  ignore: string;
}

const PASSWORD_RESET: Record<EmailLocale, AccountEmailText> = {
  cs: {
    subject: 'Obnovení hesla',
    intro: 'Někdo (doufejme vy) požádal o obnovení hesla k vašemu účtu. Klikněte na tlačítko níže a zvolte si nové heslo. Odkaz je platný 1 hodinu.',
    button: 'Nastavit nové heslo',
    ignore: 'Pokud jste o obnovení hesla nežádali, tento e-mail můžete ignorovat – vaše heslo zůstane beze změny.'
  },
  sk: {
    subject: 'Obnovenie hesla',
    intro: 'Niekto (dúfajme, že vy) požiadal o obnovenie hesla k vášmu účtu. Kliknite na tlačidlo nižšie a zvoľte si nové heslo. Odkaz platí 1 hodinu.',
    button: 'Nastaviť nové heslo',
    ignore: 'Ak ste o obnovenie hesla nežiadali, tento e-mail môžete ignorovať – vaše heslo zostane bez zmeny.'
  },
  en: {
    subject: 'Password reset',
    intro: 'Someone (hopefully you) requested a password reset for your account. Click the button below to choose a new password. This link is valid for 1 hour.',
    button: 'Set new password',
    ignore: 'If you did not request this, you can safely ignore this email – your password will remain unchanged.'
  }
};

const EMAIL_CHANGE: Record<EmailLocale, AccountEmailText> = {
  cs: {
    subject: 'Potvrzení nového e-mailu',
    intro: 'Pro dokončení změny přihlašovacího e-mailu klikněte na tlačítko níže. Odkaz je platný 1 hodinu.',
    button: 'Potvrdit e-mail',
    ignore: 'Pokud jste o změnu nežádali, e-mail ignorujte.'
  },
  sk: {
    subject: 'Potvrdenie nového e-mailu',
    intro: 'Zmenu prihlasovacieho e-mailu dokončíte kliknutím na tlačidlo nižšie. Odkaz platí 1 hodinu.',
    button: 'Potvrdiť e-mail',
    ignore: 'Ak ste o zmenu nežiadali, e-mail ignorujte.'
  },
  en: {
    subject: 'Confirm your new email',
    intro: 'Click the button below to finish changing your sign-in email. This link is valid for 1 hour.',
    button: 'Confirm email',
    ignore: 'If you did not request this, ignore this email.'
  }
};

/**
 * The first e-mail a new user gets, so it speaks every UI language, not
 * only cs/sk/en: a German signup should not have to guess what to click.
 */
export const EMAIL_VERIFY: Record<AppLocale, AccountEmailText> = {
  cs: {
    subject: 'Potvrďte svůj e-mail',
    intro: 'Děkujeme za registraci. Kliknutím na tlačítko níže potvrdíte, že tato e-mailová adresa patří vám. Odkaz je platný 24 hodin.',
    button: 'Potvrdit e-mail',
    ignore: 'Pokud jste si účet nezakládali, e-mail ignorujte.'
  },
  sk: {
    subject: 'Potvrďte svoj e-mail',
    intro: 'Ďakujeme za registráciu. Kliknutím na tlačidlo nižšie potvrdíte, že táto e-mailová adresa patrí vám. Odkaz platí 24 hodín.',
    button: 'Potvrdiť e-mail',
    ignore: 'Ak ste si účet nezakladali, e-mail ignorujte.'
  },
  en: {
    subject: 'Confirm your email',
    intro: 'Thanks for signing up. Click the button below to confirm that this email address is yours. The link is valid for 24 hours.',
    button: 'Confirm email',
    ignore: 'If you did not create an account, ignore this email.'
  },
  de: {
    subject: 'Bestätigen Sie Ihre E-Mail-Adresse',
    intro: 'Danke für Ihre Registrierung. Klicken Sie auf die Schaltfläche unten, um zu bestätigen, dass diese E-Mail-Adresse Ihnen gehört. Der Link ist 24 Stunden gültig.',
    button: 'E-Mail-Adresse bestätigen',
    ignore: 'Wenn Sie kein Konto erstellt haben, ignorieren Sie diese E-Mail.'
  },
  pl: {
    subject: 'Potwierdź swój adres e-mail',
    intro: 'Dziękujemy za rejestrację. Kliknij przycisk poniżej, aby potwierdzić, że ten adres e-mail należy do Ciebie. Link jest ważny przez 24 godziny.',
    button: 'Potwierdź e-mail',
    ignore: 'Jeśli to nie Ty zakładasz konto, zignoruj tę wiadomość.'
  },
  uk: {
    subject: 'Підтвердьте свою електронну адресу',
    intro: 'Дякуємо за реєстрацію. Натисніть кнопку нижче, щоб підтвердити, що ця електронна адреса належить вам. Посилання дійсне 24 години.',
    button: 'Підтвердити адресу',
    ignore: 'Якщо ви не створювали обліковий запис, проігноруйте цей лист.'
  },
  hu: {
    subject: 'Erősítse meg az e-mail-címét',
    intro: 'Köszönjük a regisztrációt. Kattintson az alábbi gombra, és erősítse meg, hogy ez az e-mail-cím az Öné. A link 24 óráig érvényes.',
    button: 'E-mail-cím megerősítése',
    ignore: 'Ha nem Ön hozta létre a fiókot, hagyja figyelmen kívül ezt az e-mailt.'
  },
  ro: {
    subject: 'Confirmați adresa de e-mail',
    intro: 'Vă mulțumim pentru înregistrare. Apăsați butonul de mai jos pentru a confirma că această adresă de e-mail vă aparține. Linkul este valabil 24 de ore.',
    button: 'Confirmați e-mailul',
    ignore: 'Dacă nu ați creat un cont, ignorați acest e-mail.'
  },
  fr: {
    subject: 'Confirmez votre adresse e-mail',
    intro: 'Merci pour votre inscription. Cliquez sur le bouton ci-dessous pour confirmer que cette adresse e-mail vous appartient. Le lien est valable 24 heures.',
    button: 'Confirmer l’adresse e-mail',
    ignore: 'Si vous n’avez pas créé de compte, ignorez cet e-mail.'
  },
  es: {
    subject: 'Confirme su correo electrónico',
    intro: 'Gracias por registrarse. Haga clic en el botón de abajo para confirmar que esta dirección de correo es suya. El enlace es válido durante 24 horas.',
    button: 'Confirmar correo',
    ignore: 'Si no ha creado una cuenta, ignore este correo.'
  },
  it: {
    subject: 'Confermi il Suo indirizzo email',
    intro: 'Grazie per la registrazione. Faccia clic sul pulsante qui sotto per confermare che questo indirizzo email è Suo. Il link è valido per 24 ore.',
    button: 'Conferma email',
    ignore: 'Se non ha creato un account, ignori questa email.'
  },
  nl: {
    subject: 'Bevestig je e-mailadres',
    intro: 'Bedankt voor je registratie. Klik op de knop hieronder om te bevestigen dat dit e-mailadres van jou is. De link is 24 uur geldig.',
    button: 'E-mailadres bevestigen',
    ignore: 'Heb je geen account aangemaakt? Negeer dan deze e-mail.'
  },
  pt: {
    subject: 'Confirme o seu e-mail',
    intro: 'Obrigado pelo registo. Clique no botão abaixo para confirmar que este endereço de e-mail é seu. A ligação é válida durante 24 horas.',
    button: 'Confirmar e-mail',
    ignore: 'Se não criou uma conta, ignore este e-mail.'
  },
  sv: {
    subject: 'Bekräfta din e-postadress',
    intro: 'Tack för din registrering. Klicka på knappen nedan för att bekräfta att den här e-postadressen är din. Länken gäller i 24 timmar.',
    button: 'Bekräfta e-post',
    ignore: 'Om du inte har skapat något konto kan du ignorera det här e-postmeddelandet.'
  },
  da: {
    subject: 'Bekræft din e-mail',
    intro: 'Tak for din tilmelding. Klik på knappen nedenfor for at bekræfte, at denne e-mailadresse er din. Linket er gyldigt i 24 timer.',
    button: 'Bekræft e-mail',
    ignore: 'Hvis du ikke har oprettet en konto, kan du se bort fra denne e-mail.'
  },
  fi: {
    subject: 'Vahvista sähköpostiosoitteesi',
    intro: 'Kiitos rekisteröitymisestä. Vahvista alla olevalla painikkeella, että tämä sähköpostiosoite on sinun. Linkki on voimassa 24 tuntia.',
    button: 'Vahvista sähköposti',
    ignore: 'Jos et luonut tiliä, voit jättää tämän viestin huomiotta.'
  },
  et: {
    subject: 'Kinnita oma e-posti aadress',
    intro: 'Täname registreerumise eest. Klõpsa alloleval nupul, et kinnitada, et see e-posti aadress kuulub sulle. Link kehtib 24 tundi.',
    button: 'Kinnita e-post',
    ignore: 'Kui sa kontot ei loonud, jäta see kiri tähelepanuta.'
  },
  lv: {
    subject: 'Apstipriniet savu e-pastu',
    intro: 'Paldies par reģistrāciju. Noklikšķiniet uz pogas zemāk, lai apstiprinātu, ka šī e-pasta adrese pieder jums. Saite ir derīga 24 stundas.',
    button: 'Apstiprināt e-pastu',
    ignore: 'Ja neesat izveidojis kontu, ignorējiet šo e-pastu.'
  },
  lt: {
    subject: 'Patvirtinkite savo el. paštą',
    intro: 'Dėkojame, kad užsiregistravote. Paspauskite toliau esantį mygtuką ir patvirtinkite, kad šis el. pašto adresas priklauso jums. Nuoroda galioja 24 valandas.',
    button: 'Patvirtinti el. paštą',
    ignore: 'Jei paskyros nekūrėte, šį laišką ignoruokite.'
  },
  ja: {
    subject: 'メールアドレスの確認',
    intro: 'ご登録ありがとうございます。下のボタンをクリックして、このメールアドレスがご本人のものであることを確認してください。リンクの有効期限は24時間です。',
    button: 'メールアドレスを確認',
    ignore: 'アカウントを作成していない場合は、このメールを無視してください。'
  }
};

/** The HTML and plain-text parts of an account e-mail with one button. */
export function renderAccountEmail(locale: AppLocale, t: AccountEmailText, url: string): { subject: string; html: string; text: string } {
  const href = escapeHtml(url);
  const html = `<!doctype html>
<html lang="${locale}">
  <body style="font-family: -apple-system, Helvetica, Arial, sans-serif; background:#f4f5f7; margin:0; padding:24px;">
    <table role="presentation" width="100%" style="max-width:560px; margin:0 auto; background:#ffffff; border-radius:8px; overflow:hidden;">
      <tr>
        <td style="padding:32px;">
          <h1 style="font-size:20px; margin:0 0 16px; color:#111;">${escapeHtml(t.subject)}</h1>
          <p style="font-size:14px; color:#333; margin:0 0 24px; line-height:1.5;">${escapeHtml(t.intro)}</p>
          <p style="text-align:center; margin:0 0 8px;">
            <a href="${href}" style="display:inline-block; background:#111827; color:#ffffff; text-decoration:none; padding:12px 24px; border-radius:6px; font-size:14px;">${escapeHtml(t.button)}</a>
          </p>
          <p style="font-size:12px; color:#999; text-align:center; margin-top:24px; word-break:break-all;">${href}</p>
          <p style="font-size:12px; color:#999; margin-top:24px; line-height:1.5;">${escapeHtml(t.ignore)}</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  const text = [t.subject, '', t.intro, url, '', t.ignore].join('\n');
  return { subject: t.subject, html, text };
}

/**
 * Queues the "reset your password" email in the language of the page the
 * request came from (the link opens that language too). Throws only if the
 * database call fails; the forgot-password route catches that so the
 * anti-enumeration-safe response stays the same.
 */
export async function sendPasswordResetEmail(params: {
  to: string;
  resetUrl: string;
  userId: string;
  validMinutes: number;
  locale: EmailLocale;
}): Promise<void> {
  const mail = renderAccountEmail(params.locale, PASSWORD_RESET[params.locale], params.resetUrl);
  await enqueueAccountEmail({ kind: 'password_reset', to: params.to, ...mail, userId: params.userId, validMinutes: params.validMinutes });
}

/**
 * Queues the "confirm your new email address" link (profile → change email)
 * in the member's current UI language. Throws only if the database call fails.
 */
export async function sendEmailChangeEmail(params: {
  to: string;
  confirmUrl: string;
  userId: string;
  validMinutes: number;
  locale: EmailLocale;
}): Promise<void> {
  const mail = renderAccountEmail(params.locale, EMAIL_CHANGE[params.locale], params.confirmUrl);
  await enqueueAccountEmail({ kind: 'email_change', to: params.to, ...mail, userId: params.userId, validMinutes: params.validMinutes });
}

/** Queues the "confirm your email" link sent after signup and from the dashboard banner. Throws only if the database call fails. */
export async function sendEmailVerificationEmail(params: {
  to: string;
  confirmUrl: string;
  userId: string;
  validMinutes: number;
  locale: AppLocale;
}): Promise<void> {
  const mail = renderAccountEmail(params.locale, EMAIL_VERIFY[params.locale], params.confirmUrl);
  await enqueueAccountEmail({ kind: 'email_verify', to: params.to, ...mail, userId: params.userId, validMinutes: params.validMinutes });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
