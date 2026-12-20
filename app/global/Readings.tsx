"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import {
  BookMarked,
  Calendar,
  Check,
  ChevronRight,
  Compass,
  Heart,
  Lock,
  MessageCircleHeart,
  Share2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toBlob } from "html-to-image";
import { logEvent } from "@/lib/analytics";
import type { DayMasterProfile } from "@/lib/global/day-master";
import type {
  GlobalCareerFocus,
  GlobalExStage,
  GlobalLoveFocus,
  GlobalLoveStatus,
  GlobalOrientation,
} from "@/lib/global/readings";
import { BirthPicker, CHARACTER, Dialogue } from "./ui";

/**
 * 글로벌(미국 우선) 정예 4종 유료 풀이 + My Readings 보관함 + 블러 미리보기 + 고급 결과 뷰.
 * - love:  global_love_reading  ($9.99) — 5-Chapter Love Spoiler + 2027 Calendar
 * - ex:    global_ex_reading    ($6.99) — Why Did They Go Cold? · Ex & Situationship
 * - year:  global_year_reading  ($9.99) — 2027 Destiny, Career & Wealth Blueprint
 * - match: global_match_reading ($7.99) — You & Them · Deep Compatibility
 */

export type GlobalProduct = "love" | "match" | "ex" | "year";
type Relation = "crush" | "partner" | "ex";
type MatchForm = { myName: string; theirName: string; theirBirthDate: string; relation: Relation };
type ExForm = { theirName: string; theirBirthDate: string; stage: GlobalExStage; worry: string };
type YearForm = { careerFocus: GlobalCareerFocus; worry: string };

export type GlobalUserContext = {
  name: string;
  birthDate: string;
  birthTime: string;
  orientation?: GlobalOrientation;
  loveStatus?: GlobalLoveStatus;
  focus?: GlobalLoveFocus;
  worry: string;
  dayMasterName: string;
};

type LovePayload = {
  birthDate: string;
  birthTime?: string;
  name?: string;
  orientation?: GlobalOrientation;
  loveStatus?: GlobalLoveStatus;
  focus?: GlobalLoveFocus;
  worry?: string;
};
type MatchPayload = {
  me: { name: string; birthDate: string };
  them: { name: string; birthDate: string };
  relation: Relation;
};
type ExPayload = {
  birthDate: string;
  birthTime?: string;
  name?: string;
  theirName?: string;
  theirBirthDate?: string;
  stage: GlobalExStage;
  worry?: string;
};
type YearPayload = {
  birthDate: string;
  birthTime?: string;
  name?: string;
  careerFocus?: GlobalCareerFocus;
  worry?: string;
};
type Input = LovePayload | MatchPayload | ExPayload | YearPayload;

type Section = { title: string; body: string };
type MonthNote = { month: string; note: string; good: boolean };

export type ReadingResult =
  | {
      product: "love";
      orderCode?: string;
      facts: {
        dayMaster: { name: string; symbol: string };
        spousePalace: { animal: string; element: string };
        peachAnimal: string;
        peachInChart: boolean;
        missing: string[];
      };
      detail: { opening: string; sections: Section[]; months: MonthNote[]; closing: string };
    }
  | {
      product: "match";
      orderCode?: string;
      facts: {
        me: { name: string; dayMaster: string };
        them: { name: string; dayMaster: string };
        relation: Relation;
        score: number;
        grade: string;
      };
      detail: { opening: string; sections: Section[]; closing: string };
    }
  | {
      product: "ex";
      orderCode?: string;
      facts: {
        theirName: string;
        stage: GlobalExStage;
        dayMaster: string;
        spousePalace: string;
        matchScore: number | null;
        matchGrade: string | null;
      };
      detail: { opening: string; verdict: string; sections: Section[]; closing: string };
    }
  | {
      product: "year";
      orderCode?: string;
      facts: {
        dayMaster: string;
        strength: string;
        favorable: string[];
        yearLabel: string;
        peakCount: number;
      };
      detail: { opening: string; themeBanner: string; sections: Section[]; months: MonthNote[]; closing: string };
    };

type Purchase = { product: GlobalProduct; input: Input; purchaseToken?: string; admin?: boolean; savedAt: string };

export type SavedVaultEntry = {
  id: string;
  product: GlobalProduct;
  title: string;
  subtitle: string;
  savedAt: string;
  orderCode: string;
  result: ReadingResult;
};

const APP_UA = "SeolApp";
const PLAY_URL = "https://play.google.com/store/apps/details?id=kr.co.ymstudio.seol";
const PRODUCT_IDS: Record<GlobalProduct, string> = {
  love: "global_love_reading",
  match: "global_match_reading",
  ex: "global_ex_reading",
  year: "global_year_reading",
};
const DEFAULT_PRICES: Record<GlobalProduct, string> = {
  love: "$9.99",
  ex: "$6.99",
  year: "$9.99",
  match: "$7.99",
};
const ANCHOR_PRICES: Record<GlobalProduct, { regular: string; off: string }> = {
  love: { regular: "$24.99", off: "60% OFF" },
  ex: { regular: "$14.99", off: "53% OFF" },
  year: { regular: "$24.99", off: "60% OFF" },
  match: { regular: "$16.99", off: "53% OFF" },
};

const PENDING_KEY = "seol_pending_v1";
const PURCHASES_KEY = "seol_purchases_v1";
const VAULT_KEY = "seol_vault_v1";

const RELATION_LABEL: Record<Relation, string> = { crush: "My crush", partner: "My partner", ex: "My ex" };
const EX_STAGE_LABEL: Record<GlobalExStage, string> = {
  ghosted: "Ghosted / Faded",
  mixed: "Hot & Cold",
  breakup: "Recent Breakup",
  nocontact: "No Contact",
};
const CAREER_FOCUS_LABEL: Record<GlobalCareerFocus, string> = {
  promotion: "Rise / Promotion",
  switch: "Career Switch",
  business: "Own Business",
  wealth: "Money & Stability",
};
const ALL_MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ALL_MONTHS_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const LOVE_CHAPTER_PREVIEWS = [
  { num: "01", title: "The Hidden Pattern", bullet: "Why your chart repeats the same quiet emotional cycle" },
  { num: "02", title: "Your Next Fated Match", bullet: "Their element energy, temperament, and first impression" },
  { num: "03", title: "How They Fall for You", bullet: "Your Peach Blossom pull and what hooks them effortlessly" },
  { num: "04", title: "Red Flags & Karmic Traps", bullet: "The exact dynamic that drains your peace — and how to exit it" },
  { num: "05", title: "Your 2027 Love Turning Points", bullet: "Month-by-month green-light and caution calendar for 2027" },
];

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

export function readVaultEntries(): SavedVaultEntry[] {
  return readJson<SavedVaultEntry[]>(VAULT_KEY) ?? [];
}

function purchaseKey(p: GlobalProduct, i: Input): string {
  if (p === "love") return `love|${(i as LovePayload).birthDate}`;
  if (p === "year") return `year|${(i as YearPayload).birthDate}`;
  if (p === "ex") {
    const e = i as ExPayload;
    return `ex|${e.birthDate}|${e.theirBirthDate ?? ""}|${e.stage}`;
  }
  const m = i as MatchPayload;
  return `match|${m.me.birthDate}|${m.them.birthDate}|${m.relation}`;
}

function vaultTitleOf(r: ReadingResult): { title: string; subtitle: string } {
  if (r.product === "love") return { title: "5-Chapter Love Spoiler", subtitle: `${r.facts.dayMaster.name} · 2027 Calendar` };
  if (r.product === "match") {
    return {
      title: `Compatibility · ${r.facts.score}/100`,
      subtitle: `${r.facts.me.name || "You"} & ${r.facts.them.name} (${r.facts.grade})`,
    };
  }
  if (r.product === "ex") {
    return { title: `Why ${r.facts.theirName} Went Cold`, subtitle: r.detail.verdict };
  }
  return { title: "2027 Destiny & Wealth Blueprint", subtitle: r.detail.themeBanner };
}

const EMPTY_SUBSCRIBE = () => () => {};
const SERVER_ENV = "web";

function readClientEnv(): "app" | "admin" | "web" {
  const isApp = navigator.userAgent.includes(APP_UA);
  if (isApp) return "app";
  try {
    if (localStorage.getItem("MASTER_ADMIN") === "true") return "admin";
  } catch {}
  return "web";
}

function YearTimelineStrip({ months }: { months: MonthNote[] }) {
  const byMonth = new Map(months.map((m) => [m.month, m]));
  return (
    <div className="space-y-3 rounded-3xl border border-white/12 bg-white/[0.04] p-5">
      <div className="flex items-center justify-between">
        <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-200">
          <Calendar className="h-4 w-4" /> 2027 Month-by-Month Map
        </h3>
        <div className="flex items-center gap-2 text-[10px] text-white/60">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-400" /> Peak
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-400" /> Watch
          </span>
        </div>
      </div>

      {/* 12개월 한눈에 보는 시각 타임라인 그리드 */}
      <div className="grid grid-cols-6 gap-1.5">
        {ALL_MONTHS_SHORT.map((short, idx) => {
          const entry = byMonth.get(ALL_MONTHS_FULL[idx]);
          const cls = entry
            ? entry.good
              ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200 font-semibold"
              : "border-rose-400/50 bg-rose-500/20 text-rose-200 font-semibold"
            : "border-white/10 bg-white/[0.03] text-white/40";
          return (
            <div key={short} className={`rounded-lg border py-1.5 text-center text-[11px] ${cls}`}>
              {short}
            </div>
          );
        })}
      </div>

      <div className="space-y-2.5 border-t border-white/10 pt-3">
        {months.map((m) => (
          <div key={m.month} className="flex gap-3 border-b border-white/5 pb-2 text-sm last:border-0 last:pb-0">
            <span className={`w-24 shrink-0 font-semibold ${m.good ? "text-emerald-300" : "text-rose-300"}`}>
              {m.month}
            </span>
            <span className="text-white/80">{m.note}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Readings({
  userContext,
  chapterHooks,
  viewMode = "catalog",
  onVaultChange,
}: {
  userContext: GlobalUserContext;
  chapterHooks?: string[];
  viewMode?: "catalog" | "vault";
  onVaultChange?: (count: number) => void;
}) {
  const [view, setView] = useState<"menu" | "loading" | "result">("menu");
  const [expanded, setExpanded] = useState<"none" | "match" | "ex" | "year">("none");

  const [matchForm, setMatchForm] = useState<MatchForm>({
    myName: userContext.name || "",
    theirName: "",
    theirBirthDate: "",
    relation: "crush",
  });
  const [exForm, setExForm] = useState<ExForm>({
    theirName: "",
    theirBirthDate: "",
    stage: "mixed",
    worry: "",
  });
  const [yearForm, setYearForm] = useState<YearForm>({
    careerFocus: "promotion",
    worry: "",
  });

  const [partnerPreview, setPartnerPreview] = useState<{ birthDate: string; profile: DayMasterProfile } | null>(null);
  const [result, setResult] = useState<ReadingResult | null>(null);
  const [vault, setVault] = useState<SavedVaultEntry[]>(() => readVaultEntries());
  const [error, setError] = useState("");
  const [shareToast, setShareToast] = useState("");
  const envKind = useSyncExternalStore(EMPTY_SUBSCRIBE, readClientEnv, () => SERVER_ENV);
  const env = { isApp: envKind === "app", isAdmin: envKind === "admin" };
  const [livePrices, setLivePrices] = useState<Record<string, string>>({});
  const waitingRef = useRef<{ product: GlobalProduct; input: Input } | null>(null);
  const resultTopRef = useRef<HTMLDivElement>(null);
  const shareSummaryRef = useRef<HTMLDivElement>(null);

  const previewDate = expanded === "ex" ? exForm.theirBirthDate : matchForm.theirBirthDate;

  // 상대 생일을 고르면 무료 일간 궁합 미리보기를 즉시 보여 준다(AI 비용 0)
  useEffect(() => {
    if (!previewDate) return;
    let cancelled = false;
    fetch("/api/global/day-master", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ birthDate: previewDate }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d?.profile) setPartnerPreview({ birthDate: previewDate, profile: d.profile as DayMasterProfile });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [previewDate]);

  const activePartnerPreview =
    partnerPreview && partnerPreview.birthDate === previewDate ? partnerPreview.profile : null;

  const saveToVault = useCallback(
    (r: ReadingResult) => {
      const { title, subtitle } = vaultTitleOf(r);
      const code = r.orderCode || "SEOL";
      const entry: SavedVaultEntry = {
        id: `${r.product}-${code}-${Date.now()}`,
        product: r.product,
        title,
        subtitle,
        savedAt: new Date().toISOString(),
        orderCode: code,
        result: r,
      };
      const existing = readVaultEntries().filter((x) => !(x.orderCode === code && x.product === r.product));
      const next = [entry, ...existing].slice(0, 20);
      writeJson(VAULT_KEY, next);
      setVault(next);
      onVaultChange?.(next.length);
    },
    [onVaultChange],
  );

  const request = useCallback(
    async (p: Purchase) => {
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
          if (res.status === 400 || res.status === 409) writeJson(PENDING_KEY, null);
          throw new Error(json.message || "Something went wrong.");
        }
        writeJson(PENDING_KEY, null);
        if (p.purchaseToken) {
          const list = (readJson<Purchase[]>(PURCHASES_KEY) ?? []).filter((x) => x.purchaseToken !== p.purchaseToken);
          writeJson(PURCHASES_KEY, [p, ...list].slice(0, 20));
        }
        if (!json.reopened) void logEvent("global_payment_complete", { product: p.product, admin: p.admin === true });
        const paidResult = json as ReadingResult;
        saveToVault(paidResult);
        setResult(paidResult);
        setView("result");
        window.setTimeout(() => {
          resultTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 60);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong.");
        setView("menu");
      }
    },
    [saveToVault],
  );

  useEffect(() => {
    if (envKind === "app") {
      const bridge = (window as unknown as { ReactNativeWebView?: { postMessage: (m: string) => void } }).ReactNativeWebView;
      bridge?.postMessage(JSON.stringify({ type: "GET_PRODUCTS" }));
    }
    const pending = readJson<Purchase>(PENDING_KEY);
    if (!pending?.purchaseToken) return;
    const id = window.setTimeout(() => void request(pending), 0);
    return () => window.clearTimeout(id);
  }, [envKind, request]);

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      let msg: {
        type?: string;
        productId?: string;
        purchaseToken?: string;
        message?: string;
        prices?: Record<string, string>;
      } | null = null;
      try {
        msg = typeof event.data === "string" ? JSON.parse(event.data) : null;
      } catch {
        return;
      }
      if (!msg?.type) return;

      if (msg.type === "PRODUCTS_LOADED" && msg.prices && typeof msg.prices === "object") {
        setLivePrices(msg.prices);
        return;
      }

      const waiting = waitingRef.current;
      if (!waiting || msg.productId !== PRODUCT_IDS[waiting.product]) return;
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
    document.addEventListener("message", handler as EventListener);
    return () => {
      window.removeEventListener("message", handler);
      document.removeEventListener("message", handler as EventListener);
    };
  }, [request]);

  function buy(product: GlobalProduct, input: Input) {
    setError("");
    void logEvent("global_payment_start", { product });
    const owned = (readJson<Purchase[]>(PURCHASES_KEY) ?? []).find(
      (p) => purchaseKey(p.product, p.input) === purchaseKey(product, input),
    );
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

  function buyLove() {
    buy("love", {
      birthDate: userContext.birthDate,
      birthTime: userContext.birthTime || undefined,
      name: userContext.name || undefined,
      orientation: userContext.orientation,
      loveStatus: userContext.loveStatus,
      focus: userContext.focus,
      worry: userContext.worry || undefined,
    });
  }

  function submitMatch() {
    if (!matchForm.theirName.trim() || !matchForm.theirBirthDate) {
      setError("Add their name and birthday.");
      return;
    }
    buy("match", {
      me: { name: matchForm.myName.trim(), birthDate: userContext.birthDate },
      them: { name: matchForm.theirName.trim(), birthDate: matchForm.theirBirthDate },
      relation: matchForm.relation,
    });
  }

  function submitEx() {
    buy("ex", {
      birthDate: userContext.birthDate,
      birthTime: userContext.birthTime || undefined,
      name: userContext.name || undefined,
      theirName: exForm.theirName.trim() || undefined,
      theirBirthDate: exForm.theirBirthDate || undefined,
      stage: exForm.stage,
      worry: exForm.worry.trim() || undefined,
    });
  }

  function submitYear() {
    buy("year", {
      birthDate: userContext.birthDate,
      birthTime: userContext.birthTime || undefined,
      name: userContext.name || undefined,
      careerFocus: yearForm.careerFocus,
      worry: yearForm.worry.trim() || undefined,
    });
  }

  async function shareResultSummary() {
    if (!shareSummaryRef.current || !result) return;
    try {
      const blob = await toBlob(shareSummaryRef.current, { pixelRatio: 2, backgroundColor: "#07040f" }).catch(() => null);
      if (blob && typeof navigator !== "undefined" && "share" in navigator) {
        const file = new File([blob], `seol-${result.product}-reading.png`, { type: "image/png" });
        const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
        if (nav.canShare?.({ files: [file] })) {
          await navigator.share({ title: "Seol Korean Saju Reading", files: [file] });
          return;
        }
      }
      setShareToast("Take a screenshot to save this summary card.");
      window.setTimeout(() => setShareToast(""), 2800);
    } catch {
      setShareToast("Take a screenshot to save this summary card.");
      window.setTimeout(() => setShareToast(""), 2800);
    }
  }

  const displayPrice = (p: GlobalProduct) => livePrices[PRODUCT_IDS[p]] || DEFAULT_PRICES[p];
  const ctaLabel = (p: GlobalProduct, action: string) =>
    env.isApp || env.isAdmin ? `${action} · ${displayPrice(p)}` : "Unlock in Seol App (Google Play)";

  // ───────────────── 로딩 상태 ─────────────────
  if (view === "loading") {
    return (
      <div
        className="space-y-3 rounded-3xl border border-amber-200/30 bg-gradient-to-b from-amber-200/[0.1] to-white/[0.03] p-6 text-center"
        role="status"
        aria-live="polite"
      >
        <span className="mx-auto block h-8 w-8 animate-spin rounded-full border-2 border-amber-200 border-t-transparent" aria-hidden />
        <p className="text-base font-semibold text-amber-100">{CHARACTER} is unsealing your 5-chapter reading...</p>
        <p className="text-xs leading-relaxed text-white/55">
          This takes about 15 seconds. Once complete, it is saved to your My Readings vault so you can reopen it anytime.
        </p>
      </div>
    );
  }

  // ───────────────── 고급화된 유료 해제 결과 화면 ─────────────────
  if (view === "result" && result) {
    return (
      <section ref={resultTopRef} className="seol-fade-up space-y-5">
        <div
          ref={shareSummaryRef}
          className="space-y-4 rounded-3xl border border-amber-200/35 bg-gradient-to-b from-[#1c1029] via-[#12091c] to-[#080510] p-5 shadow-[0_20px_60px_rgba(0,0,0,0.65)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/35 bg-emerald-400/10 px-3 py-1 text-[11px] font-semibold text-emerald-200">
              <Check className="h-3.5 w-3.5" /> Unsealed · Saved to Vault
            </span>
            {result.orderCode && (
              <span className="text-[10px] font-mono tracking-wider text-white/45">#{result.orderCode}</span>
            )}
          </div>

          {result.product === "match" && (
            <div className="rounded-2xl border border-amber-200/30 bg-black/40 p-5 text-center">
              <p className="text-xs uppercase tracking-[0.22em] text-white/55">
                {result.facts.me.name || "You"} &amp; {result.facts.them.name}
              </p>
              <p className="mt-1 text-6xl font-bold text-amber-100">{result.facts.score}</p>
              <p className="mt-1 text-base font-semibold text-amber-200">{result.facts.grade}</p>
              <p className="mt-2 text-xs text-white/55">
                {result.facts.me.dayMaster} × {result.facts.them.dayMaster}
              </p>
            </div>
          )}

          {result.product === "ex" && (
            <div className="rounded-2xl border border-rose-300/35 bg-rose-950/35 p-4 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-rose-200/80">
                Seol&apos;s Verdict · {result.facts.theirName}
              </p>
              <p className="mt-1 text-lg font-bold text-white">{result.detail.verdict}</p>
              {result.facts.matchScore !== null && (
                <p className="mt-1 text-xs text-amber-100/80">
                  Pair Chemistry: {result.facts.matchScore}/100 ({result.facts.matchGrade})
                </p>
              )}
            </div>
          )}

          {result.product === "year" && (
            <div className="rounded-2xl border border-amber-300/35 bg-amber-950/30 p-4 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-200/80">
                {result.facts.yearLabel}
              </p>
              <p className="mt-1 text-xl font-bold text-white">{result.detail.themeBanner}</p>
              <p className="mt-1 text-xs text-white/60">
                {result.facts.dayMaster} · {result.facts.strength} Chart
              </p>
            </div>
          )}

          <Dialogue line={{ who: "seol", text: result.detail.opening }} />

          {result.product === "love" && (
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full border border-amber-200/25 bg-amber-200/10 px-3 py-1 text-amber-100">
                Spouse palace: {result.facts.spousePalace.animal}
              </span>
              <span className="rounded-full border border-rose-300/25 bg-rose-400/10 px-3 py-1 text-rose-100">
                Peach Blossom: {result.facts.peachAnimal}
                {result.facts.peachInChart ? " · Active" : ""}
              </span>
              {result.facts.missing.length > 0 && (
                <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-white/75">
                  Missing: {result.facts.missing.join(", ")}
                </span>
              )}
            </div>
          )}
        </div>

        {/* 5개 챕터 고급 카드 */}
        <div className="space-y-3.5">
          {result.detail.sections.map((s, idx) => (
            <article
              key={s.title}
              className="rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-white/[0.02] p-5 text-[15px] leading-relaxed"
            >
              <div className="mb-2 flex items-center gap-2">
                <span className="rounded-md bg-amber-200/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-amber-200">
                  0{idx + 1}
                </span>
                <h3 className="text-sm font-semibold tracking-wide text-amber-100">{s.title}</h3>
              </div>
              <p className="whitespace-pre-line text-white/88">{s.body}</p>
            </article>
          ))}
        </div>

        {/* 2027 12개월 시각 타임라인 (love & year) */}
        {(result.product === "love" || result.product === "year") && result.detail.months.length > 0 && (
          <YearTimelineStrip months={result.detail.months} />
        )}

        {result.detail.closing && <Dialogue line={{ who: "seol", text: result.detail.closing }} />}

        {/* 요약 카드 공유 + 목록 복귀 */}
        <div className="space-y-2.5">
          <button
            onClick={shareResultSummary}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-amber-200/40 bg-amber-200/10 py-3.5 text-sm font-semibold text-amber-100 active:bg-amber-200/20"
          >
            <Share2 className="h-4 w-4" /> Save / Share Summary Card
          </button>
          {shareToast && <p className="text-center text-xs text-emerald-300">{shareToast}</p>}
          <button
            onClick={() => setView("menu")}
            className="w-full rounded-2xl border border-white/15 bg-white/5 py-3.5 text-sm font-medium text-white/80 active:bg-white/10"
          >
            Explore other readings
          </button>
        </div>
      </section>
    );
  }

  // ───────────────── My Readings 보관함 전용 탭 뷰 ─────────────────
  if (viewMode === "vault") {
    return (
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-200/80">Saved On This Device</p>
            <h2 className="mt-0.5 text-xl font-bold text-white">My Readings Vault</h2>
          </div>
          <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-white/70">
            {vault.length} Saved
          </span>
        </div>

        {vault.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/15 bg-white/[0.03] p-7 text-center">
            <BookMarked className="mx-auto h-8 w-8 text-amber-200/50" />
            <p className="mt-3 text-sm font-medium text-white/85">Your unlocked readings appear here forever.</p>
            <p className="mt-1 text-xs leading-relaxed text-white/50">
              Any 5-chapter reading you unlock is automatically archived here so you can re-read it anytime without paying again.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {vault.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setResult(item.result);
                  setView("result");
                }}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-amber-200/25 bg-white/[0.04] p-4 text-left transition active:bg-white/10"
              >
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-200/75">
                    #{item.orderCode} · {new Date(item.savedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                  </p>
                  <h3 className="mt-0.5 truncate text-base font-semibold text-white">{item.title}</h3>
                  <p className="mt-0.5 truncate text-xs text-white/55">{item.subtitle}</p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-amber-200/70" />
              </button>
            ))}
          </div>
        )}
      </section>
    );
  }

  // ───────────────── 정예 4종 메뉴 카탈로그 뷰 ─────────────────
  return (
    <section className="space-y-5">
      <Dialogue
        line={{
          who: "seol",
          text: userContext.name
            ? `Choose which seal you want me to open first, ${userContext.name}. Every reading is 5 full chapters — yours to keep.`
            : "Choose which seal you want me to open first. Every reading is 5 full chapters — yours to keep.",
        }}
      />
      {error && <p className="rounded-xl border border-rose-400/30 bg-rose-950/40 px-4 py-3 text-sm text-rose-200">{error}</p>}

      {/* #1. 메인 주력: 5-Chapter Love Spoiler + Blurred Sneak Peek */}
      <div
        id="seol-paywall"
        className="overflow-hidden rounded-3xl border border-amber-300/40 bg-gradient-to-b from-[#1a1026] via-[#120a1d] to-[#0a0612] p-5 shadow-[0_18px_50px_rgba(0,0,0,0.55)]"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-rose-300">
              <Sparkles className="h-3.5 w-3.5" /> #1 Most Popular · Love Spoiler
            </p>
            <h3 className="mt-1 text-xl font-bold text-white">
              {userContext.name ? `${userContext.name}'s 5-Chapter Love Reading` : "Seol's 5-Chapter Love Reading"}
            </h3>
          </div>
          <span className="shrink-0 rounded-full bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-200 ring-1 ring-rose-400/40">
            {ANCHOR_PRICES.love.off}
          </span>
        </div>

        {/* 결제 가치 명확 스펙 배지 */}
        <p className="mt-2 text-xs font-medium text-amber-100/75">
          5 Deep Chapters · ~800 Words · 2027 Month Calendar · Saved Forever
        </p>

        {/* Blurred Sneak Peek (결제 전 실제 분량·톤 체감) */}
        <div className="relative mt-4 overflow-hidden rounded-2xl border border-amber-200/20 bg-black/50 p-4">
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-200/80">
            Sneak Peek · Inside Chapter 01
          </p>
          <p className="text-xs leading-relaxed text-white/90">
            {userContext.name ? `${userContext.name}, your ` : "Your "}
            {userContext.dayMasterName} chart doesn&apos;t actually struggle to attract people — it struggles with testing whether someone will stay when you stop over-giving.
          </p>
          <p className="mt-2 select-none text-xs leading-relaxed text-white/75 blur-[4.5px]" aria-hidden="true">
            The exact moment your guard snaps back up happens right after you sense a subtle shift in effort, which pulls you back toward emotionally unpredictable partners who mirror your missing element.
          </p>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-14 items-end justify-center bg-gradient-to-t from-[#090512] via-[#090512]/85 to-transparent pb-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200/35 bg-black/75 px-3 py-1 text-[10px] font-semibold text-amber-100">
              <Lock className="h-3 w-3" /> Unlocks instantly after payment
            </span>
          </div>
        </div>

        {/* 5개 챕터 개인화 훅 리스트 */}
        <div className="mt-4 space-y-2">
          {LOVE_CHAPTER_PREVIEWS.map((ch, idx) => {
            const customHook = chapterHooks?.[idx];
            return (
              <div key={ch.num} className="rounded-2xl border border-white/10 bg-black/35 px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold tracking-wider text-amber-200/80">CH.{ch.num}</span>
                    <h4 className="text-sm font-semibold text-white">{ch.title}</h4>
                  </div>
                  <Lock className="h-3.5 w-3.5 shrink-0 text-amber-200/55" />
                </div>
                <p className="mt-1 text-xs leading-relaxed text-amber-100/80">{customHook || ch.bullet}</p>
              </div>
            );
          })}
        </div>

        {/* 가격 앵커링 */}
        <div className="mt-4 rounded-2xl border border-amber-200/20 bg-white/[0.04] px-4 py-3">
          <div className="flex items-center justify-between text-xs text-white/50">
            <span>Full 5-Chapter Shrine Reading</span>
            <span className="line-through">{ANCHOR_PRICES.love.regular}</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="text-sm font-medium text-amber-100">First-Visit Shrine Offer</span>
            <span className="text-2xl font-bold text-amber-200">{displayPrice("love")}</span>
          </div>
        </div>

        <button
          onClick={buyLove}
          className="seol-shimmer relative mt-4 flex w-full items-center justify-center gap-1.5 overflow-hidden rounded-2xl bg-gradient-to-r from-amber-200 via-amber-300 to-rose-200 py-4 text-base font-bold text-[#1a0d06] shadow-[0_8px_28px_rgba(251,191,36,0.28)] active:scale-[0.99]"
        >
          <span>{ctaLabel("love", "Unlock All 5 Chapters")}</span>
          <ChevronRight className="h-4 w-4" />
        </button>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-white/45">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-300/80" /> One-time payment
          </span>
          <span>·</span>
          <span>No subscription</span>
          <span>·</span>
          <span>Saved in Vault</span>
        </div>
      </div>

      {/* #2. 신규 킬러 메뉴: Why Did They Go Cold? · Ex & Situationship ($6.99) */}
      <div className="overflow-hidden rounded-3xl border border-rose-300/30 bg-gradient-to-b from-[#1a0c18] to-[#0a0612]">
        <div className="relative aspect-[16/9] w-full overflow-hidden">
          <Image
            src="/global/art/menu-ex.jpg"
            alt="Seol reading a frayed red thread over a midnight phone"
            fill
            sizes="(max-width: 448px) 100vw, 440px"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#140a14] via-transparent to-black/30" />
          <div className="absolute inset-x-4 top-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-300/40 bg-black/65 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-rose-200 backdrop-blur-md">
              <MessageCircleHeart className="h-3 w-3" /> 3 A.M. Heartbreak Special
            </span>
            <span className="rounded-full bg-rose-500/30 px-2.5 py-1 text-[11px] font-bold text-rose-100 ring-1 ring-rose-300/40 backdrop-blur-md">
              {displayPrice("ex")}
            </span>
          </div>
        </div>

        <div className="p-5 pt-3">
          <h3 className="text-lg font-bold text-white">Why Did They Go Cold?</h3>
          <p className="mt-1 text-sm leading-relaxed text-white/65">
            Ghosted, hot-and-cold situationship, or an ex you can&apos;t shake. 5 chapters on what they really feel, whether they reach out, and if you should text first.
          </p>

          {expanded === "ex" ? (
            <div className="seol-fade-up mt-4 space-y-3">
              <input
                value={exForm.theirName}
                onChange={(e) => setExForm({ ...exForm, theirName: e.target.value })}
                maxLength={24}
                placeholder="Their first name (optional)"
                className="w-full rounded-xl border border-white/15 bg-black/45 px-4 py-3 text-sm text-white placeholder:text-white/35 focus:border-rose-300/60 focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(EX_STAGE_LABEL) as GlobalExStage[]).map((st) => (
                  <button
                    key={st}
                    onClick={() => setExForm({ ...exForm, stage: st })}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                      exForm.stage === st
                        ? "border-rose-300 bg-rose-400/20 text-rose-100"
                        : "border-white/15 bg-black/30 text-white/65"
                    }`}
                  >
                    {EX_STAGE_LABEL[st]}
                  </button>
                ))}
              </div>
              <div className="space-y-1">
                <span className="text-xs text-white/50">Their birthday (optional — adds pair chemistry score)</span>
                <BirthPicker value={exForm.theirBirthDate} onChange={(v) => setExForm({ ...exForm, theirBirthDate: v })} />
              </div>
              {activePartnerPreview && exForm.theirBirthDate && (
                <div className="rounded-xl border border-rose-300/25 bg-rose-950/35 px-3 py-2 text-xs text-rose-100">
                  Free Preview: {userContext.dayMasterName} × {activePartnerPreview.name} ({activePartnerPreview.symbol})
                </div>
              )}
              <textarea
                value={exForm.worry}
                onChange={(e) => setExForm({ ...exForm, worry: e.target.value })}
                rows={2}
                maxLength={240}
                placeholder="Optional: what happened right before they pulled back?"
                className="w-full resize-none rounded-xl border border-white/15 bg-black/45 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-rose-300/60 focus:outline-none"
              />
              <div className="flex items-center justify-between px-1 text-xs text-white/50">
                <span>5-Chapter Ex &amp; Situationship Verdict</span>
                <span>
                  <span className="mr-1.5 line-through">{ANCHOR_PRICES.ex.regular}</span>
                  <strong className="text-rose-200">{displayPrice("ex")}</strong>
                </span>
              </div>
              <button
                onClick={submitEx}
                className="w-full rounded-2xl bg-gradient-to-r from-rose-300 to-amber-200 py-3.5 text-sm font-bold text-[#1a0d06] active:scale-[0.99]"
              >
                {ctaLabel("ex", "Read the Silence")}
              </button>
            </div>
          ) : (
            <button
              onClick={() => setExpanded("ex")}
              className="mt-4 w-full rounded-2xl border border-rose-300/40 bg-rose-400/10 py-3.5 text-sm font-semibold text-rose-100 active:bg-rose-400/20"
            >
              Ask Seol about them
            </button>
          )}
        </div>
      </div>

      {/* #3. 신규 킬러 메뉴: 2027 Destiny, Career & Wealth Blueprint ($9.99) */}
      <div className="overflow-hidden rounded-3xl border border-amber-300/30 bg-gradient-to-b from-[#171324] to-[#0a0612]">
        <div className="relative aspect-[16/9] w-full overflow-hidden">
          <Image
            src="/global/art/menu-year.jpg"
            alt="Seol unrolling a glowing golden 2027 destiny scroll"
            fill
            sizes="(max-width: 448px) 100vw, 440px"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#120e1e] via-transparent to-black/30" />
          <div className="absolute inset-x-4 top-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200/40 bg-black/65 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-amber-100 backdrop-blur-md">
              <Compass className="h-3 w-3" /> 2027 Fire-Goat Year
            </span>
            <span className="rounded-full bg-amber-300/25 px-2.5 py-1 text-[11px] font-bold text-amber-100 ring-1 ring-amber-200/40 backdrop-blur-md">
              {displayPrice("year")}
            </span>
          </div>
        </div>

        <div className="p-5 pt-3">
          <h3 className="text-lg font-bold text-white">2027 Destiny, Career &amp; Wealth</h3>
          <p className="mt-1 text-sm leading-relaxed text-white/65">
            Your complete 2027 Fire-Goat blueprint: breakthrough timing, money flow, people who lift vs. drain you, and your 12-month power map.
          </p>

          {expanded === "year" ? (
            <div className="seol-fade-up mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(CAREER_FOCUS_LABEL) as GlobalCareerFocus[]).map((cf) => (
                  <button
                    key={cf}
                    onClick={() => setYearForm({ ...yearForm, careerFocus: cf })}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                      yearForm.careerFocus === cf
                        ? "border-amber-200 bg-amber-200/20 text-amber-100"
                        : "border-white/15 bg-black/30 text-white/65"
                    }`}
                  >
                    {CAREER_FOCUS_LABEL[cf]}
                  </button>
                ))}
              </div>
              <textarea
                value={yearForm.worry}
                onChange={(e) => setYearForm({ ...yearForm, worry: e.target.value })}
                rows={2}
                maxLength={240}
                placeholder="Optional: a career move, business idea, or goal you're weighing for 2027"
                className="w-full resize-none rounded-xl border border-white/15 bg-black/45 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-amber-300/60 focus:outline-none"
              />
              <div className="flex items-center justify-between px-1 text-xs text-white/50">
                <span>5-Chapter 2027 Blueprint + Month Map</span>
                <span>
                  <span className="mr-1.5 line-through">{ANCHOR_PRICES.year.regular}</span>
                  <strong className="text-amber-200">{displayPrice("year")}</strong>
                </span>
              </div>
              <button
                onClick={submitYear}
                className="w-full rounded-2xl bg-gradient-to-r from-amber-200 to-amber-300 py-3.5 text-sm font-bold text-[#1a0d06] active:scale-[0.99]"
              >
                {ctaLabel("year", "Unlock My 2027 Blueprint")}
              </button>
            </div>
          ) : (
            <button
              onClick={() => setExpanded("year")}
              className="mt-4 w-full rounded-2xl border border-amber-200/40 bg-amber-200/10 py-3.5 text-sm font-semibold text-amber-100 active:bg-amber-200/20"
            >
              Preview my 2027 blueprint
            </button>
          )}
        </div>
      </div>

      {/* #4. 2인 궁합: You & Them · Deep Compatibility ($7.99) */}
      <div className="rounded-3xl border border-white/12 bg-white/[0.04] p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-200/80">
              <Heart className="h-3.5 w-3.5" /> 2-Person Saju Match
            </p>
            <h3 className="mt-1 text-lg font-bold text-white">You &amp; Them · Compatibility</h3>
          </div>
          <span className="rounded-full border border-amber-200/30 bg-amber-200/10 px-2.5 py-1 text-[11px] font-semibold text-amber-100">
            {displayPrice("match")}
          </span>
        </div>
        <p className="mt-1.5 text-sm leading-relaxed text-white/60">
          Compare two full charts. Get your 0–100 Saju score, how they truly see you, where you&apos;ll clash, and whether it lasts.
        </p>

        {expanded === "match" ? (
          <div className="seol-fade-up mt-4 space-y-3">
            <input
              value={matchForm.myName}
              onChange={(e) => setMatchForm({ ...matchForm, myName: e.target.value })}
              maxLength={24}
              placeholder="Your first name (optional)"
              className="w-full rounded-xl border border-white/15 bg-black/45 px-4 py-3 text-base text-white placeholder:text-white/35 focus:border-amber-300/60 focus:outline-none"
            />
            <input
              value={matchForm.theirName}
              onChange={(e) => setMatchForm({ ...matchForm, theirName: e.target.value })}
              maxLength={24}
              placeholder="Their first name"
              className="w-full rounded-xl border border-white/15 bg-black/45 px-4 py-3 text-base text-white placeholder:text-white/35 focus:border-amber-300/60 focus:outline-none"
            />
            <div className="space-y-1">
              <span className="text-xs text-white/50">Their birthday</span>
              <BirthPicker value={matchForm.theirBirthDate} onChange={(v) => setMatchForm({ ...matchForm, theirBirthDate: v })} />
            </div>

            {activePartnerPreview && matchForm.theirBirthDate && (
              <div className="seol-fade-up rounded-2xl border border-amber-200/25 bg-amber-200/[0.07] px-3.5 py-2.5 text-xs text-amber-100">
                <p className="font-semibold">
                  Free Preview: {userContext.dayMasterName} × {activePartnerPreview.name} ({activePartnerPreview.symbol})
                </p>
                <p className="mt-0.5 text-amber-100/75">
                  Unlock the full 5-chapter report to reveal your 0–100 score and whether this pull lasts.
                </p>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(RELATION_LABEL) as Relation[]).map((r) => (
                <button
                  key={r}
                  onClick={() => setMatchForm({ ...matchForm, relation: r })}
                  className={`rounded-xl border py-2.5 text-sm font-medium transition ${
                    matchForm.relation === r
                      ? "border-amber-200 bg-amber-100/15 text-amber-100"
                      : "border-white/15 bg-black/30 text-white/60"
                  }`}
                >
                  {RELATION_LABEL[r]}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between px-1 text-xs text-white/50">
              <span>5-Chapter Compatibility Report</span>
              <span>
                <span className="mr-1.5 line-through">{ANCHOR_PRICES.match.regular}</span>
                <strong className="text-amber-200">{displayPrice("match")}</strong>
              </span>
            </div>

            <button
              onClick={submitMatch}
              className="w-full rounded-2xl bg-amber-200 py-3.5 text-base font-bold text-[#1a0d06] active:scale-[0.99]"
            >
              {ctaLabel("match", "Unlock Compatibility Report")}
            </button>
          </div>
        ) : (
          <button
            onClick={() => setExpanded("match")}
            className="mt-4 w-full rounded-2xl border border-amber-200/40 bg-amber-200/[0.06] py-3.5 text-sm font-semibold text-amber-100 active:bg-amber-200/15"
          >
            Check our compatibility
          </button>
        )}
      </div>

      {!env.isApp && !env.isAdmin && (
        <p className="text-center text-xs text-white/40">
          All 4 full readings unlock inside the {CHARACTER} app on Google Play.
        </p>
      )}
    </section>
  );
}
