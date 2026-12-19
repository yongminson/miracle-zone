"use client";

import { useState } from "react";
import Image from "next/image";

/** 글로벌(영어) 화면 공통 — 캐릭터 이름·대사 칸·그림 칸 */

export const CHARACTER = "Seol";

export type Line = { who: "narration" | "seol"; text: string };

/** 그림이 없으면(아직 안 넣었으면) 글 칸으로 대신. motion 을 주면 천천히 확대·이동(켄 번즈)해서 살아 있게 */
export function Panel({
  src,
  alt,
  fallback,
  motion,
}: {
  src: string;
  alt: string;
  fallback?: React.ReactNode;
  motion?: "in" | "out";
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
      sizes="(max-width: 448px) 100vw, 448px"
      className={motion ? `seol-drift-${motion} h-auto w-full` : "h-auto w-full rounded-2xl"}
      onError={() => setBroken(true)}
    />
  );
  if (!motion) return img;
  return <div className="seol-reveal overflow-hidden rounded-2xl">{img}</div>;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** 생일 고르기 — 달력(한 달씩 이동)은 1984년 같은 옛날 해를 고르기 힘들어서 월·일·년 세 칸으로. value 는 "YYYY-MM-DD" 또는 "" */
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
    if (next.d && Number(next.d) > max) next.d = String(max).padStart(2, "0"); // 2월 30일 같은 날짜 막기
    setParts(next);
    const full = next.y && next.m && next.d ? `${next.y}-${next.m}-${next.d}` : "";
    onChange(full && full <= new Date().toISOString().slice(0, 10) ? full : "");
  };

  const cls = "w-full appearance-none rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-base text-white [color-scheme:dark]";
  return (
    <div className="grid grid-cols-[1.4fr_1fr_1.2fr] gap-2">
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

export function Dialogue({ line }: { line: Line }) {
  if (line.who === "narration") {
    return <p className="px-1 text-[15px] italic leading-relaxed text-white/70">{line.text}</p>;
  }
  return (
    <div className="rounded-2xl border border-amber-200/20 bg-white/5 px-4 py-3">
      <p className="mb-1 text-xs font-semibold tracking-wide text-amber-200/80">{CHARACTER}</p>
      <p className="text-[15px] leading-relaxed text-white">{line.text}</p>
    </div>
  );
}
