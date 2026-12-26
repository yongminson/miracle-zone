"use client";

import { useEffect, useRef, useState } from "react";
import { Square, Volume2 } from "lucide-react";
import { logEvent } from "@/lib/analytics";

/**
 * 결과 읽어 주기 (2026-12-18 시험) — 휴대폰·브라우저에 원래 있는 읽기 기능(speechSynthesis)이라 비용이 없다.
 * 읽기 기능이 없는 곳에서는 버튼을 숨긴다. 명운 앱은 1.2.3부터 앱이 대신 읽는다(그 전 버전 앱에서는 숨김).
 * 누르는 사람이 있는지 read_aloud 이벤트로 보고, 반응이 있으면 자연스러운 AI 목소리로 바꿀지 정한다.
 */

/** 크롬은 긴 문장 하나를 읽다 멈추는 일이 있어 문장 단위로 200자 안쪽씩 나눠 읽는다 */
function chunks(text: string): string[] {
  const out: string[] = [];
  let cur = "";
  // "병인(丙寅)"처럼 괄호 속 한자는 소리 내면 두 번 읽거나 중국어로 읽어서 뺀다
  const clean = text.replace(/\([^)]*[\u4e00-\u9fff][^)]*\)/g, "").replace(/\s+/g, " ");
  for (const s of clean.replace(/([.!?])\s/g, "$1\u0000").split("\u0000")) {
    if (cur && (cur + " " + s).length > 200) {
      out.push(cur);
      cur = s;
    } else cur = cur ? `${cur} ${s}` : s;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

type RNWindow = Window & { ReactNativeWebView?: { postMessage: (data: string) => void } };

/** 명운 앱 1.2.3+ 는 WebView 에 읽기 기능이 없어서 앱(expo-speech)이 대신 읽는다 — 앱 표시 MyeongunTTS/1 과 짝 */
function appBridge(): RNWindow["ReactNativeWebView"] | null {
  if (typeof window === "undefined" || !navigator.userAgent.includes("MyeongunTTS/")) return null;
  return (window as RNWindow).ReactNativeWebView ?? null;
}

export function ReadAloudButton({ text, from, label = "읽어 주기" }: { text: string; from: string; label?: string }) {
  // 12/18: 휴대폰 브라우저는 목소리 목록을 늦게 주거나 빈 채로 줘서, 목록을 기다리면 버튼이 안 나왔다.
  // 읽기 기능만 있으면 버튼을 보이고, 한국어 목소리를 찾으면 그걸 쓰고 못 찾으면 언어(ko-KR)만 지정해 기기에 맡긴다.
  const [mode, setMode] = useState<"app" | "web" | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const runRef = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const bridge = appBridge();
    if (bridge) {
      setMode("app");
      // 앱이 다 읽었거나 멈췄다고 알려 준다(TTS_DONE)
      const onMsg = (e: MessageEvent) => {
        try {
          const data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
          if (data?.type === "TTS_DONE") setSpeaking(false);
        } catch {}
      };
      window.addEventListener("message", onMsg);
      return () => {
        window.removeEventListener("message", onMsg);
        bridge.postMessage(JSON.stringify({ type: "TTS_STOP" }));
      };
    }
    if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") return;
    const synth = window.speechSynthesis;
    setMode("web");
    const pick = () => {
      voiceRef.current = synth.getVoices().find((v) => v.lang.replace("_", "-").toLowerCase().startsWith("ko")) ?? null;
    };
    pick();
    // 옛 사파리 등은 addEventListener 가 없을 수 있다
    try {
      synth.addEventListener("voiceschanged", pick);
    } catch {}
    return () => {
      try {
        synth.removeEventListener("voiceschanged", pick);
      } catch {}
      synth.cancel();
    };
  }, []);

  if (!mode) return null;

  const stop = () => {
    runRef.current += 1;
    if (mode === "app") appBridge()?.postMessage(JSON.stringify({ type: "TTS_STOP" }));
    else window.speechSynthesis.cancel();
    setSpeaking(false);
  };

  const start = () => {
    const parts = chunks(text);
    if (mode === "app") {
      appBridge()?.postMessage(JSON.stringify({ type: "TTS_SPEAK", parts }));
      setSpeaking(true);
      void logEvent("read_aloud", { from, chars: text.length, voice: "app" });
      return;
    }
    const synth = window.speechSynthesis;
    runRef.current += 1;
    // 안드로이드 크롬은 cancel 직후 speak 를 삼키는 일이 있어, 읽는 중일 때만 멈춘다
    if (synth.speaking || synth.pending) synth.cancel();
    const run = runRef.current;
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      if (voiceRef.current) u.voice = voiceRef.current;
      u.lang = voiceRef.current?.lang ?? "ko-KR";
      if (i === parts.length - 1) u.onend = () => runRef.current === run && setSpeaking(false);
      u.onerror = () => runRef.current === run && setSpeaking(false);
      synth.speak(u);
    });
    setSpeaking(true);
    void logEvent("read_aloud", { from, chars: text.length, voice: voiceRef.current ? "ko" : "default" });
  };

  return (
    <button
      type="button"
      onClick={speaking ? stop : start}
      aria-pressed={speaking}
      className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-3.5 py-1.5 text-xs font-bold text-white/80 transition hover:bg-white/10"
    >
      {speaking ? <Square className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
      {speaking ? "그만 듣기" : label}
    </button>
  );
}
