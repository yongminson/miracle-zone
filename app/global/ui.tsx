"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Lock, MoonStar, Sparkles } from "lucide-react";
import type { DailyWhisper, ElementKey, FourPillarsChart, PartnerSilhouette, SajuPillar } from "@/lib/global/day-master";

/** 글로벌(영어) 화면 공통 — 캐릭터·타자 효과·생년월일·출생시간·사주 4기둥 원국표 */

export const CHARACTER = "Seol";

export type Line = { who: "narration" | "seol"; text: string };

/** 타이트사주 스타일 글자 단위 타자 등장 효과 (prefers-reduced-motion 존중) */
export function TypewriterText({
  text,
  speed = 24,
  className = "",
  onDone,
}: {
  text: string;
  speed?: number;
  className?: string;
  onDone?: () => void;
}) {
  const [shown, setShown] = useState(0);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let idx = 0;
    const timer = window.setInterval(() => {
      if (reduced) {
        idx = text.length;
        setShown(text.length);
        window.clearInterval(timer);
        onDoneRef.current?.();
        return;
      }
      idx += 1;
      setShown(idx);
      if (idx >= text.length) {
        window.clearInterval(timer);
        onDoneRef.current?.();
      }
    }, reduced ? 0 : speed);
    return () => window.clearInterval(timer);
  }, [text, speed]);

  const done = shown >= text.length;
  return (
    <span className={className}>
      {text.slice(0, shown)}
      {!done && <span className="ml-0.5 inline-block h-[1em] w-[2px] animate-pulse bg-amber-200/80 align-middle" aria-hidden />}
    </span>
  );
}

/** 그림이 없으면 글 칸으로 대신. priority 로 장면 전환 시 깜빡임을 막는다 */
export function Panel({
  src,
  alt,
  fallback,
  motion,
  priority = false,
}: {
  src: string;
  alt: string;
  fallback?: React.ReactNode;
  motion?: "in" | "out";
  priority?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  if (broken) {
    return (
      <div className="flex aspect-[2/3] w-full items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-b from-[#1a1030] to-[#07040f] p-6 text-center text-sm text-white/40">
        {fallback ?? alt}
      </div>
    );
  }
  const img = (
    <Image
      src={src}
      alt={alt}
      width={1024}
      height={1536}
      priority={priority}
      sizes="(max-width: 448px) 100vw, 448px"
      className={motion ? `seol-drift-${motion} h-auto w-full` : "h-auto w-full rounded-2xl"}
      onError={() => setBroken(true)}
    />
  );
  if (!motion) return img;
  return <div className="seol-reveal overflow-hidden rounded-2xl">{img}</div>;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** 생일 고르기 — 월·일·년 세 칸 (1900~현재, 존재하지 않는 날짜 자동 차단) */
export function BirthPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [parts, setParts] = useState(() => {
    const [y = "", m = "", d = ""] = value ? value.split("-") : [];
    return { y, m, d };
  });
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: thisYear - 1900 + 1 }, (_, i) => String(thisYear - i));
  const daysIn = parts.y && parts.m ? new Date(Number(parts.y), Number(parts.m), 0).getDate() : 31;

  const set = (k: "y" | "m" | "d", v: string) => {
    const next = { ...parts, [k]: v };
    const max = next.y && next.m ? new Date(Number(next.y), Number(next.m), 0).getDate() : 31;
    if (next.d && Number(next.d) > max) next.d = String(max).padStart(2, "0");
    setParts(next);
    const full = next.y && next.m && next.d ? `${next.y}-${next.m}-${next.d}` : "";
    onChange(full && full <= new Date().toISOString().slice(0, 10) ? full : "");
  };

  const cls =
    "w-full appearance-none rounded-xl border border-white/20 bg-black/55 px-3 py-3.5 text-base text-white backdrop-blur-md focus:border-amber-300/70 focus:outline-none [color-scheme:dark]";
  return (
    <div className="grid grid-cols-[1.45fr_0.95fr_1.15fr] gap-2">
      <select aria-label="Month" value={parts.m} onChange={(e) => set("m", e.target.value)} className={cls}>
        <option value="">Month</option>
        {MONTHS.map((name, i) => (
          <option key={name} value={String(i + 1).padStart(2, "0")}>{name}</option>
        ))}
      </select>
      <select aria-label="Day" value={parts.d} onChange={(e) => set("d", e.target.value)} className={cls}>
        <option value="">Day</option>
        {Array.from({ length: daysIn }, (_, i) => String(i + 1).padStart(2, "0")).map((d) => (
          <option key={d} value={d}>{Number(d)}</option>
        ))}
      </select>
      <select aria-label="Year" value={parts.y} onChange={(e) => set("y", e.target.value)} className={cls}>
        <option value="">Year</option>
        {years.map((y) => (
          <option key={y} value={y}>{y}</option>
        ))}
      </select>
    </div>
  );
}

/** 출생 시간 선택 — 미국식 12시간(AM/PM) 입력을 내부 24시간 "HH:MM"으로 변환 */
export function BirthTimePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const initial = (() => {
    if (!value || !/^\d{2}:\d{2}$/.test(value)) return { hour12: "", minute: "00", period: "AM" as "AM" | "PM" };
    const [h24, m] = value.split(":").map(Number);
    const period: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return { hour12: String(h12), minute: String(m).padStart(2, "0"), period };
  })();

  const [state, setState] = useState(initial);

  const update = (patch: Partial<typeof state>) => {
    const next = { ...state, ...patch };
    setState(next);
    if (!next.hour12) {
      onChange("");
      return;
    }
    let h24 = Number(next.hour12) % 12;
    if (next.period === "PM") h24 += 12;
    onChange(`${String(h24).padStart(2, "0")}:${next.minute}`);
  };

  const cls =
    "w-full appearance-none rounded-xl border border-white/20 bg-black/55 px-3 py-3.5 text-base text-white backdrop-blur-md focus:border-amber-300/70 focus:outline-none [color-scheme:dark]";

  return (
    <div className="grid grid-cols-3 gap-2">
      <select aria-label="Hour" value={state.hour12} onChange={(e) => update({ hour12: e.target.value })} className={cls}>
        <option value="">Hour</option>
        {Array.from({ length: 12 }, (_, i) => String(i + 1)).map((h) => (
          <option key={h} value={h}>{h}</option>
        ))}
      </select>
      <select aria-label="Minute" value={state.minute} onChange={(e) => update({ minute: e.target.value })} className={cls}>
        {["00", "10", "20", "30", "40", "50"].map((m) => (
          <option key={m} value={m}>:{m}</option>
        ))}
      </select>
      <select
        aria-label="AM or PM"
        value={state.period}
        onChange={(e) => update({ period: e.target.value as "AM" | "PM" })}
        className={cls}
      >
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>
    </div>
  );
}

export function Dialogue({ line, glass = false }: { line: Line; glass?: boolean }) {
  if (line.who === "narration") {
    return (
      <p
        className={
          glass
            ? "rounded-2xl border border-white/10 bg-black/45 px-4 py-3 text-[15px] italic leading-relaxed text-white/85 backdrop-blur-md"
            : "px-1 text-[15px] italic leading-relaxed text-white/75"
        }
      >
        {line.text}
      </p>
    );
  }
  return (
    <div
      className={
        glass
          ? "rounded-2xl border border-amber-200/30 bg-black/55 px-4 py-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)] backdrop-blur-md"
          : "rounded-2xl border border-amber-200/20 bg-white/5 px-4 py-3.5"
      }
    >
      <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-200/85">{CHARACTER}</p>
      <p className="text-[15px] leading-relaxed text-white">{line.text}</p>
    </div>
  );
}

const EL_BADGE: Record<ElementKey, { bg: string; border: string; text: string; bar: string; label: string }> = {
  wood: { bg: "bg-emerald-950/70", border: "border-emerald-400/45", text: "text-emerald-200", bar: "bg-emerald-400", label: "Wood" },
  fire: { bg: "bg-rose-950/70", border: "border-rose-400/45", text: "text-rose-200", bar: "bg-rose-400", label: "Fire" },
  earth: { bg: "bg-amber-950/70", border: "border-amber-400/45", text: "text-amber-200", bar: "bg-amber-400", label: "Earth" },
  metal: { bg: "bg-slate-800/80", border: "border-slate-300/45", text: "text-slate-100", bar: "bg-slate-300", label: "Metal" },
  water: { bg: "bg-sky-950/70", border: "border-sky-400/45", text: "text-sky-200", bar: "bg-sky-400", label: "Water" },
};

function PillarColumn({
  label,
  sublabel,
  pillar,
  highlight = false,
}: {
  label: string;
  sublabel: string;
  pillar: SajuPillar | null;
  highlight?: boolean;
}) {
  if (!pillar) {
    return (
      <div className="flex flex-col items-center rounded-2xl border border-dashed border-white/15 bg-white/[0.03] px-1.5 py-3 text-center">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-white/45">{label}</span>
        <span className="mb-2 text-[10px] text-white/30">{sublabel}</span>
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/5 font-serif text-xl text-white/35">?</div>
        <span className="mt-1 text-[10px] text-white/35">Unknown</span>
        <div className="mt-2 flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/5 font-serif text-xl text-white/35">?</div>
        <span className="mt-1 text-[10px] text-white/35">No time</span>
      </div>
    );
  }

  const stemStyle = EL_BADGE[pillar.stem.element];
  const branchStyle = EL_BADGE[pillar.branch.element];

  return (
    <div
      className={`flex flex-col items-center rounded-2xl border px-1.5 py-3 text-center ${
        highlight
          ? "border-amber-300/60 bg-amber-200/[0.08] shadow-[0_0_24px_rgba(251,191,36,0.14)]"
          : "border-white/10 bg-white/[0.04]"
      }`}
    >
      <span className={`text-[10px] font-semibold uppercase tracking-wider ${highlight ? "text-amber-200" : "text-white/55"}`}>
        {label}
      </span>
      <span className={`mb-2 text-[10px] ${highlight ? "text-amber-200/75" : "text-white/35"}`}>{sublabel}</span>

      <div className={`flex h-12 w-12 flex-col items-center justify-center rounded-xl border ${stemStyle.bg} ${stemStyle.border}`}>
        <span className={`font-serif text-2xl leading-none ${stemStyle.text}`}>{pillar.stem.hanja}</span>
      </div>
      <span className="mt-1 text-[11px] font-medium text-white/90">{pillar.stem.roman}</span>
      <span className="max-w-full truncate text-[9px] font-medium text-amber-200/75">{pillar.stem.tenGod}</span>

      <div className={`mt-2 flex h-12 w-12 flex-col items-center justify-center rounded-xl border ${branchStyle.bg} ${branchStyle.border}`}>
        <span className={`font-serif text-2xl leading-none ${branchStyle.text}`}>{pillar.branch.hanja}</span>
      </div>
      <span className="mt-1 text-[11px] font-medium text-white/90">{pillar.branch.animal}</span>
      <span className="max-w-full truncate text-[9px] text-white/50">{pillar.branch.tenGod}</span>
    </div>
  );
}

/** 실제 만세력 계산 기반 사주 4기둥 원국표·십성·신강약·오행 밸런스 카드 */
export function FourPillarsCard({ chart, userName }: { chart: FourPillarsChart; userName?: string }) {
  const totalChars = chart.hasBirthTime ? 8 : 6;
  const elements: ElementKey[] = ["wood", "fire", "earth", "metal", "water"];

  return (
    <div className="rounded-3xl border border-white/12 bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-200/75">
            Four Pillars · Ten Gods
          </p>
          <h2 className="mt-0.5 text-lg font-semibold text-white">
            {userName ? `${userName}'s Korean Saju Chart` : "Your Korean Saju Chart"}
          </h2>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-full border border-amber-200/30 bg-amber-200/10 px-2.5 py-1 text-[10px] font-medium text-amber-100">
          {totalChars} Characters
        </span>
      </div>

      {/* 전통 사주 원국표 배치: 시주 · 일주(나) · 월주 · 년주 */}
      <div className="grid grid-cols-4 gap-2">
        <PillarColumn label="Hour" sublabel="Future" pillar={chart.hour} />
        <PillarColumn label="Day" sublabel="You · Love" pillar={chart.day} highlight />
        <PillarColumn label="Month" sublabel="Heart" pillar={chart.month} />
        <PillarColumn label="Year" sublabel="Roots" pillar={chart.year} />
      </div>

      {/* 핵심 사주 근거 배지 */}
      <div className="mt-4 flex flex-wrap gap-1.5 text-[11px]">
        <span className="rounded-full border border-emerald-300/25 bg-emerald-400/10 px-2.5 py-1 text-emerald-100">
          {chart.strength} Chart
        </span>
        <span className="rounded-full border border-amber-200/25 bg-amber-200/10 px-2.5 py-1 text-amber-100">
          Spouse Palace: {chart.spousePalace.animal} ({chart.spousePalace.tenGod})
        </span>
        <span className="rounded-full border border-rose-300/25 bg-rose-400/10 px-2.5 py-1 text-rose-200">
          Peach Blossom: {chart.peachAnimal}
          {chart.peachInChart ? " · Active" : ""}
        </span>
        {chart.missingElements.length > 0 && (
          <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-white/75">
            Missing: {chart.missingElements.map((e) => EL_BADGE[e].label).join(", ")}
          </span>
        )}
      </div>

      {/* 오행 밸런스 바 */}
      <div className="mt-4 space-y-1.5 border-t border-white/10 pt-3.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-white/50">Five Elements Balance</span>
          <span className="text-amber-200/80">
            Balances you: {chart.favorableElements.map((e) => EL_BADGE[e].label).join(" · ")}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {elements.map((el) => {
            const count = chart.elementCounts[el];
            const pct = Math.round((count / totalChars) * 100);
            const st = EL_BADGE[el];
            return (
              <div key={el} className="space-y-1 text-center">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div className={`h-full rounded-full ${st.bar}`} style={{ width: `${Math.max(pct, count > 0 ? 18 : 0)}%` }} />
                </div>
                <p className={`text-[10px] font-medium ${count === 0 ? "text-white/30" : st.text}`}>
                  {st.label} {count}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** 타이트사주 성향별 다음 인연 실루엣 티저 카드 — 실제 생성 K-웹툰 일러스트 3종 적용 */
export function PartnerSilhouetteCard({
  silhouette,
  orientation,
}: {
  silhouette: PartnerSilhouette;
  orientation?: "men" | "women" | "everyone";
}) {
  const artSrc =
    orientation === "women"
      ? "/global/art/partner-female.jpg"
      : orientation === "men"
        ? "/global/art/partner-male.jpg"
        : "/global/art/partner-neutral.jpg";

  const accent =
    orientation === "women"
      ? "from-rose-950/75 via-[#180b20] to-[#080510] border-rose-300/35"
      : orientation === "men"
        ? "from-indigo-950/75 via-[#100b22] to-[#080510] border-indigo-300/35"
        : "from-amber-950/60 via-[#150c20] to-[#080510] border-amber-300/35";

  return (
    <div className={`relative overflow-hidden rounded-3xl border bg-gradient-to-b shadow-[0_18px_50px_rgba(0,0,0,0.55)] ${accent}`}>
      {/* 상단 K-웹툰풍 실루엣 일러스트 */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#05030b]">
        <Image
          src={artSrc}
          alt={silhouette.audienceLabel}
          fill
          sizes="(max-width: 448px) 100vw, 440px"
          className="object-cover object-top"
        />
        {/* 신비로운 분위기 비네팅 */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0d0718] via-[#0d0718]/25 to-black/35" />
        <div className="absolute inset-x-4 top-3.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200/35 bg-black/60 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-100 backdrop-blur-md">
            <Sparkles className="h-3 w-3" /> {silhouette.audienceLabel}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/60 px-2.5 py-1 text-[10px] font-medium text-white/80 backdrop-blur-md">
            <Lock className="h-3 w-3 text-amber-200" /> Ch. 02
          </span>
        </div>
        <div className="absolute bottom-3 left-4 right-4">
          <span className="inline-block rounded-full border border-amber-200/40 bg-black/65 px-3 py-1 text-[11px] font-semibold text-amber-100 backdrop-blur-md">
            {silhouette.energyTag}
          </span>
        </div>
      </div>

      {/* 하단 맞춤 설명 */}
      <div className="space-y-2.5 p-5 pt-3.5">
        <p className="text-[15px] font-medium leading-snug text-white/95">{silhouette.vibe}</p>
        <p className="text-xs leading-relaxed text-white/75">
          <span className="font-semibold text-amber-200/90">First impression: </span>
          {silhouette.firstImpression}
        </p>
        <p className="border-t border-white/10 pt-2.5 text-[11px] text-white/45">
          Exact personality traits, how they fall for you, and their 2027 arrival window unlock in Chapter 02 &amp; 05.
        </p>
      </div>
    </div>
  );
}

/** Seol's Daily Whisper — AI 비용 0원, 매일 바뀌는 일진 × 내 사주 락인 카드 */
export function DailyWhisperCard({
  daily,
  userName,
}: {
  daily: DailyWhisper;
  userName?: string;
}) {
  const scoreColor =
    daily.energyScore >= 85
      ? "text-emerald-300"
      : daily.energyScore <= 65
        ? "text-rose-300"
        : "text-amber-200";

  return (
    <section className="rounded-3xl border border-amber-200/25 bg-gradient-to-b from-[#170f26] via-[#100a1c] to-[#080510] p-5 shadow-[0_14px_40px_rgba(0,0,0,0.45)]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-200/85">
            <MoonStar className="h-3.5 w-3.5" /> Seol&apos;s Daily Whisper · {daily.dateLabel}
          </p>
          <h2 className="mt-1 text-lg font-semibold text-white">
            {userName ? `${userName}'s Sky Today` : "Your Sky Today"}
          </h2>
          <p className="mt-0.5 text-xs text-white/50">
            Today&apos;s Pillar: {daily.todayPillar} ({daily.todayHanja})
          </p>
        </div>
        <div className="shrink-0 rounded-2xl border border-white/12 bg-black/45 px-3 py-2 text-center">
          <p className={`text-2xl font-bold leading-none ${scoreColor}`}>{daily.energyScore}</p>
          <p className="mt-0.5 text-[9px] uppercase tracking-wider text-white/45">Energy</p>
        </div>
      </div>

      <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-amber-200/30 bg-amber-200/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-100">
        {daily.moodTag} · Lucky {daily.luckyElement}
      </div>

      <p className="mt-3 text-sm leading-relaxed text-white/85">{daily.whisper}</p>

      <div className="mt-3.5 grid grid-cols-1 gap-2 border-t border-white/10 pt-3 text-xs sm:grid-cols-2">
        <div className="rounded-xl border border-emerald-400/20 bg-emerald-950/25 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">Do Today</p>
          <p className="mt-0.5 text-white/80">{daily.doToday}</p>
        </div>
        <div className="rounded-xl border border-rose-400/20 bg-rose-950/25 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-300">Avoid Today</p>
          <p className="mt-0.5 text-white/80">{daily.avoidToday}</p>
        </div>
      </div>
    </section>
  );
}
