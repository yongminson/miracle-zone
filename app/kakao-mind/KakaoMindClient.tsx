"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { MenuTabs } from "@/components/layout/MenuTabs";
import { KakaoShareButton } from "@/components/share/KakaoShareButton";
import { logEvent } from "@/lib/analytics";
import { PaidWaiting, usePaidProduct } from "@/lib/paid/use-paid-product";
import {
  KAKAO_MIND_MAX_IMAGES,
  KAKAO_MIND_ORDER_NAME,
  KAKAO_MIND_PRICE_WON,
  KAKAO_MIND_PRODUCT_ID,
  KAKAO_MIND_TOSS_PRICE_WON,
  KAKAO_MIND_RELATIONS,
  type KakaoMindFree,
  type KakaoMindInput,
  type KakaoMindPaid,
  type KakaoMindRelation,
} from "@/lib/kakao-mind/kakao-mind-types";

/** 토스 미니앱은 다른 주소에서 열리므로 서버 주소를 붙여 부른다(웹은 빈 값) */
const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";
const IS_TOSS = process.env.NEXT_PUBLIC_PLATFORM === "toss";
const PRICE_WON = IS_TOSS ? KAKAO_MIND_TOSS_PRICE_WON : KAKAO_MIND_PRICE_WON;

/** 무료 분석은 기기당 하루 1번(KST) — AI 비용 폭주 방지. 운영자·테스터 기기는 제한 없음 */
const FREE_DAY_KEY = "kakao_mind_free_day";
/** 마지막 무료 분석(호감도·암호 봉투만 — 대화 원문 없음). 결제 전에 나갔다 와도 이어서 살 수 있게 */
const LAST_KEY = "kakao_mind_last_v1";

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
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function scoreTone(score: number): { label: string; cls: string; bar: string } {
  if (score >= 80) return { label: "확실한 관심", cls: "text-rose-200", bar: "from-rose-500 to-pink-300" };
  if (score >= 60) return { label: "호감 있음", cls: "text-pink-200", bar: "from-pink-500 to-amber-300" };
  if (score >= 40) return { label: "애매한 줄타기", cls: "text-amber-200", bar: "from-amber-500 to-yellow-200" };
  return { label: "아직은 미지근", cls: "text-sky-200", bar: "from-sky-500 to-cyan-200" };
}

const sameKey = (i: KakaoMindInput) => i.sealed.slice(-40);

export function KakaoMindClient() {
  const [relation, setRelation] = useState<KakaoMindRelation>("some");
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState<KakaoMindInput | null>(null);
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
      description: "숨은 속마음, 호감도를 올린·깎은 결정적 멘트, 지금 보낼 답장 3개를 바로 보여 드려요.",
      sameKey,
    },
    (result) => setInput(result.input),
  );

  // 지난 무료 분석이 있으면 되살린다(결제 전 나갔다 온 손님)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LAST_KEY);
      if (raw) {
        const last = JSON.parse(raw) as KakaoMindInput;
        if (last?.sealed && last.free) setInput((cur) => cur ?? last);
      }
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
    let unlimited = false;
    try {
      unlimited = localStorage.getItem("MASTER_ADMIN") === "true" || !!localStorage.getItem("mu_tester_device");
      if (!unlimited && localStorage.getItem(FREE_DAY_KEY) === kstDay()) {
        setError("무료 분석은 하루 1번이에요. 내일 다시 분석할 수 있어요. (지난 분석의 잠금 해제는 아래에서 할 수 있어요)");
        void logEvent("kakao_mind_daily_block", {});
        return;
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
        body: JSON.stringify({ images, relation }),
      });
      const json = (await res.json()) as { success?: boolean; message?: string; free?: KakaoMindFree; sealed?: string };
      if (!res.ok || !json.success || !json.free || !json.sealed) {
        setError(json.message || "분석하지 못했어요. 잠시 후 다시 시도해 주세요.");
        return;
      }
      const next: KakaoMindInput = { sealed: json.sealed, free: json.free, relation, createdAt: new Date().toISOString() };
      setInput(next);
      paid.clearPaid();
      setImages([]);
      try {
        localStorage.setItem(LAST_KEY, JSON.stringify(next));
        if (!unlimited) localStorage.setItem(FREE_DAY_KEY, kstDay());
      } catch {
        // 무시
      }
      void logEvent("kakao_mind_result", { score: json.free.score, relation });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("분석 중 오류가 발생했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }, [images, paid, relation]);

  const result = paid.paid && input && paid.paid.input.sealed === input.sealed ? paid.paid : null;
  const owned = input ? !!paid.owned(input) : false;
  const free = input?.free;
  const tone = free ? scoreTone(free.score) : null;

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
          <p className="mt-2 text-sm text-white/55">대화 캡처만 올리면, 그 사람의 호감도를 읽어 드려요</p>
        </header>

        {input && free && tone ? (
          <div className="mt-8 space-y-4">
            {/* 무료: 호감도·온도·한 줄 */}
            <section className="rounded-3xl border border-pink-500/25 bg-gradient-to-b from-pink-950/40 to-black/50 p-5 text-center">
              <p className="text-xs text-white/50">{free.partner}님의 나에 대한 호감도</p>
              <p className={`mt-2 text-6xl font-black ${tone.cls}`}>{free.score}%</p>
              <div className="mx-auto mt-3 h-2 max-w-xs overflow-hidden rounded-full bg-white/10">
                <div className={`h-full rounded-full bg-gradient-to-r ${tone.bar}`} style={{ width: `${free.score}%` }} />
              </div>
              <p className={`mt-3 text-sm font-bold ${tone.cls}`}>{tone.label}</p>
              <p className="mt-3 text-base font-black text-amber-100">🌡 {free.temperature}</p>
              {free.summary ? <p className="mt-2 text-sm leading-relaxed text-white/70">“{free.summary}”</p> : null}
            </section>

            {result ? (
              <div className="space-y-4">
                <section className="rounded-3xl border border-pink-400/30 bg-gradient-to-b from-pink-950/40 to-black/40 p-5">
                  <h3 className="text-sm font-bold text-pink-200">💗 {free.partner}님의 숨은 속마음</h3>
                  <div className="mt-2 space-y-3 text-sm leading-relaxed text-white/80">
                    {result.detail.trueMind.split(/\n\s*\n/).map((p, i) => (
                      <p key={i}>{p}</p>
                    ))}
                  </div>
                </section>
                {result.detail.keyLines.length ? (
                  <section className="rounded-3xl border border-white/10 bg-black/40 p-4">
                    <h3 className="text-sm font-bold text-white/85">🎯 호감도를 움직인 결정적 멘트</h3>
                    <ul className="mt-3 space-y-2.5">
                      {result.detail.keyLines.map((k, i) => (
                        <li key={i} className="rounded-xl bg-white/[0.03] px-3 py-2.5">
                          <p className="flex items-start gap-2 text-[13px]">
                            <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${k.effect === "up" ? "bg-emerald-500/20 text-emerald-200" : "bg-rose-500/20 text-rose-200"}`}>
                              {k.effect === "up" ? "호감 ▲" : "호감 ▼"}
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
                    {result.detail.replies.map((r, i) => (
                      <li key={i} className="rounded-xl bg-black/30 px-3 py-2.5">
                        <p className="text-[11px] font-bold text-amber-200/80">{r.tone || `답장 ${i + 1}`}</p>
                        <p className="mt-1 rounded-lg bg-[#fee500] px-3 py-2 text-[13px] font-medium text-stone-900">{r.text}</p>
                        <p className="mt-1.5 text-xs leading-relaxed text-white/55">{r.why}</p>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(r.text);
                            void logEvent("kakao_mind_reply_copy", { i });
                          }}
                          className="mt-1.5 text-[11px] text-amber-200/80 underline underline-offset-2"
                        >
                          답장 복사하기
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            ) : (
              /* 유료 잠금 — 실제 내용은 기기에 없다(암호 봉투). 흐린 줄은 자리만 보여 준다 */
              <section className="rounded-3xl border border-pink-400/30 bg-gradient-to-b from-pink-950/40 to-violet-950/30 p-5">
                <p className="text-center text-xs font-semibold tracking-widest text-pink-300/80">잠긴 분석</p>
                <h3 className="mt-1 text-center text-lg font-black text-pink-100">
                  {free.partner}님이 진짜 하고 싶은 말은?
                </h3>
                <div className="mt-4 space-y-2.5">
                  {[
                    ["💗", "숨겨진 진짜 속마음", "말투 뒤에 숨은 심리를 해독했어요"],
                    ["🎯", `호감도를 움직인 결정적 멘트${free.keyLineCount ? ` ${free.keyLineCount}개` : ""}`, "어떤 말이 올렸고, 어떤 말이 깎았는지"],
                    ["✉️", "지금 보낼 필승 답장 3개", "복사해서 바로 보낼 수 있어요"],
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
                    앱에서는 곧 열려요 · 웹(saju.ymstudio.co.kr)에서 볼 수 있어요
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
              title={`그 사람의 나에 대한 호감도 ${free.score}% 🌡 ${free.temperature}`}
              description="카톡 캡처만 올리면 AI가 호감도를 읽어 줘요. 너도 해 봐!"
              buttonTitle="내 카톡 호감도 보기"
              label="결과 카톡으로 친구에게 자랑하기"
            />

            <button
              type="button"
              onClick={() => {
                setInput(null);
                paid.clearPaid();
                try {
                  localStorage.removeItem(LAST_KEY);
                } catch {
                  // 무시
                }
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
                상대 말이 잘 보이는 최근 대화일수록 정확해요. 전화번호·사진 등은 가리고 올려도 돼요.
              </p>
            </div>

            {error ? <p className="rounded-xl bg-rose-500/10 px-3 py-2.5 text-center text-xs leading-relaxed text-rose-200">{error}</p> : null}

            {busy ? (
              <PaidWaiting steps={["캡처 속 대화를 읽고 있어요", "답장 속도와 말투를 살피고 있어요", "호감도를 계산하고 있어요"]} seconds={15} />
            ) : (
              <button
                type="button"
                onClick={analyze}
                className="w-full rounded-2xl bg-gradient-to-r from-pink-600 via-rose-500 to-amber-400 py-3.5 text-sm font-bold text-white shadow-lg shadow-pink-900/40"
              >
                호감도 무료로 분석하기
              </button>
            )}
            <p className="text-center text-[11px] leading-relaxed text-white/35">
              무료 분석은 하루 1번이에요. 명운은 캡처와 대화 내용을 저장하지 않아요.
            </p>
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
