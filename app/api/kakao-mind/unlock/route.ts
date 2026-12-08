import { NextRequest, NextResponse } from "next/server";
import { hasValidAdminSession } from "@/lib/auth/admin-session";
import { verifyPaidAmount } from "@/lib/payments/verify-paid-amount";
import { verifyGoogleProductPurchase } from "@/lib/payments/verify-google-purchase";
import { createSupabaseAdminClient } from "@/lib/supabase/admin-client";
import { fulfillProductOrder } from "@/lib/paid/product-order";
import { sealFingerprint, unsealLocked } from "@/lib/kakao-mind/kakao-mind-seal";
import {
  KAKAO_MIND_ORDER_NAME,
  KAKAO_MIND_PRICE_WON,
  KAKAO_MIND_PRODUCT_ID,
  type KakaoMindInput,
  type KakaoMindLocked,
} from "@/lib/kakao-mind/kakao-mind-types";

/**
 * 카톡 속마음 잠금 해제(웹·구글 앱, 2,900원). 새 경로다.
 * 순서는 다른 유료 풀이와 같다(lib/paid/product-order.ts): 같은 결제 주문 확인 → 결제 서버 확인 → 주문 저장 → 풀이.
 * 다른 점: 풀이는 AI 로 새로 쓰지 않고, 무료 분석 때 받은 암호 봉투를 서버가 푼다.
 * 주문표(product_orders)에는 봉투 지문만 남긴다 — 대화 내용은 저장하지 않는다.
 */

export const runtime = "nodejs";

type StoredInput = { seal: string; score: number };

function bad(message: string, status = 400) {
  return NextResponse.json({ success: false, message }, { status });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const clientInput = (body.input ?? null) as KakaoMindInput | null;
    const sealed = typeof clientInput?.sealed === "string" ? clientInput.sealed : "";
    if (!sealed || sealed.length > 80_000) return bad("분석 결과를 찾지 못했어요. 캡처를 다시 올려 주세요.");
    const locked = unsealLocked(sealed);
    if (!locked) return bad("분석 결과가 손상됐어요. 캡처를 다시 올려 주세요.");

    const purchaseToken = typeof body.purchaseToken === "string" ? body.purchaseToken.trim() : "";
    const lookupId = purchaseToken || String(body.paymentId ?? "").trim().replace(/\s+/g, "");
    if (!lookupId || lookupId.length > 500) return bad("결제 식별자가 없습니다.");

    const adminFree = body.admin === true;
    const platform = adminFree ? "admin" : purchaseToken ? "app" : "web";
    const merchantUid = typeof body.merchant_uid === "string" ? body.merchant_uid : null;

    const supabase = createSupabaseAdminClient();
    if (!supabase) return bad("서버 설정 문제로 처리하지 못했습니다. 고객센터에 문의해 주세요.", 503);

    const stored: StoredInput = { seal: sealFingerprint(sealed), score: Number(clientInput?.free?.score) || 0 };

    const outcome = await fulfillProductOrder<StoredInput, { unlocked: true }, { input: KakaoMindInput; detail: KakaoMindLocked }>({
      supabase,
      product: "kakao_mind",
      paymentRef: `${platform}:${lookupId}`,
      platform,
      amountWon: adminFree ? 0 : KAKAO_MIND_PRICE_WON,
      input: stored,
      // 결제 1건은 그때 산 분석 하나만 연다
      ownerKey: (input) => input.seal,
      validate: () => {},
      verify: async () => {
        if (adminFree) {
          return hasValidAdminSession(req)
            ? { ok: true as const }
            : { ok: false as const, status: 403, message: "운영자 로그인이 필요합니다. 하단 저작권 문구를 두 번 눌러 다시 로그인해 주세요." };
        }
        if (purchaseToken) return verifyGoogleProductPurchase({ productId: KAKAO_MIND_PRODUCT_ID, purchaseToken });
        return verifyPaidAmount({
          lookupId,
          expectedAmountWon: KAKAO_MIND_PRICE_WON,
          merchantUidToMatch: merchantUid,
          expectedOrderName: KAKAO_MIND_ORDER_NAME,
        });
      },
      generate: async () => ({ unlocked: true as const }),
      build: () => ({ input: clientInput as KakaoMindInput, detail: locked }),
    });

    if (!outcome.ok) return bad(outcome.message, outcome.status);
    // 응답에서 내부 성공 표시(ok)만 뺀다
    const paid: Record<string, unknown> = { ...outcome };
    delete paid.ok;
    return NextResponse.json({ success: true, ...paid });
  } catch (error) {
    console.error("[kakao_mind] unlock error", error instanceof Error ? error.message.slice(0, 120) : "unknown");
    return bad("잠금을 푸는 중 오류가 발생했습니다. 결제했다면 잠시 후 다시 열어 주세요. 추가 결제는 되지 않습니다.", 500);
  }
}
