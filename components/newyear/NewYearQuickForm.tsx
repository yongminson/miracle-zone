"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { logEvent } from "@/lib/analytics";

/**
 * 띠별·년생별 신년 페이지 안의 생일 입력칸 (2026-12-08).
 * 30일 기록: 띠 페이지 첫 방문 335명 중 /newyear 로 넘어간 사람 15명, 년생 페이지 65명 중 0명 —
 * 링크만 있고 입력칸이 없어 "읽고 끝"이었다. 그 자리에서 바로 넣게 한다.
 *
 * 생일은 주소(쿼리)에 싣지 않는다 — 방문 기록(page_path)에 남기 때문. 이 탭의 sessionStorage 로만 넘기고,
 * /newyear(NewYearClient)가 한 번 읽어 채운 뒤 지우고 바로 결과를 낸다.
 */

export const NEWYEAR_QUICK_KEY = "newyear_quick_input";

export type NewYearQuickInput = {
  name: string;
  gender: "male" | "female";
  birthDate: string;
  calendar: "solar" | "lunar" | "lunar-leap";
};

function formatBirthDate(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`;
}

type Props = {
  /** utm_source 값 — zodiac_page / born_page */
  source: "zodiac_page" | "born_page";
  /** utm_campaign 값 — 띠 slug 또는 출생 연도 */
  campaign: string;
  /** 년생 페이지는 태어난 해를 미리 채운다 */
  presetYear?: number;
  title: string;
  hint: string;
};

export function NewYearQuickForm({ source, campaign, presetYear, title, hint }: Props) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [gender, setGender] = useState<"male" | "female">("female");
  const [birthDate, setBirthDate] = useState(presetYear ? String(presetYear) : "");
  const [calendar, setCalendar] = useState<NewYearQuickInput["calendar"]>("solar");
  const [error, setError] = useState<string | null>(null);
  const [going, setGoing] = useState(false);

  const submit = () => {
    if (!name.trim()) {
      setError("이름(별명도 괜찮아요)을 넣어 주세요.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      setError("생년월일 8자리를 넣어 주세요. 예) 19900503");
      return;
    }
    const input: NewYearQuickInput = { name: name.trim(), gender, birthDate, calendar };
    try {
      sessionStorage.setItem(NEWYEAR_QUICK_KEY, JSON.stringify(input));
    } catch {
      // 저장이 막힌 브라우저 — 입력 화면으로만 넘어간다
    }
    setGoing(true);
    void logEvent("newyear_quick_submit", { source, campaign });
    router.push(`/newyear?utm_source=${source}&utm_medium=form&utm_campaign=${campaign}`);
  };

  return (
    <section className="mt-6 rounded-3xl border border-amber-400/35 bg-gradient-to-b from-amber-950/40 to-rose-950/30 p-5">
      <p className="text-center text-sm font-bold text-amber-100">{title}</p>
      <p className="mt-1.5 text-center text-xs leading-relaxed text-white/60">{hint}</p>

      <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value.slice(0, 20))}
          placeholder="이름 또는 별명"
          className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-3 text-sm outline-none placeholder:text-white/25 focus:border-rose-400/60"
        />
        <div className="grid grid-cols-2 gap-1.5">
          {(["female", "male"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setGender(value)}
              className={`rounded-xl border px-3 text-sm transition ${
                gender === value ? "border-rose-400/60 bg-rose-500/15 text-rose-100" : "border-white/15 text-white/50"
              }`}
            >
              {value === "male" ? "남" : "여"}
            </button>
          ))}
        </div>
      </div>

      <input
        value={birthDate}
        onChange={(e) => setBirthDate(formatBirthDate(e.target.value))}
        inputMode="numeric"
        placeholder="생년월일 8자리 예) 19900503"
        className="mt-2 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-3 text-sm tracking-wider outline-none placeholder:tracking-normal placeholder:text-white/25 focus:border-rose-400/60"
      />

      <div className="mt-2 grid grid-cols-3 gap-1.5">
        {(
          [
            ["solar", "양력"],
            ["lunar", "음력"],
            ["lunar-leap", "음력 윤달"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setCalendar(value)}
            className={`rounded-xl border py-2 text-xs transition ${
              calendar === value ? "border-rose-400/60 bg-rose-500/15 text-rose-100" : "border-white/15 text-white/50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error ? <p className="mt-2 text-center text-xs text-rose-300">{error}</p> : null}

      <button
        type="button"
        onClick={submit}
        disabled={going}
        className="mt-4 w-full rounded-2xl bg-gradient-to-r from-rose-600 via-rose-500 to-amber-500 py-3.5 text-sm font-bold text-white shadow-lg shadow-rose-900/40 disabled:opacity-60"
      >
        {going ? "불러오는 중…" : "내 2027년 운세 바로 보기 (무료)"}
      </button>
      <p className="mt-2 text-center text-[11px] text-white/35">총점·월별 흐름·좋은 달·조심할 달까지 무료예요.</p>
    </section>
  );
}
