import OpenAI from "openai";
import { FREE_MODEL, aiOptions } from "@/lib/ai/models";
import {
  ELEMENT_LABEL,
  buildFreeTeaser,
  type DayMasterProfile,
  type FourPillarsChart,
  type FreeTeaser,
  type TeaserContext,
} from "./day-master";

/**
 * 타이트사주 `/api/v2/workflow/mzpian/teaser` 구조 벤치마킹:
 * 6.2초 로딩 연출 동안 초저비용 고속 모델(FREE_MODEL)로
 * "이름·4기둥·십성·연애상태·속마음"까지 녹여낸 4비트 무료 티저 + 개인화 5챕터 훅을 실시간 생성한다.
 *
 * - 비용·남용 방어: IP당 시간당 15회 제한 + 8초 타임아웃
 * - 장애·키 누락·초과 시: 결정론적 buildFreeTeaser() 로 즉시 무중단 폴백
 */

const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_IP = 15;
const ipHits = new Map<string, { count: number; resetAt: number }>();

function allowRate(ip: string): boolean {
  const now = Date.now();
  if (ipHits.size > 2000) {
    for (const [k, v] of ipHits) {
      if (v.resetAt <= now) ipHits.delete(k);
    }
  }
  const entry = ipHits.get(ip);
  if (!entry || entry.resetAt <= now) {
    ipHits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  if (entry.count >= MAX_PER_IP) return false;
  entry.count += 1;
  return true;
}

const SYSTEM_PROMPT = `You are Seol, a sharp, warm, slightly teasing Korean mudang (shaman) in her mid-20s reading Korean Saju (Four Pillars of Destiny).
Write in crisp, modern American English that feels uncannily accurate and intimate — like you can see straight through the reader's guard.
Rules:
- Ground every insight strictly in the computed Four Pillars, Ten Gods, Strength, Missing/Favorable Elements, Spouse Palace, Peach Blossom, and the reader's current situation. Never invent dates, pillars, or stars not provided.
- Follow a 4-beat cadence for "beats" (4 short punchy paragraphs, 22 to 36 words each):
  Beat 1: Call the reader by name (if given) with a knowing, slightly teasing line that exposes their exact love reflex.
  Beat 2: Name the hidden emotional weight they carry behind acting "fine".
  Beat 3: Name the specific partner energy they unconsciously gravitate toward (matching their orientation without stereotyping).
  Beat 4: Connect directly to their current love situation and personal note (if given, weave its emotion naturally without quoting it verbatim), ending on why right now is a turning point.
- Keep "chapterHooks" to exactly 5 crisp curiosity lines (10 to 16 words each) matching: 1) Hidden pattern, 2) Next fated match, 3) How they fall for you, 4) Red flags/karmic traps, 5) 2027 love timeline.
- No emoji, no em dashes, no hedging ("maybe", "as an AI"), no medical/financial/legal claims.
- Reply with valid JSON only.`;

function cleanStr(v: unknown, fallback: string): string {
  return typeof v === "string" && v.trim().length > 4 ? v.trim() : fallback;
}

export async function generateFreeTeaserAI(
  profile: DayMasterProfile,
  chart: FourPillarsChart,
  ctx: TeaserContext,
  clientIp: string,
): Promise<FreeTeaser> {
  const fallback = buildFreeTeaser(profile, chart, ctx);
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey || !allowRate(clientIp)) return fallback;

  const pillarsSummary = [
    `Year: ${chart.year.stem.roman} ${chart.year.branch.animal} (${chart.year.stem.tenGod}/${chart.year.branch.tenGod})`,
    `Month: ${chart.month.stem.roman} ${chart.month.branch.animal} (${chart.month.stem.tenGod}/${chart.month.branch.tenGod})`,
    `Day: ${chart.day.stem.roman} ${chart.day.branch.animal} (Day Master / Spouse Palace ${chart.day.branch.tenGod})`,
    `Hour: ${chart.hour ? `${chart.hour.stem.roman} ${chart.hour.branch.animal} (${chart.hour.stem.tenGod}/${chart.hour.branch.tenGod})` : "Unknown"}`,
  ].join(" | ");

  const orientationNote =
    ctx.orientation === "men"
      ? "Attracted to men"
      : ctx.orientation === "women"
        ? "Attracted to women"
        : "Open to partners of any gender (use gender-neutral wording)";

  const userPrompt = [
    `Reader name: ${ctx.name?.trim() || "(not given)"}`,
    `Day Master: ${profile.name} (${profile.symbol}, ${profile.yang ? "Yang" : "Yin"} ${ELEMENT_LABEL[profile.element]})`,
    `Pillars: ${pillarsSummary}`,
    `Chart strength: ${chart.strength}. Favorable elements: ${chart.favorableElements.map((e) => ELEMENT_LABEL[e]).join(", ")}.`,
    `Missing elements: ${chart.missingElements.length ? chart.missingElements.map((e) => ELEMENT_LABEL[e]).join(", ") : "None (all five present)"}.`,
    `Spouse palace: ${chart.spousePalace.animal} (${ELEMENT_LABEL[chart.spousePalace.element]}, ${chart.spousePalace.tenGod}).`,
    `Peach Blossom star: ${chart.peachAnimal} (${chart.peachInChart ? "already active in birth chart" : "activates through timing & familiarity"}).`,
    `Romantic preference: ${orientationNote}.`,
    `Current love status: ${ctx.loveStatus || "not specified"}.`,
    `Primary question: ${ctx.focus || "not specified"}.`,
    ctx.worry?.trim() ? `Reader's personal whisper: "${ctx.worry.trim().slice(0, 200)}"` : "",
    ``,
    `Return JSON:`,
    `{"headline": "5 to 8 words gripping hook",`,
    ` "beats": ["beat 1", "beat 2", "beat 3", "beat 4"],`,
    ` "cliffhanger": "1 sharp sentence leading into the locked 5-chapter reading",`,
    ` "partnerVibe": "1 vivid sentence describing the partner vibe their chart pulls in",`,
    ` "partnerFirstImpression": "1 vivid sentence on the first impression of that match",`,
    ` "chapterHooks": ["ch1 hook", "ch2 hook", "ch3 hook", "ch4 hook", "ch5 hook"]}`,
  ]
    .filter(Boolean)
    .join("\n");

  const controller = new AbortController();
  // 실측 약 4.9초라 5초면 대부분 폴백됨 → 8초 (라우트 maxDuration 20초 안)
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const openai = new OpenAI({ apiKey });
    const completion = await openai.chat.completions.create(
      {
        model: FREE_MODEL,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
        response_format: { type: "json_object" },
        ...aiOptions(650, "none", 0.85),
      },
      { signal: controller.signal },
    );

    const parsed = JSON.parse(completion.choices[0]?.message?.content ?? "") as Record<string, unknown>;
    const rawBeats = Array.isArray(parsed.beats) ? parsed.beats : [];
    const beats = [0, 1, 2, 3].map((i) => cleanStr(rawBeats[i], fallback.beats[i]));

    const rawHooks = Array.isArray(parsed.chapterHooks) ? parsed.chapterHooks : [];
    const chapterHooks = [0, 1, 2, 3, 4].map((i) => cleanStr(rawHooks[i], fallback.chapterHooks[i]));

    return {
      source: "ai",
      headline: cleanStr(parsed.headline, fallback.headline),
      beats,
      cliffhanger: cleanStr(parsed.cliffhanger, fallback.cliffhanger),
      partnerSilhouette: {
        ...fallback.partnerSilhouette,
        vibe: cleanStr(parsed.partnerVibe, fallback.partnerSilhouette.vibe),
        firstImpression: cleanStr(parsed.partnerFirstImpression, fallback.partnerSilhouette.firstImpression),
      },
      chapterHooks,
    };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timeout);
  }
}
