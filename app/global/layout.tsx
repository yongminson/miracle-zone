import type { Metadata } from "next";

// 글로벌(영어) 앱이 감싸는 화면 — 한국 검색에 나오지 않게 noindex.
// 단, OG/Twitter 메타는 상위 한국어 레이아웃을 덮어써 영문 공유 미리보기가 뜨게 한다.
export const metadata: Metadata = {
  title: "Seol's Shrine · Korean Saju Reading",
  description: "Step inside a hidden Seoul shrine at 3:12 a.m. Discover your Korean Four Pillars, Day Master card, and love destiny.",
  keywords: ["Korean Saju", "Four Pillars of Destiny", "Korean astrology", "Day Master", "Saju love reading", "Seol"],
  robots: { index: false, follow: false },
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: "Seol · Korean Saju",
    title: "Seol's Shrine · Korean Saju Reading",
    description: "Discover your Korean Day Master and Four Pillars love spoiler from a hidden Seoul shrine.",
    images: [
      {
        url: "https://saju.ymstudio.co.kr/global/intro-4.png",
        width: 1024,
        height: 1536,
        alt: "Seol, a Korean mudang reading Saju by candlelight",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Seol's Shrine · Korean Saju Reading",
    description: "Discover your Korean Day Master and Four Pillars love spoiler.",
    images: ["https://saju.ymstudio.co.kr/global/intro-4.png"],
  },
};

export default function GlobalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div lang="en" className="min-h-screen bg-[#05030b] text-white selection:bg-amber-300/30 selection:text-amber-100">
      {children}
    </div>
  );
}
