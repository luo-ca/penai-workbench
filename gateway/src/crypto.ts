import crypto from "node:crypto";

export interface SealedSessionPayload {
  token: string;
  upstreamUrl?: string;
  issuedAt: number;
}

function deriveKey(secret: string): Buffer {
  return Buffer.from(crypto.hkdfSync("sha256", Buffer.from(secret, "utf8"), Buffer.alloc(0), Buffer.from("penai-chat-session-v1"), 32));
}

export function sealSession(payload: SealedSessionPayload, secret: string): string {
  const key = deriveKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function openSession(
  sealed: string,
  secret: string,
  maxAgeMs = 7 * 24 * 60 * 60 * 1000,
): SealedSessionPayload | null {
  if (!sealed) return null;
  const parts = sealed.split(".");
  if (parts.length !== 3) return null;
  const [ivB64, tagB64, dataB64] = parts;
  try {
    const iv = Buffer.from(ivB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    const data = Buffer.from(dataB64, "base64url");
    if (iv.length !== 12 || tag.length !== 16) return null;
    const key = deriveKey(secret);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(decrypted) as Partial<SealedSessionPayload>;
    if (typeof parsed.token !== "string" || !parsed.token || typeof parsed.issuedAt !== "number") {
      return null;
    }
    if (parsed.upstreamUrl !== undefined && (typeof parsed.upstreamUrl !== "string" || !parsed.upstreamUrl)) {
      return null;
    }
    const now = Date.now();
    if (
      !Number.isFinite(parsed.issuedAt) ||
      parsed.issuedAt > now + 60_000 ||
      now - parsed.issuedAt > maxAgeMs
    ) {
      return null;
    }
    return {
      token: parsed.token,
      ...(parsed.upstreamUrl ? { upstreamUrl: parsed.upstreamUrl } : {}),
      issuedAt: parsed.issuedAt,
    };
  } catch {
    return null;
  }
}

export function generateCsrfToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function timingSafeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
