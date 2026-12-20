import { google } from "googleapis";

/**
 * 구글 플레이 인앱결제 확인 — 글로벌(영어) 앱 전용.
 * 비즈니스 계정의 별도 앱이라 패키지 이름이 다르다. 명운 앱용 확인 함수(verify-google-purchase.ts)와
 * /api/payment/verify-google 은 명운 앱이 쓰는 결제 정본이라 건드리지 않고 새로 만들었다.
 *
 * 서비스 계정(GOOGLE_SERVICE_ACCOUNT_JSON)은 같은 것을 쓴다 — 비즈니스 계정 Play 콘솔에서
 * 이 서비스 계정에 새 앱의 "주문 보기" 권한을 따로 줘야 확인이 된다.
 */

export const GLOBAL_PACKAGE_NAME = "kr.co.ymstudio.seol";

export const GLOBAL_PRODUCT_IDS = {
  love: "global_love_reading",
  match: "global_match_reading",
  ex: "global_ex_reading",
  year: "global_year_reading",
} as const;

export type GlobalVerifyResult = { ok: true; orderId: string } | { ok: false; message: string; status?: number };

export async function verifyGoogleGlobalPurchase(params: {
  productId: string;
  purchaseToken: string;
}): Promise<GlobalVerifyResult> {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) return { ok: false, status: 503, message: "Payment check is not set up on the server." };

  let credentials: Record<string, unknown>;
  try {
    credentials = JSON.parse(raw);
  } catch {
    return { ok: false, status: 503, message: "Payment check is not set up on the server." };
  }

  try {
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ["https://www.googleapis.com/auth/androidpublisher"],
    });
    const androidpublisher = google.androidpublisher({ version: "v3", auth });
    const res = await androidpublisher.purchases.products.get({
      packageName: GLOBAL_PACKAGE_NAME,
      productId: params.productId,
      token: params.purchaseToken,
    });
    // purchaseState: 0 = 구매완료, 1 = 취소, 2 = 보류
    if (res.data.purchaseState !== 0) return { ok: false, message: "This purchase is not complete yet." };
    return { ok: true, orderId: res.data.orderId ?? "" };
  } catch (error) {
    console.error("[google-global-verify] verify failed", { productId: params.productId, error });
    // 구글이 영수증 자체를 모른다고 하면(400·404·410) 다시 해도 같다 — 400 으로 돌려 화면이 재시도를 멈추게
    const code = (error as { code?: unknown }).code;
    if (code === 400 || code === 404 || code === 410 || code === "400" || code === "404" || code === "410") {
      return { ok: false, status: 400, message: "We couldn't find this purchase." };
    }
    return { ok: false, status: 502, message: "We couldn't confirm your purchase. Please try again in a moment." };
  }
}
