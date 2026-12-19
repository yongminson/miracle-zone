"use client";

import { useEffect, useRef, useState } from "react";
import { logEvent } from "@/lib/analytics";
import { CHARACTER, Dialogue, Panel, type Line } from "./ui";
import Readings from "./Readings";
import type { DayMasterProfile, ElementKey } from "@/lib/global/day-master";

/**
 * 글로벌(영어) 앱 첫 화면 — 웹툰형 도입 → 생일 → 일간 카드(무료).
 * 그림은 오너가 만들어 public/global/ 에 넣는다(docs/global/character-prompts.md 파일명 그대로).
 * 그림이 아직 없으면 글만 있는 칸으로 대신 보인다.
 */

type Scene = {
  img: string;
  lines: Line[];
  choices?: { label: string; reply: string; bell?: boolean }[];
};

const SCENES: Scene[] = [
  {
    img: "/global/intro-1.png",
    lines: [
      { who: "narration", text: "3:12 a.m., Seoul." },
      { who: "narration", text: "You can't sleep. There's a text on your phone you still haven't answered." },
    ],
  },
  {
    img: "/global/intro-2.png",
    lines: [
      { who: "narration", text: "A red lantern over a door you've never noticed before." },
      { who: "narration", text: "Bells are ringing inside. There's no wind." },
    ],
    choices: [
      { label: "Step inside", reply: "The bells go quiet the moment you cross the threshold.", bell: true },
      { label: "Peek through the gap first", reply: "Someone on the other side laughs softly. \"I can see you, you know.\"" },
    ],
  },
  {
    img: "/global/intro-3.png",
    lines: [{ who: "seol", text: "Took you long enough. I lit this candle for you an hour ago." }],
    choices: [
      { label: "Wait... you were expecting me?", reply: "Nobody finds this door by accident." },
      { label: "Sorry, I think I'm lost.", reply: "Lost people are the only ones who ever find it." },
    ],
  },
  {
    img: "/global/intro-4.png",
    lines: [
      { who: "seol", text: `I'm ${CHARACTER}. A mudang. A Korean shaman, if you need the word.` },
      { who: "seol", text: "In Korea we read people by the moment they were born. Four pillars, eight characters. Your nature, written in the sky the day you arrived." },
    ],
  },
  {
    img: "/global/intro-5.png",
    lines: [{ who: "seol", text: "So. Tell me the day you were born, and I'll tell you who you really are." }],
  },
];

const ELEMENT_STYLE: Record<ElementKey, { ring: string; glow: string; label: string }> = {
  wood: { ring: "border-emerald-400/60", glow: "from-emerald-900/70", label: "Wood" },
  fire: { ring: "border-rose-400/60", glow: "from-rose-900/70", label: "Fire" },
  earth: { ring: "border-amber-400/60", glow: "from-amber-900/70", label: "Earth" },
  metal: { ring: "border-slate-300/60", glow: "from-slate-700/70", label: "Metal" },
  water: { ring: "border-sky-400/60", glow: "from-sky-900/70", label: "Water" },
};

export default function GlobalHome() {
  const [stage, setStage] = useState<"story" | "birth" | "result">("story");
  const [shown, setShown] = useState(1);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [birthDate, setBirthDate] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [profile, setProfile] = useState<DayMasterProfile | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void logEvent("global_story_start");
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [shown, picked, stage]);

  const lastIndex = shown - 1;
  const last = SCENES[lastIndex];
  const waitingChoice = !!last.choices && picked[lastIndex] === undefined;
  const storyDone = shown === SCENES.length && !waitingChoice;

  function choose(sceneIndex: number, choiceIndex: number) {
    const choice = SCENES[sceneIndex].choices?.[choiceIndex];
    if (choice?.bell) new Audio("/bell.mp3").play().catch(() => {});
    setPicked((p) => ({ ...p, [sceneIndex]: choiceIndex }));
    void logEvent("global_choice", { scene: sceneIndex + 1, choice: choiceIndex + 1 });
    if (sceneIndex + 1 < SCENES.length) setShown(sceneIndex + 2);
  }

  function toBirth(skipped: boolean) {
    void logEvent(skipped ? "global_story_skip" : "global_story_done", { scene: shown });
    setStage("birth");
  }

  async function submit() {
    if (!birthDate || loading) return;
    setLoading(true);
    setError("");
    void logEvent("global_birth_submit");
    try {
      const res = await fetch("/api/global/day-master", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ birthDate }),
      });
      const data = await res.json();
      if (!res.ok || !data.profile) throw new Error(data.error || "Something went wrong.");
      // 무당이 방울을 흔드는 짧은 틈 — 결과가 바로 튀어나오지 않게
      await new Promise((r) => setTimeout(r, 1200));
      setProfile(data.profile);
      setStage("result");
      void logEvent("global_result", { stem: data.profile.key });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  async function share() {
    if (!profile) return;
    void logEvent("global_share", { stem: profile.key });
    const url = `${window.location.origin}/global`;
    const text = `${CHARACTER} the mudang says I'm ${profile.name}: ${profile.symbol}. Which one are you?`;
    try {
      if (navigator.share) await navigator.share({ title: "My Korean Day Master", text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        alert("Link copied.");
      }
    } catch {}
  }

  const today = new Date().toISOString().slice(0, 10);

  return (
    <main className="min-h-screen bg-[#07040f] text-white">
      <div className="mx-auto w-full max-w-md px-4 pb-24 pt-6">
        {stage === "story" && (
          <>
            <div className="mb-4 flex justify-end">
              <button onClick={() => toBirth(true)} className="text-xs text-white/40 underline underline-offset-4">
                Skip story
              </button>
            </div>
            <div className="space-y-6">
              {SCENES.slice(0, shown).map((scene, i) => (
                <section key={scene.img} className="space-y-3">
                  <Panel src={scene.img} alt={`Scene ${i + 1}`} fallback={scene.lines[0].text} />
                  {scene.lines.map((line, j) => (
                    <Dialogue key={j} line={line} />
                  ))}
                  {scene.choices && picked[i] === undefined && (
                    <div className="grid gap-2 pt-1">
                      {scene.choices.map((c, k) => (
                        <button
                          key={c.label}
                          onClick={() => choose(i, k)}
                          className="rounded-xl border border-amber-200/30 bg-amber-100/5 px-4 py-3 text-left text-[15px] text-amber-50 active:bg-amber-100/15"
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {scene.choices && picked[i] !== undefined && (
                    <>
                      <p className="text-right text-sm text-amber-200/70">&ldquo;{scene.choices[picked[i]].label}&rdquo;</p>
                      <Dialogue
                        line={{ who: i === 1 ? "narration" : "seol", text: scene.choices[picked[i]].reply }}
                      />
                    </>
                  )}
                </section>
              ))}
            </div>
            <div className="mt-6">
              {!waitingChoice && !storyDone && (
                <button
                  onClick={() => setShown((s) => s + 1)}
                  className="w-full rounded-xl border border-white/15 py-3 text-sm text-white/70"
                >
                  Continue
                </button>
              )}
              {storyDone && (
                <button
                  onClick={() => toBirth(false)}
                  className="w-full rounded-xl bg-amber-200 py-4 text-base font-semibold text-[#1a0f05]"
                >
                  Tell her your birthday
                </button>
              )}
            </div>
          </>
        )}

        {stage === "birth" && (
          <section className="space-y-5 pt-6">
            <div className="mx-auto w-40">
              <Panel src="/global/seol-portrait.png" alt={CHARACTER} fallback={CHARACTER} />
            </div>
            <Dialogue line={{ who: "seol", text: "Just the date is enough for now. The sky remembers the rest." }} />
            <label className="block space-y-2">
              <span className="text-sm text-white/60">Your birthday</span>
              <input
                type="date"
                min="1900-01-01"
                max={today}
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-base text-white [color-scheme:dark]"
              />
            </label>
            {error && <p className="text-sm text-rose-300">{error}</p>}
            <button
              onClick={submit}
              disabled={!birthDate || loading}
              className="w-full rounded-xl bg-amber-200 py-4 text-base font-semibold text-[#1a0f05] disabled:opacity-40"
            >
              {loading ? `${CHARACTER} is ringing the bells...` : "Read my nature"}
            </button>
            <p className="text-center text-xs text-white/35">
              Your birthday is used only for this reading and is not stored.
            </p>
          </section>
        )}

        {stage === "result" && profile && (
          <section className="space-y-5 pt-4">
            <Dialogue line={{ who: "seol", text: profile.reveal }} />
            <div
              className={`overflow-hidden rounded-3xl border ${ELEMENT_STYLE[profile.element].ring} bg-gradient-to-b ${ELEMENT_STYLE[profile.element].glow} to-[#07040f]`}
            >
              <Panel
                src={`/global/cards/${profile.key}.png`}
                alt={`${profile.name} card`}
                fallback={<span className="font-serif text-8xl text-white/80">{profile.hanja}</span>}
              />
              <div className="space-y-1 px-5 py-5 text-center">
                <p className="text-xs uppercase tracking-[0.2em] text-white/50">Your Day Master</p>
                <h1 className="text-3xl font-semibold">{profile.name}</h1>
                <p className="text-amber-100/80">
                  {profile.symbol} · {profile.yang ? "Yang" : "Yin"} {ELEMENT_STYLE[profile.element].label}
                </p>
              </div>
            </div>
            <div className="space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5 text-[15px] leading-relaxed">
              <div>
                <h2 className="mb-1 text-sm font-semibold text-amber-200/90">Who you are</h2>
                <p className="text-white/85">{profile.you}</p>
              </div>
              <div>
                <h2 className="mb-1 text-sm font-semibold text-amber-200/90">In love</h2>
                <p className="text-white/85">{profile.love}</p>
              </div>
              <div>
                <h2 className="mb-1 text-sm font-semibold text-amber-200/90">Your shadow</h2>
                <p className="text-white/85">{profile.shadow}</p>
              </div>
            </div>
            <button
              onClick={share}
              className="w-full rounded-xl bg-amber-200 py-4 text-base font-semibold text-[#1a0f05]"
            >
              Share my card
            </button>
            <Readings birthDate={birthDate} />
          </section>
        )}
        <div ref={bottomRef} />
      </div>
    </main>
  );
}
