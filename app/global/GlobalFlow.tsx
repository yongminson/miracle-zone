"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookMarked,
  ChevronDown,
  ChevronRight,
  Compass,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { toBlob } from "html-to-image";
import { logEvent } from "@/lib/analytics";
import type {
  DailyWhisper,
  DayMasterProfile,
  ElementKey,
  FourPillarsChart,
  FreeTeaser,
} from "@/lib/global/day-master";
import type { GlobalLoveFocus, GlobalLoveStatus, GlobalOrientation } from "@/lib/global/readings";
import { AmbientBackdrop, type BackdropMood } from "./AmbientBackdrop";
import {
  BirthPicker,
  BirthTimePicker,
  CHARACTER,
  DailyWhisperCard,
  Dialogue,
  FourPillarsCard,
  Panel,
  PartnerSilhouetteCard,
  TypewriterText,
} from "./ui";
import Readings, { readVaultEntries } from "./Readings";

/**
 * Seol 글로벌(미국 우선) 완성형 퍼널 + 락인 구조:
 *   - 첫 방문: immersion(3장면 실영상) → input(6단계) → loading(6.2초 AI 4비트) → result(신당 홈 + 4종 메뉴 + 보관함)
 *   - 재방문: 기기 저장 프로필(seol_profile_v1) 자동 복원 → 오늘의 Daily Whisper(무료) + 신당 홈 즉시 진입
 */

export type AvailableVideos = Partial<Record<"intro-1" | "intro-2" | "intro-3" | "intro-4" | "intro-5" | "seol-teaser", string>>;

type Stage = "immersion" | "input" | "loading" | "result";
type HubTab = "shrine" | "readings" | "vault";

type SavedProfile = {
  name: string;
  birthDate: string;
  birthTime: string;
  orientation: GlobalOrientation;
  loveStatus: GlobalLoveStatus;
  focus: GlobalLoveFocus;
  worry: string;
  teaser?: FreeTeaser;
};

const PROFILE_KEY = "seol_profile_v1";

type ImmersionScene = {
  id: "intro-1" | "intro-2" | "intro-3";
  poster: string;
  mood: BackdropMood;
  who: "narration" | "seol";
  eyebrow: string;
  headline: string;
  subline: string;
  choices?: { label: string; reply: string; bell?: boolean }[];
  ctaLabel?: string;
};

const IMMERSION_SCENES: ImmersionScene[] = [
  {
    id: "intro-1",
    poster: "/global/intro-1.png",
    mood: "rain",
    who: "narration",
    eyebrow: "3:12 A.M. · SEOUL",
    headline: "You can't sleep. There's a message on your phone you still haven't answered.",
    subline: "Rain hits the dark alley as you step outside for air.",
    ctaLabel: "Walk down the alley",
  },
  {
    id: "intro-2",
    poster: "/global/intro-2.png",
    mood: "lantern",
    who: "narration",
    eyebrow: "THE HIDDEN DOOR",
    headline: "A red lantern glows over a wooden door you've never seen before.",
    subline: "Brass bells ring softly inside — though there is no wind.",
    choices: [
      { label: "Step inside", reply: "The bells fall silent the moment you cross the threshold.", bell: true },
      { label: "Peek through the gap first", reply: "A soft laugh answers from the dark. \"I can see you, you know.\"" },
    ],
  },
  {
    id: "intro-3",
    poster: "/global/intro-3.png",
    mood: "candle",
    who: "seol",
    eyebrow: "SEOL · KOREAN MUDANG",
    headline: "Took you long enough. I lit this candle for you an hour ago.",
    subline: "In Korea, we read destiny by the sky you were born under — Four Pillars, Eight Characters.",
    choices: [
      { label: "Wait... you were expecting me?", reply: "Nobody finds this red lantern by accident. Sit down." },
      { label: "Read my love destiny", reply: "Straight to the heart. I like that. Sit down." },
    ],
  },
];

const ELEMENT_STYLE: Record<ElementKey, { ring: string; glow: string; label: string }> = {
  wood: { ring: "border-emerald-400/60", glow: "from-emerald-900/75", label: "Wood" },
  fire: { ring: "border-rose-400/60", glow: "from-rose-900/75", label: "Fire" },
  earth: { ring: "border-amber-400/60", glow: "from-amber-900/75", label: "Earth" },
  metal: { ring: "border-slate-300/60", glow: "from-slate-700/75", label: "Metal" },
  water: { ring: "border-sky-400/60", glow: "from-sky-900/75", label: "Water" },
};

const ORIENTATION_OPTIONS: { value: GlobalOrientation; label: string; desc: string }[] = [
  { value: "men", label: "Men", desc: "Read my romantic chart toward men" },
  { value: "women", label: "Women", desc: "Read my romantic chart toward women" },
  { value: "everyone", label: "Everyone / Open", desc: "Keep partner energy gender-neutral" },
];

const STATUS_OPTIONS: { value: GlobalLoveStatus; label: string; desc: string }[] = [
  { value: "single", label: "Single & waiting", desc: "Wondering who my next real match is" },
  { value: "crush", label: "Someone's on my mind", desc: "A crush, talking stage, or situationship" },
  { value: "relationship", label: "In a relationship", desc: "Want to see where our energy is heading" },
  { value: "ex", label: "Still tangled with an ex", desc: "Need closure or wondering if they return" },
];

const FOCUS_OPTIONS: { value: GlobalLoveFocus; label: string }[] = [
  { value: "next_partner", label: "Who my next fated partner is" },
  { value: "pattern", label: "Why my love patterns keep repeating" },
  { value: "their_feelings", label: "What makes people fall for me — or pull away" },
  { value: "turning_point", label: "My biggest love turning points in 2027" },
];

const TOTAL_INPUT_STEPS = 6;

function localDateIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function GlobalFlow({ availableVideos }: { availableVideos: AvailableVideos }) {
  const [stage, setStage] = useState<Stage>("immersion");
  const [hubTab, setHubTab] = useState<HubTab>("shrine");
  const [returningUser, setReturningUser] = useState(false);
  const [soundOn, setSoundOn] = useState(false);

  // Stage 1: Immersion
  const [sceneIdx, setSceneIdx] = useState(0);
  const [choiceReply, setChoiceReply] = useState<{ label: string; reply: string } | null>(null);
  const [lineFinishedFor, setLineFinishedFor] = useState<string>("");
  const [intro3Ended, setIntro3Ended] = useState(false);
  const [intro3Replay, setIntro3Replay] = useState(0);
  const [teaserEnded, setTeaserEnded] = useState(false);
  const [teaserReplay, setTeaserReplay] = useState(0);

  // Stage 2: 6-step micro input
  const [inputStep, setInputStep] = useState(1);
  const [name, setName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [birthTime, setBirthTime] = useState("");
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [orientation, setOrientation] = useState<GlobalOrientation>("everyone");
  const [loveStatus, setLoveStatus] = useState<GlobalLoveStatus>("single");
  const [focus, setFocus] = useState<GlobalLoveFocus>("next_partner");
  const [worry, setWorry] = useState("");

  // Stage 3 & 4: Loading & Result
  const [loadingPhase, setLoadingPhase] = useState(0);
  const [error, setError] = useState("");
  const [profile, setProfile] = useState<DayMasterProfile | null>(null);
  const [chart, setChart] = useState<FourPillarsChart | null>(null);
  const [teaser, setTeaser] = useState<FreeTeaser | null>(null);
  const [daily, setDaily] = useState<DailyWhisper | null>(null);
  const [vaultCount, setVaultCount] = useState(0);
  const [toast, setToast] = useState("");
  const [sharing, setSharing] = useState(false);
  const shareCardRef = useRef<HTMLDivElement>(null);

  // 재방문 시 기기 저장 프로필(seol_profile_v1)을 읽어 스토리 생략 + 오늘의 Daily Whisper 즉시 갱신
  useEffect(() => {
    let saved: SavedProfile | null = null;
    try {
      const raw = localStorage.getItem(PROFILE_KEY);
      if (raw) saved = JSON.parse(raw) as SavedProfile;
    } catch {}

    const initialVault = readVaultEntries().length;
    if (!saved?.birthDate) {
      void logEvent("global_story_start");
      return;
    }

    let cancelled = false;
    fetch("/api/global/day-master", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        birthDate: saved.birthDate,
        birthTime: saved.birthTime || undefined,
        clientDate: localDateIso(),
        name: saved.name || undefined,
        orientation: saved.orientation,
        loveStatus: saved.loveStatus,
        focus: saved.focus,
        includeAiTeaser: false,
      }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled || !data?.profile || !data?.chart) return;
        setName(saved!.name || "");
        setBirthDate(saved!.birthDate);
        setBirthTime(saved!.birthTime || "");
        setOrientation(saved!.orientation || "everyone");
        setLoveStatus(saved!.loveStatus || "single");
        setFocus(saved!.focus || "next_partner");
        setWorry(saved!.worry || "");
        setProfile(data.profile as DayMasterProfile);
        setChart(data.chart as FourPillarsChart);
        setTeaser(saved!.teaser ?? (data.teaser as FreeTeaser) ?? null);
        setDaily((data.daily as DailyWhisper) ?? null);
        setVaultCount(initialVault);
        setReturningUser(true);
        setStage("result");
        void logEvent("global_return_visit", { vaultCount: initialVault });
      })
      .catch(() => {
        void logEvent("global_story_start");
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // 단계·탭 전환 시 최상단 정렬
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [stage, sceneIdx, inputStep, hubTab]);

  const handleHeadlineDone = useCallback((sceneKey: string) => {
    setLineFinishedFor(sceneKey);
  }, []);

  function playBell() {
    try {
      const audio = new Audio("/bell.mp3");
      audio.volume = 0.45;
      void audio.play().catch(() => {});
    } catch {}
  }

  function showToastMessage(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(""), 2800);
  }

  function pickImmersionChoice(choice: { label: string; reply: string; bell?: boolean }, choiceIdx: number) {
    setSoundOn(true);
    if (choice.bell) playBell();
    setChoiceReply({ label: choice.label, reply: choice.reply });
    void logEvent("global_choice", { scene: sceneIdx + 1, choice: choiceIdx + 1 });
  }

  function nextImmersion() {
    setSoundOn(true);
    setChoiceReply(null);
    if (sceneIdx + 1 < IMMERSION_SCENES.length) {
      setSceneIdx((i) => i + 1);
    } else {
      void logEvent("global_story_done", { scene: sceneIdx + 1 });
      setStage("input");
    }
  }

  function skipToInput() {
    setSoundOn(true);
    void logEvent("global_story_skip", { scene: sceneIdx + 1 });
    setStage("input");
  }

  async function runAnalysis() {
    if (!birthDate) {
      setError("Please select your birthday first.");
      setInputStep(2);
      return;
    }
    setError("");
    playBell();
    setLoadingPhase(0);
    setStage("loading");
    // 끌리는 성별(orientation)은 민감 정보라 이용 기록에 남기지 않는다
    void logEvent("global_birth_submit", { hasTime: Boolean(birthTime), loveStatus, focus });

    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const minWaitMs = reduced ? 1200 : 6200;

    const t1 = window.setTimeout(() => setLoadingPhase(1), Math.round(minWaitMs * 0.34));
    const t2 = window.setTimeout(() => setLoadingPhase(2), Math.round(minWaitMs * 0.68));

    try {
      const waitPromise = new Promise((r) => window.setTimeout(r, minWaitMs));
      const res = await fetch("/api/global/day-master", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          birthDate,
          birthTime: birthTime || undefined,
          clientDate: localDateIso(),
          name: name.trim() || undefined,
          orientation,
          loveStatus,
          focus,
          worry: worry.trim() || undefined,
          includeAiTeaser: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.profile || !data.chart) {
        throw new Error(data.error || "Something went wrong.");
      }

      const preload = new window.Image();
      preload.src = `/global/cards/${data.profile.key}.png`;

      await waitPromise;

      const nextTeaser = (data.teaser as FreeTeaser) ?? null;
      setProfile(data.profile as DayMasterProfile);
      setChart(data.chart as FourPillarsChart);
      setTeaser(nextTeaser);
      setDaily((data.daily as DailyWhisper) ?? null);
      setVaultCount(readVaultEntries().length);
      setReturningUser(false);
      setTeaserEnded(false);
      setHubTab("shrine");

      // 기기에만 저장(서버 미저장) — 내일 다시 열면 바로 신당 홈 + 오늘의 Daily Whisper 진입
      try {
        const toSave: SavedProfile = {
          name: name.trim(),
          birthDate,
          birthTime,
          orientation,
          loveStatus,
          focus,
          worry: worry.trim(),
          teaser: nextTeaser ?? undefined,
        };
        localStorage.setItem(PROFILE_KEY, JSON.stringify(toSave));
      } catch {}

      setStage("result");
      void logEvent("global_result", { stem: data.profile.key, teaserSource: nextTeaser?.source ?? "chart" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setStage("input");
    } finally {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    }
  }

  async function shareCard() {
    if (!profile || sharing) return;
    setSharing(true);
    void logEvent("global_share", { stem: profile.key });
    const url = `${window.location.origin}/global`;
    const text = `${CHARACTER} the Korean mudang says I'm ${profile.name} (${profile.symbol}). What's your Korean Saju Day Master?`;
    try {
      if (shareCardRef.current && typeof navigator !== "undefined" && "share" in navigator) {
        const blob = await toBlob(shareCardRef.current, { pixelRatio: 2, backgroundColor: "#05030b" }).catch(() => null);
        if (blob) {
          const file = new File([blob], `seol-${profile.key}.png`, { type: "image/png" });
          const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
          if (nav.canShare?.({ files: [file] })) {
            await navigator.share({ title: `My Korean Day Master: ${profile.name}`, text, files: [file] });
            return;
          }
        }
        await navigator.share({ title: `My Korean Day Master: ${profile.name}`, text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      showToastMessage("Copied your Day Master link.");
    } catch {
      try {
        await navigator.clipboard.writeText(`${text} ${url}`);
        showToastMessage("Copied your Day Master link.");
      } catch {
        showToastMessage("Take a screenshot to share your card.");
      }
    } finally {
      setSharing(false);
    }
  }

  function startNewChart() {
    setStage("input");
    setInputStep(1);
    setHubTab("shrine");
    setError("");
  }

  function replayStory() {
    setSceneIdx(0);
    setChoiceReply(null);
    setIntro3Ended(false);
    setStage("immersion");
  }

  const soundButton = (
    <button
      type="button"
      onClick={() => setSoundOn((s) => !s)}
      aria-label={soundOn ? "Mute shrine audio" : "Unmute shrine audio"}
      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white/80 backdrop-blur-md active:bg-white/15"
    >
      {soundOn ? <Volume2 className="h-3.5 w-3.5 text-amber-200" /> : <VolumeX className="h-3.5 w-3.5 text-white/55" />}
    </button>
  );

  // ───────────────── STAGE 1: 움직이는 풀스크린 몰입 스토리 ─────────────────
  if (stage === "immersion") {
    const scene = IMMERSION_SCENES[sceneIdx];
    const waitingChoice = Boolean(scene.choices) && !choiceReply;
    const isFinalScene = sceneIdx === IMMERSION_SCENES.length - 1;
    const isLineDone = lineFinishedFor === scene.id;

    return (
      <main className="relative mx-auto flex min-h-[100dvh] w-full max-w-[440px] flex-col justify-between overflow-hidden bg-[#05030b] text-white">
        <AmbientBackdrop
          key={scene.id}
          posterSrc={scene.poster}
          videoSrc={availableVideos[scene.id]}
          alt={`Seol shrine scene ${sceneIdx + 1}`}
          mood={scene.mood}
          motion={sceneIdx % 2 === 0 ? "in" : "out"}
          dim="normal"
          muted={!soundOn}
          loop={scene.id !== "intro-3"}
          replayNonce={scene.id === "intro-3" ? intro3Replay : 0}
          onEnded={scene.id === "intro-3" ? () => setIntro3Ended(true) : undefined}
        />

        <header className="relative z-10 px-4 pt-4">
          <div className="mb-3 grid grid-cols-3 gap-1.5">
            {IMMERSION_SCENES.map((s, idx) => (
              <div key={s.id} className="h-1 overflow-hidden rounded-full bg-white/20">
                <div
                  className={`h-full rounded-full bg-gradient-to-r from-amber-200 to-rose-300 transition-all duration-500 ${
                    idx <= sceneIdx ? "w-full" : "w-0"
                  }`}
                />
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="rounded-full border border-white/15 bg-black/45 px-3 py-1 text-[10px] font-semibold tracking-[0.22em] text-amber-200/90 backdrop-blur-md">
              SEOL · K-SAJU
            </span>
            <div className="flex items-center gap-2">
              {scene.id === "intro-3" && intro3Ended && (
                <button
                  type="button"
                  onClick={() => {
                    setSoundOn(true);
                    setIntro3Ended(false);
                    setIntro3Replay((n) => n + 1);
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-200/35 bg-black/55 px-2.5 py-1.5 text-[11px] font-medium text-amber-100 backdrop-blur-md active:bg-white/15"
                >
                  <Play className="h-3 w-3" /> Replay
                </button>
              )}
              {soundButton}
              <button
                onClick={skipToInput}
                className="rounded-full border border-white/15 bg-black/45 px-3 py-1.5 text-xs text-white/75 backdrop-blur-md active:bg-white/15"
              >
                Skip story &rsaquo;
              </button>
            </div>
          </div>
        </header>

        <section className="relative z-10 px-4 pb-8 pt-10">
          <div key={`${scene.id}-${choiceReply ? "replied" : "ask"}`} className="seol-fade-up space-y-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-amber-200/85">{scene.eyebrow}</p>

            <div className="rounded-2xl border border-amber-200/25 bg-black/60 p-4 shadow-[0_14px_40px_rgba(0,0,0,0.6)] backdrop-blur-md">
              {scene.who === "seol" && (
                <div className="mb-1.5 flex items-center gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-200">{CHARACTER}</p>
                  {!isLineDone && (
                    <span className="inline-flex items-end gap-0.5" aria-hidden="true">
                      <span className="h-2 w-0.5 animate-pulse rounded-full bg-amber-200" />
                      <span className="h-3 w-0.5 animate-pulse rounded-full bg-rose-300 [animation-delay:120ms]" />
                      <span className="h-1.5 w-0.5 animate-pulse rounded-full bg-amber-200 [animation-delay:240ms]" />
                    </span>
                  )}
                </div>
              )}
              <p className="text-[17px] font-medium leading-snug text-white">
                <TypewriterText
                  key={scene.headline}
                  text={scene.headline}
                  speed={18}
                  onDone={() => handleHeadlineDone(scene.id)}
                />
              </p>
              <p className="mt-2 text-sm leading-relaxed text-white/70">{scene.subline}</p>
            </div>

            {waitingChoice && scene.choices && (
              <div className={`space-y-2.5 pt-1 transition-opacity duration-500 ${isLineDone ? "opacity-100" : "opacity-85"}`}>
                {scene.choices.map((c, idx) => (
                  <button
                    key={c.label}
                    onClick={() => pickImmersionChoice(c, idx)}
                    style={{ animationDelay: `${idx * 120}ms` }}
                    className="seol-fade-up flex w-full items-center justify-between rounded-2xl border border-amber-200/40 bg-black/55 px-4 py-3.5 text-left text-[15px] font-medium text-amber-50 backdrop-blur-md transition active:scale-[0.99] active:bg-amber-200/20"
                  >
                    <span>{c.label}</span>
                    <ChevronRight className="h-4 w-4 text-amber-200/75" />
                  </button>
                ))}
              </div>
            )}

            {choiceReply && (
              <div className="seol-fade-up space-y-3">
                <p className="text-right text-xs font-medium text-amber-200/80">&ldquo;{choiceReply.label}&rdquo;</p>
                <Dialogue glass line={{ who: sceneIdx === 1 ? "narration" : "seol", text: choiceReply.reply }} />
                <button
                  onClick={nextImmersion}
                  className="seol-shimmer relative flex w-full items-center justify-center gap-1.5 overflow-hidden rounded-2xl bg-gradient-to-r from-amber-200 via-amber-300 to-rose-200 py-4 text-base font-bold text-[#1a0d06] shadow-[0_8px_28px_rgba(251,191,36,0.28)] active:scale-[0.99]"
                >
                  <span>{isFinalScene ? "Begin My Reading" : "Continue"}</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}

            {!scene.choices && (
              <div className="space-y-2 pt-1">
                <div className="seol-float flex justify-center text-amber-200/70" aria-hidden>
                  <ChevronDown className="h-5 w-5" />
                </div>
                <button
                  onClick={nextImmersion}
                  className="seol-shimmer relative flex w-full items-center justify-center gap-1.5 overflow-hidden rounded-2xl bg-gradient-to-r from-amber-200 via-amber-300 to-rose-200 py-4 text-base font-bold text-[#1a0d06] shadow-[0_8px_28px_rgba(251,191,36,0.28)] active:scale-[0.99]"
                >
                  <span>{scene.ctaLabel ?? "Continue"}</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </section>
      </main>
    );
  }

  // ───────────────── STAGE 2: 6단계 대화형 마이크로 입력 ─────────────────
  if (stage === "input") {
    const progressPct = Math.round((inputStep / TOTAL_INPUT_STEPS) * 100);
    const displayWho = name.trim() ? name.trim() : "you";

    return (
      <main className="relative mx-auto flex min-h-[100dvh] w-full max-w-[440px] flex-col justify-between overflow-hidden bg-[#05030b] text-white">
        <AmbientBackdrop
          posterSrc="/global/intro-5.png"
          videoSrc={availableVideos["intro-5"]}
          alt="Seol preparing hanji paper and calligraphy brush"
          mood="brush"
          motion="in"
          dim="heavy"
          muted={!soundOn}
        />

        <header className="relative z-10 px-4 pt-4">
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={() => (inputStep > 1 ? setInputStep((s) => s - 1) : profile ? setStage("result") : setStage("immersion"))}
              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/50 px-3 py-1.5 text-xs text-white/75 backdrop-blur-md active:bg-white/15"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </button>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium tracking-wider text-amber-200/85">
                STEP {inputStep} / {TOTAL_INPUT_STEPS}
              </span>
              {soundButton}
            </div>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-gradient-to-r from-rose-400 via-amber-300 to-amber-100 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </header>

        <section className="relative z-10 px-4 pb-8 pt-6">
          <div
            key={inputStep}
            className="seol-fade-up space-y-4 rounded-3xl border border-amber-200/25 bg-black/65 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.65)] backdrop-blur-lg"
          >
            {error && <p className="rounded-xl border border-rose-400/35 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">{error}</p>}

            {inputStep === 1 && (
              <>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-200/80">{CHARACTER}</p>
                <h1 className="text-xl font-semibold leading-snug text-white">
                  <TypewriterText text="First, what should I call you?" speed={20} />
                </h1>
                <p className="text-xs text-white/60">Your name appears on your Korean Saju talisman and personal reading.</p>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && name.trim()) setInputStep(2);
                  }}
                  maxLength={24}
                  placeholder="First name or nickname"
                  autoComplete="given-name"
                  className="w-full rounded-xl border border-white/20 bg-black/60 px-4 py-3.5 text-base text-white placeholder:text-white/35 focus:border-amber-300/70 focus:outline-none"
                />
                <button
                  onClick={() => setInputStep(2)}
                  disabled={!name.trim()}
                  className="w-full rounded-2xl bg-gradient-to-r from-amber-200 to-amber-300 py-3.5 text-base font-bold text-[#1a0d06] disabled:opacity-40"
                >
                  Continue
                </button>
                <button
                  onClick={() => {
                    setName("");
                    setInputStep(2);
                  }}
                  className="w-full py-1 text-center text-xs text-white/45 underline underline-offset-4"
                >
                  Continue without a name
                </button>
              </>
            )}

            {inputStep === 2 && (
              <>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-200/80">{CHARACTER}</p>
                <h1 className="text-xl font-semibold leading-snug text-white">
                  <TypewriterText text={`Tell me the day ${displayWho} arrived in this world.`} speed={18} />
                </h1>
                <p className="text-xs text-white/60">Used to calculate your Korean Four Pillars (solar calendar).</p>
                <BirthPicker value={birthDate} onChange={setBirthDate} />
                <button
                  onClick={() => setInputStep(3)}
                  disabled={!birthDate}
                  className="w-full rounded-2xl bg-gradient-to-r from-amber-200 to-amber-300 py-3.5 text-base font-bold text-[#1a0d06] disabled:opacity-40"
                >
                  Next
                </button>
                <p className="text-center text-[11px] text-white/40">
                  Your chart stays on your phone and is never stored on our server.
                </p>
              </>
            )}

            {inputStep === 3 && (
              <>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-200/80">{CHARACTER}</p>
                <h1 className="text-xl font-semibold leading-snug text-white">
                  <TypewriterText text="Do you know the hour you were born?" speed={20} />
                </h1>
                <p className="text-xs text-white/60">
                  Your birth hour unlocks the 4th Pillar — totally fine if you don&apos;t know it.
                </p>

                {showTimePicker ? (
                  <div className="space-y-3">
                    <BirthTimePicker value={birthTime} onChange={setBirthTime} />
                    <button
                      onClick={() => setInputStep(4)}
                      disabled={!birthTime}
                      className="w-full rounded-2xl bg-gradient-to-r from-amber-200 to-amber-300 py-3.5 text-base font-bold text-[#1a0d06] disabled:opacity-40"
                    >
                      Use this birth time
                    </button>
                    <button
                      onClick={() => {
                        setBirthTime("");
                        setShowTimePicker(false);
                        setInputStep(4);
                      }}
                      className="w-full py-1 text-center text-xs text-white/50 underline underline-offset-4"
                    >
                      Actually, I don&apos;t know my birth time
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <button
                      onClick={() => {
                        setBirthTime("");
                        setInputStep(4);
                      }}
                      className="flex w-full items-center justify-between rounded-2xl border border-amber-200/45 bg-amber-200/12 px-4 py-3.5 text-left text-[15px] font-semibold text-amber-100 active:bg-amber-200/20"
                    >
                      <span>I don&apos;t know my birth time</span>
                      <ChevronRight className="h-4 w-4 text-amber-200" />
                    </button>
                    <button
                      onClick={() => setShowTimePicker(true)}
                      className="flex w-full items-center justify-between rounded-2xl border border-white/15 bg-white/5 px-4 py-3.5 text-left text-[15px] font-medium text-white/85 active:bg-white/10"
                    >
                      <span>Yes, let me enter the time</span>
                      <ChevronRight className="h-4 w-4 text-white/50" />
                    </button>
                  </div>
                )}
              </>
            )}

            {inputStep === 4 && (
              <>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-200/80">{CHARACTER}</p>
                <h1 className="text-xl font-semibold leading-snug text-white">
                  <TypewriterText text="Who does your heart lean toward?" speed={20} />
                </h1>
                <div className="space-y-2.5">
                  {ORIENTATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => {
                        setOrientation(opt.value);
                        setInputStep(5);
                      }}
                      className={`flex w-full items-center justify-between rounded-2xl border px-4 py-3.5 text-left transition active:scale-[0.99] ${
                        orientation === opt.value
                          ? "border-amber-200/60 bg-amber-200/15"
                          : "border-white/15 bg-white/[0.04]"
                      }`}
                    >
                      <div>
                        <p className="text-[15px] font-semibold text-white">{opt.label}</p>
                        <p className="text-xs text-white/55">{opt.desc}</p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-amber-200/70" />
                    </button>
                  ))}
                </div>
              </>
            )}

            {inputStep === 5 && (
              <>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-200/80">{CHARACTER}</p>
                <h1 className="text-xl font-semibold leading-snug text-white">
                  <TypewriterText text="Is someone keeping you up at night right now?" speed={18} />
                </h1>
                <div className="space-y-2.5">
                  {STATUS_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => {
                        setLoveStatus(opt.value);
                        setInputStep(6);
                      }}
                      className={`flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition active:scale-[0.99] ${
                        loveStatus === opt.value
                          ? "border-amber-200/60 bg-amber-200/15"
                          : "border-white/15 bg-white/[0.04]"
                      }`}
                    >
                      <div>
                        <p className="text-[15px] font-semibold text-white">{opt.label}</p>
                        <p className="text-xs text-white/55">{opt.desc}</p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-amber-200/70" />
                    </button>
                  ))}
                </div>
              </>
            )}

            {inputStep === 6 && (
              <>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-200/80">{CHARACTER}</p>
                <h1 className="text-xl font-semibold leading-snug text-white">
                  <TypewriterText text="What should Seol uncover first?" speed={20} />
                </h1>
                <div className="space-y-2">
                  {FOCUS_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => setFocus(opt.value)}
                      className={`w-full rounded-xl border px-3.5 py-3 text-left text-sm font-medium transition ${
                        focus === opt.value
                          ? "border-amber-200 bg-amber-200/15 text-amber-100"
                          : "border-white/15 bg-white/[0.04] text-white/80"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="space-y-1.5 pt-1">
                  <label htmlFor="seol-worry" className="text-xs text-white/55">
                    Whisper one honest note to Seol (optional)
                  </label>
                  <textarea
                    id="seol-worry"
                    value={worry}
                    onChange={(e) => setWorry(e.target.value)}
                    rows={2}
                    maxLength={240}
                    placeholder="e.g. Why do I always fall for emotionally distant people?"
                    className="w-full resize-none rounded-xl border border-white/15 bg-black/55 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:border-amber-300/60 focus:outline-none"
                  />
                </div>
                <button
                  onClick={runAnalysis}
                  className="seol-shimmer relative flex w-full items-center justify-center gap-1.5 overflow-hidden rounded-2xl bg-gradient-to-r from-amber-200 via-amber-300 to-rose-200 py-4 text-base font-bold text-[#1a0d06] shadow-[0_8px_28px_rgba(251,191,36,0.3)] active:scale-[0.99]"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Reveal My Korean Saju</span>
                </button>
              </>
            )}
          </div>
        </section>
      </main>
    );
  }

  // ───────────────── STAGE 3: 6.2초 개인화 방울 리추얼 로딩 ─────────────────
  if (stage === "loading") {
    const cleanName = name.trim() || "YOUR CHART";
    const loadingMessages = [
      name.trim() ? `Lighting the incense for ${name.trim()}...` : "Lighting the incense for your birth sky...",
      "Mapping your Four Pillars, Ten Gods, and Spouse Palace...",
      "Writing your personal love spoiler now...",
    ];

    return (
      <main className="relative mx-auto flex min-h-[100dvh] w-full max-w-[440px] flex-col justify-between overflow-hidden bg-[#05030b] text-white">
        <AmbientBackdrop
          posterSrc="/global/intro-4.png"
          videoSrc={availableVideos["intro-4"]}
          alt="Seol ringing brass shaman bells by candlelight"
          mood="stardust"
          motion="in"
          dim="normal"
          muted={!soundOn}
        />

        <div className="relative z-10 px-4 pt-4">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div className="seol-progress-fill h-full w-full rounded-full bg-gradient-to-r from-rose-400 via-amber-300 to-amber-100" />
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="w-8" />
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-amber-200/85">
              SEOL IS RINGING THE BELLS
            </p>
            {soundButton}
          </div>
        </div>

        <section className="relative z-10 flex flex-col items-center px-6 text-center">
          <div className="relative flex h-44 w-44 items-center justify-center">
            <div className="seol-pulse-glow absolute inset-0 rounded-full bg-gradient-to-tr from-rose-500/35 via-amber-300/35 to-amber-100/20 blur-2xl" />
            <div className="seol-float relative flex h-36 w-36 flex-col items-center justify-center rounded-full border border-amber-200/50 bg-black/55 px-4 shadow-[0_0_40px_rgba(251,191,36,0.22)] backdrop-blur-md">
              <span className="text-[10px] uppercase tracking-[0.26em] text-amber-200/75">FOUR PILLARS</span>
              <span className="mt-1.5 max-w-full truncate font-serif text-2xl font-semibold tracking-wide text-amber-100">
                {cleanName}
              </span>
              <span className="mt-1 text-[11px] text-white/55">{birthDate}</span>
            </div>
          </div>
        </section>

        <footer className="relative z-10 px-5 pb-12 text-center">
          <div className="rounded-2xl border border-amber-200/25 bg-black/60 px-4 py-4 backdrop-blur-md">
            <p className="text-[15px] font-medium text-amber-50">
              <TypewriterText key={loadingPhase} text={loadingMessages[loadingPhase]} speed={22} />
            </p>
          </div>
        </footer>
      </main>
    );
  }

  // ───────────────── STAGE 4: 신당 홈 · 정예 4종 메뉴 · My Readings 보관함 ─────────────────
  if (!profile || !chart) return null;
  const elStyle = ELEMENT_STYLE[profile.element];
  const displayName = name.trim();
  const userContext = {
    name: displayName,
    birthDate,
    birthTime,
    orientation,
    loveStatus,
    focus,
    worry: worry.trim(),
    dayMasterName: profile.name,
  };

  return (
    <main className="min-h-screen bg-[#05030b] text-white">
      <div className="mx-auto w-full max-w-[440px] space-y-6 px-4 pb-28 pt-4">
        {/* 상단 신당 바 */}
        <div className="flex items-center justify-between">
          <span className="rounded-full border border-amber-200/25 bg-amber-200/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-100">
            {returningUser && displayName ? `WELCOME BACK · ${displayName}` : "SEOL'S SHRINE · K-SAJU"}
          </span>
          <div className="flex items-center gap-2.5">
            {soundButton}
            <button onClick={startNewChart} className="inline-flex items-center gap-1 text-xs text-white/55 active:text-white/85">
              <RotateCcw className="h-3.5 w-3.5" /> New chart
            </button>
          </div>
        </div>

        {/* ── TAB 1: SHRINE (오늘의 운세 + 티저 영상 + 4비트 개인 풀이 + 일주 카드 + 원국표 + 실루엣 + 4종 메뉴) ── */}
        {hubTab === "shrine" && (
          <>
            {/* 재방문자 최상단 락인 카드: 오늘의 Daily Whisper */}
            {returningUser && daily && <DailyWhisperCard daily={daily} userName={displayName || undefined} />}

            {/* 1. 시네마틱 립싱크 티저 영상 오프닝 + 이름 부적 오버레이 (1회 재생 후 미소 정지 + 다시듣기) */}
            <div className="seol-fade-up relative aspect-[9/14] w-full overflow-hidden rounded-3xl border border-amber-200/30 bg-[#080412] shadow-[0_22px_60px_rgba(0,0,0,0.7)]">
              <AmbientBackdrop
                posterSrc="/global/seol-portrait.png"
                videoSrc={availableVideos["seol-teaser"]}
                alt="Seol speaking to you with golden shaman bells"
                mood="stardust"
                motion="in"
                dim="light"
                muted={!soundOn}
                loop={false}
                replayNonce={teaserReplay}
                onEnded={() => setTeaserEnded(true)}
              />
              <div className="relative z-10 flex h-full flex-col justify-between p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full border border-amber-200/40 bg-black/55 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-100 backdrop-blur-md">
                    {displayName ? `FOR ${displayName}` : "YOUR CHART IS OPEN"}
                  </span>
                  <div className="flex items-center gap-2">
                    {teaserEnded && (
                      <button
                        type="button"
                        onClick={() => {
                          setSoundOn(true);
                          setTeaserEnded(false);
                          setTeaserReplay((n) => n + 1);
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-amber-200/40 bg-black/60 px-2.5 py-1 text-[11px] font-medium text-amber-100 backdrop-blur-md active:bg-white/15"
                      >
                        <Play className="h-3 w-3" /> Replay
                      </button>
                    )}
                    <span className="flex h-10 w-10 items-center justify-center rounded-full border border-amber-200/45 bg-black/55 font-serif text-xl text-amber-100 backdrop-blur-md">
                      {profile.hanja}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 rounded-2xl border border-amber-200/25 bg-black/65 p-4 backdrop-blur-md">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-200">{CHARACTER}</p>
                  <p className="text-base font-medium leading-snug text-white">
                    {displayName ? `${displayName} — ${profile.reveal}` : profile.reveal}
                  </p>
                </div>
              </div>
            </div>

            {/* 2. 실시간 4비트 개인화 무료 티저 */}
            {teaser && (
              <section className="seol-fade-up space-y-3.5 rounded-3xl border border-rose-300/30 bg-gradient-to-b from-rose-950/40 via-[#150a1e] to-[#0a0612] p-5 shadow-[0_14px_40px_rgba(0,0,0,0.5)]">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-rose-300">
                    What Seol Sees Behind Your Smile
                  </p>
                  <span className="shrink-0 rounded-full border border-rose-300/30 bg-rose-400/10 px-2.5 py-0.5 text-[10px] font-medium text-rose-100">
                    {teaser.source === "ai" ? "Live Personal Reading" : "Chart Reading"}
                  </span>
                </div>
                <h2 className="text-xl font-bold leading-snug text-white">{teaser.headline}</h2>
                <div className="space-y-3 border-l-2 border-amber-200/35 pl-3.5 text-[15px] leading-relaxed text-white/90">
                  {teaser.beats.map((beat, idx) => (
                    <p key={idx}>{beat}</p>
                  ))}
                </div>
                <p className="border-t border-white/10 pt-3 text-xs leading-relaxed text-amber-100/85">
                  {teaser.cliffhanger}
                </p>
              </section>
            )}

            {/* 3. 일주 카드 리빌 */}
            <div
              ref={shareCardRef}
              className={`seol-card-reveal seol-shimmer relative overflow-hidden rounded-3xl border ${elStyle.ring} bg-gradient-to-b ${elStyle.glow} to-[#07040f] shadow-[0_20px_60px_rgba(0,0,0,0.65)]`}
            >
              <Panel
                src={`/global/cards/${profile.key}.png`}
                alt={`${profile.name} card`}
                priority
                fallback={<span className="font-serif text-8xl text-white/80">{profile.hanja}</span>}
              />
              <div className="space-y-1 px-5 py-5 text-center">
                <p className="text-[11px] uppercase tracking-[0.24em] text-white/55">
                  {displayName ? `${displayName}'s Day Master` : "Your Day Master"}
                </p>
                <h1 className="text-3xl font-bold tracking-tight text-white">
                  {profile.name} <span className="font-serif font-normal text-amber-200/85">{profile.hanja}</span>
                </h1>
                <p className="text-sm font-medium text-amber-100/85">
                  {profile.symbol} · {profile.yang ? "Yang" : "Yin"} {elStyle.label}
                </p>
              </div>
            </div>

            <div className="space-y-4 rounded-3xl border border-white/10 bg-white/[0.04] p-5 text-[15px] leading-relaxed">
              <div>
                <h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-amber-200/90">Who you are</h2>
                <p className="text-white/85">{profile.you}</p>
              </div>
              <div>
                <h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-amber-200/90">In love</h2>
                <p className="text-white/85">{profile.love}</p>
              </div>
              <div>
                <h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-amber-200/90">Your shadow</h2>
                <p className="text-white/85">{profile.shadow}</p>
              </div>
            </div>

            <div className="space-y-2">
              <button
                onClick={shareCard}
                disabled={sharing}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-amber-200/45 bg-amber-200/12 py-3.5 text-sm font-semibold text-amber-100 active:bg-amber-200/20 disabled:opacity-60"
              >
                <Share2 className="h-4 w-4" />
                <span>{sharing ? "Preparing card..." : "Share my Day Master card"}</span>
              </button>
              {toast && (
                <p className="seol-fade-up text-center text-xs font-medium text-emerald-300" role="status">
                  {toast}
                </p>
              )}
            </div>

            {/* 첫 방문자에게는 일주 카드 직후 무료 Daily Whisper 도 함께 노출 (내일 다시 올 이유 각인) */}
            {!returningUser && daily && <DailyWhisperCard daily={daily} userName={displayName || undefined} />}

            {/* 4. 실제 만세력 기반 4기둥·십성·신강약 원국표 */}
            <FourPillarsCard chart={chart} userName={displayName || undefined} />

            {/* 5. 실제 K-웹툰 일러스트 성향별 실루엣 카드 */}
            {teaser?.partnerSilhouette && (
              <PartnerSilhouetteCard silhouette={teaser.partnerSilhouette} orientation={orientation} />
            )}

            {/* 6. 정예 4종 페이월 카탈로그 */}
            <Readings
              userContext={userContext}
              chapterHooks={teaser?.chapterHooks}
              viewMode="catalog"
              onVaultChange={setVaultCount}
            />
          </>
        )}

        {/* ── TAB 2: 4 READINGS (4종 유료 리딩 전용 카탈로그) ── */}
        {hubTab === "readings" && (
          <Readings
            userContext={userContext}
            chapterHooks={teaser?.chapterHooks}
            viewMode="catalog"
            onVaultChange={setVaultCount}
          />
        )}

        {/* ── TAB 3: MY VAULT (구매 보관함 + 스토리 다시보기 + 차트 수정) ── */}
        {hubTab === "vault" && (
          <div className="space-y-6">
            <Readings
              userContext={userContext}
              chapterHooks={teaser?.chapterHooks}
              viewMode="vault"
              onVaultChange={setVaultCount}
            />
            <div className="space-y-2.5 rounded-3xl border border-white/10 bg-white/[0.03] p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/45">Your Shrine Profile</p>
              <p className="text-sm text-white/85">
                {displayName || "Guest"} · {birthDate}
                {birthTime ? ` · ${birthTime}` : ""} · {profile.name}
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  onClick={startNewChart}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-medium text-white/80 active:bg-white/10"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Edit chart
                </button>
                <button
                  onClick={replayStory}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-medium text-white/80 active:bg-white/10"
                >
                  <Play className="h-3.5 w-3.5" /> Replay 3:12 story
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 법적 고지 · 엔터테인먼트 면책 · 개인정보처리방침 푸터 */}
        <footer className="space-y-2 border-t border-white/10 pt-6 text-center text-[11px] leading-relaxed text-white/40">
          <p>Korean Saju is a cultural tradition for self-reflection and entertainment only.</p>
          <div className="flex items-center justify-center gap-3 text-white/55">
            <Link href="/global/privacy" className="underline underline-offset-4 hover:text-white">
              Privacy Policy
            </Link>
            <span>·</span>
            <a href="mailto:support@ymstudio.co.kr" className="underline underline-offset-4 hover:text-white">
              support@ymstudio.co.kr
            </a>
          </div>
          <p className="text-white/30">YM Studio · Seol: Korean Saju Reading</p>
        </footer>
      </div>

      {/* 하단 플로팅 3탭 신당 도크 (타이트사주 하단 도크 벤치마킹) */}
      <nav
        aria-label="Seol Shrine navigation"
        className="fixed inset-x-0 bottom-3 z-30 mx-auto max-w-[408px] px-3"
      >
        <div className="grid grid-cols-3 gap-1 rounded-full border border-amber-200/25 bg-[#0c0716]/90 p-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.75)] backdrop-blur-xl">
          <button
            onClick={() => setHubTab("shrine")}
            className={`flex items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-semibold transition ${
              hubTab === "shrine" ? "bg-amber-200 text-[#1a0d06]" : "text-white/70 active:text-white"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Shrine</span>
          </button>
          <button
            onClick={() => setHubTab("readings")}
            className={`flex items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-semibold transition ${
              hubTab === "readings" ? "bg-amber-200 text-[#1a0d06]" : "text-white/70 active:text-white"
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            <span>4 Readings</span>
          </button>
          <button
            onClick={() => setHubTab("vault")}
            className={`flex items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-semibold transition ${
              hubTab === "vault" ? "bg-amber-200 text-[#1a0d06]" : "text-white/70 active:text-white"
            }`}
          >
            <BookMarked className="h-3.5 w-3.5" />
            <span>Vault{vaultCount > 0 ? ` (${vaultCount})` : ""}</span>
          </button>
        </div>
      </nav>
    </main>
  );
}
