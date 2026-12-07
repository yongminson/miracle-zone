import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageViewTracker } from "@/components/analytics/PageViewTracker";
import { AppInstallCta } from "@/components/app/AppInstallCta";
import { NewYearQuickForm } from "@/components/newyear/NewYearQuickForm";
import { MenuTabs } from "@/components/layout/MenuTabs";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { KakaoShareButton } from "@/components/share/KakaoShareButton";
import { BORN_YEAR_MAX, BORN_YEAR_MIN, bornYearList, getBornYear2027 } from "@/lib/newyear/born-year-2027";
import { zodiacBirthYears, zodiacMonths } from "@/lib/newyear/zodiac-2027";

/**
 * 년생별 2027 신년운세 (/newyear/born/1990) — "90년생 2027년 운세" 같은 검색으로 들어오는 사람의 첫 화면 (2026-11-30).
 * 띠 페이지보다 한 단계 좁혀 태어난 해의 천간·납음·2027년 나이대를 더하고, 끝에서 생년월일 개인 풀이(/newyear)로 잇는다.
 */

export const dynamicParams = false;

export function generateStaticParams() {
  return bornYearList().map((y) => ({ year: String(y) }));
}

type Props = { params: Promise<{ year: string }> };

function load(yearParam: string) {
  if (!/^\d{4}$/.test(yearParam)) return null;
  return getBornYear2027(Number(yearParam));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { year } = await params;
  const b = load(year);
  if (!b) return {};
  const yy = String(b.year).slice(2);
  const title = `${b.year}년생 2027년 운세 — ${b.ganzhiKo}년생 ${b.colorZodiac}, ${b.age}세 | 명운(命運)`;
  const description = `${yy}년생(${b.ganzhiKo}년 ${b.zodiac.animal}띠) 2027년 정미년 운세. 태어난 해와 올해 기운의 관계, ${b.ageBand.label} 운세 포인트, 좋은 달·조심할 달을 무료로 확인하세요.`;
  const url = `https://saju.ymstudio.co.kr/newyear/born/${b.year}`;
  return {
    title,
    description,
    keywords: [
      `${b.year}년생 2027년 운세`,
      `${yy}년생 2027 운세`,
      `${yy}년생 ${b.zodiac.animal}띠 2027`,
      `${b.colorZodiac} 2027`,
      `${b.ganzhiKo}년생 운세`,
      "2027 신년운세",
    ],
    alternates: { canonical: url },
    openGraph: { type: "article", locale: "ko_KR", url, siteName: "명운(命運)", title, description },
  };
}

const TONE: Record<string, string> = {
  good: "border-emerald-400/30 bg-emerald-950/30",
  caution: "border-amber-400/30 bg-amber-950/30",
  neutral: "border-white/15 bg-white/[0.04]",
};

export default async function BornYearNewYearPage({ params }: Props) {
  const { year } = await params;
  const b = load(year);
  if (!b) notFound();

  const z = b.zodiac;
  const yy = String(b.year).slice(2);
  const months = zodiacMonths(z.branch);
  const sameZodiacYears = zodiacBirthYears(z.branch).filter(
    (y) => y.year >= BORN_YEAR_MIN && y.year <= BORN_YEAR_MAX && y.year !== b.year,
  );
  const nearYears = [b.year - 2, b.year - 1, b.year + 1, b.year + 2].filter((y) => y >= BORN_YEAR_MIN && y <= BORN_YEAR_MAX);
  const prev = b.year - 1 >= BORN_YEAR_MIN ? getBornYear2027(b.year - 1) : null;
  const ctaHref = `/newyear?utm_source=born_page&utm_medium=cta&utm_campaign=${b.year}`;

  return (
    <div className="min-h-screen bg-[#07060b] text-slate-100">
      <PageViewTracker page={`newyear_born_${b.year}`} />
      <SiteHeader variant="marketing" />
      <MenuTabs active="newyear" />

      <main className="mx-auto max-w-2xl px-4 pb-24 pt-8 sm:px-6">
        <header className="text-center">
          <div className="relative mx-auto h-24 w-24 overflow-hidden rounded-3xl border border-rose-400/30">
            <Image src={`/images/zodiac-${z.slug}.png`} alt={`${z.animal}띠`} fill className="object-cover" />
          </div>
          <p className="mt-4 text-xs font-semibold tracking-[0.3em] text-rose-300/80">2027 丁未年</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight">
            <span className="bg-gradient-to-r from-rose-300 via-amber-200 to-rose-300 bg-clip-text text-transparent">
              {b.year}년생 2027년 운세
            </span>
          </h1>
          <p className="mt-2 text-sm text-rose-200/80">
            {b.ganzhiKo}({b.ganzhi})년생 {b.colorZodiac} · 2027년 {b.age}세
          </p>
        </header>

        {/* 태어난 해 한눈에 */}
        <section className="mt-6 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl border border-white/10 bg-black/40 p-3">
            <p className="text-[11px] text-white/45">태어난 해</p>
            <p className="mt-1 text-base font-black text-amber-100">{b.ganzhiKo}년</p>
            <p className="text-[11px] text-white/40">{b.ganzhi}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/40 p-3">
            <p className="text-[11px] text-white/45">띠</p>
            <p className="mt-1 text-base font-black text-amber-100">{b.colorZodiac}</p>
            <p className="text-[11px] text-white/40">천간 {b.stemKo}({b.elementKo})</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/40 p-3">
            <p className="text-[11px] text-white/45">납음</p>
            <p className="mt-1 text-base font-black text-amber-100">{b.nayin?.ko ?? "-"}</p>
            <p className="text-[11px] text-white/40">{b.nayin?.meaning ?? ""}</p>
          </div>
        </section>

        <section className="mt-4 rounded-3xl border border-rose-500/20 bg-gradient-to-b from-rose-950/30 to-black/40 p-5">
          <h2 className="text-sm font-bold text-amber-100">{b.stemRelation.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-white/75">{b.stemRelation.text}</p>
          {b.stemRelation.special ? <p className="mt-2 text-[13px] leading-relaxed text-rose-100/80">{b.stemRelation.special}</p> : null}
        </section>

        <section className={`mt-4 rounded-2xl border p-4 ${TONE[z.relation.tone]}`}>
          <h2 className="text-sm font-bold text-white/90">{z.animal}띠와 정미년: {z.relation.title}</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-white/70">{z.relation.text}</p>
        </section>

        <section className="mt-4 rounded-2xl border border-white/10 bg-black/40 p-4">
          <h2 className="text-sm font-bold text-rose-200">
            {yy}년생 {b.ageBand.label}({b.age}세)의 2027년
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-white/70">
            2027년에 {b.age}세, {b.ageBand.base} {b.ageBand.focus}
          </p>
        </section>

        {/* 읽은 바로 그 자리에서 생일 입력 — 링크만 있을 땐 65명 중 0명이 넘어갔다(12/8). 태어난 해는 미리 채운다 */}
        <NewYearQuickForm
          source="born_page"
          campaign={String(b.year)}
          presetYear={b.year}
          title={`같은 ${yy}년생이라도 태어난 날에 따라 달라요`}
          hint="월·일만 이어서 넣으면 나에게 맞춘 2027년 점수와 월별 흐름을 바로 보여 드려요."
        />

        <section className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-emerald-400/25 bg-emerald-950/25 p-4 text-center">
            <p className="text-[11px] text-emerald-200/70">좋은 달</p>
            <p className="mt-1 text-lg font-black text-emerald-200">{months.good.map((m) => `${m}월`).join(" · ")}</p>
          </div>
          <div className="rounded-2xl border border-amber-400/25 bg-amber-950/25 p-4 text-center">
            <p className="text-[11px] text-amber-200/70">조심할 달</p>
            <p className="mt-1 text-lg font-black text-amber-200">{months.caution.map((m) => `${m}월`).join(" · ")}</p>
          </div>
        </section>
        <p className="mt-2 text-[11px] leading-relaxed text-white/35">
          달의 기운이 {z.animal}띠와 합을 이루면 좋은 달, 정면으로 부딪히면 조심할 달로 봤어요. 월은 양력 기준이에요.
        </p>

        {/* 개인 풀이로 이어 주기 — 이 페이지의 핵심 행동 */}
        <section className="mt-6 rounded-3xl border border-amber-400/30 bg-gradient-to-b from-amber-950/40 to-rose-950/30 p-5 text-center">
          <p className="text-sm font-bold text-amber-100">같은 {yy}년생이라도 태어난 날에 따라 달라요</p>
          <p className="mt-1.5 text-xs leading-relaxed text-white/60">
            여기까지는 태어난 해만 본 풀이예요. 생년월일을 넣으면 나에게 맞춘 2027년 점수와 월별 흐름, 돈·연애·일이 풀리는 달을 무료로 볼 수 있어요.
          </p>
          <Link
            href={ctaHref}
            className="mt-4 block rounded-2xl bg-gradient-to-r from-rose-600 via-rose-500 to-amber-500 py-3.5 text-sm font-bold text-white shadow-lg shadow-rose-900/40"
          >
            내 생년월일로 2027년 운세 보기 (무료)
          </Link>
          <Link href={`/newyear/${z.slug}`} className="mt-3 inline-block text-xs text-rose-200/80 underline underline-offset-4">
            2027 {z.animal}띠 운세 전체 보기 (재물·연애·직장·건강)
          </Link>
        </section>

        {/* 같은 나이 친구·가족에게 보내기 — 년생 페이지는 동창·형제 단톡방에 돌기 좋다 */}
        <div className="mt-4">
          <KakaoShareButton
            feature="born"
            path={`/newyear/born/${b.year}`}
            title={`${b.year}년생(${b.colorZodiac}) 2027년 운세`}
            description={`${yy}년생 ${b.age}세의 2027년 — 좋은 달 ${months.good.map((m) => `${m}월`).join("·")}. 무료로 확인해 보세요.`}
            buttonTitle={`${yy}년생 운세 보기`}
            imagePath={`/images/zodiac-${z.slug}.png`}
            label={`${yy}년생 친구에게 카톡으로 보내기`}
          />
        </div>

        <div className="mt-6">
          <AppInstallCta place="zodiac" />
        </div>

        {prev ? (
          <p className="mt-6 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-[12px] leading-relaxed text-white/55">
            1월~2월 초(입춘 2월 4일 무렵 전)에 태어났다면 사주에서는 앞 해인{" "}
            <Link href={`/newyear/born/${prev.year}`} className="text-rose-200 underline underline-offset-2">
              {prev.year}년생({prev.ganzhiKo}년 {prev.zodiac.animal}띠)
            </Link>
            으로 봐요.
          </p>
        ) : null}

        <section className="mt-8">
          <h2 className="text-sm font-bold text-white/80">다른 {z.animal}띠 2027년 운세</h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {sameZodiacYears.map((y) => (
              <Link
                key={y.year}
                href={`/newyear/born/${y.year}`}
                className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-white/60 hover:border-white/30"
              >
                {y.year}년생 · {y.age}세
              </Link>
            ))}
          </div>
        </section>

        <section className="mt-6">
          <h2 className="text-sm font-bold text-white/80">가까운 년생 2027년 운세</h2>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {nearYears.map((y) => {
              const n = getBornYear2027(y);
              if (!n) return null;
              return (
                <Link
                  key={y}
                  href={`/newyear/born/${y}`}
                  className="rounded-xl border border-white/10 px-2 py-2 text-center text-xs text-white/60 transition hover:border-white/30"
                >
                  {y}년생
                  <span className="block text-[10px] text-white/40">{n.colorZodiac}</span>
                </Link>
              );
            })}
          </div>
        </section>

        <p className="mt-8 text-center text-[11px] leading-relaxed text-white/35">
          태어난 해(연주)를 바탕으로 정리한 참고용 콘텐츠예요. 정확한 사주는 태어난 날이 기준이라 사람마다 달라요. 나이는 2027년 연 나이(2027 − 출생 연도)예요.
        </p>
      </main>
    </div>
  );
}
