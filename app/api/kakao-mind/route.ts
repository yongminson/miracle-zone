import { NextRequest, NextResponse } from "next/server";
import { KakaoMindInputError, analyzeKakaoChat } from "@/lib/kakao-mind/kakao-mind-ai";
import { sealLocked } from "@/lib/kakao-mind/kakao-mind-seal";
import { readSajuInput } from "@/lib/kakao-mind/kakao-mind-saju";
import {
  KAKAO_MIND_CONTEXT_MAX,
  KAKAO_MIND_MAX_IMAGES,
  KAKAO_MIND_RELATIONS,
  type KakaoMindRelation,
} from "@/lib/kakao-mind/kakao-mind-types";

/**
 * 카톡 속마음 무료 분석 (새 경로, 2026-12-08).
 * 캡처를 받아 AI 로 한 번 분석하고 → 무료 부분(호감도·온도·한 줄)은 그대로, 유료 부분은 암호 봉투로 돌려준다.
 * 캡처·대화 내용은 저장하지 않고 로그에도 남기지 않는다.
 */

export const runtime = "nodejs";
export const maxDuration = 120;

/** 캡처 합계 상한(base64 글자 수) — Vercel 요청 크기 4.5MB 안쪽. 화면에서 줄여 보낸다 */
const MAX_TOTAL_CHARS = 4_000_000;
const IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

/** 같은 서버 인스턴스 안에서만 세는 느슨한 하루 한도(비용 폭주 방지). 정식 1일 1회는 화면이 기기 기준으로 막는다 */
const DAILY_LIMIT_PER_IP = 8;
const hits = new Map<string, { day: string; count: number }>();

function kstDay(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}

function overLimit(ip: string): boolean {
  const day = kstDay();
  const cur = hits.get(ip);
  if (!cur || cur.day !== day) {
    if (hits.size > 5000) hits.clear();
    hits.set(ip, { day, count: 1 });
    return false;
  }
  cur.count += 1;
  return cur.count > DAILY_LIMIT_PER_IP;
}

function bad(message: string, status = 400) {
  return NextResponse.json({ success: false, message }, { status });
}

export async function POST(req: NextRequest) {
  if (!process.env.OPENAI_API_KEY) return bad("서버 설정 문제로 분석하지 못했어요.", 503);
  try {
    const body = (await req.json()) as { images?: unknown; relation?: unknown; context?: unknown; saju?: unknown };
    const images = Array.isArray(body.images) ? body.images.filter((v): v is string => typeof v === "string") : [];
    if (images.length === 0) return bad("카톡 대화 캡처를 올려 주세요.");
    if (images.length > KAKAO_MIND_MAX_IMAGES) return bad(`캡처는 ${KAKAO_MIND_MAX_IMAGES}장까지 올릴 수 있어요.`);
    if (images.some((img) => !IMAGE_RE.test(img))) return bad("사진 파일만 올릴 수 있어요.");
    if (images.reduce((n, img) => n + img.length, 0) > MAX_TOTAL_CHARS) return bad("캡처 용량이 너무 커요. 장수를 줄여 주세요.");

    const relation = (KAKAO_MIND_RELATIONS.some((r) => r.value === body.relation) ? body.relation : "some") as KakaoMindRelation;

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (overLimit(ip)) return bad("오늘 분석 횟수를 다 썼어요. 내일 다시 이용해 주세요.", 429);

    // 상황 한 줄(선택, 12/8 추가) — 없으면 예전과 같다(토스 옛 화면 호환)
    const context = typeof body.context === "string" ? body.context.replace(/\s+/g, " ").trim().slice(0, KAKAO_MIND_CONTEXT_MAX) : "";

    // 두 사람 생일(선택, 12/8 사주 결합) — 둘 다 맞는 형식일 때만 쓴다. 없으면 예전과 같다
    const sajuRaw = (body.saju ?? {}) as { me?: unknown; partner?: unknown };
    const sajuMe = readSajuInput(sajuRaw.me);
    const sajuPartner = readSajuInput(sajuRaw.partner);
    const saju = sajuMe && sajuPartner ? { me: sajuMe, partner: sajuPartner } : null;

    const { free, locked } = await analyzeKakaoChat({ images, relation, context, saju });
    return NextResponse.json({ success: true, free, sealed: sealLocked(locked), relation });
  } catch (error) {
    if (error instanceof KakaoMindInputError) return bad(error.message, 422);
    // 대화 내용이 섞이지 않게 오류 종류만 남긴다
    console.error("[kakao-mind] analyze failed", error instanceof Error ? error.message.slice(0, 120) : "unknown");
    return bad("분석 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.", 500);
  }
}
