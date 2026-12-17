"use client";

import { useEffect, useRef, useState } from "react";
import { Square, Volume2 } from "lucide-react";
import { logEvent } from "@/lib/analytics";

/**
 * 결과 읽어 주기 (2026-12-18 시험) — 휴대폰·브라우저에 원래 있는 읽기 기능(speechSynthesis)이라 비용이 없다.
 * 기능이 없거나 한국어 목소리가 없는 곳(일부 앱 WebView 등)에서는 버튼을 숨긴다.
 * 누르는 사람이 있는지 read_aloud 이벤트로 보고, 반응이 있으면 자연스러운 AI 목소리로 바꿀지 정한다.
 */

/** 크롬은 긴 문장 하나를 읽다 멈추는 일이 있어 문장 단위로 200자 안쪽씩 나눠 읽는다 */
function chunks(text: string): string[] {
  const out: string[] = [];
  let cur = "";
  // "병인(丙寅)"처럼 괄호 속 한자는 소리 내면 두 번 읽거나 중국어로 읽어서 뺀다
  const clean = text.replace(/\([^)]*[\u4e00-\u9fff][^)]*\)/g, "").replace(/\s+/g, " ");
  for (const s of clean.split(/(?<=[.!?])\s/)) {
    if (cur && (cur + " " + s).length > 200) {
      out.push(cur);
      cur = s;
    } else cur = cur ? `${cur} ${s}` : s;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

export function ReadAloudButton({ text, from, label = "읽어 주기" }: { text: string; from: string; label?: string }) {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null | undefined>(undefined);
  const [speaking, setSpeaking] = useState(false);
  const runRef = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setVoice(null);
      return;
    }
    const pick = () => {
      const voices = window.speechSynthesis.getVoices();
      // 목록이 아직 안 왔으면(빈 배열) 기다린다 — 안드로이드 크롬은 늦게 채운다
      if (voices.length) setVoice(voices.find((v) => v.lang.toLowerCase().startsWith("ko")) ?? null);
    };
    pick();
    window.speechSynthesis.addEventListener("voiceschanged", pick);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", pick);
      window.speechSynthesis.cancel();
    };
  }, []);

  if (!voice) return null;

  const stop = () => {
    runRef.current += 1;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  };

  const start = () => {
    stop();
    const run = runRef.current;
    const parts = chunks(text);
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      u.voice = voice;
      u.lang = voice.lang;
      if (i === parts.length - 1) u.onend = () => runRef.current === run && setSpeaking(false);
      u.onerror = () => runRef.current === run && setSpeaking(false);
      window.speechSynthesis.speak(u);
    });
    setSpeaking(true);
    void logEvent("read_aloud", { from, chars: text.length });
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
