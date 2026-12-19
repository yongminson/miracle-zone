import type { Metadata } from "next";

// 글로벌(영어) 앱이 감싸는 화면 — 한국 검색에 나오지 않게 noindex. 사이트맵에도 넣지 않는다.
export const metadata: Metadata = {
  title: "Seol's Shrine · Korean Saju Reading",
  description: "A Korean mudang reads who you are from the day you were born.",
  robots: { index: false, follow: false },
};

export default function GlobalLayout({ children }: { children: React.ReactNode }) {
  return <div lang="en">{children}</div>;
}
