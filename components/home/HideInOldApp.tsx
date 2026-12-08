"use client";

import type { ReactNode } from "react";
import { useHiddenInApp, type AppGatedProduct } from "@/lib/app-product-gate";

/**
 * 서버에서 그리는 화면(홈 등) 안의 메뉴 하나를, 그 상품을 아직 못 사는 옛 앱에서만 숨긴다.
 * 웹·토스·새 앱에서는 그대로 보인다. 첫 화면은 서버와 같게 그린 뒤 숨긴다(useHiddenInApp).
 */
export function HideInOldApp({ product, children }: { product: AppGatedProduct; children: ReactNode }) {
  const hiddenInApp = useHiddenInApp();
  if (hiddenInApp(product)) return null;
  return <>{children}</>;
}
