import type { Metadata } from "next";
import { PageViewTracker } from "@/components/analytics/PageViewTracker";
import { KakaoMindClient } from "./KakaoMindClient";

export const metadata: Metadata = {
  title: "카톡 속마음 | 카톡 대화로 보는 상대방 호감도 AI 분석 | 명운(命運)",
  description:
    "카톡 대화 캡처만 올리면 AI가 그 사람의 나에 대한 호감도와 관계 온도를 무료로 알려 드려요. 숨은 속마음, 호감도를 움직인 결정적 멘트, 지금 보낼 답장까지.",
  keywords: ["카톡 호감도", "카톡 속마음", "카톡 대화 분석", "썸 호감도 테스트", "상대방 속마음", "연애 독심술"],
  alternates: { canonical: "https://saju.ymstudio.co.kr/kakao-mind" },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    url: "https://saju.ymstudio.co.kr/kakao-mind",
    siteName: "명운(命運)",
    title: "카톡 속마음 — 그 사람, 나 좋아할까?",
    description: "카톡 캡처만 올리면 AI가 호감도를 읽어 드려요. 무료로 확인해 보세요.",
    images: [{ url: "https://saju.ymstudio.co.kr/og-image.png", width: 1200, height: 630 }],
  },
};

export default function KakaoMindPage() {
  return (
    <>
      <PageViewTracker page="kakao_mind" />
      <KakaoMindClient />
    </>
  );
}
