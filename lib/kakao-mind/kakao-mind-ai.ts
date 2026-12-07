import OpenAI from "openai";
import { PAID_FAST_MODEL, aiOptions } from "@/lib/ai/models";
import {
  KAKAO_MIND_RELATIONS,
  type KakaoMindFree,
  type KakaoMindLocked,
  type KakaoMindRelation,
} from "./kakao-mind-types";

/**
 * 카톡 대화 캡처 → 호감도·속마음 분석 (AI 한 번 호출로 무료·유료 부분을 함께 만든다).
 * 모델: 결제 후 풀이와 같은 빠른 모델(PAID_FAST_MODEL). 캡처 3장 기준 1건 약 2~12원.
 * 지어낸 멘트 금지 — 결정적 멘트는 캡처에 실제로 보이는 말만 그대로 옮긴다.
 */

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || "" });

export class KakaoMindInputError extends Error {}

const SYSTEM = `너는 한국 20~30대가 쓰는 연애 상담 앱의 "카톡 대화 해석가"다. 말투는 친한 언니·형처럼 다정하지만 솔직하다.
입력: 카카오톡 대화 캡처 1~3장(위에서 아래로 시간 순서)과 두 사람의 관계.

[누가 누구인지]
- 오른쪽 노란 말풍선 = 나(캡처를 올린 사람). 왼쪽 흰 말풍선(프로필·이름이 붙음) = 상대.
- 상대 이름은 왼쪽 말풍선 위 이름이나 대화방 제목에서 읽는다. 못 읽으면 "상대".

[분석 기준 — 근거는 반드시 캡처 안에서]
- 답장 속도(시간 표시), 질문을 되돌려 주는지, 말 길이, 이모티콘·ㅋㅋ, 먼저 말을 거는지, 약속·다음 만남 언급, 대화를 끝내는 방식.
- 호감도 score 는 0~100. 대부분 70 근처로 몰지 말고 근거대로 넓게 쓴다(무성의한 단답 위주면 20~40, 적극적이면 80 이상).
- 대화가 짧아 판단 근거가 적으면 summary 에 "대화가 짧아 참고용"이라고 솔직히 말한다.

[절대 규칙]
- keyLines 의 quote 는 캡처에 실제로 보이는 문장을 글자 그대로 옮긴다. 없는 말을 지어내지 않는다. 최대 4개, 상대 말 위주.
- 상대가 분명히 거절했거나 불편해하면 그대로 알려 주고, replies 는 상대의 뜻을 존중하는 답장으로 쓴다. 집착·압박·조종하는 답장은 쓰지 않는다.
- 캡처가 카톡 대화가 아니거나 글자를 읽을 수 없으면 {"ok":false,"reason":"..."} 만 반환한다.
- 전화번호·계좌 등 개인정보는 옮기지 않는다.

[JSON 형식]
{
  "ok": true,
  "partner": "상대 이름",
  "score": 0~100 정수,
  "temperature": "관계 온도 한 줄(15자 안팎, 예: 서서히 데워지는 37.2도)",
  "summary": "무료 한 줄 요약(40자 안팎). 핵심 결론을 말하되 이유는 숨겨 궁금하게",
  "trueMind": "상대의 숨은 속마음. 2~4문단, 문단 사이 빈 줄. 캡처 속 근거(말·시간·말투)를 짚으며 설명",
  "keyLines": [{"quote":"캡처 속 원문","who":"partner|me","effect":"up|down","why":"이 말이 호감도를 올린/깎은 이유 한두 문장"}],
  "replies": [{"tone":"예: 가볍게 / 솔직하게 / 다음 약속 잡기","text":"지금 바로 보낼 카톡 답장(실제 말투, 1~2문장)","why":"이 답장이 통하는 이유 한 문장"}]
}
replies 는 정확히 3개, 마지막 대화 흐름에 바로 이어 보낼 수 있게 쓴다.`;

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export async function analyzeKakaoChat(params: {
  images: string[];
  relation: KakaoMindRelation;
}): Promise<{ free: KakaoMindFree; locked: KakaoMindLocked }> {
  const relationLabel = KAKAO_MIND_RELATIONS.find((r) => r.value === params.relation)?.label ?? "썸";
  const completion = await openai.chat.completions.create({
    model: PAID_FAST_MODEL,
    messages: [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: [
          { type: "text", text: `두 사람의 관계: ${relationLabel}. 아래 캡처를 순서대로 읽고 JSON 으로만 답해.` },
          ...params.images.map((url) => ({ type: "image_url" as const, image_url: { url, detail: "high" as const } })),
        ],
      },
    ],
    response_format: { type: "json_object" },
    ...aiOptions(2600, "none", 0.6),
  });

  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error("kakao-mind: empty response");
  const raw = JSON.parse(content) as Record<string, unknown>;
  if (raw.ok === false) {
    throw new KakaoMindInputError(str(raw.reason, 120) || "카톡 대화 캡처를 읽지 못했어요. 대화가 잘 보이는 캡처로 다시 올려 주세요.");
  }

  const score = Math.max(0, Math.min(100, Math.round(Number(raw.score))));
  const keyLines = (Array.isArray(raw.keyLines) ? raw.keyLines : [])
    .map((k) => {
      const o = (k ?? {}) as Record<string, unknown>;
      return {
        quote: str(o.quote, 160),
        who: o.who === "me" ? ("me" as const) : ("partner" as const),
        effect: o.effect === "down" ? ("down" as const) : ("up" as const),
        why: str(o.why, 300),
      };
    })
    .filter((k) => k.quote && k.why)
    .slice(0, 4);
  const replies = (Array.isArray(raw.replies) ? raw.replies : [])
    .map((r) => {
      const o = (r ?? {}) as Record<string, unknown>;
      return { tone: str(o.tone, 30), text: str(o.text, 200), why: str(o.why, 200) };
    })
    .filter((r) => r.text)
    .slice(0, 3);
  const trueMind = str(raw.trueMind, 2400);

  if (!Number.isFinite(score) || !trueMind || replies.length < 3) throw new Error("kakao-mind: incomplete analysis");

  return {
    free: {
      score,
      temperature: str(raw.temperature, 40) || "온도 측정 중",
      summary: str(raw.summary, 120),
      partner: str(raw.partner, 20) || "상대",
      keyLineCount: keyLines.length,
    },
    locked: { trueMind, keyLines, replies },
  };
}
