import { NextRequest, NextResponse } from "next/server";
import { hasValidAdminSession } from "@/lib/auth/admin-session";
import { fulfillProductOrder } from "@/lib/paid/product-order";
import { createSupabaseAdminClient } from "@/lib/supabase/admin-client";
import { GLOBAL_PRODUCT_IDS, verifyGoogleGlobalPurchase } from "@/lib/payments/verify-google-global";
import { dayMasterFromDate } from "@/lib/global/day-master";
import {
  MATCH_GRADE,
  calculateGlobalMatch,
  calculateLove,
  generateLove,
  generateMatch,
  type GlobalRelation,
  type LoveDetail,
  type LoveInput,
  type MatchDetail,
  type MatchInput,
} from "@/lib/global/readings";

/**
 * 글로벌(영어) 앱 유료 풀이 — 연애 사주(love)·궁합(match). 새 라우트(기존 API 는 그대로).
 * 앱이 구글 인앱결제 영수증(purchaseToken)을 보내면 결제 확인 → 주문 저장 → AI 풀이.
 * 순서·중복 방지는 lib/paid/product-order.ts 가 지킨다. 웹 결제는 없다.
 * 운영자 모드(admin: true + 운영자 로그인)는 결제 없이 만든다 — 시험·홍보용.
 */

export const runtime = "nodejs";
export const maxDuration = 120;

const RELATIONS: GlobalRelation[] = ["crush", "partner", "ex"];

function bad(message: string, status = 400) {
  return NextResponse.json({ success: false, message }, { status });
}

/** 공통 주문 처리의 한국어 오류는 영어로 바꿔 보낸다 */
function english(message: string, status: number): string {
  if (!/[가-힣]/.test(message)) return message;
  if (status === 409) return "This purchase was already used for another reading.";
  if (status === 400) return "Please check what you entered.";
  return "Something went wrong. Open it again in a moment and you won't be charged again.";
}

function readName(v: unknown): string {
  return typeof v === "string" ? v.trim().slice(0, 20) : "";
}

function readLove(body: Record<string, unknown>): LoveInput | null {
  const birthDate = typeof body.birthDate === "string" ? body.birthDate.trim() : "";
  return dayMasterFromDate(birthDate) ? { birthDate } : null;
}

function readMatch(body: Record<string, unknown>): MatchInput | null {
  const me = (body.me ?? {}) as Record<string, unknown>;
  const them = (body.them ?? {}) as Record<string, unknown>;
  const relation = body.relation as GlobalRelation;
  const meDate = typeof me.birthDate === "string" ? me.birthDate.trim() : "";
  const themDate = typeof them.birthDate === "string" ? them.birthDate.trim() : "";
  if (!dayMasterFromDate(meDate) || !dayMasterFromDate(themDate) || !RELATIONS.includes(relation)) return null;
  return {
    me: { name: readName(me.name), birthDate: meDate },
    them: { name: readName(them.name), birthDate: themDate },
    relation,
  };
}

function buildLove(input: LoveInput, detail: LoveDetail) {
  const c = calculateLove(input);
  return {
    product: "love" as const,
    facts: {
      dayMaster: { key: c.dayMaster.key, name: c.dayMaster.name, symbol: c.dayMaster.symbol, hanja: c.dayMaster.hanja },
      spousePalace: c.spousePalace,
      peachAnimal: c.peachAnimal,
      peachInChart: c.peachInChart,
      missing: c.missing,
    },
    detail,
  };
}

function buildMatch(input: MatchInput, detail: MatchDetail) {
  const c = calculateGlobalMatch(input);
  return {
    product: "match" as const,
    facts: {
      me: { name: input.me.name, dayMaster: dayMasterFromDate(input.me.birthDate)!.name },
      them: { name: input.them.name, dayMaster: dayMasterFromDate(input.them.birthDate)!.name },
      relation: input.relation,
      score: c.score,
      grade: MATCH_GRADE[c.grade],
    },
    detail,
  };
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return bad("Please check what you entered.");
  }

  const product = body.product === "love" || body.product === "match" ? body.product : null;
  if (!product) return bad("Unknown reading.");

  const adminFree = body.admin === true;
  const purchaseToken = typeof body.purchaseToken === "string" ? body.purchaseToken.trim() : "";
  if (!adminFree && (!purchaseToken || purchaseToken.length > 500)) return bad("Purchase not found.");
  if (adminFree && !hasValidAdminSession(req)) return bad("Admin login required.", 403);

  const supabase = createSupabaseAdminClient();
  if (!supabase) return bad("Something went wrong on our side. Please try again later.", 503);

  const common = {
    supabase,
    paymentRef: adminFree ? `admin:${crypto.randomUUID()}` : `global:${purchaseToken}`,
    platform: adminFree ? ("admin" as const) : ("global" as const),
    amountWon: 0,
    verify: async () =>
      adminFree
        ? { ok: true as const }
        : verifyGoogleGlobalPurchase({ productId: GLOBAL_PRODUCT_IDS[product], purchaseToken }),
  };

  try {
    const outcome =
      product === "love"
        ? await fulfillProductOrder({
            ...common,
            product: "global_love",
            input: readLove(body),
            ownerKey: (i: LoveInput) => i.birthDate,
            validate: (i: LoveInput) => void calculateLove(i),
            generate: (i: LoveInput) => generateLove(calculateLove(i)),
            build: buildLove,
          })
        : await fulfillProductOrder({
            ...common,
            product: "global_match",
            input: readMatch(body),
            ownerKey: (i: MatchInput) => `${i.me.birthDate}|${i.them.birthDate}`,
            validate: (i: MatchInput) => void calculateGlobalMatch(i),
            generate: (i: MatchInput) => generateMatch(i, calculateGlobalMatch(i)),
            build: buildMatch,
          });

    if (!outcome.ok) return bad(english(outcome.message, outcome.status), outcome.status);
    const { ok: _ok, ...paid } = outcome;
    return NextResponse.json({ success: true, ...paid });
  } catch (error) {
    console.error("[global-reading] unexpected error", error);
    return bad("Something went wrong. Open it again in a moment and you won't be charged again.", 500);
  }
}
