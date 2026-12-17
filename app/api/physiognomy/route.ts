import { NextRequest, NextResponse } from "next/server";
import OpenAI from "openai";
import { PAID_FAST_MODEL, PAID_MODEL, aiOptions } from "@/lib/ai/models";
import { FEATURE_OPTIONS, normalizeFeatures, readFace, type FaceReading } from "@/lib/physiognomy/maui-rules";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || "" });

/**
 * 관상 분석 (응답 형식은 그대로 — 토스 미니앱·구글 앱이 같은 경로를 부른다).
 *
 * 2026-12-08 고침: 11/14 gpt-6 계열로 바꾼 뒤 AI 가 "사진으로 판단할 수 없습니다"만 쓰고 점수를 0으로 비워
 * 결과가 망가져 있었다(오너 발견). 새 AI 는 얼굴을 보고 운을 단정하는 문장 자체를 피한다.
 * 그래서 사주 엔진처럼 나눴다:
 *  1) 사진 → 얼굴 특징 고르기(AI, 보이는 생김새만): 이마 넓이·눈꼬리·콧방울…
 *  2) 특징 → 마의상법 풀이·점수·유형(lib/physiognomy/maui-rules.ts, 계산 — 같은 특징이면 같은 결과)
 *  3) 풀이표 → 읽기 좋은 글(AI, 사진 없이 글만)
 */

const FEATURE_GUIDE = (Object.keys(FEATURE_OPTIONS) as (keyof typeof FEATURE_OPTIONS)[])
  .map((k) => `"${k}": ${FEATURE_OPTIONS[k].map((v) => `"${v}"`).join(" | ")}`)
  .join(",\n  ");

const OBSERVE_PROMPT = `너는 얼굴 생김새를 객관적으로 분류하는 관찰자다. 사진 속 얼굴의 형태만 보고 아래 항목을 하나씩 고른다.
사람의 성격·운·가치를 판단하지 않는다. 오직 보이는 형태(크기·모양·방향)만 분류한다.
- 사진에 사람 얼굴이 조금이라도 보이면 isHuman: true (마스크·안경·모자·어두움·비스듬한 각도 포함). 얼굴이 전혀 없을 때만 false.
- 가려져 안 보이는 부위는 가장 그럴듯한 값을 고르고 uncertain 에 부위 이름을 적는다.
- 상대적 기준: 같은 얼굴 안에서의 비율로 판단한다(예: 이마가 얼굴 길이의 1/3 이상이면 wide).
- 가운데 값(medium·normal·level·oval)은 정말 평균일 때만 고른다. 보통 성인 얼굴과 견주어 조금이라도 한쪽으로 기울면 그쪽 값을 고른다.
- distinct: 위 항목으로는 드러나지 않는, 이 얼굴에서 눈에 띄는 형태 3가지를 짧게 적는다(위치와 모양만, 좋고 나쁨 판단 없이).

JSON:
{
  "isHuman": true,
  "features": {
  ${FEATURE_GUIDE}
  },
  "distinct": ["이 얼굴에서 눈에 띄는 형태(한국어)"],
  "uncertain": ["안 보이거나 애매한 부위(한국어)"],
  "retakeGuide": "사진 품질 한 줄(얼굴이 잘 보이면 '분석에 충분한 사진입니다', 아니면 어떻게 다시 찍을지)"
}`;

const WRITE_PROMPT = `너는 40년 경력 정통 관상가의 말투로 관상 풀이 글을 쓰는 작가다. 사진은 없고, 이미 정해진 "관상 풀이표"(얼굴 특징과 마의상법 해석)가 주어진다.
풀이표의 해석을 근거로, 손님에게 들려주듯 단호하고 구체적으로 풀어 쓴다. 풀이표에 없는 특징을 지어내지 않는다.

[규칙]
- premiumReport 10개 항목 모두 3~4문장. 각 항목은 아래 JSON 설명에 적힌 부위 특징 가운데 하나를 짚으며 시작한다.
- 한 항목 안에서 서로 다른 부위 특징을 두 가지 이상 엮어, 이 얼굴의 조합에서만 나오는 해석을 쓴다(두 부위가 서로 받쳐 주는지, 부딪히는지). 한 부위만 따로 설명하지 않는다.
- [이 얼굴만의 형태]를 전체 글에서 세 항목 이상에 녹인다.
- 관상 유형과 점수를 글에 반영한다. overall 은 이 조합이 왜 그 관상 유형이 되는지, warningPoint 는 가장 낮은 운과 이어지는 부위로 쓴다. 가장 높은 운은 강점 항목에서 살린다.
- 풀이표 문장은 뜻만 참고한다. 표현·어순·비유를 옮기지 말고, 같은 특징을 가진 다른 손님에게도 그대로 쓸 수 있는 일반 문장은 쓰지 않는다. 마의상법 용어(삼정·오악·명궁·재백궁·관록궁·전택궁·부처궁 등)는 이 얼굴의 근거와 함께 쓴다.
- 단호하게: "~하는 상입니다", "~로 봅니다". "무난하다", "판단할 수 없다", "사진으로는" 같은 회피·면책 문장 금지.
- 범죄·폭력·질병 진단·외모 비하 금지. 아쉬운 점도 돌려 말하지 않고 솔직하게 쓴다.
- 평어체(~입니다/~합니다), 대괄호 제목 없이 바로 시작.

[JSON]
{
  "freeSummary": "관상 유형과 가장 높은 운을 엮어 이 얼굴에만 맞는 1줄",
  "careers": ["어울리는 직업1", "직업2", "직업3"],
  "premiumReport": {
    "forehead": "이마/초년운 — 이마+얼굴형",
    "eyes": "눈·눈썹/애정운·정신력 — 눈매+눈꼬리+눈썹",
    "nose": "코/재물운 — 콧대+코끝+콧방울, 턱이나 광대와의 관계",
    "mouth": "입·턱/말년운 — 입꼬리+입술+턱",
    "overall": "삼정오악 전체 조화와 관상 유형 — 얼굴형+광대+이마+턱",
    "firstImpression": "첫인상 강점 — 눈 크기+눈썹 짙기+입꼬리",
    "interpersonal": "대인관계 성향 — 눈썹 모양+입 크기+입술",
    "charisma": "신뢰감·카리스마 — 광대+콧대+눈꼬리",
    "romance": "이성 매력 — 눈꼬리+눈매+입술",
    "warningPoint": "관상학적 주의점과 현실 조언 — 가장 낮은 운과 이어지는 부위"
  }
}`;

type Observed = { isHuman?: boolean; features?: unknown; distinct?: unknown; uncertain?: unknown; retakeGuide?: unknown };

async function observe(imageUrl: string): Promise<Observed> {
  const completion = await openai.chat.completions.create({
    model: PAID_MODEL, // 글자·형태를 잘 보는 모델
    messages: [
      { role: "system", content: OBSERVE_PROMPT },
      {
        role: "user",
        content: [
          { type: "text", text: "이 사진 속 얼굴의 형태를 분류해 JSON 으로만 답해." },
          { type: "image_url", image_url: { url: imageUrl, detail: "high" } },
        ],
      },
    ],
    response_format: { type: "json_object" },
    ...aiOptions(900, "none", 0.2),
  });
  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error("observe: empty");
  return JSON.parse(content) as Observed;
}

const SCORE_NAMES: Record<string, string> = { wealth: "재물", love: "애정", health: "건강", social: "사회" };

async function write(params: {
  readings: FaceReading[];
  faceType: { name: string; desc: string };
  scores: Record<string, number>;
  keywords: string[];
  distinct: string[];
}): Promise<Record<string, unknown>> {
  const table = params.readings.map((r) => `- ${r.label}: ${r.reading}`).join("\n");
  const ranked = Object.entries(params.scores).sort((a, b) => b[1] - a[1]);
  const completion = await openai.chat.completions.create({
    model: PAID_FAST_MODEL,
    messages: [
      { role: "system", content: WRITE_PROMPT },
      {
        role: "user",
        content:
          `[관상 풀이표]\n${table}\n\n[관상 유형] ${params.faceType.name} — ${params.faceType.desc}\n` +
          `[운별 점수] 재물 ${params.scores.wealth} · 애정 ${params.scores.love} · 건강 ${params.scores.health} · 사회 ${params.scores.social}` +
          ` (가장 높은 운: ${SCORE_NAMES[ranked[0][0]]}, 가장 낮은 운: ${SCORE_NAMES[ranked[ranked.length - 1][0]]})\n` +
          `[성향 키워드] ${params.keywords.join(", ")}\n` +
          `[이 얼굴만의 형태] ${params.distinct.length ? params.distinct.join(" / ") : "없음"}\n\n` +
          "이 풀이표로 관상 풀이 글을 JSON 으로 써 줘.",
      },
    ],
    response_format: { type: "json_object" },
    ...aiOptions(3200, "none", 0.7),
  });
  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error("write: empty");
  return JSON.parse(content) as Record<string, unknown>;
}

const REPORT_KEYS = ["forehead", "eyes", "nose", "mouth", "overall", "firstImpression", "interpersonal", "charisma", "romance", "warningPoint"] as const;

export async function POST(request: NextRequest) {
  if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: "OpenAI API 키가 없습니다." }, { status: 500 });
  try {
    const body = await request.json();
    const { imageBase64 } = body;
    if (!imageBase64) return NextResponse.json({ error: "이미지가 없습니다." }, { status: 400 });

    const imageUrl = typeof imageBase64 === "string" && imageBase64.startsWith("data:") ? imageBase64 : `data:image/jpeg;base64,${imageBase64}`;

    const observed = await observe(imageUrl);
    if (observed.isHuman === false || !observed.features) {
      return NextResponse.json({ error: "얼굴이 잘 보이게 사진을 다시 찍어주세요." }, { status: 400 });
    }

    const features = normalizeFeatures(observed.features);
    const { readings, scores, faceType, keywords } = readFace(features);

    const distinct = Array.isArray(observed.distinct) ? observed.distinct.filter((x): x is string => typeof x === "string").slice(0, 3) : [];
    const written = await write({ readings, faceType, scores, keywords, distinct });
    const reportRaw = (written.premiumReport ?? {}) as Record<string, unknown>;
    // 글이 빠진 항목은 풀이표 문장으로 채운다(빈칸 방지)
    const byPart = Object.fromEntries(readings.map((r) => [r.part, r.reading]));
    const fallback: Record<(typeof REPORT_KEYS)[number], string> = {
      forehead: byPart.forehead,
      eyes: [byPart.eyeShape, byPart.eyeTail, byPart.eyebrowShape].join(" "),
      nose: [byPart.noseTip, byPart.nostril, byPart.noseBridge].join(" "),
      mouth: [byPart.mouthCorner, byPart.lips, byPart.jaw].join(" "),
      overall: `${faceType.name} — ${faceType.desc}. ${byPart.faceShape}`,
      firstImpression: [byPart.eyeSize, byPart.eyebrowThickness].join(" "),
      interpersonal: [byPart.eyebrowShape, byPart.mouthSize].join(" "),
      charisma: [byPart.cheekbone, byPart.noseBridge].join(" "),
      romance: [byPart.eyeTail, byPart.lips].join(" "),
      warningPoint: byPart.mouthCorner,
    };
    const premiumReport = Object.fromEntries(
      REPORT_KEYS.map((k) => {
        const v = typeof reportRaw[k] === "string" ? (reportRaw[k] as string).trim() : "";
        return [k, v || fallback[k]];
      }),
    );

    const uncertain = Array.isArray(observed.uncertain) ? observed.uncertain.filter((x): x is string => typeof x === "string").slice(0, 4) : [];
    const careers = Array.isArray(written.careers) ? written.careers.filter((x): x is string => typeof x === "string").slice(0, 3) : [];

    return NextResponse.json({
      isHuman: true,
      freeSummary: typeof written.freeSummary === "string" && written.freeSummary.trim() ? written.freeSummary.trim() : `${faceType.name} — ${faceType.desc}`,
      // 관찰한 생김새(풀이의 근거) — 화면의 "특징 추출"에 그대로 보인다
      observation: { visible: readings.slice(0, 8).map((r) => r.label), uncertain },
      retakeGuide: typeof observed.retakeGuide === "string" && observed.retakeGuide.trim() ? observed.retakeGuide.trim() : "분석에 충분한 사진입니다.",
      faceType: faceType.name,
      faceTypeDesc: faceType.desc,
      scores,
      keywords,
      careers,
      premiumReport,
      // (추가 필드 — 옛 화면은 무시한다) 부위별 근거
      basis: readings.map((r) => ({ part: r.part, label: r.label, reading: r.reading })),
    });
  } catch (error) {
    console.error("OpenAI API Error:", error instanceof Error ? error.message.slice(0, 160) : error);
    return NextResponse.json({ error: "분석 중 오류가 발생했습니다." }, { status: 500 });
  }
}
