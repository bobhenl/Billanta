import { createHmac, timingSafeEqual } from "node:crypto";
import { escapeHtml, htmlToText, type EmailLocale } from "../email/email-render";

/**
 * The e-mail an author gets when staff move their item to planned, done or
 * declined, and its unsubscribe link.
 *
 * The link has the same `<payload>.<signature>` shape as the member and
 * newsletter links, so the existing /unsubscribe page and the one-click
 * route take it, but under its own HMAC label: it can never verify as one of
 * the others. Payload is base64url("fb:<userId>"); it turns off
 * users.feedback_emails and nothing else.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sign(payload: string, secret: string): string {
  const key = createHmac("sha256", secret).update("billanta:feedback-unsubscribe:v1").digest();
  return createHmac("sha256", key).update(payload).digest("base64url");
}

export function signFeedbackUnsubscribeToken(userId: string, secret: string): string {
  const payload = Buffer.from(`fb:${userId}`).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

/** The user id, or null for anything that is not a valid feedback token. */
export function verifyFeedbackUnsubscribeToken(token: string, secret: string): string | null {
  if (typeof token !== "string" || token.length > 400) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const decoded = Buffer.from(payload, "base64url").toString("utf8");
  if (!decoded.startsWith("fb:")) return null;
  const id = decoded.slice(3);
  return UUID.test(id) ? id : null;
}

type MailStatus = "planned" | "done" | "declined";

const T: Record<
  EmailLocale,
  { subject: Record<MailStatus, string>; lead: Record<MailStatus, string>; note: string; open: string; why: string; unsubscribe: string }
> = {
  cs: {
    subject: { planned: "Váš podnět plánujeme", done: "Váš podnět je vyřešený", declined: "K vašemu podnětu" },
    lead: {
      planned: "Děkujeme za podnět. Zařadili jsme ho do plánu:",
      done: "Děkujeme za podnět. Tohle je hotové a už to v Billantě najdete:",
      declined: "Děkujeme za podnět. Tohle teď dělat nebudeme:",
    },
    note: "Poznámka od nás",
    open: "Zobrazit nástěnku nápadů",
    why: "Tento e-mail dostáváte, protože jste tento podnět poslali z účtu v Billantě.",
    unsubscribe: "Neposílat e-maily o stavu mých podnětů",
  },
  sk: {
    subject: { planned: "Váš podnet plánujeme", done: "Váš podnet je vyriešený", declined: "K vášmu podnetu" },
    lead: {
      planned: "Ďakujeme za podnet. Zaradili sme ho do plánu:",
      done: "Ďakujeme za podnet. Toto je hotové a v Billante to už nájdete:",
      declined: "Ďakujeme za podnet. Toto teraz robiť nebudeme:",
    },
    note: "Poznámka od nás",
    open: "Zobraziť nástenku nápadov",
    why: "Tento e-mail dostávate, pretože ste tento podnet poslali z účtu v Billante.",
    unsubscribe: "Neposielať e-maily o stave mojich podnetov",
  },
  en: {
    subject: { planned: "Your feedback is planned", done: "Your feedback is done", declined: "About your feedback" },
    lead: {
      planned: "Thanks for your feedback. We've put it on the plan:",
      done: "Thanks for your feedback. This is done and already in Billanta:",
      declined: "Thanks for your feedback. We won't be doing this for now:",
    },
    note: "Our note",
    open: "Open the ideas board",
    why: "You're getting this e-mail because you sent this feedback from your Billanta account.",
    unsubscribe: "Stop e-mails about the status of my feedback",
  },
};

export function renderFeedbackStatusEmail(input: {
  locale: EmailLocale;
  status: MailStatus;
  subject: string;
  note: string | null;
  /** The public board; null for items that are not on it (bug reports, pending ones). */
  boardUrl: string | null;
  unsubscribeUrl: string;
}): { subject: string; html: string; text: string } {
  const t = T[input.locale];
  const note = input.note?.trim()
    ? `<p style="color:#6b7280;font-size:13px;margin:16px 0 4px;">${t.note}</p><p style="color:#374151;line-height:1.5;margin:0 0 16px;">${escapeHtml(input.note.trim()).replace(/\r?\n/g, "<br>")}</p>`
    : "";
  const button = input.boardUrl
    ? `<p><a href="${escapeHtml(input.boardUrl)}" style="display:inline-block;background:#4f46e5;color:#fff;text-decoration:none;padding:10px 20px;border-radius:8px;font-size:14px;">${t.open}</a></p>`
    : "";
  const html = `<!doctype html><html lang="${input.locale}"><body style="font-family:Arial,sans-serif;background:#f6f7f9;padding:24px;">
      <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;padding:28px;">
        <p style="color:#374151;line-height:1.5;margin:0 0 8px;">${t.lead[input.status]}</p>
        <h1 style="font-size:18px;margin:0 0 12px;color:#111;">${escapeHtml(input.subject)}</h1>
        ${note}
        ${button}
        <p style="color:#9ca3af;font-size:12px;margin-top:24px;">${t.why} <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#6b7280;">${t.unsubscribe}</a></p>
      </div></body></html>`;
  return { subject: t.subject[input.status], html, text: htmlToText(html) };
}
