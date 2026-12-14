"use client";

import Link from "next/link";
import { logEvent } from "@/lib/analytics";

/**
 * 무료 결과 아래 → 사주 인사이트 리포트로 잇는 카드(2026-12-14).
 * 11월 뒤 앱 손님의 리포트 화면 방문이 주 17 → 3 으로 줄어 매출이 끊겼다 — 무료 결과에서 다시 길을 낸다.
 * 링크만 건다(결제는 /vip 화면 그대로 — 앱은 구글 결제, 웹은 포트원).
 */
export function VipReportCta({ from }: { from: string }) {
  return (
    <Link
      href={`/vip?utm_source=${from}&utm_medium=cta`}
      onClick={() => void logEvent("vip_link_click", { from })}
      className="block rounded-2xl border border-amber-400/40 bg-gradient-to-r from-amber-500/15 to-amber-900/10 px-4 py-3.5 text-left"
    >
      <p className="text-sm font-bold text-amber-100 break-keep">올해 말고, 평생 흐름이 궁금하다면</p>
      <p className="mt-1 text-[12px] leading-relaxed text-white/60 break-keep">
        타고난 성향, 지금 대운, 앞으로 5년을 14장 PDF로 정리한 사주 인사이트 리포트(4,400원){" "}
        <span className="font-bold text-amber-200">견본 보기 →</span>
      </p>
    </Link>
  );
}
