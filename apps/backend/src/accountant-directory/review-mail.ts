/**
 * The e-mail an accountant gets when staff decide their directory listing or
 * partner request. Sent to the listing's contact address through
 * EmailService.sendPlatformEmail (no tenant outbox: it is Billanta's own mail).
 */
export type ReviewMailLanguage = "cs" | "sk" | "en";

export interface ReviewMail {
  title: string;
  body: string;
}

/** The first of the listing's languages we write in, Czech otherwise. */
export function reviewMailLanguage(languages: readonly string[] | null | undefined): ReviewMailLanguage {
  const known = (languages ?? []).map((l) => l.toLowerCase()).find((l) => l === "cs" || l === "sk" || l === "en");
  return (known as ReviewMailLanguage | undefined) ?? "cs";
}

export type ReviewSubject = "listing" | "partner";

export function reviewMail(
  lang: ReviewMailLanguage,
  subject: ReviewSubject,
  status: "approved" | "rejected",
  note: string | null | undefined,
  siteUrl: string,
): ReviewMail {
  const reason = note?.trim() ? `\n\n${note.trim()}` : "";
  const url = `${siteUrl}/${lang}/settings/accountant-profile`;
  const T = TEXT[lang][subject];
  return status === "approved"
    ? { title: T.approvedTitle, body: `${T.approved} ${url}${reason}` }
    : { title: T.rejectedTitle, body: `${T.rejected} ${url}${reason}` };
}

const TEXT: Record<ReviewMailLanguage, Record<ReviewSubject, { approvedTitle: string; approved: string; rejectedTitle: string; rejected: string }>> = {
  cs: {
    listing: {
      approvedTitle: "Váš profil v adresáři účetních je zveřejněný",
      approved: "Profil jsme zkontrolovali a schválili, teď ho uvidí návštěvníci adresáře. Upravit ho můžete tady:",
      rejectedTitle: "Váš profil v adresáři účetních zatím nezveřejníme",
      rejected: "Profil jsme zatím nemohli schválit. Po úpravě ho znovu zkontrolujeme:",
    },
    partner: {
      approvedTitle: "Partnerský program je pro vás zapnutý",
      approved: "Vaši žádost o partnerský program jsme schválili. Podrobnosti najdete tady:",
      rejectedTitle: "Žádost o partnerský program",
      rejected: "Vaši žádost o partnerský program jsme zatím nemohli schválit. Podrobnosti najdete tady:",
    },
  },
  sk: {
    listing: {
      approvedTitle: "Váš profil v adresári účtovníkov je zverejnený",
      approved: "Profil sme skontrolovali a schválili, teraz ho uvidia návštevníci adresára. Upraviť ho môžete tu:",
      rejectedTitle: "Váš profil v adresári účtovníkov zatiaľ nezverejníme",
      rejected: "Profil sme zatiaľ nemohli schváliť. Po úprave ho znova skontrolujeme:",
    },
    partner: {
      approvedTitle: "Partnerský program máte zapnutý",
      approved: "Vašu žiadosť o partnerský program sme schválili. Podrobnosti nájdete tu:",
      rejectedTitle: "Žiadosť o partnerský program",
      rejected: "Vašu žiadosť o partnerský program sme zatiaľ nemohli schváliť. Podrobnosti nájdete tu:",
    },
  },
  en: {
    listing: {
      approvedTitle: "Your accountant directory profile is live",
      approved: "We reviewed and approved your profile, and visitors to the directory can now see it. You can edit it here:",
      rejectedTitle: "Your accountant directory profile is not public yet",
      rejected: "We could not approve your profile yet. Once you edit it, we will review it again:",
    },
    partner: {
      approvedTitle: "The partner programme is on for you",
      approved: "We approved your partner programme request. Details are here:",
      rejectedTitle: "Your partner programme request",
      rejected: "We could not approve your partner programme request yet. Details are here:",
    },
  },
};
