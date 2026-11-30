export const NICKNAME_MIN_LEN = 3;
export const NICKNAME_MAX_LEN = 16;
export const CLAN_NAME_MIN_LEN = 3;
export const CLAN_NAME_MAX_LEN = 24;
export const CLAN_TAG_MIN_LEN = 2;
export const CLAN_TAG_MAX_LEN = 5;

export type NameValidationError =
  | "TOO_SHORT"
  | "TOO_LONG"
  | "INVALID_CHARS"
  | "FORBIDDEN_LINK";

export type NameValidationResult =
  | { ok: true; value: string }
  | { ok: false; error: NameValidationError };

const ALLOWED_NICKNAME_RE = /^[\p{L}\p{N}_\-\s]+$/u;
const ALLOWED_CLAN_TAG_RE = /^[\p{L}\p{N}]+$/u;
const LETTER_OR_DIGIT_RE = /[\p{L}\p{N}]/gu;

const HOMOGLYPH_MAP: Record<string, string> = {
  а: "a",
  е: "e",
  ё: "e",
  о: "o",
  р: "p",
  с: "c",
  у: "y",
  х: "x",
  і: "i",
  ї: "i",
  к: "k",
  м: "m",
  т: "t",
  в: "b",
  н: "h",
};

function foldHomoglyphs(input: string): string {
  return input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/./g, (ch) => HOMOGLYPH_MAP[ch] ?? ch);
}

export function containsForbiddenPromo(raw: string): boolean {
  const folded = foldHomoglyphs(raw);
  const compact = folded.replace(/\s+/g, "");

  // Direct mentions, URLs, Telegram / Discord / shortener links
  if (folded.includes("@")) return true;
  if (/https?:\/\/|tg:\/\/|www\./i.test(compact)) return true;
  if (/(?:^|[^a-z0-9])(t\.me|telegram\.me|telegram\.dog|discord\.gg|youtu\.be|bit\.ly|tinyurl\.com)(?:[^a-z0-9]|$)/i.test(compact)) {
    return true;
  }

  // Spaced-out t . me or domain patterns
  if (/\bt\s*\.\s*m\s*e\b/i.test(folded)) return true;
  if (
    /[a-z0-9-]+\s*\.\s*(com|net|org|io|me|ua|ru|xyz|app|gg|tv|pro|site|online|top|club|cc|ly|co|info|biz|store|shop|fun|win|bet|casino)\b/i.test(
      folded
    )
  ) {
    return true;
  }

  // Telegram bot handle suffix pattern (e.g. free_ton_bot, scam_bot)
  if (/_[a-z0-9]*bot\b/i.test(folded)) return true;

  return false;
}

export function normalizeDisplayName(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function validateNickname(raw: string): NameValidationResult {
  if (containsForbiddenPromo(raw)) {
    return { ok: false, error: "FORBIDDEN_LINK" };
  }

  const value = normalizeDisplayName(raw);
  if (value.length < NICKNAME_MIN_LEN) return { ok: false, error: "TOO_SHORT" };
  if (value.length > NICKNAME_MAX_LEN) return { ok: false, error: "TOO_LONG" };
  if (!ALLOWED_NICKNAME_RE.test(value)) return { ok: false, error: "INVALID_CHARS" };

  const alnumCount = (value.match(LETTER_OR_DIGIT_RE) ?? []).length;
  if (alnumCount < 2) return { ok: false, error: "INVALID_CHARS" };

  return { ok: true, value };
}

export function validateClanName(raw: string): NameValidationResult {
  if (containsForbiddenPromo(raw)) {
    return { ok: false, error: "FORBIDDEN_LINK" };
  }

  const value = normalizeDisplayName(raw);
  if (value.length < CLAN_NAME_MIN_LEN) return { ok: false, error: "TOO_SHORT" };
  if (value.length > CLAN_NAME_MAX_LEN) return { ok: false, error: "TOO_LONG" };
  if (!ALLOWED_NICKNAME_RE.test(value)) return { ok: false, error: "INVALID_CHARS" };

  const alnumCount = (value.match(LETTER_OR_DIGIT_RE) ?? []).length;
  if (alnumCount < 2) return { ok: false, error: "INVALID_CHARS" };

  return { ok: true, value };
}

export function validateClanTag(raw: string): NameValidationResult {
  if (containsForbiddenPromo(raw)) {
    return { ok: false, error: "FORBIDDEN_LINK" };
  }

  const value = normalizeDisplayName(raw).toUpperCase();
  if (value.length < CLAN_TAG_MIN_LEN) return { ok: false, error: "TOO_SHORT" };
  if (value.length > CLAN_TAG_MAX_LEN) return { ok: false, error: "TOO_LONG" };
  if (!ALLOWED_CLAN_TAG_RE.test(value)) return { ok: false, error: "INVALID_CHARS" };

  return { ok: true, value };
}

function stableDigits(seed: number | string): string {
  let hash = 2166136261;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return String(1000 + (Math.abs(hash) % 9000));
}

export function generateFallbackNickname(seed: number | string): string {
  return `Commander-${stableDigits(seed)}`;
}

export function deriveInitialNickname(telegramFirstName: string, seed: number | string): string {
  if (!telegramFirstName || containsForbiddenPromo(telegramFirstName)) {
    return generateFallbackNickname(seed);
  }

  // Strip emojis / symbols and keep only allowed nickname characters
  const stripped = normalizeDisplayName(
    telegramFirstName.replace(/[^\p{L}\p{N}_\-\s]/gu, " ")
  ).slice(0, NICKNAME_MAX_LEN).trim();

  const checked = validateNickname(stripped);
  if (checked.ok) return checked.value;
  return generateFallbackNickname(seed);
}

export function getSafeDisplayName(
  nickname: string | null | undefined,
  firstName: string | null | undefined,
  seed: number | string
): string {
  if (nickname) {
    const checked = validateNickname(nickname);
    if (checked.ok) return checked.value;
  }
  return deriveInitialNickname(firstName ?? "", seed);
}
