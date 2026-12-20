"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";

/**
 * 풀스크린 9:16 움직이는 영상 배경 (타이트사주 벤치마킹 + 오디오·립싱크 대응).
 *
 * - public/global/videos/{clip}.mp4 가 있으면 <video autoPlay playsInline> 으로 재생한다.
 * - 첫 화면은 자동재생 보장을 위해 muted 로 시작하고, 사용자 첫 탭 이후 muted=false 로 전환해
 *   Veo 3 환경음(빗소리·방울·신당) 또는 추후 립싱크 영어 음성이 자연스럽게 재생되게 한다.
 * - MP4 가 없는 경우에만 CSS 켄 번즈 + 파티클(빗줄기·등불 연기·촛불 불티)로 폴백한다.
 */

export type BackdropMood = "rain" | "lantern" | "candle" | "stardust" | "brush";

const RAIN_DROPS = [
  { left: "8%", delay: "0s", duration: "1.15s", h: "68px" },
  { left: "19%", delay: "0.35s", duration: "1.35s", h: "54px" },
  { left: "31%", delay: "0.7s", duration: "1.05s", h: "76px" },
  { left: "44%", delay: "0.2s", duration: "1.25s", h: "62px" },
  { left: "58%", delay: "0.55s", duration: "1.1s", h: "72px" },
  { left: "71%", delay: "0.9s", duration: "1.4s", h: "56px" },
  { left: "84%", delay: "0.15s", duration: "1.2s", h: "66px" },
  { left: "93%", delay: "0.6s", duration: "1.3s", h: "58px" },
];

const EMBERS = [
  { left: "14%", bottom: "16%", delay: "0s", duration: "5.2s", size: "4px" },
  { left: "27%", bottom: "22%", delay: "1.1s", duration: "6.4s", size: "3px" },
  { left: "39%", bottom: "12%", delay: "2.3s", duration: "5.8s", size: "5px" },
  { left: "53%", bottom: "18%", delay: "0.6s", duration: "4.9s", size: "3px" },
  { left: "66%", bottom: "14%", delay: "1.9s", duration: "6.1s", size: "4px" },
  { left: "78%", bottom: "24%", delay: "2.8s", duration: "5.5s", size: "3px" },
  { left: "88%", bottom: "15%", delay: "1.4s", duration: "6.8s", size: "5px" },
];

export function AmbientBackdrop({
  posterSrc,
  videoSrc,
  alt,
  mood,
  motion = "in",
  dim = "normal",
  muted = true,
  loop = true,
  replayNonce = 0,
  onEnded,
}: {
  posterSrc: string;
  videoSrc?: string;
  alt: string;
  mood: BackdropMood;
  motion?: "in" | "out";
  dim?: "light" | "normal" | "heavy";
  muted?: boolean;
  loop?: boolean;
  replayNonce?: number;
  onEnded?: () => void;
}) {
  const [videoFailed, setVideoFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const useVideo = Boolean(videoSrc) && !videoFailed;

  // 음소거 토글 변경 시 즉시 반영하고, 브라우저 자동재생 정책으로 막혔으면 muted 로 안전하게 이어서 재생
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !useVideo) return;
    v.muted = muted;
    v.volume = muted ? 0 : 0.85;
    if (!v.ended) {
      const playPromise = v.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          if (!v.muted) {
            v.muted = true;
            void v.play().catch(() => {});
          }
        });
      }
    }
  }, [muted, useVideo, videoSrc]);

  // 사용자가 "다시 듣기"를 눌렀을 때 0초부터 재재생
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !useVideo || replayNonce === 0) return;
    v.currentTime = 0;
    v.muted = muted;
    v.volume = muted ? 0 : 0.85;
    void v.play().catch(() => {});
  }, [replayNonce, useVideo, muted]);

  const scrimClass =
    dim === "heavy"
      ? "bg-gradient-to-b from-[#05030b]/72 via-[#05030b]/55 to-[#05030b]/95"
      : dim === "light"
        ? "bg-gradient-to-b from-[#05030b]/30 via-transparent to-[#05030b]/92"
        : "bg-gradient-to-b from-[#05030b]/45 via-[#05030b]/15 to-[#05030b]/95";

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#05030b]" aria-hidden="true">
      {useVideo ? (
        <video
          ref={videoRef}
          key={videoSrc}
          src={videoSrc}
          poster={posterSrc}
          autoPlay
          muted={muted}
          loop={loop}
          playsInline
          preload="auto"
          onEnded={onEnded}
          onError={() => setVideoFailed(true)}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <div className={`relative h-full w-full ${motion === "in" ? "seol-drift-in" : "seol-drift-out"}`}>
          <Image
            src={posterSrc}
            alt={alt}
            fill
            priority
            sizes="(max-width: 480px) 100vw, 440px"
            className="object-cover object-top"
          />
        </div>
      )}

      {/* 실제 MP4 영상이 없을 때만 CSS 분위기 파티클 표시 (실영상 화질 방해 방지) */}
      {!useVideo && mood === "rain" && (
        <div className="absolute inset-0 overflow-hidden">
          {RAIN_DROPS.map((d, idx) => (
            <span
              key={idx}
              className="seol-rain-drop absolute top-0 w-px bg-gradient-to-b from-transparent via-sky-200/55 to-transparent"
              style={{ left: d.left, height: d.h, animationDelay: d.delay, animationDuration: d.duration }}
            />
          ))}
        </div>
      )}

      {!useVideo && mood === "lantern" && (
        <div className="absolute inset-0 overflow-hidden">
          <div className="seol-pulse-glow absolute left-1/2 top-[12%] h-52 w-52 -translate-x-1/2 rounded-full bg-rose-500/25 blur-3xl" />
          <div
            className="seol-smoke absolute bottom-[28%] left-[44%] h-40 w-40 rounded-full bg-white/15 blur-2xl"
            style={{ animationDuration: "7.5s" }}
          />
        </div>
      )}

      {!useVideo && (mood === "candle" || mood === "brush" || mood === "stardust") && (
        <div className="absolute inset-0 overflow-hidden">
          <div className="seol-pulse-glow absolute bottom-[26%] left-[12%] h-48 w-48 rounded-full bg-amber-400/20 blur-3xl" />
          {EMBERS.slice(0, mood === "stardust" ? 7 : 5).map((e, idx) => (
            <span
              key={idx}
              className="seol-ember absolute rounded-full bg-amber-100 shadow-[0_0_8px_rgba(253,230,138,0.85)]"
              style={{ left: e.left, bottom: e.bottom, width: e.size, height: e.size, animationDelay: e.delay, animationDuration: e.duration }}
            />
          ))}
        </div>
      )}

      <div className={`absolute inset-0 ${scrimClass}`} />
    </div>
  );
}
