import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin-client";
import { GLOBAL_PRODUCT_IDS } from "@/lib/payments/verify-google-global";

/**
 * 글로벌 앱이 구글 결제를 '소비(완료)' 처리해도 되는지 묻는다 — 명운 앱의 /api/payment/google-granted 와 같은 역할.
 * 영수증으로 저장된 주문(product_orders.payment_ref = `global:${영수증}`)이 있을 때만 소비한다.
 * 끝내 저장되지 않으면 소비하지 않고 두고, 구글이 3일 뒤 자동 환불한다. 읽기 전용.
 */

const PRODUCTS = new Set<string>(Object.values(GLOBAL_PRODUCT_IDS));

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { productId?: unknown; purchaseToken?: unknown } | null;
  const productId = typeof body?.productId === "string" ? body.productId : "";
  const purchaseToken = typeof body?.purchaseToken === "string" ? body.purchaseToken.trim() : "";
  if (!PRODUCTS.has(productId) || !purchaseToken || purchaseToken.length > 500) {
    return NextResponse.json({ success: false, message: "Unknown product or purchase." }, { status: 400 });
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) return NextResponse.json({ success: false, message: "Try again later." }, { status: 503 });

  const { data, error } = await supabase
    .from("product_orders")
    .select("id")
    .eq("payment_ref", `global:${purchaseToken}`)
    .limit(1);
  if (error) {
    console.error("[global-granted] lookup failed", error);
    return NextResponse.json({ success: false, message: "Try again later." }, { status: 503 });
  }
  return NextResponse.json({ success: true, granted: (data ?? []).length > 0 });
}
