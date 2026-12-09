/**
 * Whether the Telegram and WhatsApp bots are live. They need the ai-service
 * deployed with its bot tokens, which the frontend cannot see, so the switch
 * is its own runtime value: `CHAT_BOTS_LIVE=1`. Off by default, and while it
 * is off the site talks about in-app dictation only and never promises a bot
 * nobody answers.
 */
export function chatBotsLive(): boolean {
  return /^(1|true|on|yes)$/i.test((process.env.CHAT_BOTS_LIVE ?? '').trim());
}

const SUFFIX = 'Chat';

/**
 * Resolves the bot variants in a message catalog. A key `<name>Chat` next to
 * `<name>` holds the copy that mentions Telegram or WhatsApp; `<name>` holds
 * the copy for in-app dictation. With the bots live the `Chat` text takes the
 * key's place. Either way the `Chat` keys are dropped, so components read
 * `<name>` only and never need to know about the flag.
 */
export function withChatVariants<T>(messages: T, live: boolean): T {
  return resolve(messages, live) as T;
}

function resolve(value: unknown, live: boolean): unknown {
  if (Array.isArray(value)) return value.map((item) => resolve(item, live));
  if (!value || typeof value !== 'object') return value;
  const src = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(src)) {
    if (key.endsWith(SUFFIX) && key.slice(0, -SUFFIX.length) in src) continue;
    const chat = src[key + SUFFIX];
    out[key] = resolve(live && chat !== undefined ? chat : item, live);
  }
  return out;
}
