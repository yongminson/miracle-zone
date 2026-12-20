import fs from "node:fs";
import path from "node:path";
import GlobalFlow, { type AvailableVideos } from "./GlobalFlow";

/**
 * 글로벌(미국 우선) Seol 진입 페이지.
 * public/global/videos/{clip}.mp4 파일이 있으면 자동으로 <video> 루프 배경을 켜고,
 * 아직 영상이 없으면 404 없이 고모션 CSS + 분위기 파티클 배경으로 매끄럽게 동작한다.
 */

const VIDEO_KEYS = ["intro-1", "intro-2", "intro-3", "intro-4", "intro-5", "seol-teaser"] as const;

function detectVideos(): AvailableVideos {
  const dir = path.join(process.cwd(), "public", "global", "videos");
  const found: AvailableVideos = {};
  for (const key of VIDEO_KEYS) {
    if (fs.existsSync(path.join(dir, `${key}.mp4`))) {
      found[key] = `/global/videos/${key}.mp4`;
    }
  }
  return found;
}

export default function GlobalHomePage() {
  const availableVideos = detectVideos();
  return <GlobalFlow availableVideos={availableVideos} />;
}
