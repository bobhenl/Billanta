/**
 * Pure parts of the changelog: locale fallback, the Discord webhook check
 * and the Discord message. Kept free of Nest and the DB so they are
 * unit-tested directly.
 */

/** Every UI locale; an entry may be written in any of them. Mirrors apps/frontend/i18n/locales.ts. */
export const CHANGELOG_LOCALES = ["cs", "sk", "en", "de", "pl", "uk", "hu", "ro", "fr", "es", "it", "nl", "pt"] as const;
export type ChangelogLocale = (typeof CHANGELOG_LOCALES)[number];

export const isChangelogLocale = (raw: string): raw is ChangelogLocale => (CHANGELOG_LOCALES as readonly string[]).includes(raw);

/**
 * Which rows to try, in order, for a visitor in `locale`: their own, then
 * the language the site's long-form content uses for them (cs/sk/en, the
 * same rule as the frontend's contentLocale()), then English.
 */
export function fallbackChain(locale: ChangelogLocale): ChangelogLocale[] {
  const content: ChangelogLocale = locale === "cs" || locale === "sk" ? locale : "en";
  return [...new Set<ChangelogLocale>([locale, content, "en"])];
}

/**
 * One entry per series: the first locale in the chain that has a row. The
 * rows come in any order; the result keeps the order of the first row seen
 * per series, so a query sorted by date stays sorted.
 */
export function pickPerSeries<T extends { seriesKey: string; locale: string }>(rows: T[], chain: readonly string[]): T[] {
  const best = new Map<string, T>();
  const rank = (l: string) => {
    const i = chain.indexOf(l);
    return i < 0 ? Number.POSITIVE_INFINITY : i;
  };
  for (const row of rows) {
    if (rank(row.locale) === Number.POSITIVE_INFINITY) continue;
    const cur = best.get(row.seriesKey);
    if (!cur || rank(row.locale) < rank(cur.locale)) best.set(row.seriesKey, row);
  }
  const order = [...new Set(rows.map((r) => r.seriesKey))];
  return order.flatMap((k) => (best.has(k) ? [best.get(k)!] : []));
}

/**
 * Hosts a Discord webhook may live on. The URL comes from an env var, but
 * the backend fetches it, so anything else (an internal address, a cloud
 * metadata endpoint) is refused rather than trusted.
 */
const WEBHOOK_HOSTS = new Set([
  "discord.com",
  "www.discord.com",
  "canary.discord.com",
  "ptb.discord.com",
  "discordapp.com",
  "www.discordapp.com",
]);

/** The webhook URL when it is a plain https Discord webhook, otherwise null. */
export function discordWebhookUrl(raw: string | undefined): URL | null {
  if (!raw?.trim()) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (!WEBHOOK_HOSTS.has(url.hostname.toLowerCase())) return null;
  if (!/^\/api\/webhooks\/\d+\/[\w-]+\/?$/.test(url.pathname)) return null;
  return url;
}

const KIND_LABELS: Record<string, Record<string, string>> = {
  cs: { new: "Novinka", improved: "Vylepšení", fixed: "Oprava" },
  sk: { new: "Novinka", improved: "Vylepšenie", fixed: "Oprava" },
  en: { new: "New", improved: "Improved", fixed: "Fixed" },
};

/** Discord caps a message at 2000 characters. Mentions are also disabled in the payload (allowed_mentions). */
export function discordMessage(entry: { title: string; body: string; kind: string; locale: string }, link: string): { content: string } {
  const labels = KIND_LABELS[entry.locale] ?? KIND_LABELS.en!;
  const label = labels[entry.kind] ?? labels.new!;
  const plain = entry.body
    .replace(/\r\n/g, "\n")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/@/g, "@\u200b")
    .trim();
  const head = `**${label}: ${entry.title.replace(/@/g, "@\u200b")}**\n`;
  const tail = `\n\n<${link}>`;
  const room = 2000 - head.length - tail.length;
  const text = plain.length > room ? `${plain.slice(0, Math.max(0, room - 1)).trimEnd()}…` : plain;
  return { content: head + text + tail };
}

/** First paragraph as plain text, for the dashboard panel. */
export function excerpt(body: string, max = 220): string {
  const first =
    body
      .replace(/\r\n/g, "\n")
      .split(/\n\s*\n/)
      .map((b) => b.trim())
      .find((b) => b && !b.startsWith("#")) ?? "";
  const plain = first
    .replace(/^\s*- /gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}
