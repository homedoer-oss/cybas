export interface TelegramUserPayload {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface VerifiedInitData {
  user: TelegramUserPayload;
  authDate: number;
  startParam?: string;
}

export interface SessionTokenPayload {
  sub: string; // internal user.id
  tgId: number;
  name: string;
  exp: number;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function encodeUtf8(input: string): Uint8Array<ArrayBuffer> {
  const encoded = textEncoder.encode(input);
  const copy = new Uint8Array(encoded.length);
  copy.set(encoded);
  return copy;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function importHmacKey(rawKey: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    rawKey,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

/**
 * Verifies Telegram Mini App initData using Web Crypto constant-time verify().
 * Reference: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export async function verifyTelegramInitData(
  initDataRaw: string,
  botToken: string,
  maxAgeSeconds = 3600
): Promise<VerifiedInitData | null> {
  const params = new URLSearchParams(initDataRaw);
  const hashHex = params.get("hash");
  if (!hashHex) return null;

  const signatureBytes = hexToBytes(hashHex);
  if (!signatureBytes) return null;

  const entries: string[] = [];
  for (const [key, value] of params.entries()) {
    if (key !== "hash") {
      entries.push(`${key}=${value}`);
    }
  }
  entries.sort((a, b) => a.localeCompare(b));
  const dataCheckString = entries.join("\n");

  const webAppKey = await importHmacKey(encodeUtf8("WebAppData"));
  const secretKeyBytes = new Uint8Array(
    await crypto.subtle.sign("HMAC", webAppKey, encodeUtf8(botToken))
  );
  const verifyKey = await importHmacKey(secretKeyBytes);
  const valid = await crypto.subtle.verify(
    "HMAC",
    verifyKey,
    signatureBytes,
    encodeUtf8(dataCheckString)
  );
  if (!valid) return null;

  const authDate = Number(params.get("auth_date") ?? "0");
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate <= 0 || nowSec - authDate > maxAgeSeconds) {
    return null;
  }

  const userJson = params.get("user");
  if (!userJson) return null;

  try {
    const user = JSON.parse(userJson) as TelegramUserPayload;
    if (!user || typeof user.id !== "number" || typeof user.first_name !== "string") {
      return null;
    }
    return {
      user,
      authDate,
      startParam: params.get("start_param") ?? undefined,
    };
  } catch {
    return null;
  }
}

export async function signSessionJwt(
  payload: Omit<SessionTokenPayload, "exp">,
  secret: string,
  ttlSeconds = 60 * 60 * 24
): Promise<string> {
  const header = toBase64Url(encodeUtf8(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const fullPayload: SessionTokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = toBase64Url(encodeUtf8(JSON.stringify(fullPayload)));
  const signingInput = `${header}.${body}`;

  const key = await importHmacKey(encodeUtf8(secret));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, encodeUtf8(signingInput)));
  return `${signingInput}.${toBase64Url(sig)}`;
}

export async function verifySessionJwt(
  token: string,
  secret: string
): Promise<SessionTokenPayload | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, sigB64] = parts;
  let sigBytes: Uint8Array<ArrayBuffer>;
  try {
    sigBytes = fromBase64Url(sigB64);
  } catch {
    return null;
  }

  const key = await importHmacKey(encodeUtf8(secret));
  const ok = await crypto.subtle.verify(
    "HMAC",
    key,
    sigBytes,
    encodeUtf8(`${header}.${body}`)
  );
  if (!ok) return null;

  try {
    const payload = JSON.parse(textDecoder.decode(fromBase64Url(body))) as SessionTokenPayload;
    if (!payload.sub || typeof payload.exp !== "number") return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Constant-time string verification using Web Crypto HMAC comparison. */
export async function timingSafeEqualStrings(a: string, b: string): Promise<boolean> {
  const key = await importHmacKey(encodeUtf8("constant-time-compare"));
  const macA = new Uint8Array(await crypto.subtle.sign("HMAC", key, encodeUtf8(a)));
  return crypto.subtle.verify("HMAC", key, macA, encodeUtf8(b));
}
