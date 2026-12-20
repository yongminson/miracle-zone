import { NextResponse } from "next/server";
import {
  buildFreeTeaser,
  calculateDailyWhisper,
  calculateFourPillars,
  dayMasterFromDate,
  type TeaserContext,
} from "@/lib/global/day-master";
import { generateFreeTeaserAI } from "@/lib/global/teaser-ai";

// 글로벌(영어) 앱 전용 라우트 — DB 저장 없음.
// includeAiTeaser=true 인 메인 로딩 호출에서만 초저비용 AI 4비트 무료 티저를 생성(실패 시 즉시 차트 폴백).
export const runtime = "nodejs";
export const maxDuration = 20;

const VALID_ORIENTATION = new Set(["men", "women", "everyone"]);
const VALID_STATUS = new Set(["single", "crush", "relationship", "ex"]);
const VALID_FOCUS = new Set(["next_partner", "pattern", "their_feelings", "turning_point"]);

export async function POST(req: Request) {
  let birthDate = "";
  let birthTime = "";
  let clientDate = "";
  let name = "";
  let worry = "";
  let orientation: TeaserContext["orientation"];
  let loveStatus: TeaserContext["loveStatus"];
  let focus: TeaserContext["focus"];
  let includeAiTeaser = false;

  try {
    const body = await req.json();
    birthDate = typeof body?.birthDate === "string" ? body.birthDate.trim() : "";
    birthTime = typeof body?.birthTime === "string" ? body.birthTime.trim() : "";
    clientDate = typeof body?.clientDate === "string" ? body.clientDate.trim() : "";
    name = typeof body?.name === "string" ? body.name.trim().slice(0, 24) : "";
    worry = typeof body?.worry === "string" ? body.worry.trim().slice(0, 240) : "";
    includeAiTeaser = body?.includeAiTeaser === true;
    if (typeof body?.orientation === "string" && VALID_ORIENTATION.has(body.orientation)) {
      orientation = body.orientation as TeaserContext["orientation"];
    }
    if (typeof body?.loveStatus === "string" && VALID_STATUS.has(body.loveStatus)) {
      loveStatus = body.loveStatus as TeaserContext["loveStatus"];
    }
    if (typeof body?.focus === "string" && VALID_FOCUS.has(body.focus)) {
      focus = body.focus as TeaserContext["focus"];
    }
  } catch {}

  const profile = dayMasterFromDate(birthDate);
  const chart = calculateFourPillars(birthDate, birthTime || undefined);
  if (!profile || !chart) {
    return NextResponse.json({ error: "Please enter a valid birth date." }, { status: 400 });
  }

  const ctx: TeaserContext = { name, orientation, loveStatus, focus, worry };
  const forwarded = req.headers.get("x-forwarded-for") || "";
  const clientIp = forwarded.split(",")[0]?.trim() || "local";

  const teaser = includeAiTeaser
    ? await generateFreeTeaserAI(profile, chart, ctx, clientIp)
    : buildFreeTeaser(profile, chart, ctx);
  const daily = calculateDailyWhisper(birthDate, birthTime || undefined, clientDate || undefined);

  return NextResponse.json({ profile, chart, teaser, daily });
}
