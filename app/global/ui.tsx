"use client";

import { useState } from "react";
import Image from "next/image";

/** 글로벌(영어) 화면 공통 — 캐릭터 이름·대사 칸·그림 칸 */

export const CHARACTER = "Seol";

export type Line = { who: "narration" | "seol"; text: string };

/** 그림이 없으면(아직 안 넣었으면) 글 칸으로 대신 */
export function Panel({ src, alt, fallback }: { src: string; alt: string; fallback?: React.ReactNode }) {
  const [broken, setBroken] = useState(false);
  if (broken) {
    return (
      <div className="flex aspect-[2/3] w-full items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-b from-[#1a1030] to-[#07040f] p-6 text-center text-sm text-white/40">
        {fallback ?? alt}
      </div>
    );
  }
  return (
    <Image
      src={src}
      alt={alt}
      width={1024}
      height={1536}
      sizes="(max-width: 448px) 100vw, 448px"
      className="h-auto w-full rounded-2xl"
      onError={() => setBroken(true)}
    />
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
