"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { logEvent } from "@/lib/analytics";
import { CHARACTER, Dialogue } from "./ui";

/**
 * 글로벌(영어) 유료 풀이 2종 — 연애 사주·궁합. 결제는 앱(구글 인앱결제)에서만.
 * 웹에서는 결제 대신 앱 설치 버튼을 보여 준다(운영자 로그인 상태면 시험용 무료 생성).
 *
 * 앱과 주고받는 메시지는 명운 앱과 같은 모양이다:
 *   웹 → 앱  PURCHASE_ITEM {productId}
 *   앱 → 웹  PURCHASE_SUCCESS {productId, purchaseToken} / PURCHASE_FAILED {productId, message}
 * 영수증을 받자마자 기기에 먼저 남기고(PENDING) 서버 응답 뒤에 지운다 — 끊겨도 다시 열면 이어 받는다.
 */

type Product = "love" | "match";
type Relation = "crush" | "partner" | "ex";
type MatchForm = { myName: string; theirName: string; theirBirthDate: string; relation: Relation };
type Input = { birthDate: string } | { me: { name: string; birthDate: string }; them: { name: string; birthDate: string }; relation: Relation };
type Section = { title: string; body: string };
type Result =
  | {
      product: "love";
      facts: { dayMaster: { name: string; symbol: string }; spousePalace: { animal: string; element: string }; peachAnimal: string; peachInChart: boolean; missing: string[] };
      detail: { opening: string; sections: Section[]; months: { month: string; note: string; good: boolean }[]; closing: string };
    }
  | {
      product: "match";
      facts: { me: { name: string; dayMaster: string }; them: { name: string; dayMaster: string }; relation: Relation; score: number; grade: string };
      detail: { opening: string; sections: Section[]; closing: string };
    };
type Purchase = { product: Product; input: Input; purchaseToken?: string; admin?: boolean; savedAt: string };

/** 앱 사용자 에이전트 표시 — 글로벌 앱이 붙인다 */
const APP_UA = "SeolApp";
const PLAY_URL = "https://play.google.com/store/apps/details?id=kr.co.ymstudio.seol";
const PRODUCT_IDS: Record<Product, string> = { love: "global_love_reading", match: "global_match_reading" };
const PRICES: Record<Product, string> = { love: "$2.99", match: "$3.99" };
const PENDING_KEY = "seol_pending_v1";
const PURCHASES_KEY = "seol_purchases_v1";
const RELATION_LABEL: Record<Relation, string> = { crush: "My crush", partner: "My partner", ex: "My ex" };

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function writeJson(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
const sameKey = (p: Product, i: Input) => `${p}|${JSON.stringify(i)}`;

export default function Readings({ birthDate }: { birthDate: string }) {
  const [view, setView] = useState<"menu" | "matchForm" | "loading" | "result">("menu");
  const [form, setForm] = useState<MatchForm>({ myName: "", theirName: "", theirBirthDate: "", relation: "crush" });
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [env, setEnv] = useState({ isApp: false, isAdmin: false });
  const waitingRef = useRef<{ product: Product; input: Input } | null>(null);

  const request = useCallback(async (p: Purchase) => {
    writeJson(PENDING_KEY, p);
    setView("loading");
    setError("");
    try {
      const res = await fetch("/api/global/reading", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product: p.product, purchaseToken: p.purchaseToken, admin: p.admin === true, ...p.input }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        // 결제 확인이 거절된 건(입력·영수증 문제)은 다시 시도해도 같으므로 접는다
        if (res.status === 400 || res.status === 409) writeJson(PENDING_KEY, null);
        throw new Error(json.message || "Something went wrong.");
      }
      writeJson(PENDING_KEY, null);
      if (p.purchaseToken) {
        const list = (readJson<Purchase[]>(PURCHASES_KEY) ?? []).filter((x) => x.purchaseToken !== p.purchaseToken);
        writeJson(PURCHASES_KEY, [p, ...list].slice(0, 20));
      }
      if (!json.reopened) void logEvent("global_payment_complete", { product: p.product, admin: p.admin === true });
      setResult(json as Result);
      setView("result");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setView("menu");
    }
  }, []);

  useEffect(() => {
    const ua = navigator.userAgent;
    const isApp = ua.includes(APP_UA);
    let isAdmin = false;
    try {
      isAdmin = !isApp && localStorage.getItem("MASTER_ADMIN") === "true";
    } catch {}
    setEnv({ isApp, isAdmin });
    // 지난번에 영수증까지 받고 풀이를 못 받았으면 이어서 받는다
    const pending = readJson<Purchase>(PENDING_KEY);
    if (pending?.purchaseToken) void request(pending);
  }, [request]);

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      let msg: { type?: string; productId?: string; purchaseToken?: string; message?: string } | null = null;
      try {
        msg = typeof event.data === "string" ? JSON.parse(event.data) : null;
      } catch {
        return;
      }
      const waiting = waitingRef.current;
      if (!msg?.type || !waiting || msg.productId !== PRODUCT_IDS[waiting.product]) return;
      if (msg.type === "PURCHASE_SUCCESS" && msg.purchaseToken) {
        waitingRef.current = null;
        void request({ ...waiting, purchaseToken: msg.purchaseToken, savedAt: new Date().toISOString() });
      } else if (msg.type === "PURCHASE_FAILED") {
        waitingRef.current = null;
        setView("menu");
        setError(msg.message || "The purchase didn't go through.");
        void logEvent("global_payment_fail", { product: waiting.product, reason: String(msg.message || "").slice(0, 80) });
      }
    };
    window.addEventListener("message", handler);
    // 안드로이드 WebView 는 document 로 보내기도 한다
    document.addEventListener("message", handler as EventListener);
    return () => {
      window.removeEventListener("message", handler);
      document.removeEventListener("message", handler as EventListener);
    };
  }, [request]);

  function buy(product: Product, input: Input) {
    setError("");
    void logEvent("global_payment_start", { product });
    const owned = (readJson<Purchase[]>(PURCHASES_KEY) ?? []).find((p) => sameKey(p.product, p.input) === sameKey(product, input));
    if (owned) return void request(owned);
    if (env.isAdmin) return void request({ product, input, admin: true, savedAt: new Date().toISOString() });
    const bridge = (window as unknown as { ReactNativeWebView?: { postMessage: (m: string) => void } }).ReactNativeWebView;
    if (!env.isApp || !bridge) {
      void logEvent("global_get_app", { product });
      window.open(PLAY_URL, "_blank");
      return;
    }
    waitingRef.current = { product, input };
    setView("loading");
    bridge.postMessage(JSON.stringify({ type: "PURCHASE_ITEM", productId: PRODUCT_IDS[product] }));
  }

  function submitMatch() {
    if (!form.theirName.trim() || !form.theirBirthDate) {
      setError("Add their name and birthday.");
      return;
    }
    buy("match", {
      me: { name: form.myName.trim(), birthDate },
      them: { name: form.theirName.trim(), birthDate: form.theirBirthDate },
      relation: form.relation,
    });
  }

  const priceLabel = (p: Product) => (env.isApp || env.isAdmin ? PRICES[p] : "Get the app");
  const today = new Date().toISOString().slice(0, 10);

  if (view === "loading") {
    return (
      <div className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-5 text-center" role="status" aria-live="polite">
        <span className="mx-auto block h-6 w-6 animate-spin rounded-full border-2 border-amber-200 border-t-transparent" aria-hidden />
        <p className="text-sm text-white/80">{CHARACTER} is reading your chart...</p>
        <p className="text-xs text-white/40">This takes about 15 seconds. If you close the app, reopen it and your reading will continue without another charge.</p>
      </div>
    );
  }

  if (view === "result" && result) {
    return (
      <section className="space-y-4">
        <Dialogue line={{ who: "seol", text: result.detail.opening }} />
        {result.product === "love" ? (
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-white/15 px-3 py-1 text-white/70">Spouse palace: {result.facts.spousePalace.animal}</span>
            <span className="rounded-full border border-white/15 px-3 py-1 text-white/70">
              Peach Blossom: {result.facts.peachAnimal}
              {result.facts.peachInChart ? " (in your chart)" : ""}
            </span>
            {result.facts.missing.length > 0 && (
              <span className="rounded-full border border-white/15 px-3 py-1 text-white/70">Missing: {result.facts.missing.join(", ")}</span>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-amber-200/30 bg-amber-100/5 p-5 text-center">
            <p className="text-xs uppercase tracking-[0.2em] text-white/50">
              {result.facts.me.name || "You"} and {result.facts.them.name}
            </p>
            <p className="mt-1 text-5xl font-semibold text-amber-100">{result.facts.score}</p>
            <p className="text-amber-100/80">{result.facts.grade}</p>
            <p className="mt-2 text-xs text-white/50">
              {result.facts.me.dayMaster} and {result.facts.them.dayMaster}
            </p>
          </div>
        )}
        <div className="space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5 text-[15px] leading-relaxed">
          {result.detail.sections.map((s) => (
            <div key={s.title}>
              <h3 className="mb-1 text-sm font-semibold text-amber-200/90">{s.title}</h3>
              <p className="text-white/85">{s.body}</p>
            </div>
          ))}
        </div>
        {result.product === "love" && result.detail.months.length > 0 && (
          <div className="space-y-2 rounded-2xl border border-white/10 bg-white/5 p-5">
            <h3 className="text-sm font-semibold text-amber-200/90">Your 2027 love months</h3>
            {result.detail.months.map((m) => (
              <div key={m.month} className="flex gap-3 text-sm">
                <span className={`w-24 shrink-0 font-semibold ${m.good ? "text-emerald-300" : "text-rose-300"}`}>{m.month}</span>
                <span className="text-white/75">{m.note}</span>
              </div>
            ))}
          </div>
        )}
        {result.detail.closing && <Dialogue line={{ who: "seol", text: result.detail.closing }} />}
        <button onClick={() => setView("menu")} className="w-full rounded-xl border border-white/15 py-3 text-sm text-white/70">
          Back to readings
        </button>
      </section>
    );
  }

  return (
    <section className="space-y-3">
      <Dialogue line={{ who: "seol", text: "That's just your nature. Want me to look at your heart?" }} />
      {error && <p className="text-sm text-rose-300">{error}</p>}

      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <h3 className="text-base font-semibold">Seol&apos;s Love Reading</h3>
        <p className="mt-1 text-sm text-white/60">Who your chart falls for, the pattern that keeps repeating, and your best and careful months of 2027.</p>
        <button onClick={() => buy("love", { birthDate })} className="mt-4 w-full rounded-xl bg-amber-200 py-3 font-semibold text-[#1a0f05]">
          {priceLabel("love")}
        </button>
      </div>

      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <h3 className="text-base font-semibold">You and Them</h3>
        <p className="mt-1 text-sm text-white/60">A crush, a partner or an ex. Your score, why you&apos;re drawn together, where you&apos;ll clash, and whether it lasts.</p>
        {view === "matchForm" ? (
          <div className="mt-4 space-y-3">
            <input
              value={form.myName}
              onChange={(e) => setForm({ ...form, myName: e.target.value })}
              maxLength={20}
              placeholder="Your first name (optional)"
              className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-base"
            />
            <input
              value={form.theirName}
              onChange={(e) => setForm({ ...form, theirName: e.target.value })}
              maxLength={20}
              placeholder="Their first name"
              className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-base"
            />
            <label className="block space-y-1">
              <span className="text-xs text-white/50">Their birthday</span>
              <input
                type="date"
                min="1900-01-01"
                max={today}
                value={form.theirBirthDate}
                onChange={(e) => setForm({ ...form, theirBirthDate: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-base [color-scheme:dark]"
              />
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(RELATION_LABEL) as Relation[]).map((r) => (
                <button
                  key={r}
                  onClick={() => setForm({ ...form, relation: r })}
                  className={`rounded-xl border py-2 text-sm ${form.relation === r ? "border-amber-200 bg-amber-100/10 text-amber-100" : "border-white/15 text-white/60"}`}
                >
                  {RELATION_LABEL[r]}
                </button>
              ))}
            </div>
            <button onClick={submitMatch} className="w-full rounded-xl bg-amber-200 py-3 font-semibold text-[#1a0f05]">
              {priceLabel("match")}
            </button>
          </div>
        ) : (
          <button onClick={() => setView("matchForm")} className="mt-4 w-full rounded-xl border border-amber-200/40 py-3 font-semibold text-amber-100">
            Check our compatibility
          </button>
        )}
      </div>
      {!env.isApp && !env.isAdmin && (
        <p className="text-center text-xs text-white/40">Full readings are available in the {CHARACTER} app on Google Play.</p>
      )}
    </section>
  );
}
