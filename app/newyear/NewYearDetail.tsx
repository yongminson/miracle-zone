"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PaymentMethodCheckoutModal } from "@/components/payments/PaymentMethodCheckoutModal";
import { logEvent, logTesterOrder, requestTossReview } from "@/lib/analytics";
import { extractPaymentReturnId } from "@/lib/payments/return-params";
import {
  NEWYEAR_DETAIL_PRICE_WON,
  NEWYEAR_DETAIL_PRODUCT_ID,
  type NewYearDetail,
  type NewYearDetailInput,
  type NewYearGender,
  type NewYearResult,
} from "@/lib/newyear/newyear-types";
import { KEY_TOPIC_LABEL, alignAreasToKeyMonths, newYearKeyMonths, type NewYearKeyTopic } from "@/lib/newyear/newyear-keys";
import { ReviewForm, ReviewList } from "@/components/reviews/Reviews";
import { FreeVsPaid } from "@/components/paid/FreeVsPaid";
import { purchaseNewYearOnToss } from "./toss-purchase";
import { NewYearSampleButton } from "./NewYearSample";
import { ReadAloudButton } from "@/components/ReadAloudButton";

/**
 * 신년운세 상세 풀이(유료) — 결제·다시 보기·화면.
 *
 * 결제가 끝났는데 풀이를 못 받는 일이 없도록, 결제 식별자를 받자마자 기기에 먼저
 * 남겨 두고(PENDING) 서버 응답을 받은 뒤에 지운다. 모바일 결제는 결제창으로
 * 이동했다가 돌아오므로, 돌아온 주소의 결제 식별자로 이어서 처리한다.
 */

const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";
const IS_TOSS = process.env.NEXT_PUBLIC_PLATFORM === "toss";
const PENDING_KEY = "myeongun_newyear_pending_v1";
const PURCHASES_KEY = "myeongun_newyear_purchases_v1";
const PENDING_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=kr.co.ymstudio.myeongun";

type PaymentIds = {
  paymentId?: string;
  merchantUid?: string | null;
  purchaseToken?: string;
  tossOrderId?: string;
  /** 운영자 모드로 결제 없이 만든 풀이 */
  admin?: boolean;
};

function hasIds(ids: PaymentIds | undefined): boolean {
  return !!(ids?.paymentId || ids?.purchaseToken || ids?.tossOrderId);
}
type Pending = { input: NewYearDetailInput; ids?: PaymentIds; savedAt: string };
export type NewYearPurchase = { input: NewYearDetailInput; ids: PaymentIds; savedAt: string };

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
  } catch {
    // 저장 공간이 막힌 기기 — 이번 화면에서는 그대로 보인다
  }
}

function sameIds(a: PaymentIds, b: PaymentIds) {
  return (
    (a.tossOrderId ?? a.purchaseToken ?? a.paymentId) === (b.tossOrderId ?? b.purchaseToken ?? b.paymentId)
  );
}

export function readNewYearPurchases(): NewYearPurchase[] {
  const list = readJson<NewYearPurchase[]>(PURCHASES_KEY);
  return Array.isArray(list) ? list.filter((p) => p?.input?.birthDate && hasIds(p.ids)) : [];
}

/** 앱(WebView) 여부와, 이 상품을 살 수 있는 새 버전인지 */
function readAppState(): { isApp: boolean; canBuy: boolean } {
  if (typeof navigator === "undefined") return { isApp: false, canBuy: false };
  const ua = navigator.userAgent;
  return { isApp: ua.includes("MyeongunApp"), canBuy: ua.includes("MyeongunIAP/newyear") };
}

export function useNewYearDetail(onRestore: (input: NewYearDetailInput, result: NewYearResult) => void) {
  const [detail, setDetail] = useState<NewYearDetail | null>(null);
  const [busy, setBusy] = useState(false);
  // busy 는 결제창이 열려 있을 때도 켜진다. generating 은 실제로 풀이를 쓰는 동안만
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPayment, setShowPayment] = useState(false);
  const [purchases, setPurchases] = useState<NewYearPurchase[]>([]);
  const [app, setApp] = useState({ isApp: false, canBuy: false });
  const inputRef = useRef<NewYearDetailInput | null>(null);
  const onRestoreRef = useRef(onRestore);
  onRestoreRef.current = onRestore;

  // 운영자 모드(하단 저작권 두 번 눌러 로그인) — 웹에서만. 토스는 운영자 로그인이 없다
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    setPurchases(readNewYearPurchases());
    setApp(readAppState());
    try {
      setIsAdmin(!IS_TOSS && !readAppState().isApp && localStorage.getItem("MASTER_ADMIN") === "true");
    } catch {
      setIsAdmin(false);
    }
  }, []);

  const requestDetail = useCallback(async (ids: PaymentIds, input: NewYearDetailInput) => {
    // 결제 식별자를 먼저 남긴다. 응답을 못 받아도 다음에 열면 이어서 받는다
    writeJson(PENDING_KEY, { input, ids, savedAt: new Date().toISOString() } satisfies Pending);
    setBusy(true);
    setGenerating(true);
    setError(null);
    try {
      // 토스 결제는 토스 전용 경로로, 웹·앱 결제는 공용 경로로 받는다
      const res = ids.tossOrderId
        ? await fetch(`${API_BASE}/api/toss/newyear/grant`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ orderId: ids.tossOrderId, ...input }),
          })
        : await fetch(`${API_BASE}/api/newyear/detail`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              paymentId: ids.paymentId,
              merchant_uid: ids.merchantUid ?? null,
              purchaseToken: ids.purchaseToken,
              admin: ids.admin === true,
              ...input,
            }),
          });
      const json = (await res.json()) as {
        success?: boolean;
        message?: string;
        input?: NewYearDetailInput;
        result?: NewYearResult;
        detail?: NewYearDetail;
        reopened?: boolean;
      };
      if (!res.ok || !json.success || !json.detail || !json.result || !json.input) {
        setError(json.message || "상세 풀이를 불러오지 못했습니다.");
        // 결제 확인 자체가 거절된 건(금액·생년월일 불일치 등)은 다시 시도해도 같으므로 접는다
        if (res.status === 400 || res.status === 404 || res.status === 409) writeJson(PENDING_KEY, null);
        return;
      }

      writeJson(PENDING_KEY, null);
      const entry: NewYearPurchase = { input: json.input, ids, savedAt: new Date().toISOString() };
      const next = [entry, ...readNewYearPurchases().filter((p) => !sameIds(p.ids, ids))].slice(0, 10);
      writeJson(PURCHASES_KEY, next);
      setPurchases(next);

      onRestoreRef.current(json.input, json.result);
      setDetail(json.detail);
      if (!json.reopened) {
        // 유입 경로 분석용. 매출은 newyear_orders 표로 센다
        void logEvent("payment_complete", {
          product: "newyear",
          amount: NEWYEAR_DETAIL_PRICE_WON,
          recorded: "newyear_orders",
        });
        // 앱 결제는 영수증 앞 12자만 남긴다(newyear_orders.payment_ref 가 'app:영수증' 으로 시작) — 영수증 전체는 기록하지 않는다
        logTesterOrder("newyear", ids.paymentId ?? ids.tossOrderId ?? (ids.purchaseToken ? `app:${ids.purchaseToken.slice(0, 12)}` : null));
        void requestTossReview("newyear_purchase");
      }
    } catch {
      setError("상세 풀이를 불러오는 중 오류가 발생했습니다. 결제했다면 잠시 후 다시 열어 주세요. 추가 결제는 되지 않습니다.");
    } finally {
      setBusy(false);
      setGenerating(false);
    }
  }, []);

  // 모바일 결제에서 돌아왔거나, 지난번에 결제까지 하고 못 받은 풀이가 있으면 이어서 받는다
  const resumedRef = useRef(false);
  useEffect(() => {
    if (resumedRef.current) return;
    resumedRef.current = true;
    const pending = readJson<Pending>(PENDING_KEY);
    const params = new URLSearchParams(window.location.search);
    const returnId = extractPaymentReturnId(params);

    if (returnId) {
      window.history.replaceState({}, "", window.location.pathname);
      if (pending?.input) void requestDetail({ paymentId: returnId }, pending.input);
      return;
    }
    if (!pending?.input || !pending.ids || !hasIds(pending.ids)) return;
    const age = Date.now() - new Date(pending.savedAt).getTime();
    if (!Number.isFinite(age) || age > PENDING_MAX_AGE_MS) {
      writeJson(PENDING_KEY, null);
      return;
    }
    void requestDetail(pending.ids, pending.input);
  }, [requestDetail]);

  // 앱이 구글 결제 결과를 알려주면 풀이를 받는다
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      let msg: { type?: string; productId?: string; purchaseToken?: string; message?: string } | null = null;
      try {
        msg = typeof event.data === "string" ? JSON.parse(event.data) : null;
      } catch {
        return;
      }
      // 앱은 다른 상품에도 같은 메시지를 쓰므로 이 상품만 받는다
      if (!msg?.type || msg.productId !== NEWYEAR_DETAIL_PRODUCT_ID) return;
      if (msg.type === "PURCHASE_SUCCESS" && msg.purchaseToken && inputRef.current) {
        void requestDetail({ purchaseToken: msg.purchaseToken }, inputRef.current);
      } else if (msg.type === "PURCHASE_FAILED") {
        setBusy(false);
        setError(msg.message || "결제를 완료하지 못했습니다.");
        const m = msg as { code?: string; detail?: string };
        void logEvent("payment_fail", { product: "newyear", amount: 3300, method: "google_play", reason: String(msg.message || "").slice(0, 80), code: m.code ?? null, detail: m.detail ?? null });
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [requestDetail]);

  const startPurchase = useCallback(
    (input: NewYearDetailInput) => {
      inputRef.current = input;
      setError(null);

      // 이미 이 사람 풀이를 산 적이 있으면 다시 결제하지 않고 연다(버튼에도 '다시 보기'로 보인다)
      const owned = readNewYearPurchases().find(
        (p) => p.input.birthDate === input.birthDate && p.input.calendarType === input.calendarType,
      );
      if (owned) {
        void logEvent("newyear_reopen", { from: "buy_button" });
        void requestDetail(owned.ids, owned.input);
        return;
      }
      void logEvent("payment_start", { product: "newyear", amount: NEWYEAR_DETAIL_PRICE_WON });

      if (isAdmin) {
        // 서버가 운영자 로그인을 다시 확인한다. 금액 0원으로 남아 매출에서 빠진다
        const adminId = `adm${Date.now()}${Math.random().toString(36).slice(2, 8)}`;
        void requestDetail({ paymentId: adminId, admin: true }, input);
        return;
      }

      if (IS_TOSS) {
        // 토스 인앱결제 — 결제의 지급 단계에서 서버가 주문을 확인·저장하고, 끝나면 풀이를 받는다
        setBusy(true);
        void purchaseNewYearOnToss(input)
          .then(({ orderId }) => requestDetail({ tossOrderId: orderId }, input))
          .catch((e: unknown) => {
            setBusy(false);
            setError(e instanceof Error ? e.message : "결제를 완료하지 못했습니다.");
          });
        return;
      }

      if (app.isApp) {
        const bridge = (window as unknown as { ReactNativeWebView?: { postMessage: (m: string) => void } })
          .ReactNativeWebView;
        if (!app.canBuy || !bridge) {
          setError("앱을 최신 버전으로 업데이트하면 상세 풀이를 볼 수 있어요.");
          return;
        }
        setBusy(true);
        bridge.postMessage(JSON.stringify({ type: "PURCHASE_ITEM", productId: NEWYEAR_DETAIL_PRODUCT_ID }));
        return;
      }

      // 모바일은 결제창으로 이동했다 돌아오므로 입력값을 먼저 남겨 둔다
      writeJson(PENDING_KEY, { input, savedAt: new Date().toISOString() } satisfies Pending);
      setShowPayment(true);
    },
    [app, isAdmin, requestDetail],
  );

  const reopen = useCallback((purchase: NewYearPurchase) => {
    inputRef.current = purchase.input;
    void requestDetail(purchase.ids, purchase.input);
  }, [requestDetail]);

  const paymentModal = (
    <PaymentMethodCheckoutModal
      open={showPayment}
      onClose={() => setShowPayment(false)}
      amount={NEWYEAR_DETAIL_PRICE_WON}
      productName="2027 신년운세 상세 풀이"
      description="재물·연애·직장·건강과 12개월 상세 풀이를 바로 보여 드립니다."
      confirmLabel="결제하고 상세 풀이 보기"
      buyerName={inputRef.current?.name || undefined}
      onPaymentSuccess={async ({ imp_uid, merchant_uid }) => {
        setShowPayment(false);
        if (inputRef.current) await requestDetail({ paymentId: imp_uid, merchantUid: merchant_uid }, inputRef.current);
      }}
      onPaymentError={(message) => {
        setShowPayment(false);
        setError(message);
      }}
    />
  );

  return {
    detail,
    clearDetail: () => setDetail(null),
    busy,
    generating,
    error,
    purchases,
    app,
    isAdmin,
    isToss: IS_TOSS,
    startPurchase,
    reopen,
    paymentModal,
  };
}

/** 풀이를 쓰는 동안(약 30초~1분) — 멈춘 게 아니라 진행 중이라는 걸 보여준다 */
const WAIT_STEPS = [
  "결제를 확인했어요",
  "타고난 기운을 다시 계산하고 있어요",
  "12개월 흐름을 하나씩 읽고 있어요",
  "재물·연애·직장·건강 풀이를 쓰고 있어요",
  "거의 다 됐어요. 정리하는 중이에요",
];

export function DetailWaiting() {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const id = window.setInterval(() => setElapsed((Date.now() - started) / 1000), 500);
    return () => window.clearInterval(id);
  }, []);
  const step = Math.min(WAIT_STEPS.length - 1, Math.floor(elapsed / 5));
  // 처음엔 빠르게, 끝으로 갈수록 천천히 차서 95% 에서 멈춘다(끝나면 결과가 바로 뜬다)
  const percent = Math.min(95, Math.round(100 * (1 - Math.exp(-elapsed / 9))));

  return (
    <div className="mt-4 rounded-2xl border border-amber-400/30 bg-black/40 p-4 text-left" role="status" aria-live="polite">
      <div className="flex items-center gap-2">
        <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-amber-300 border-t-transparent" aria-hidden />
        <p className="text-sm font-bold text-amber-100">{WAIT_STEPS[step]}</p>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-amber-500 to-rose-400 transition-all duration-500"
          style={{ width: `${percent}%` }}
        />
      </div>
      <ul className="mt-3 space-y-1">
        {WAIT_STEPS.map((text, i) => (
          <li
            key={text}
            className={`text-[11px] ${i < step ? "text-emerald-300/80" : i === step ? "text-amber-100" : "text-white/30"}`}
          >
            {i < step ? "✓" : i === step ? "•" : "○"} {text}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] leading-relaxed text-white/45">
        보통 30초~1분쯤 걸려요. 화면을 닫아도 결제는 안전하고, 다시 열면 추가 결제 없이 이어서 받을 수 있어요.
      </p>
    </div>
  );
}

/** 가린 달 — 실제 숫자는 화면(HTML)에 넣지 않는다 */
function HiddenMonth() {
  return (
    <span
      aria-label="결제 후 공개"
      className="inline-flex h-7 min-w-[46px] items-center justify-center rounded-lg border border-amber-300/30 bg-gradient-to-br from-amber-200/20 to-rose-300/10 px-2 text-sm font-black text-amber-100/90 shadow-inner"
    >
      <span className="select-none blur-[3px]">?</span>
      <span className="ml-0.5">월</span>
    </span>
  );
}

const CHAPTERS: { no: string; title: string; sub: string }[] = [
  { no: "1장", title: "2027년, 나에게 오는 가장 큰 기회", sub: "한 해 총평과 올해의 한 마디" },
  { no: "2장", title: "돈이 움직이는 달, 새는 돈 막는 법", sub: "재물 흐름 · 할 일 · 피할 일" },
  { no: "3장", title: "인연이 들어오는 달", sub: "연애 · 고백 · 관계 회복 타이밍" },
  { no: "4장", title: "일·이직·이사 타이밍", sub: "직장 · 학업 · 변화가 오는 달" },
  { no: "5장", title: "몸이 보내는 신호", sub: "건강 · 생활 리듬" },
  { no: "6장", title: "12개월 달력", sub: "달마다 생기기 쉬운 일 · 할 일 · 피할 일" },
];

/** 결제 전 — 이 사람의 계산 결과 일부를 가린 채 보여 주고, 무엇을 받는지와 가격 */
export function DetailPaywall({
  onBuy,
  busy,
  error,
  appNeedsUpdate,
  isToss,
  adminFree = false,
  generating = false,
  alreadyOwned = false,
  result,
  gender,
  name,
}: {
  onBuy: () => void;
  /** 이 사람 풀이를 이 기기에서 이미 샀다 — 결제 없이 다시 연다 */
  alreadyOwned?: boolean;
  busy: boolean;
  error: string | null;
  appNeedsUpdate: boolean;
  isToss: boolean;
  adminFree?: boolean;
  /** 결제 확인 뒤 풀이를 쓰는 중 */
  generating?: boolean;
  /** 무료 결과 — 있으면 핵심 달을 가린 채 미리 보여 준다 */
  result?: NewYearResult;
  gender?: NewYearGender;
  name?: string;
}) {
  const keys = result && gender ? newYearKeyMonths(result, gender) : null;
  const who = name?.trim() ? `${name.trim()}님의` : "내";
  return (
    <section className="overflow-hidden rounded-3xl border border-amber-400/40 bg-gradient-to-b from-[#2a1606] via-[#1a0d14] to-black p-5 text-center shadow-[0_0_40px_-12px_rgba(245,158,11,0.45)]">
      <p className="text-[11px] font-semibold tracking-[0.25em] text-amber-300/80">2027 상세 풀이 미리보기</p>
      <h3 className="mt-2 text-xl font-black leading-snug text-amber-50 break-keep">
        {who} 2027년,
        <br />
        <span className="text-amber-300">이미 정해진 달</span>이 있어요
      </h3>
      <p className="mx-auto mt-2 max-w-sm text-[12px] leading-relaxed text-white/55 break-keep">
        태어난 날의 기운과 2027년 달마다 들어오는 기운을 맞춰 계산한 결과예요. 무료 결과에는 나오지 않은 달이에요.
      </p>

      {keys ? (
        <div className="mt-4 space-y-2 text-left">
          {(Object.keys(KEY_TOPIC_LABEL) as NewYearKeyTopic[])
            .filter((topic) => keys[topic].length > 0)
            .map((topic) => (
              <div key={topic} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-amber-50 break-keep">
                    {KEY_TOPIC_LABEL[topic].emoji} {KEY_TOPIC_LABEL[topic].title}
                  </p>
                  <div className="flex shrink-0 gap-1.5">
                    {keys[topic].map((m) => (
                      <HiddenMonth key={m} />
                    ))}
                  </div>
                </div>
                <p className="mt-1 text-[11px] text-white/45 break-keep">
                  {keys[topic].length === 2 ? "올해 두 번 와요 · " : "올해 한 번 와요 · "}
                  {KEY_TOPIC_LABEL[topic].hint}
                </p>
              </div>
            ))}
          {result && result.cautionMonths.length > 0 ? (
            <div className="rounded-2xl border border-rose-400/30 bg-rose-500/[0.07] px-4 py-3">
              <p className="text-sm font-bold text-rose-100 break-keep">
                ⚠️ 조심할 달 {result.cautionMonths.join("·")}월에 하지 말아야 할 일
              </p>
              {/* 실제 풀이는 결제 후에 만든다 — 여기엔 어떤 문장도 넣지 않고 가림 표시만 둔다 */}
              <div className="mt-2 space-y-1.5" aria-hidden>
                <div className="h-3 w-[92%] rounded-full bg-white/15 blur-[2px]" />
                <div className="h-3 w-[70%] rounded-full bg-white/15 blur-[2px]" />
              </div>
              <p className="mt-1 text-[11px] text-rose-200/60">결제하면 달마다 구체적인 행동으로 알려 드려요</p>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 가린 달 바로 아래에도 같은 버튼(12/14) — 휴대폰에선 아래 버튼이 두 화면 밑이라 여기서 궁금할 때 바로 누르게 */}
      {keys && !alreadyOwned && !generating && !appNeedsUpdate ? (
        <button
          type="button"
          disabled={busy}
          onClick={onBuy}
          className="mt-4 w-full rounded-2xl bg-gradient-to-r from-amber-500 via-amber-400 to-rose-400 py-3.5 text-sm font-black text-stone-950 shadow-lg shadow-amber-900/40 transition hover:brightness-105 disabled:opacity-60"
        >
          {busy
            ? "결제 진행 중…"
            : adminFree
              ? "⚡ [운영자] 무료로 상세 풀이 보기"
              : `가려진 달 확인하기 · ${NEWYEAR_DETAIL_PRICE_WON.toLocaleString()}원`}
        </button>
      ) : null}

      <div className="mt-5 rounded-2xl border border-amber-400/20 bg-black/30 p-4 text-left">
        <p className="text-center text-[11px] font-semibold tracking-widest text-amber-300/70">상세 풀이에 담긴 내용</p>
        <ol className="mt-3 space-y-2.5">
          {CHAPTERS.map((c) => (
            <li key={c.no} className="flex gap-3">
              <span className="mt-0.5 shrink-0 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-black text-amber-300">
                {c.no}
              </span>
              <div>
                <p className="text-[13px] font-bold text-white/90 break-keep">{c.title}</p>
                <p className="text-[11px] text-white/45 break-keep">{c.sub}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <FreeVsPaid
        className="mt-4"
        rows={[
          { label: "한 해 총운·점수", free: true, paid: "돈·연애·일·건강 영역별 풀이" },
          { label: "돈·연애·일이 풀리는 달", free: false, paid: "몇 월인지 공개" },
          { label: "좋은 달·조심할 달", free: "2개씩", paid: "달마다 할 일·피할 일" },
          { label: "월별 흐름", free: "한 줄씩", paid: "12개월 상세 달력" },
          { label: "올해의 한 마디", free: false, paid: true },
        ]}
      />

      <ul className="mt-4 space-y-1 text-left text-[11px] leading-relaxed text-white/50">
        <li>✓ 무료 결과와 같은 만세력 계산 — 1920~2035년 날짜를 배포할 때마다 자동으로 검사해요</li>
        <li>✓ 한 번 결제하면 이 기기에서 언제든 다시 보기</li>
        <li>✓ 결제했는데 풀이를 받지 못하면 전액 환불</li>
      </ul>

      {/* 실제 구매자 후기 — 하나도 없으면 아무것도 그리지 않는다 */}
      <ReviewList product="newyear" />

      {/* 견본을 먼저 본 손님이 산다(사주 인사이트 데이터, 2026-11) — 결제 버튼 바로 위 */}
      {!alreadyOwned && !generating ? <NewYearSampleButton /> : null}

      {appNeedsUpdate && !isToss ? (
        <a
          href={PLAY_STORE_URL}
          className="mt-4 block rounded-2xl border border-amber-400/40 py-3 text-sm font-bold text-amber-200"
        >
          앱 업데이트 후 볼 수 있어요 →
        </a>
      ) : generating ? (
        <DetailWaiting />
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={onBuy}
          className="mt-4 w-full rounded-2xl bg-gradient-to-r from-amber-500 via-amber-400 to-rose-400 py-3.5 text-sm font-black text-stone-950 shadow-lg shadow-amber-900/40 transition hover:brightness-105 disabled:opacity-60"
        >
          {busy
            ? "결제 진행 중…"
            : alreadyOwned
              ? "✓ 구매한 상세 풀이 다시 보기 (추가 결제 없음)"
              : adminFree
                ? "⚡ [운영자] 무료로 상세 풀이 보기"
                : `상세 풀이 보기 · ${NEWYEAR_DETAIL_PRICE_WON.toLocaleString()}원`}
        </button>
      )}
      {error ? <p className="mt-3 text-xs leading-relaxed text-rose-300">{error}</p> : null}
    </section>
  );
}

/** 이달의 운세(/monthly)에서 지금 볼 수 있는 달 — 이번 달·다음 달(한국 시간) */
function monthlyOpenKeys(): string[] {
  const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()).split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  return [`${y}-${pad(m)}`, m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`];
}

/** 결제 후 — 상세 풀이 */
export function DetailView({
  detail,
  result,
  gender,
  reviewIds,
  sample = false,
}: {
  detail: NewYearDetail;
  result: NewYearResult;
  gender?: NewYearGender;
  /** 이 풀이를 산 결제 식별자 — 있으면 맨 아래에 후기 쓰기 칸을 보여 준다 */
  reviewIds?: { paymentId?: string; purchaseToken?: string; tossOrderId?: string; admin?: boolean } | null;
  /** 결제 전 견본(가상의 인물) — 이달의 운세 연결·후기 칸을 빼고 보여 준다 */
  sample?: boolean;
}) {
  // 결제 전에 가려 두었던 핵심 달을 여기서 공개한다(같은 계산)
  const keys = gender ? newYearKeyMonths(result, gender) : null;
  // 서버도 맞춰 보내지만, 견본(정적 파일)처럼 서버를 거치지 않는 풀이도 핵심 달 표와 같은 달만 말하게(12/17)
  const areas = keys ? alignAreasToKeyMonths(detail.areas, keys, result.cautionMonths) : detail.areas;
  return (
    <div className="space-y-4">
      <section className="rounded-3xl border border-amber-400/30 bg-gradient-to-b from-amber-950/40 to-black/40 p-5">
        <p className="text-center text-xs font-semibold tracking-widest text-amber-300/80">2027 상세 풀이</p>
        <p className="mt-2 text-center text-lg font-black text-amber-100">“{detail.motto}”</p>
        <p className="mt-4 text-sm leading-relaxed text-white/75">{detail.overview}</p>
        {/* 총평·영역 풀이까지 읽는다(달별 12달은 길어서 뺀다) */}
        <div className="mt-3 flex justify-center">
          <ReadAloudButton
            from={sample ? "newyear_sample" : "newyear_detail"}
            label="상세 풀이 읽어 주기"
            text={[`${detail.motto}.`, detail.overview, ...areas.map((a) => `${a.label}. ${a.summary} 할 일. ${a.doThis} 피할 일. ${a.avoid}`)].join(" ")}
          />
        </div>
      </section>

      {keys ? (
        <section className="rounded-3xl border border-amber-400/30 bg-black/40 p-4 sm:p-5">
          <h3 className="text-center text-sm font-bold text-amber-100">나의 2027 핵심 달</h3>
          <div className="mt-3 grid gap-2">
            {(Object.keys(KEY_TOPIC_LABEL) as NewYearKeyTopic[])
              .filter((topic) => keys[topic].length > 0)
              .map((topic) => (
                <div key={topic} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-2xl bg-white/[0.04] px-4 py-3">
                  <p className="text-[13px] font-bold text-white/85 break-keep">
                    {KEY_TOPIC_LABEL[topic].emoji} {KEY_TOPIC_LABEL[topic].title}
                  </p>
                  <p className="shrink-0 text-base font-black text-amber-300">
                    {keys[topic].map((m) => `${m}월`).join(" · ")}
                  </p>
                  {/* 12/17: 같은 달이 조심할 달에도 있으면 한 줄로 같이 설명(좋은 칸에만 두면 말이 엇갈린다) */}
                  {keys[topic].some((m) => result.cautionMonths.includes(m)) ? (
                    <p className="basis-full text-[11px] text-rose-200/80 break-keep">
                      {keys[topic].filter((m) => result.cautionMonths.includes(m)).join("·")}월은 조심할 달과 겹쳐요. 신호는 오지만 무리하지 마세요.
                    </p>
                  ) : null}
                </div>
              ))}
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-rose-500/[0.07] px-4 py-3">
              <p className="text-[13px] font-bold text-rose-100">⚠️ 조심할 달</p>
              <p className="shrink-0 text-base font-black text-rose-300">
                {result.cautionMonths.map((m) => `${m}월`).join(" · ")}
              </p>
            </div>
          </div>
          <p className="mt-2 text-center text-[11px] text-white/40">각 달에 할 일은 아래 영역별·달별 풀이에 있어요</p>
        </section>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2">
        {areas.map((area) => (
          <div key={area.key} className="rounded-2xl border border-white/10 bg-black/40 p-4">
            <p className="text-sm font-bold text-rose-200">{area.label}</p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-white/70">{area.summary}</p>
            <p className="mt-2 text-xs leading-relaxed text-emerald-200/90">✅ {area.doThis}</p>
            <p className="mt-1 text-xs leading-relaxed text-amber-200/90">⚠️ {area.avoid}</p>
          </div>
        ))}
      </section>

      <section className="rounded-3xl border border-white/10 bg-black/40 p-4 sm:p-5">
        {/* 신년운세는 한 해를 달 단위로, 날짜 단위 풀이는 이달의 운세가 맡는다 */}
        <h3 className="text-sm font-bold text-white/85">달별 큰 흐름</h3>
        <div className="mt-3 space-y-2">
          {detail.months.map((month) => {
            const tag = result.bestMonths.includes(month.month)
              ? "good"
              : result.cautionMonths.includes(month.month)
                ? "caution"
                : null;
            return (
              <details key={month.month} className="group rounded-xl bg-white/[0.03] px-3 py-2.5" open={tag !== null}>
                <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-bold text-white/85">
                  <span>{month.month}월</span>
                  {tag ? (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                        tag === "good" ? "bg-emerald-500/20 text-emerald-200" : "bg-amber-500/20 text-amber-200"
                      }`}
                    >
                      {tag === "good" ? "좋은 달" : "조심할 달"}
                    </span>
                  ) : null}
                  <span className="ml-auto text-xs text-white/35 group-open:hidden">펼치기</span>
                </summary>
                <p className="mt-2 text-[13px] leading-relaxed text-white/70">{month.focus}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-emerald-200/90">✅ {month.doThis}</p>
                <p className="mt-1 text-xs leading-relaxed text-amber-200/90">⚠️ {month.avoid}</p>
                {!IS_TOSS && !sample && monthlyOpenKeys().includes(`${result.year}-${String(month.month).padStart(2, "0")}`) ? (
                  <a
                    href="/monthly"
                    onClick={() => void logEvent("monthly_link_click", { from: "newyear_detail", month: month.month })}
                    className="mt-2 block rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-center text-xs font-bold text-sky-100"
                  >
                    📅 {month.month}월 날짜별 좋은 날 보기 — 이달의 운세 →
                  </a>
                ) : null}
              </details>
            );
          })}
        </div>
      </section>

      {sample ? null : <ReviewForm product="newyear" ids={reviewIds} />}
    </div>
  );
}
