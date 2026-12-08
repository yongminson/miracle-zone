import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { PAID_FAST_MODEL, PAID_MODEL, aiOptions } from "@/lib/ai/models";
import {
  PALM_OPTION_GUIDE,
  normalizePalm,
  readPalm,
  type PalmArea,
  type PalmFeatures,
  type PalmReading,
} from "@/lib/palmistry/palm-rules";

/**
 * 손금 분석 (요청·응답 형식은 그대로 — 토스 미니앱·구글 앱이 같은 경로를 부른다).
 *
 * 2026-12-08 고침: 11/14 gpt-6 계열로 바꾼 뒤 AI 가 "사진만으로 확인할 수 없다 / 예측하지 못한다"만 써서
 * 1,900원 결과에 내용이 없었다(오너 발견). 관상과 같은 구조로 나눴다:
 *  1) 사진 → 손금선 모양 고르기(AI, 보이는 모양만)
 *  2) 모양 → 전통 손금 풀이·점수·등급(lib/palmistry/palm-rules.ts, 계산 — 같은 모양이면 같은 결과)
 *  3) 풀이표 → 읽기 좋은 글(AI, 사진 없이 글만) — 유료만. 무료는 풀이표로 바로 만든다(빠르고 비용 없음)
 */

const openai = new OpenAI({ apiKey: (process.env.OPENAI_API_KEY || "").trim() });

const OBSERVE_PROMPT = `너는 손바닥 사진에서 손금선의 모양을 객관적으로 분류하는 관찰자다. 보이는 선의 길이·방향·진하기만 분류한다.
사람의 운이나 성격을 판단하지 않는다.
- 사진에 손바닥이 조금이라도 보이면 isPalm: true (조명이 어둡거나 비스듬해도). 손바닥이 전혀 없을 때만 false.
- 흐리거나 안 보이는 선은 보이는 부분을 기준으로 가장 그럴듯한 값을 고르고, uncertain 에 선 이름(한국어)을 적는다.
- 각 항목에 적힌 영어 값 중 하나만 고른다.

[항목]
${(Object.keys(PALM_OPTION_GUIDE) as (keyof PalmFeatures)[]).map((k) => `- ${k}: ${PALM_OPTION_GUIDE[k]}`).join("\n")}

JSON:
{
  "isPalm": true,
  "features": { "palmShape": "...", "fingers": "...", ... 위 16개 항목 모두 },
  "uncertain": ["흐리거나 안 보인 선 이름"]
}`;

const WRITE_PROMPT = `너는 30년 경력 손금 전문가의 말투로 손금 풀이 글을 쓰는 작가다. 사진은 없고, 이미 정해진 "손금 풀이표"(선의 모양과 전통 손금 해석)가 주어진다.
풀이표의 해석을 근거로, 손님에게 직접 말해 주듯 분명하고 구체적으로 풀어 쓴다. 풀이표에 없는 선·모양을 지어내지 않는다.

[규칙]
- 각 항목의 첫 문장은 해당 선의 모양(예: "손목까지 길게 이어진 생명선은")을 짚고 시작한다.
- 장점과 주의점을 함께 말한다. 아쉬운 점은 "손금에서는 ~를 조심하라고 봅니다"처럼 솔직하게.
- 단정형으로 쓴다: "~한 손입니다", "~로 봅니다". 다음 표현은 절대 쓰지 않는다:
  "사진만으로", "확인할 수 없", "판단할 수 없", "단정하기 어렵", "예측하지 못", "근거는 없", "전문가와 상담", "재미로", "참고만".
  (면책 안내는 화면 맨 아래에 따로 한 번 있다.)
- "[흐린 선]"이 주어지면 그 선 풀이 첫 문장에서만 한 번 "보이는 흐름으로는 ~"처럼 보이는 부분 기준임을 밝힌다.
  "[사진 상태] 전반적으로 흐림"이 주어지면 handType 맨 앞에 "사진 속 선이 조금 흐리지만 보이는 선을 기준으로 풀이하면," 정도로 한 번만 언급하고, 각 선 풀이에는 다시 쓰지 않는다.
  풀이표에 "진하고 뚜렷한"이라고 된 선을 "옅다"고 쓰는 식으로 풀이표와 어긋나는 말은 쓰지 않는다.
- 건강은 기력·회복력·생활 리듬으로만 풀고, 병명·수명 숫자·진단은 쓰지 않는다.
- 말투는 존댓말 "~입니다/~해요"로 통일한다. 대괄호 제목 없이 바로 시작.

[JSON]
{
  "handType": "손 모양 풀이 2문장",
  "personality": "손금으로 본 성격 한 줄",
  "gradeDesc": "등급 설명 한 줄",
  "lifeLine": "생명선 풀이 3~4문장",
  "headLine": "두뇌선 풀이 3~4문장",
  "heartLine": "감정선 풀이 3~4문장",
  "fateLine": "운명선·태양선 풀이 3~4문장",
  "wealth": "재물운 4~5문장 (두뇌선·운명선·태양선·손 모양 근거)",
  "love": "결혼·연애운 4~5문장 (감정선 근거, 어울리는 상대·연애 방식·주의점)",
  "health": "건강·기력운 4~5문장 (생명선 근거, 기력 관리법)",
  "career": "직업·성공운 4~5문장 (운명선·두뇌선 근거, 어울리는 일 2~3가지)",
  "summary": "종합 운명 리포트 5~6문장 (가장 강한 장점 → 조심할 점 → 앞으로의 흐름)"
}`;

type Observed = { isPalm?: boolean; features?: unknown; uncertain?: unknown };

async function observe(imageUrl: string, handLabel: string): Promise<Observed> {
  const completion = await openai.chat.completions.create({
    model: PAID_MODEL, // 형태를 잘 보는 모델
    messages: [
      { role: "system", content: OBSERVE_PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: `${handLabel} 손바닥 사진이야. 손금선 모양을 분류해 JSON 으로만 답해.` },
          { type: "image_url", image_url: { url: imageUrl, detail: "high" } },
        ],
      },
    ],
    response_format: { type: "json_object" },
    ...aiOptions(600, "none", 0.2),
  });
  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error("palm observe: empty");
  return JSON.parse(content) as Observed;
}

const AREA_NAME: Record<PalmArea, string> = { hand: "손 모양", life: "생명선", head: "두뇌선", heart: "감정선", fate: "운명선", sun: "태양선" };

function joinArea(readings: PalmReading[], ...areas: PalmArea[]): string {
  return readings
    .filter((r) => areas.includes(r.area))
    .map((r) => r.reading)
    .join(" ");
}

async function write(params: {
  readings: PalmReading[];
  scores: Record<string, number>;
  grade: string;
  handLabel: string;
  uncertain: string[];
}): Promise<Record<string, unknown>> {
  const table = params.readings.map((r) => `- [${AREA_NAME[r.area]}] ${r.label}: ${r.reading}`).join("\n");
  const completion = await openai.chat.completions.create({
    model: PAID_FAST_MODEL,
    messages: [
      { role: "system", content: WRITE_PROMPT },
      {
        role: "user",
        content:
          `[${params.handLabel} 손금 풀이표]\n${table}\n\n` +
          (params.uncertain.length >= 3
            ? "[사진 상태] 전반적으로 흐림\n"
            : params.uncertain.length
              ? `[흐린 선] ${params.uncertain.join(", ")}\n`
              : "") +
          `[종합 등급] ${params.grade}\n[운별 점수] 재물 ${params.scores.wealth} · 연애 ${params.scores.love} · 건강 ${params.scores.health} · 직업 ${params.scores.career}\n\n` +
          "이 풀이표로 손금 풀이 글을 JSON 으로 써 줘.",
      },
    ],
    response_format: { type: "json_object" },
    ...aiOptions(3500, "none", 0.7),
  });
  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error("palm write: empty");
  return JSON.parse(content) as Record<string, unknown>;
}

/** AI 가 실수로 넣은 회피 문장은 지운다(문장 단위) */
const HEDGE_RE = /(사진만으로|확인할 수 없|판단할 수 없|단정하기 어렵|예측하지 못|근거는 없|전문가와 상담|전문가의 평가|재미로|참고만)/;
function cleanText(v: unknown, fallback: string): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return fallback;
  const kept = s
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !HEDGE_RE.test(sentence))
    .join(" ")
    .trim();
  return kept.length >= 20 ? kept : fallback;
}

const GRADE_DESC: Record<string, string> = {
  "A+": "선이 고르고 힘이 있어 타고난 복이 두터운 손입니다.",
  A: "장점이 뚜렷하고 흐름이 안정된 좋은 손입니다.",
  "B+": "균형이 좋고, 강점을 살리면 운이 크게 열리는 손입니다.",
  B: "무난한 흐름 속에 분명한 강점이 하나 있는 손입니다.",
  C: "기복이 있지만 노력에 따라 흐름이 바뀌는 손입니다.",
};

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const imageFile = formData.get("image") as File | null;
    const hand = (formData.get("hand") as string) || "right";
    const isPremium = formData.get("isPremium") === "true";

    if (!imageFile) return NextResponse.json({ error: "이미지를 업로드해주세요." }, { status: 400 });
    if (imageFile.size > 5 * 1024 * 1024) return NextResponse.json({ error: "이미지 크기는 5MB 이하여야 합니다." }, { status: 400 });
    if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: "손금 분석 중 오류가 발생했습니다. 다시 시도해주세요." }, { status: 500 });

    const handLabel = hand === "left" ? "왼손" : "오른손";

    // 유료: 무료에서 읽은 선 모양을 화면이 돌려주면 그대로 쓴다(등급·풀이가 무료와 같게). 없으면(옛 화면) 다시 읽는다
    let reused: Observed | null = null;
    const sent = formData.get("features");
    if (isPremium && typeof sent === "string" && sent.length < 4000) {
      try {
        const parsed = JSON.parse(sent) as { features?: unknown; uncertain?: unknown };
        if (parsed.features && typeof parsed.features === "object") reused = { isPalm: true, features: parsed.features, uncertain: parsed.uncertain };
      } catch {
        // 깨진 값이면 다시 읽는다
      }
    }

    let observed: Observed;
    if (reused) {
      observed = reused;
    } else {
      const base64 = Buffer.from(await imageFile.arrayBuffer()).toString("base64");
      observed = await observe(`data:${imageFile.type || "image/jpeg"};base64,${base64}`, handLabel);
    }
    if (observed.isPalm === false || !observed.features) {
      return NextResponse.json({ error: "손바닥이 잘 보이게 다시 찍어 주세요. 손가락을 펴고 밝은 곳에서 찍으면 좋아요." }, { status: 400 });
    }
    const features = normalizePalm(observed.features);
    const { readings, scores, grade, keywords } = readPalm(features);
    const uncertain = Array.isArray(observed.uncertain)
      ? observed.uncertain.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 20)).slice(0, 4)
      : [];

    // 풀이표로 바로 만든 기본 글(무료 결과 + 유료 글이 비었을 때 대신)
    const base = {
      handType: joinArea(readings, "hand"),
      lifeLine: joinArea(readings, "life"),
      headLine: joinArea(readings, "head"),
      heartLine: joinArea(readings, "heart"),
      fateLine: joinArea(readings, "fate", "sun"),
      personality: `${keywords.slice(0, 3).join(", ")} — 이 세 가지가 손금에 드러난 강점입니다.`,
      overallGrade: grade,
      gradeDesc: GRADE_DESC[grade],
    };
    // (추가 필드 — 옛 화면은 무시한다) palmFeatures·palmUncertain 은 유료 요청 때 화면이 그대로 돌려준다
    const extra = {
      scores,
      keywords,
      basis: readings.map((r) => ({ area: r.area, label: r.label, reading: r.reading })),
      palmFeatures: features,
      palmUncertain: uncertain,
    };

    if (!isPremium) return NextResponse.json({ result: { ...base, ...extra } });

    const w = await write({ readings, scores, grade, handLabel, uncertain });
    const result = {
      handType: cleanText(w.handType, base.handType),
      lifeLine: cleanText(w.lifeLine, base.lifeLine),
      headLine: cleanText(w.headLine, base.headLine),
      heartLine: cleanText(w.heartLine, base.heartLine),
      fateLine: cleanText(w.fateLine, base.fateLine),
      personality: cleanText(w.personality, base.personality),
      overallGrade: grade,
      gradeDesc: cleanText(w.gradeDesc, base.gradeDesc),
      wealth: cleanText(w.wealth, joinArea(readings, "head", "sun")),
      love: cleanText(w.love, joinArea(readings, "heart")),
      health: cleanText(w.health, joinArea(readings, "life")),
      career: cleanText(w.career, joinArea(readings, "fate", "head")),
      summary: cleanText(w.summary, `${base.gradeDesc} ${base.personality}`),
      ...extra,
    };
    return NextResponse.json({ result });
  } catch (error) {
    console.error("Palmistry API Error:", error instanceof Error ? error.message.slice(0, 160) : error);
    return NextResponse.json({ error: "손금 분석 중 오류가 발생했습니다. 다시 시도해주세요." }, { status: 500 });
  }
}
