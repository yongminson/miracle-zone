import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin-client";
import { verifyTossIapOrder } from "@/lib/payments/toss-iap";
import { fulfillProductOrder, prepareProductOrder } from "@/lib/paid/product-order";
import { sealFingerprint, unsealLocked } from "@/lib/kakao-mind/kakao-mind-seal";
import { KAKAO_MIND_TOSS_PRICE_WON, type KakaoMindInput, type KakaoMindLocked } from "@/lib/kakao-mind/kakao-mind-types";

/**
 * 앱인토스 카톡 속마음 잠금 해제(판매가 2,970원). 새 경로다 — 다른 토스 유료 풀이(lib/paid/toss-product-route.ts)와 같은 두 번 호출:
 *  1) 토스 결제의 지급 단계에서 prepareOnly=true — 결제 확인·주문 저장만.
 *  2) 결제가 끝난 뒤 화면에서 — 같은 주문으로 암호 봉투를 풀어 돌려준다(AI 호출 없음).
 * 주문표에는 봉투 지문만 남긴다(웹 /api/kakao-mind/unlock 과 같음).
 */

export const runtime = "nodejs";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOSS_USER_KEY_PATTERN = /^[A-Za-z0-9._:-]{1,200}$/;

type StoredInput = { seal: string; score: number };

function failure(message: string, status: number) {
  return NextResponse.json({ success: false, message }, { status });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const orderId = typeof body.orderId === "string" ? body.orderId.trim() : "";
    const tossUserKey = typeof body.tossUserKey === "string" ? body.tossUserKey.trim() : "";
    const prepareOnly = body.prepareOnly === true;
    if (!UUID_PATTERN.test(orderId)) return failure("주문번호 형식이 올바르지 않습니다.", 400);

    const clientInput = (body.input ?? null) as KakaoMindInput | null;
    const sealed = typeof clientInput?.sealed === "string" ? clientInput.sealed : "";
    if (!sealed || sealed.length > 80_000) return failure("분석 결과를 찾지 못했어요. 캡처를 다시 올려 주세요.", 400);
    const locked: KakaoMindLocked | null = unsealLocked(sealed);
    if (!locked) return failure("분석 결과가 손상됐어요. 캡처를 다시 올려 주세요.", 400);

    const supabase = createSupabaseAdminClient();
    if (!supabase) return failure("서버 설정 문제로 처리하지 못했습니다.", 503);

    const params = {
      supabase,
      product: "kakao_mind" as const,
      paymentRef: `toss:${orderId}`,
      platform: "toss" as const,
      amountWon: KAKAO_MIND_TOSS_PRICE_WON,
      input: { seal: sealFingerprint(sealed), score: Number(clientInput?.free?.score) || 0 } as StoredInput,
      ownerKey: (input: StoredInput) => input.seal,
      validate: () => {},
      verify: async () => {
        if (!TOSS_USER_KEY_PATTERN.test(tossUserKey)) {
          return { ok: false as const, status: 400, message: "토스 사용자 인증 정보가 올바르지 않습니다." };
        }
        const verified = await verifyTossIapOrder({ orderId, productKey: "kakao_mind", tossUserKey });
        if (verified.ok) return { ok: true as const };
        console.error("[toss-kakao_mind] order verification failed", { code: verified.code, orderSuffix: orderId.slice(-8) });
        const status = verified.code === "CONFIGURATION_ERROR" || verified.code === "TOSS_API_ERROR" ? 503 : 400;
        return { ok: false as const, status, message: verified.message };
      },
    };

    if (prepareOnly) {
      const prepared = await prepareProductOrder<StoredInput>(params);
      if (!prepared.ok) return failure(prepared.message, prepared.status);
      return NextResponse.json({ success: true, prepared: true });
    }

    const outcome = await fulfillProductOrder<StoredInput, { unlocked: true }, { input: KakaoMindInput; detail: KakaoMindLocked }>({
      ...params,
      generate: async () => ({ unlocked: true as const }),
      build: () => ({ input: clientInput as KakaoMindInput, detail: locked }),
    });
    if (!outcome.ok) return failure(outcome.message, outcome.status);
    // 응답에서 내부 성공 표시(ok)만 뺀다
    const paid: Record<string, unknown> = { ...outcome };
    delete paid.ok;
    return NextResponse.json({ success: true, ...paid });
  } catch (error) {
    console.error("[toss-kakao_mind] unexpected error", error instanceof Error ? error.message.slice(0, 120) : "unknown");
    return failure("잠금을 푸는 중 오류가 발생했습니다.", 500);
  }
}
