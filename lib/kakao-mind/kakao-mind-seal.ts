import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import type { KakaoMindLocked } from "./kakao-mind-types";

/**
 * 카톡 속마음 유료 부분 암호 봉투 (서버 전용).
 * AES-256-GCM — 손님 기기에 맡겨도 서버 키 없이는 열 수 없고, 고치면 열리지 않는다.
 * 키: KAKAO_MIND_SECRET 이 있으면 그것, 없으면 서버 비밀값(service role 키)에서 용도별로 뽑아 쓴다.
 * 키를 바꾸면 그 전에 만든 봉투(아직 결제 안 한 분석·산 풀이 다시 보기)는 열리지 않는다 — 바꾸지 말 것.
 */

const VERSION = "km1";

function key(): Buffer {
  const base = process.env.KAKAO_MIND_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!base) throw new Error("kakao-mind seal key missing");
  return Buffer.from(hkdfSync("sha256", base, "myeongun-kakao-mind", "kakao-mind-seal-v1", 32));
}

export function sealLocked(locked: KakaoMindLocked): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(locked), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${VERSION}.${Buffer.concat([iv, tag, body]).toString("base64url")}`;
}

export function unsealLocked(sealed: string): KakaoMindLocked | null {
  try {
    const [version, payload] = sealed.split(".");
    if (version !== VERSION || !payload) return null;
    const raw = Buffer.from(payload, "base64url");
    if (raw.length < 29) return null;
    const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const text = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(text) as KakaoMindLocked;
    return parsed && typeof parsed.trueMind === "string" ? parsed : null;
  } catch {
    return null;
  }
}

/** 주문에 남기는 봉투 지문 — 결제 1건으로 다른 분석을 열지 못하게 맞춰 본다 */
export function sealFingerprint(sealed: string): string {
  return createHash("sha256").update(sealed).digest("hex").slice(0, 32);
}
