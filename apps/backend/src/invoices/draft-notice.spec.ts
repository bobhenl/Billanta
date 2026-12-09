import { describe, expect, it } from "vitest";
import { notificationPayloadFor } from "../notifications/notifications.service";
import { draftNotice } from "./draft-notice";

describe("draftNotice", () => {
  it("words the AI draft notification in Czech, Slovak or English", () => {
    expect(draftNotice("cs", "review", "Novák s.r.o.")).toEqual({ title: "Nový návrh faktury ke kontrole", body: "Odběratel: Novák s.r.o." });
    expect(draftNotice("sk", "review")).toEqual({ title: "Nový návrh faktúry na kontrolu" });
    expect(draftNotice("en", "review", "Murphy Ltd")).toEqual({ title: "New invoice draft to review", body: "Customer: Murphy Ltd" });
    expect(draftNotice("en", "paypal", "  ")).toEqual({ title: "New invoice draft from a PayPal payment" });
  });
});

describe("notificationPayloadFor", () => {
  const message = (l: "cs" | "sk" | "en") => ({ ...draftNotice(l, "review"), link: "/invoices/x" });

  it("follows the company's stored locale, English for an Irish, German or Japanese company", () => {
    expect(notificationPayloadFor(message, "cs").title).toBe("Nový návrh faktury ke kontrole");
    expect(notificationPayloadFor(message, "sk").title).toBe("Nový návrh faktúry na kontrolu");
    for (const locale of ["en", "de", "ja"]) expect(notificationPayloadFor(message, locale).title).toBe("New invoice draft to review");
  });

  it("keeps a plain payload as it is", () => {
    expect(notificationPayloadFor({ title: "Hotovo" }, "en")).toEqual({ title: "Hotovo" });
  });
});
