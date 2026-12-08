"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { MenuTabs } from "@/components/layout/MenuTabs";
import { KakaoShareButton } from "@/components/share/KakaoShareButton";
import { logEvent } from "@/lib/analytics";
import { PaidWaiting, usePaidProduct } from "@/lib/paid/use-paid-product";
import {
  KAKAO_MIND_CONTEXT_MAX,
  KAKAO_MIND_MAX_IMAGES,
  KAKAO_MIND_ORDER_NAME,
  KAKAO_MIND_PRICE_WON,
  KAKAO_MIND_PRODUCT_ID,
  KAKAO_MIND_RELATIONS,
  KAKAO_MIND_SCORE_LABEL,
  KAKAO_MIND_TOSS_PRICE_WON,
  type KakaoMindFree,
  type KakaoMindInput,
  type KakaoMindMetric,
  type KakaoMindPaid,
  type KakaoMindRelation,
} from "@/lib/kakao-mind/kakao-mind-types";

/** 토스 미니앱은 다른 주소에서 열리므로 서버 주소를 붙여 부른다(웹은 빈 값) */
const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";
const IS_TOSS = process.env.NEXT_PUBLIC_PLATFORM === "toss";
const PRICE_WON = IS_TOSS ? KAKAO_MIND_TOSS_PRICE_WON : KAKAO_MIND_PRICE_WON;

/** 무료 분석은 기기당 하루 1번(KST) — AI 비용 폭주 방지. 운영자·테스터 기기는 제한 없음 */
const FREE_DAY_KEY = "kakao_mind_free_day";
/** 대화가 짧다고 나온 날은 캡처를 더 올려 한 번 더 무료로 볼 수 있다 */
const BONUS_DAY_KEY = "kakao_mind_bonus_day";
/** 마지막 무료 분석(점수·암호 봉투만 — 대화 원문 없음). 결제 전에 나갔다 와도, 다른 대화를 보러 가도 다시 살 수 있게 */
const LAST_KEY = "kakao_mind_last_v1";
/** (12/8 사주 결합) 두 사람 생일 — 이 기기에만 저장해 다음 분석 때 다시 안 적게 */
const BIRTH_KEY = "kakao_mind_birth_v1";

type BirthForm = { date8: string; calendar: "solar" | "lunar"; gender: "male" | "female" };
const EMPTY_BIRTH: BirthForm = { date8: "", calendar: "solar", gender: "female" };

/** 8자리 → YYYY-MM-DD. 형식·범위가 틀리면 null (실제 있는 날짜인지는 서버 만세력이 확인) */
function toBirthDate(date8: string): string | null {
  const m = /^(19[3-9]\d|20[0-2]\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.exec(date8);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function BirthFields({ who, value, onChange }: { who: string; value: BirthForm; onChange: (v: BirthForm) => void }) {
  const chip = (on: boolean) =>
    `rounded-lg border px-2 py-1.5 text-[11px] transition ${on ? "border-violet-400/60 bg-violet-500/15 text-violet-100" : "border-white/15 text-white/45"}`;
  return (
    <div>
      <p className="text-[11px] font-bold text-violet-100/80">{who} <span className="font-normal text-white/40">생년월일 8자리</span></p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <input
          type="text"
          inputMode="numeric"
          maxLength={8}
          value={value.date8}
          onChange={(e) => onChange({ ...value, date8: e.target.value.replace(/\D/g, "").slice(0, 8) })}
          placeholder="예) 19970503"
          className="w-28 min-w-0 flex-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-[13px] text-white placeholder:text-white/30 focus:border-violet-400/60 focus:outline-none"
        />
        <button type="button" className={chip(value.calendar === "solar")} onClick={() => onChange({ ...value, calendar: "solar" })}>
          양력
        </button>
        <button type="button" className={chip(value.calendar === "lunar")} onClick={() => onChange({ ...value, calendar: "lunar" })}>
          음력
        </button>
        <button type="button" className={chip(value.gender === "female")} onClick={() => onChange({ ...value, gender: "female" })}>
          여
        </button>
        <button type="button" className={chip(value.gender === "male")} onClick={() => onChange({ ...value, gender: "male" })}>
          남
        </button>
      </div>
    </div>
  );
}

const CONTEXT_PLACEHOLDER: Record<KakaoMindRelation, string> = {
  some: "예) 소개로 만나 2주째 연락 중, 요즘 답장이 늦어졌어요",
  crush: "예) 같은 동아리 선배, 제가 먼저 연락하는 편이에요",
  couple: "예) 부모님 방문 일정 때문에 어제 살짝 다퉜어요",
  ex: "예) 한 달 전에 헤어졌는데 먼저 연락이 왔어요",
  friend: "예) 오래된 친구인데 요즘 좀 서먹해요",
};

function kstDay(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date());
}

/** 캡처를 서버로 보내기 전에 줄인다 — 글자가 읽히는 선(가로 1000px)에서 JPEG 로 */
async function shrinkImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image load failed"));
      el.src = url;
    });
    const scale = Math.min(1, 1000 / img.naturalWidth, 2800 / img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 관계마다 점수 해석 이름이 다르다 */
function scoreTone(score: number, relation: KakaoMindRelation): { label: string; cls: string; bar: string } {
  const labels: Record<KakaoMindRelation, [string, string, string, string]> = {
    some: ["확실한 관심", "호감 있음", "애매한 줄타기", "아직은 미지근"],
    crush: ["확실한 관심", "호감 있음", "애매한 줄타기", "아직은 미지근"],
    couple: ["단단한 애정", "애정은 충분", "서운함이 섞인 중", "냉랭한 상태"],
    ex: ["미련이 짙음", "마음이 남아 있음", "반반", "정리된 쪽"],
    friend: ["찐친", "편한 사이", "적당한 거리", "아직 어색"],
  };
  const [a, b, c, d] = labels[relation];
  if (score >= 80) return { label: a, cls: "text-rose-200", bar: "from-rose-500 to-pink-300" };
  if (score >= 60) return { label: b, cls: "text-pink-200", bar: "from-pink-500 to-amber-300" };
  if (score >= 40) return { label: c, cls: "text-amber-200", bar: "from-amber-500 to-yellow-200" };
  return { label: d, cls: "text-sky-200", bar: "from-sky-500 to-cyan-200" };
}

function scoreHeading(free: KakaoMindFree, relation: KakaoMindRelation): string {
  const label = KAKAO_MIND_SCORE_LABEL[relation] ?? "호감도";
  return relation === "some" || relation === "crush" ? `${free.partner}님의 나에 대한 ${label}` : `${free.partner}님과의 ${label}`;
}

function readLast(): KakaoMindInput | null {
  try {
    const raw = localStorage.getItem(LAST_KEY);
    if (!raw) return null;
    const last = JSON.parse(raw) as KakaoMindInput;
    return last?.sealed && last.free ? last : null;
  } catch {
    return null;
  }
}

function MetricTable({ metrics, partner, showNotes }: { metrics: KakaoMindMetric[]; partner: string; showNotes: boolean }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-white/10">
      <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 bg-white/[0.04] px-3 py-1.5 text-[10px] text-white/45">
        <span>지표</span>
        <span className="w-16 text-right">{partner}</span>
        <span className="w-14 text-right">나</span>
      </div>
      {metrics.map((m) => (
        <div key={m.key} className="border-t border-white/5 px-3 py-2">
          <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 text-[12px]">
            <span className="text-white/70">{m.label}</span>
            <span className="w-16 text-right font-bold text-pink-200">{m.partner}</span>
            <span className="w-14 text-right text-white/60">{m.me}</span>
          </div>
          {showNotes ? <p className="mt-1 text-[11px] leading-relaxed text-white/50">{m.note}</p> : null}
        </div>
      ))}
    </div>
  );
}

const sameKey = (i: KakaoMindInput) => i.sealed.slice(-40);

export function KakaoMindClient() {
  const [relation, setRelation] = useState<KakaoMindRelation>("some");
  const [context, setContext] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState<KakaoMindInput | null>(null);
  /** 마지막 무료 분석 — 입력 화면에서 "방금 결과 보기"로 돌아갈 수 있게 */
  const [last, setLast] = useState<KakaoMindInput | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [sajuOpen, setSajuOpen] = useState(false);
  const [myBirth, setMyBirth] = useState<BirthForm>(EMPTY_BIRTH);
  const [partnerBirth, setPartnerBirth] = useState<BirthForm>({ ...EMPTY_BIRTH, gender: "male" });
  const fileRef = useRef<HTMLInputElement>(null);

  const paid = usePaidProduct<KakaoMindInput, KakaoMindPaid>(
    {
      product: "kakao_mind",
      googleProductId: KAKAO_MIND_PRODUCT_ID,
      priceWon: PRICE_WON,
      endpoint: "/api/kakao-mind/unlock",
      storageKey: "myeongun_kakao_mind",
      appUaToken: "MyeongunIAP/kakao_mind",
      productName: KAKAO_MIND_ORDER_NAME,
      description: "숨은 속마음, 점수를 움직인 결정적 멘트, 대화 지표, 지금 보낼 답장 3개를 바로 보여 드려요.",
      sameKey,
    },
    (result) => setInput(result.input),
  );

  // 지난 무료 분석이 있으면 되살린다(결제 전 나갔다 온 손님). 서버 화면과 맞추려고 그린 뒤에 읽는다
  useEffect(() => {
    const saved = readLast();
    if (!saved) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLast(saved);
    setInput((cur) => cur ?? saved);
  }, []);

  // 지난번에 넣은 두 사람 생일 되살리기
  useEffect(() => {
    try {
      const raw = localStorage.getItem(BIRTH_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as { me?: BirthForm; partner?: BirthForm };
      if (saved.me?.date8) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setMyBirth({ ...EMPTY_BIRTH, ...saved.me });
        setSajuOpen(true);
      }
      if (saved.partner?.date8) setPartnerBirth({ ...EMPTY_BIRTH, ...saved.partner });
    } catch {
      // 무시
    }
  }, []);

  const pickFiles = useCallback(async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    try {
      const list = Array.from(files).filter((f) => f.type.startsWith("image/")).slice(0, KAKAO_MIND_MAX_IMAGES);
      const shrunk = await Promise.all(list.map(shrinkImage));
      setImages((prev) => [...prev, ...shrunk].slice(0, KAKAO_MIND_MAX_IMAGES));
      void logEvent("kakao_mind_upload", { count: list.length });
    } catch {
      setError("사진을 읽지 못했어요. 다른 캡처로 다시 올려 주세요.");
    }
  }, []);

  const analyze = useCallback(async () => {
    if (images.length === 0) {
      setError("카톡 대화 캡처를 1장 이상 올려 주세요.");
      return;
    }
    // 사주(선택) — 둘 다 넣었을 때만. 하나만 넣었으면 알려 준다
    let saju: { me: object; partner: object } | undefined;
    if (sajuOpen && (myBirth.date8 || partnerBirth.date8)) {
      const meDate = toBirthDate(myBirth.date8);
      const partnerDate = toBirthDate(partnerBirth.date8);
      if (!meDate || !partnerDate) {
        setError(
          !myBirth.date8 || !partnerBirth.date8
            ? "사주로 보려면 두 사람 생일을 모두 넣어 주세요. (비워 두면 대화만으로 분석해요)"
            : "생년월일 8자리를 확인해 주세요. 예) 19970503",
        );
        return;
      }
      saju = {
        me: { birthDate: meDate, calendarType: myBirth.calendar, gender: myBirth.gender },
        partner: { birthDate: partnerDate, calendarType: partnerBirth.calendar, gender: partnerBirth.gender },
      };
    }
    let unlimited = false;
    let usingBonus = false;
    try {
      unlimited = localStorage.getItem("MASTER_ADMIN") === "true" || !!localStorage.getItem("mu_tester_device");
      if (!unlimited && localStorage.getItem(FREE_DAY_KEY) === kstDay()) {
        // 오늘 분석이 "대화가 짧아요"였다면 캡처를 더 올려 한 번 더 볼 수 있다
        const prev = readLast();
        const bonusLeft = localStorage.getItem(BONUS_DAY_KEY) !== kstDay();
        if (prev?.free.shortChat && bonusLeft) {
          usingBonus = true;
        } else {
          setError(
            last
              ? "무료 분석은 하루 1번이에요. 내일 다시 분석할 수 있어요. 방금 분석한 결과는 위 '방금 결과 보기'에서 열 수 있어요."
              : "무료 분석은 하루 1번이에요. 내일 다시 분석할 수 있어요.",
          );
          void logEvent("kakao_mind_daily_block", {});
          return;
        }
      }
    } catch {
      // 저장 공간이 막힌 기기 — 서버 한도만 적용
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/kakao-mind`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images, relation, context: context.trim() || undefined, saju }),
      });
      const json = (await res.json()) as { success?: boolean; message?: string; free?: KakaoMindFree; sealed?: string };
      if (!res.ok || !json.success || !json.free || !json.sealed) {
        setError(json.message || "분석하지 못했어요. 잠시 후 다시 시도해 주세요.");
        return;
      }
      const next: KakaoMindInput = { sealed: json.sealed, free: json.free, relation, createdAt: new Date().toISOString() };
      setInput(next);
      setLast(next);
      paid.clearPaid();
      setImages([]);
      try {
        localStorage.setItem(LAST_KEY, JSON.stringify(next));
        if (saju) localStorage.setItem(BIRTH_KEY, JSON.stringify({ me: myBirth, partner: partnerBirth }));
        if (!unlimited) localStorage.setItem(usingBonus ? BONUS_DAY_KEY : FREE_DAY_KEY, kstDay());
      } catch {
        // 무시
      }
      void logEvent("kakao_mind_result", {
        score: json.free.score,
        relation,
        lines: json.free.lineCount ?? null,
        short: json.free.shortChat ?? null,
        context: !!context.trim(),
        bonus: usingBonus,
        saju: !!json.free.saju,
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("분석 중 오류가 발생했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }, [context, images, last, myBirth, paid, partnerBirth, relation, sajuOpen]);

  const result = paid.paid && input && paid.paid.input.sealed === input.sealed ? paid.paid : null;
  const owned = input ? !!paid.owned(input) : false;
  const free = input?.free;
  const rel = input?.relation ?? "some";
  const tone = free ? scoreTone(free.score, rel) : null;
  const scoreLabel = KAKAO_MIND_SCORE_LABEL[rel] ?? "호감도";
  const detail = result?.detail;

  return (
    <div className="min-h-screen bg-[#0b0710] text-slate-100">
      <SiteHeader variant="marketing" />
      <MenuTabs active="kakao" />

      <main className="mx-auto max-w-2xl px-4 pb-24 pt-8 sm:px-6 sm:pt-12">
        <header className="text-center">
          <p className="text-xs font-semibold tracking-[0.3em] text-pink-300/80">AI 연애 독심술</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">
            <span className="bg-gradient-to-r from-pink-300 via-amber-200 to-pink-300 bg-clip-text text-transparent">💬 카톡 속마음</span>
          </h1>
          <p className="mt-2 text-sm text-white/55">대화 캡처만 올리면, 그 사람의 마음을 대화 근거로 읽어 드려요</p>
        </header>

        {input && free && tone ? (
          <div className="mt-8 space-y-4">
            {/* 무료: 점수·온도·한 줄 + 계산 지표 미리보기 */}
            <section className="rounded-3xl border border-pink-500/25 bg-gradient-to-b from-pink-950/40 to-black/50 p-5 text-center">
              <p className="text-xs text-white/50">{scoreHeading(free, rel)}</p>
              <p className={`mt-2 text-6xl font-black ${tone.cls}`}>{free.score}%</p>
              <div className="mx-auto mt-3 h-2 max-w-xs overflow-hidden rounded-full bg-white/10">
                <div className={`h-full rounded-full bg-gradient-to-r ${tone.bar}`} style={{ width: `${free.score}%` }} />
              </div>
              <p className={`mt-3 text-sm font-bold ${tone.cls}`}>{tone.label}</p>
              <p className="mt-3 text-base font-black text-amber-100">🌡 {free.temperature}</p>
              {free.summary ? <p className="mt-2 text-sm leading-relaxed text-white/70">“{free.summary}”</p> : null}
              {free.lineCount ? (
                <p className="mt-3 text-[11px] text-white/40">
                  AI가 캡처에서 읽은 대화 {free.lineCount}줄을 근거로 분석했어요
                </p>
              ) : null}
            </section>

            {free.saju ? (
              <section className="rounded-3xl border border-violet-400/30 bg-gradient-to-b from-violet-950/40 to-black/40 p-4 text-center">
                <p className="text-[11px] text-violet-200/70">만세력으로 계산한 두 사람 사주 궁합</p>
                <p className="mt-1 text-2xl font-black text-violet-100">
                  🔮 {free.saju.score}점 <span className="text-base text-violet-200/80">· {free.saju.grade}</span>
                </p>
                <p className="mt-2 text-xs leading-relaxed text-white/65">
                  {free.partner}님은 타고난 <b className="text-violet-100">‘{free.saju.partnerNick}’</b> 기질이에요.
                  {result ? "" : " 대화 속 말투를 이 기질로 풀어 본 해석은 아래 잠금 해제 후 열려요."}
                </p>
              </section>
            ) : null}

            {free.metrics?.length ? (
              <section className="rounded-3xl border border-white/10 bg-black/40 p-4">
                <h3 className="text-sm font-bold text-white/85">📊 숫자로 본 대화 (무료 미리보기)</h3>
                <p className="mt-1 text-[11px] text-white/45">AI 감상이 아니라, 읽은 대화에서 그대로 센 숫자예요.</p>
                <div className="mt-3">
                  <MetricTable metrics={free.metrics} partner={free.partner} showNotes />
                </div>
              </section>
            ) : null}

            {free.shortChat && !result ? (
              <section className="rounded-2xl border border-amber-400/40 bg-amber-950/30 p-4 text-center">
                <p className="text-sm font-bold text-amber-100">대화가 짧아서 판단 근거가 적어요</p>
                <p className="mt-1 text-xs leading-relaxed text-amber-100/70">
                  {free.lineCount ? `지금은 ${free.lineCount}줄만 읽었어요. ` : ""}캡처를 2~3장 더 올리면 훨씬 정확해져요. 오늘 한 번 더 무료로 분석할 수 있어요.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setInput(null);
                    paid.clearPaid();
                    setRelation(rel);
                    void logEvent("kakao_mind_more_caps", {});
                  }}
                  className="mt-3 rounded-xl border border-amber-300/50 px-4 py-2 text-xs font-bold text-amber-100"
                >
                  캡처 더 올려서 다시 분석하기
                </button>
              </section>
            ) : null}

            {result && detail ? (
              <div className="space-y-4">
                <section className="rounded-3xl border border-pink-400/30 bg-gradient-to-b from-pink-950/40 to-black/40 p-5">
                  <h3 className="text-sm font-bold text-pink-200">💗 {free.partner}님의 숨은 속마음</h3>
                  {detail.pattern ? (
                    <p className="mt-2 rounded-xl bg-white/[0.05] px-3 py-2 text-xs text-pink-100/90">말투 유형 · {detail.pattern}</p>
                  ) : null}
                  <div className="mt-3 space-y-3 text-sm leading-relaxed text-white/80">
                    {detail.trueMind.split(/\n\s*\n/).map((p, i) => (
                      <p key={i}>{p}</p>
                    ))}
                  </div>
                </section>

                {detail.saju ? (
                  <section className="rounded-3xl border border-violet-400/30 bg-gradient-to-b from-violet-950/40 to-black/40 p-5">
                    <h3 className="text-sm font-bold text-violet-100">🔮 사주로 읽은 두 사람의 대화</h3>
                    <p className="mt-1 text-[11px] text-white/45">
                      궁합 {detail.saju.score}점({detail.saju.grade}) · 기질은 만세력 계산, 해석은 실제 대화와 이어서 풀었어요.
                    </p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {[
                        { who: `${free.partner}님`, p: detail.saju.partner },
                        { who: "나", p: detail.saju.me },
                      ].map(({ who, p }) => (
                        <div key={who} className="rounded-2xl border border-white/10 bg-black/30 p-3">
                          <p className="text-[13px] font-black text-violet-100">
                            {who} · {p.nick}
                          </p>
                          <p className="text-[10px] text-white/40">
                            일간 {p.dayMaster} · {p.zodiac}띠
                          </p>
                          <p className="mt-2 text-xs leading-relaxed text-white/70">💬 {p.style}</p>
                          <p className="mt-1 text-xs leading-relaxed text-white/70">😶 서운할 때: {p.upset}</p>
                          <p className="mt-1 text-xs leading-relaxed text-violet-200/80">✨ 통하는 말: {p.works}</p>
                        </div>
                      ))}
                    </div>
                    {detail.sajuReading ? (
                      <div className="mt-4 space-y-3 text-sm leading-relaxed text-white/80">
                        {detail.sajuReading.split(/\n\s*\n/).map((para, i) => (
                          <p key={i}>{para}</p>
                        ))}
                      </div>
                    ) : null}
                    <div className="mt-4 space-y-1.5 rounded-2xl bg-white/[0.04] p-3 text-xs leading-relaxed text-white/65">
                      <p>☯ {detail.saju.relationLine}</p>
                      <p>💞 {detail.saju.branchLine}</p>
                      {detail.saju.luckyDay ? <p>🌤 이야기 꺼내기 좋은 날: {detail.saju.luckyDay}</p> : null}
                      {detail.saju.carefulDay ? <p>⚡ 예민한 대화 피할 날: {detail.saju.carefulDay}</p> : null}
                    </div>
                  </section>
                ) : null}

                {detail.metrics?.length ? (
                  <section className="rounded-3xl border border-white/10 bg-black/40 p-4">
                    <h3 className="text-sm font-bold text-white/85">📊 대화 지표 전체</h3>
                    <p className="mt-1 text-[11px] text-white/45">읽은 대화에서 그대로 센 숫자와, 그 숫자가 뜻하는 것.</p>
                    <div className="mt-3">
                      <MetricTable metrics={detail.metrics} partner={free.partner} showNotes />
                    </div>
                  </section>
                ) : null}

                {detail.keyLines.length ? (
                  <section className="rounded-3xl border border-white/10 bg-black/40 p-4">
                    <h3 className="text-sm font-bold text-white/85">🎯 {scoreLabel}를 움직인 결정적 멘트</h3>
                    <p className="mt-1 text-[11px] text-white/45">실제 대화에 있는 말만 골랐어요.</p>
                    <ul className="mt-3 space-y-2.5">
                      {detail.keyLines.map((k, i) => (
                        <li key={i} className="rounded-xl bg-white/[0.03] px-3 py-2.5">
                          <p className="flex items-start gap-2 text-[13px]">
                            <span
                              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${k.effect === "up" ? "bg-emerald-500/20 text-emerald-200" : "bg-rose-500/20 text-rose-200"}`}
                            >
                              {k.effect === "up" ? "▲ 올림" : "▼ 깎음"}
                            </span>
                            <span className="font-bold text-white/90">
                              {k.who === "me" ? "나" : free.partner}: “{k.quote}”
                            </span>
                          </p>
                          <p className="mt-1.5 text-xs leading-relaxed text-white/60">{k.why}</p>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                <section className="rounded-3xl border border-amber-400/30 bg-amber-950/20 p-4">
                  <h3 className="text-sm font-bold text-amber-100">✉️ 지금 바로 보낼 답장</h3>
                  <ul className="mt-3 space-y-2.5">
                    {detail.replies.map((r, i) => (
                      <li key={i} className="rounded-xl bg-black/30 px-3 py-2.5">
                        <p className="text-[11px] font-bold text-amber-200/80">{r.tone || `답장 ${i + 1}`}</p>
                        <p className="mt-1 rounded-lg bg-[#fee500] px-3 py-2 text-[13px] font-medium text-stone-900">{r.text}</p>
                        <p className="mt-1.5 text-xs leading-relaxed text-white/55">{r.why}</p>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(r.text).then(
                              () => setCopied(i),
                              () => setCopied(null),
                            );
                            void logEvent("kakao_mind_reply_copy", { i });
                          }}
                          className="mt-1.5 text-[11px] text-amber-200/80 underline underline-offset-2"
                        >
                          {copied === i ? "복사했어요 ✓ 카톡에 붙여 넣으세요" : "답장 복사하기"}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>

                {detail.avoid?.length ? (
                  <section className="rounded-3xl border border-rose-400/25 bg-rose-950/20 p-4">
                    <h3 className="text-sm font-bold text-rose-100">🙅 지금 보내면 손해인 말</h3>
                    <ul className="mt-3 space-y-2">
                      {detail.avoid.map((a, i) => (
                        <li key={i} className="rounded-xl bg-black/30 px-3 py-2.5">
                          <p className="text-[13px] text-white/80 line-through decoration-rose-400/70">{a.text}</p>
                          <p className="mt-1 text-xs leading-relaxed text-white/55">{a.why}</p>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                {detail.nextStep ? (
                  <section className="rounded-3xl border border-violet-400/25 bg-violet-950/20 p-4">
                    <h3 className="text-sm font-bold text-violet-100">🧭 앞으로 2~3일은 이렇게</h3>
                    <p className="mt-2 text-sm leading-relaxed text-white/75">{detail.nextStep}</p>
                  </section>
                ) : null}

                {detail.transcript?.length ? (
                  <details className="rounded-3xl border border-white/10 bg-black/40 p-4">
                    <summary className="cursor-pointer text-sm font-bold text-white/80">
                      📜 AI가 읽은 대화 {detail.transcript.length}줄 확인하기
                    </summary>
                    <p className="mt-2 text-[11px] leading-relaxed text-white/45">
                      분석은 이 글을 근거로 했어요. 틀리게 읽은 줄이 많다면 더 선명한 캡처로 다시 분석해 보세요.
                    </p>
                    <ul className="mt-3 space-y-1.5">
                      {detail.transcript.map((l, i) => (
                        <li key={i} className={`flex ${l.who === "me" ? "justify-end" : "justify-start"}`}>
                          <span
                            className={`max-w-[80%] rounded-xl px-2.5 py-1.5 text-[12px] leading-snug ${l.who === "me" ? "bg-[#fee500] text-stone-900" : "bg-white/10 text-white/85"}`}
                          >
                            {l.text}
                            {l.time ? <span className="ml-1.5 text-[9px] opacity-50">{l.time}</span> : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}

                <p className="text-center text-[11px] leading-relaxed text-white/40">
                  명운은 대화 원문을 서버에 저장하지 않아요. 이 결과는 이 기기에만 남으니, 필요하면 화면을 캡처해 두세요.
                </p>
              </div>
            ) : (
              /* 유료 잠금 — 실제 내용은 기기에 없다(암호 봉투). 흐린 줄은 자리만 보여 준다 */
              <section className="rounded-3xl border border-pink-400/30 bg-gradient-to-b from-pink-950/40 to-violet-950/30 p-5">
                <p className="text-center text-xs font-semibold tracking-widest text-pink-300/80">잠긴 분석</p>
                <h3 className="mt-1 text-center text-lg font-black text-pink-100">{free.partner}님이 진짜 하고 싶은 말은?</h3>
                <div className="mt-4 space-y-2.5">
                  {[
                    ["💗", "숨겨진 진짜 속마음 + 말투 유형", "대화 속 실제 말과 시간을 짚으며 풀어 드려요"],
                    ...(free.saju
                      ? [["🔮", "사주로 읽은 두 사람의 대화", "그 말투가 화난 건지 정리 중인지, 타고난 기질로 풀어 드려요"]]
                      : []),
                    ["📊", "대화 지표 전체", "말 길이·ㅋㅋ·답장 간격·먼저 말 건 쪽까지, 숫자와 뜻"],
                    [
                      "🎯",
                      `${scoreLabel}를 움직인 결정적 멘트${free.keyLineCount ? ` ${free.keyLineCount}개` : ""}`,
                      "실제 대화에 있는 말만 — 어떤 말이 올렸고 깎았는지",
                    ],
                    ["✉️", "지금 보낼 답장 3개 + 보내면 손해인 말", "복사해서 바로 보낼 수 있어요"],
                    ["🧭", "앞으로 2~3일 행동 안내 · AI가 읽은 대화 전문", "읽은 대화를 직접 확인할 수 있어요"],
                  ].map(([emoji, title, hint]) => (
                    <div key={title} className="relative overflow-hidden rounded-2xl border border-white/10 bg-black/40 p-3">
                      <p className="text-sm font-bold text-white/90">
                        {emoji} {title} <span className="text-xs">🔒</span>
                      </p>
                      <p className="mt-1 select-none text-xs leading-relaxed text-white/50 blur-[5px]" aria-hidden>
                        이 분석은 잠금 해제 후 열려요. 대화 속 말투와 답장 흐름을 근거로 상대의 마음을 한 줄씩 풀어 드려요.
                      </p>
                      <p className="mt-1 text-[11px] text-pink-200/70">{hint}</p>
                    </div>
                  ))}
                </div>
                {paid.app.isApp && !paid.app.canBuy ? (
                  <p className="mt-4 rounded-2xl border border-pink-400/30 py-3 text-center text-sm font-bold text-pink-200">
                    앱을 최신 버전으로 업데이트하면 볼 수 있어요
                  </p>
                ) : paid.generating ? (
                  <PaidWaiting steps={["결제를 확인했어요", "잠긴 분석을 열고 있어요"]} seconds={4} />
                ) : (
                  <button
                    type="button"
                    disabled={paid.busy}
                    onClick={() => paid.startPurchase(input)}
                    className="mt-4 w-full rounded-2xl bg-gradient-to-r from-pink-500 via-rose-400 to-amber-300 py-3.5 text-sm font-black text-stone-950 shadow-lg shadow-pink-900/40 transition hover:brightness-105 disabled:opacity-60"
                  >
                    {paid.busy
                      ? "결제 진행 중…"
                      : owned
                        ? "✓ 산 분석 다시 보기 (추가 결제 없음)"
                        : paid.isAdmin
                          ? "⚡ [운영자] 무료로 잠금 해제"
                          : `속마음·답장 잠금 해제 · ${PRICE_WON.toLocaleString()}원`}
                  </button>
                )}
                {paid.error ? <p className="mt-3 text-center text-xs leading-relaxed text-rose-300">{paid.error}</p> : null}
              </section>
            )}

            {/* 공유 — 대화 내용은 싣지 않고 점수·온도만 */}
            <KakaoShareButton
              feature="kakao_mind"
              path="/kakao-mind"
              title={`그 사람과의 ${scoreLabel} ${free.score}% 🌡 ${free.temperature}`}
              description="카톡 캡처만 올리면 AI가 대화 근거로 마음을 읽어 줘요. 너도 해 봐!"
              buttonTitle="내 카톡 속마음 보기"
              label="결과 카톡으로 친구에게 자랑하기"
            />

            <button
              type="button"
              onClick={() => {
                // 지난 결과(LAST_KEY)는 지우지 않는다 — 입력 화면의 "방금 결과 보기"로 돌아와 잠금 해제할 수 있게
                setInput(null);
                paid.clearPaid();
              }}
              className="w-full rounded-2xl border border-white/15 py-3 text-sm text-white/70 hover:border-white/30"
            >
              다른 대화 분석하기
            </button>
            <Link
              href="/tools?tab=match&utm_source=kakao_mind&utm_medium=cta"
              className="block rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-center text-xs text-white/60"
            >
              생년월일로 보는 두 사람의 <span className="font-bold text-pink-200">소름돋는 궁합</span>도 궁금하다면 →
            </Link>
          </div>
        ) : (
          <section className="mt-8 space-y-4 rounded-3xl border border-pink-500/20 bg-gradient-to-b from-pink-950/30 to-black/40 p-5">
            {paid.generating ? <PaidWaiting steps={["결제를 확인했어요", "잠긴 분석을 열고 있어요"]} seconds={4} /> : null}

            {last ? (
              <button
                type="button"
                onClick={() => setInput(last)}
                className="flex w-full items-center justify-between rounded-2xl border border-pink-400/35 bg-pink-500/10 px-4 py-3 text-left"
              >
                <span>
                  <span className="block text-[11px] text-pink-200/70">방금 분석한 결과</span>
                  <span className="text-sm font-bold text-pink-50">
                    {last.free.partner} · {KAKAO_MIND_SCORE_LABEL[last.relation] ?? "호감도"} {last.free.score}%
                  </span>
                </span>
                <span className="text-xs font-bold text-pink-200">결과 보기 · 잠금 해제 →</span>
              </button>
            ) : null}

            {paid.purchases.length ? (
              <div className="rounded-2xl border border-pink-400/25 bg-pink-950/20 p-3">
                <p className="text-[11px] text-pink-200/80">산 분석 다시 보기</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {paid.purchases.map((p) => (
                    <button
                      key={p.savedAt}
                      type="button"
                      disabled={paid.busy}
                      onClick={() => {
                        setInput(p.input);
                        paid.reopen(p);
                      }}
                      className="rounded-full border border-pink-400/40 bg-pink-500/10 px-3 py-1.5 text-xs text-pink-100 disabled:opacity-50"
                    >
                      {p.input.free.partner} · {p.input.free.score}%
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {/* 올리기 전 안심 — 사적인 캡처라 망설이는 손님용 */}
            <div className="rounded-2xl border border-emerald-400/25 bg-emerald-950/20 px-3 py-2.5 text-[11px] leading-relaxed text-emerald-100/80">
              🔒 캡처는 분석에만 쓰고 <b>서버에 저장하지 않아요</b>. 결과도 이 기기에만 남아요.
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/30 px-3 py-2.5">
              <p className="text-[10px] text-white/40">이런 결과를 받아요 (예시)</p>
              <p className="mt-1 text-sm font-bold text-pink-100">
                지훈님의 나에 대한 호감도 74% <span className="text-amber-100">🌡 서서히 데워지는 37.2도</span>
              </p>
              <p className="mt-1 text-[11px] text-white/55">📊 질문 — 지훈 4번 · 나 2번 → 나에 대해 궁금해한다는 신호예요.</p>
            </div>

            <div>
              <p className="text-xs text-white/60">두 사람은 어떤 사이인가요?</p>
              <div className="mt-2 grid grid-cols-5 gap-1.5">
                {KAKAO_MIND_RELATIONS.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    onClick={() => setRelation(r.value)}
                    className={`rounded-xl border py-2 text-xs transition ${
                      relation === r.value ? "border-pink-400/60 bg-pink-500/15 text-pink-100" : "border-white/15 text-white/50"
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs text-white/60">
                카톡 대화 캡처 (최대 {KAKAO_MIND_MAX_IMAGES}장, 시간 순서대로)
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {images.map((src, i) => (
                  <div key={i} className="relative aspect-[9/16] overflow-hidden rounded-xl border border-white/15">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={`캡처 ${i + 1}`} className="h-full w-full object-cover object-top" />
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, j) => j !== i))}
                      className="absolute right-1 top-1 rounded-full bg-black/70 px-1.5 text-xs text-white"
                      aria-label="캡처 빼기"
                    >
                      ✕
                    </button>
                  </div>
                ))}
                {images.length < KAKAO_MIND_MAX_IMAGES ? (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="flex aspect-[9/16] flex-col items-center justify-center rounded-xl border border-dashed border-pink-400/40 bg-pink-500/[0.05] text-pink-200"
                  >
                    <span className="text-2xl">＋</span>
                    <span className="mt-1 text-[11px]">캡처 올리기</span>
                  </button>
                ) : null}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  void pickFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <p className="mt-2 text-[11px] leading-relaxed text-white/40">
                대화가 20줄 넘게 보이도록 2~3장 올리면 훨씬 정확해요. 전화번호·사진 등은 가리고 올려도 돼요.
              </p>
            </div>

            <div>
              <p className="text-xs text-white/60">
                지금 상황 한 줄 <span className="text-white/35">(선택 · 적으면 더 정확해요)</span>
              </p>
              <input
                type="text"
                value={context}
                maxLength={KAKAO_MIND_CONTEXT_MAX}
                onChange={(e) => setContext(e.target.value)}
                placeholder={CONTEXT_PLACEHOLDER[relation]}
                className="mt-2 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 text-[13px] text-white placeholder:text-white/30 focus:border-pink-400/60 focus:outline-none"
              />
            </div>

            <div className="rounded-2xl border border-violet-400/25 bg-violet-950/20 p-3">
              <button type="button" onClick={() => setSajuOpen((v) => !v)} className="flex w-full items-center justify-between text-left">
                <span>
                  <span className="block text-[13px] font-bold text-violet-100">🔮 두 사람 생일도 넣으면 사주로 더 깊게</span>
                  <span className="block text-[11px] text-white/45">선택 · 그 말투가 화난 건지, 원래 기질인지 구분해 드려요</span>
                </span>
                <span className="shrink-0 pl-2 text-xs text-violet-200">{sajuOpen ? "접기 ▲" : "넣기 ▼"}</span>
              </button>
              {sajuOpen ? (
                <div className="mt-3 space-y-3">
                  <BirthFields who="나" value={myBirth} onChange={setMyBirth} />
                  <BirthFields who="상대" value={partnerBirth} onChange={setPartnerBirth} />
                  <p className="text-[10px] leading-relaxed text-white/40">
                    태어난 시간은 몰라도 돼요. 생일은 이 기기에만 저장되고, 분석이 끝나면 서버에 남지 않아요.
                  </p>
                </div>
              ) : null}
            </div>

            {error ? <p className="rounded-xl bg-rose-500/10 px-3 py-2.5 text-center text-xs leading-relaxed text-rose-200">{error}</p> : null}

            {busy ? (
              <PaidWaiting
                steps={["캡처 속 대화를 한 줄씩 받아 적고 있어요", "답장 간격과 말투를 세고 있어요", "속마음을 해석하고 있어요"]}
                seconds={20}
                free
              />
            ) : (
              <button
                type="button"
                onClick={analyze}
                className="w-full rounded-2xl bg-gradient-to-r from-pink-600 via-rose-500 to-amber-400 py-3.5 text-sm font-bold text-white shadow-lg shadow-pink-900/40"
              >
                {KAKAO_MIND_SCORE_LABEL[relation]} 무료로 분석하기
              </button>
            )}
            <p className="text-center text-[11px] leading-relaxed text-white/35">무료 분석은 하루 1번이에요.</p>
          </section>
        )}

        <p className="mt-8 text-center text-[11px] leading-relaxed text-white/35">
          AI가 대화의 말투·답장 흐름을 보고 해석한 재미용 콘텐츠예요. 상대의 실제 마음과 다를 수 있으니, 중요한 결정은 직접 대화로 확인해 주세요.
        </p>
      </main>
      {paid.paymentModal}
    </div>
  );
}
