import { NextRequest, NextResponse } from "next/server";
import { hasValidAdminSession } from "@/lib/auth/admin-session";
import { fulfillProductOrder } from "@/lib/paid/product-order";
import { createSupabaseAdminClient } from "@/lib/supabase/admin-client";
import { GLOBAL_PRODUCT_IDS, verifyGoogleGlobalPurchase } from "@/lib/payments/verify-google-global";
import { dayMasterFromDate, parseBirthTime } from "@/lib/global/day-master";
import {
  MATCH_GRADE,
  calculateEx,
  calculateGlobalMatch,
  calculateLove,
  calculateYear,
  generateEx,
  generateLove,
  generateMatch,
  generateYear,
  type ExDetail,
  type ExInput,
  type GlobalCareerFocus,
  type GlobalExStage,
  type GlobalLoveFocus,
  type GlobalLoveStatus,
  type GlobalOrientation,
  type GlobalRelation,
  type LoveDetail,
  type LoveInput,
  type MatchDetail,
  type MatchInput,
  type YearDetail,
  type YearInput,
} from "@/lib/global/readings";

/**
 * 글로벌(영어) 앱 정예 4종 유료 풀이 — 연애(love)·궁합(match)·재회/썸(ex)·2027 운세/재물(year).
 * 구글 인앱결제 영수증(purchaseToken) 검증 → 주문 선저장 → AI 5챕터 생성.
 */

export const runtime = "nodejs";
export const maxDuration = 120;

type GlobalProductKey = keyof typeof GLOBAL_PRODUCT_IDS;

const PRODUCTS = new Set<GlobalProductKey>(["love", "match", "ex", "year"]);
const RELATIONS: GlobalRelation[] = ["crush", "partner", "ex"];
const LOVE_STATUSES = new Set<GlobalLoveStatus>(["single", "crush", "relationship", "ex"]);
const LOVE_FOCUSES = new Set<GlobalLoveFocus>(["next_partner", "pattern", "their_feelings", "turning_point"]);
const ORIENTATIONS = new Set<GlobalOrientation>(["men", "women", "everyone"]);
const EX_STAGES = new Set<GlobalExStage>(["ghosted", "mixed", "breakup", "nocontact"]);
const CAREER_FOCUSES = new Set<GlobalCareerFocus>(["promotion", "switch", "business", "wealth"]);

function bad(message: string, status = 400) {
  return NextResponse.json({ success: false, message }, { status });
}

function english(message: string, status: number): string {
  if (!/[가-힣]/.test(message)) return message;
  if (status === 409) return "This purchase was already used for another reading.";
  if (status === 400) return "Please check what you entered.";
  return "Something went wrong. Open it again in a moment and you won't be charged again.";
}

function readName(v: unknown): string {
  return typeof v === "string" ? v.trim().slice(0, 24) : "";
}

function readTime(v: unknown): string | undefined {
  const raw = typeof v === "string" ? v.trim() : "";
  return parseBirthTime(raw) ? raw : undefined;
}

function readWorry(v: unknown): string | undefined {
  return typeof v === "string" ? v.trim().slice(0, 240) || undefined : undefined;
}

function readLove(body: Record<string, unknown>): LoveInput | null {
  const birthDate = typeof body.birthDate === "string" ? body.birthDate.trim() : "";
  if (!dayMasterFromDate(birthDate)) return null;
  const orientation =
    typeof body.orientation === "string" && ORIENTATIONS.has(body.orientation as GlobalOrientation)
      ? (body.orientation as GlobalOrientation)
      : undefined;
  const loveStatus =
    typeof body.loveStatus === "string" && LOVE_STATUSES.has(body.loveStatus as GlobalLoveStatus)
      ? (body.loveStatus as GlobalLoveStatus)
      : undefined;
  const focus =
    typeof body.focus === "string" && LOVE_FOCUSES.has(body.focus as GlobalLoveFocus)
      ? (body.focus as GlobalLoveFocus)
      : undefined;
  return {
    birthDate,
    birthTime: readTime(body.birthTime),
    name: readName(body.name) || undefined,
    orientation,
    loveStatus,
    focus,
    worry: readWorry(body.worry),
  };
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

function readEx(body: Record<string, unknown>): ExInput | null {
  const birthDate = typeof body.birthDate === "string" ? body.birthDate.trim() : "";
  if (!dayMasterFromDate(birthDate)) return null;
  const stage =
    typeof body.stage === "string" && EX_STAGES.has(body.stage as GlobalExStage)
      ? (body.stage as GlobalExStage)
      : "mixed";
  const rawTheirDate = typeof body.theirBirthDate === "string" ? body.theirBirthDate.trim() : "";
  const theirBirthDate = rawTheirDate && dayMasterFromDate(rawTheirDate) ? rawTheirDate : undefined;
  return {
    birthDate,
    birthTime: readTime(body.birthTime),
    name: readName(body.name) || undefined,
    theirName: readName(body.theirName) || undefined,
    theirBirthDate,
    stage,
    worry: readWorry(body.worry),
  };
}

function readYear(body: Record<string, unknown>): YearInput | null {
  const birthDate = typeof body.birthDate === "string" ? body.birthDate.trim() : "";
  if (!dayMasterFromDate(birthDate)) return null;
  const careerFocus =
    typeof body.careerFocus === "string" && CAREER_FOCUSES.has(body.careerFocus as GlobalCareerFocus)
      ? (body.careerFocus as GlobalCareerFocus)
      : undefined;
  return {
    birthDate,
    birthTime: readTime(body.birthTime),
    name: readName(body.name) || undefined,
    careerFocus,
    worry: readWorry(body.worry),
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

function buildEx(input: ExInput, detail: ExDetail) {
  const c = calculateEx(input);
  return {
    product: "ex" as const,
    facts: {
      theirName: input.theirName || "Them",
      stage: input.stage,
      dayMaster: c.love.dayMaster.name,
      spousePalace: c.love.spousePalace.animal,
      matchScore: c.match?.score ?? null,
      matchGrade: c.match?.grade ?? null,
    },
    detail,
  };
}

function buildYear(input: YearInput, detail: YearDetail) {
  const c = calculateYear(input);
  return {
    product: "year" as const,
    facts: {
      dayMaster: c.dayMaster.name,
      strength: c.pillars.strength,
      favorable: c.pillars.favorableElements,
      yearLabel: "2027 · Fire Goat (丁未)",
      peakCount: c.peakMonths.length,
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

  const product = typeof body.product === "string" && PRODUCTS.has(body.product as GlobalProductKey)
    ? (body.product as GlobalProductKey)
    : null;
  if (!product) return bad("Unknown reading.");

  const adminFree = body.admin === true;
  const purchaseToken = typeof body.purchaseToken === "string" ? body.purchaseToken.trim() : "";
  if (!adminFree && (!purchaseToken || purchaseToken.length > 500)) return bad("Purchase not found.");
  if (adminFree && !hasValidAdminSession(req)) return bad("Admin login required.", 403);

  const supabase = createSupabaseAdminClient();
  if (!supabase) return bad("Something went wrong on our side. Please try again later.", 503);

  const paymentRef = adminFree ? `admin:${crypto.randomUUID()}` : `global:${purchaseToken}`;
  const orderCode = paymentRef.slice(-8).toUpperCase();

  const common = {
    supabase,
    paymentRef,
    platform: adminFree ? ("admin" as const) : ("global" as const),
    amountWon: 0,
    verify: async () =>
      adminFree
        ? { ok: true as const }
        : verifyGoogleGlobalPurchase({ productId: GLOBAL_PRODUCT_IDS[product], purchaseToken }),
  };

  try {
    let outcome;
    if (product === "love") {
      outcome = await fulfillProductOrder({
        ...common,
        product: "global_love",
        input: readLove(body),
        ownerKey: (i: LoveInput) => i.birthDate,
        validate: (i: LoveInput) => void calculateLove(i),
        generate: (i: LoveInput) => generateLove(calculateLove(i), i),
        build: buildLove,
      });
    } else if (product === "match") {
      outcome = await fulfillProductOrder({
        ...common,
        product: "global_match",
        input: readMatch(body),
        ownerKey: (i: MatchInput) => `${i.me.birthDate}|${i.them.birthDate}`,
        validate: (i: MatchInput) => void calculateGlobalMatch(i),
        generate: (i: MatchInput) => generateMatch(i, calculateGlobalMatch(i)),
        build: buildMatch,
      });
    } else if (product === "ex") {
      outcome = await fulfillProductOrder({
        ...common,
        product: "global_ex",
        input: readEx(body),
        ownerKey: (i: ExInput) => `${i.birthDate}|${i.theirBirthDate ?? ""}`,
        validate: (i: ExInput) => void calculateEx(i),
        generate: (i: ExInput) => generateEx(i, calculateEx(i)),
        build: buildEx,
      });
    } else {
      outcome = await fulfillProductOrder({
        ...common,
        product: "global_year",
        input: readYear(body),
        ownerKey: (i: YearInput) => i.birthDate,
        validate: (i: YearInput) => void calculateYear(i),
        generate: (i: YearInput) => generateYear(i, calculateYear(i)),
        build: buildYear,
      });
    }

    if (!outcome.ok) return bad(english(outcome.message, outcome.status), outcome.status);
    const { ok: _ok, ...paid } = outcome;
    void _ok;
    return NextResponse.json({ success: true, orderCode, ...paid });
  } catch (error) {
    console.error("[global-reading] unexpected error", error);
    return bad("Something went wrong. Open it again in a moment and you won't be charged again.", 500);
  }
}
