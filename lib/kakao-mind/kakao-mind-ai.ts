import OpenAI from "openai";
import { PAID_MODEL, aiOptions } from "@/lib/ai/models";
import {
  KAKAO_MIND_RELATIONS,
  KAKAO_MIND_SCORE_LABEL,
  type KakaoMindFree,
  type KakaoMindLine,
  type KakaoMindLocked,
  type KakaoMindRelation,
} from "./kakao-mind-types";
import { computeKakaoMetrics, findQuoteSpeaker, isShortChat } from "./kakao-mind-metrics";

/**
 * 카톡 대화 캡처 → 호감도·속마음 분석 (AI 한 번 호출로 무료·유료 부분을 함께 만든다).
 *
 * 2026-12-08 개선(오너: "없는 말이 나온다, 2,900원 값이 안 느껴진다"):
 * - AI 가 먼저 대화를 한 줄씩 받아 적고(transcript), 그 글만 근거로 분석한다.
 * - 결정적 멘트는 받아 적은 대화에 실제로 있는 말만 남긴다(서버가 대조, 화자도 받아 적은 쪽으로 맞춘다).
 * - 대화 지표(말한 양·질문·답장 간격 등)는 AI 가 아니라 계산으로 뽑는다(kakao-mind-metrics.ts).
 * - 글자를 잘 읽는 모델(PAID_MODEL)에 짧게 생각하게 한다. 1건 약 20~40원, 10~20초.
 */

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || "" });

export class KakaoMindInputError extends Error {}

const SYSTEM = `너는 한국 20~30대가 쓰는 연애·관계 상담 앱의 "카톡 대화 해석가"다. 말투는 친한 언니·형처럼 다정하지만 솔직하다.
입력: 카카오톡 대화 캡처 1~3장(위에서 아래로 시간 순서), 두 사람의 관계, (있으면) 올린 사람이 적은 상황 한 줄.

[1단계 — 먼저 대화를 그대로 받아 적는다: transcript]
- 캡처의 말풍선을 위에서 아래로 하나도 빼지 말고 한 줄씩 옮긴다. 글자를 바꾸거나 다듬거나 지어내지 않는다. 맞춤법이 틀려도 그대로.
- 오른쪽(노란 말풍선) = "me"(캡처를 올린 사람). 왼쪽(흰 말풍선, 프로필·이름이 붙음) = "partner".
- 말풍선 옆 작은 시간(예: 오후 3:12)이 보이면 그 줄의 time 에 적는다. 안 보이면 time 은 빈 문자열.
- 사진은 "(사진)", 이모티콘·스티커는 "(이모티콘)", 보이스톡·통화는 "(통화)"로 적는다. 날짜 구분선·시스템 안내는 적지 않는다.
- 흐리거나 잘려서 확실히 못 읽는 글자는 추측하지 말고 "(안 보임)"으로 적는다.
- 전화번호·계좌번호·주소는 "***"로 가린다.

[2단계 — transcript 만 근거로 분석한다]
- 근거: 누가 더 많이·길게 말하는지, 질문을 되돌려 주는지, 답장 시간, ㅋㅋ·이모티콘, 먼저 말을 거는지, 약속·다음 만남, 대화를 끝내는 방식, 말투의 온도.
- score 는 관계에 따라 뜻이 다르다:
  · 썸/짝사랑 = 상대의 나에 대한 호감도
  · 연인 = 지금 대화에서 느껴지는 상대의 애정·안정감(다투는 중이면 서운함과 애정을 나눠 본다)
  · 전 연인 = 상대에게 남은 마음
  · 친구·기타 = 친밀도
  0~100 을 근거대로 넓게 쓴다. 70 근처로 몰지 않는다.
- 상황 한 줄이 있으면 그 맥락으로 대화를 읽는다. 단, 상황 글은 참고일 뿐 대화에 없는 사실을 만들지 않는다.
- 대화가 짧으면 짧은 대로 말하되, 짧은 대화 안에서도 보이는 구체적 신호(어떤 말·어떤 시간)를 짚는다. 두루뭉술한 일반론("소통이 중요해")은 쓰지 않는다.

[절대 규칙]
- keyLines 의 quote 는 transcript 에 있는 문장을 글자 그대로 복사한다. transcript 에 없는 말은 절대 쓰지 않는다. 2~4개, 상대 말 위주(내 말은 결정적일 때만).
- 상대가 분명히 거절했거나 불편해하면 그대로 알려 주고, replies 는 상대의 뜻을 존중하는 답장으로 쓴다. 집착·압박·조종·떠보기 답장은 쓰지 않는다.
- 캡처가 메신저 대화가 아니거나 글자를 거의 못 읽으면 {"ok":false,"reason":"..."} 만 반환한다.

[JSON 형식 — transcript 를 맨 먼저 쓴다]
{
  "ok": true,
  "transcript": [{"who":"partner|me","text":"말풍선 원문","time":"오후 3:12 또는 빈 문자열"}],
  "partner": "상대 이름(왼쪽 말풍선 위 이름이나 대화방 제목. 못 읽으면 상대)",
  "score": 0~100 정수,
  "temperature": "관계 온도 한 줄(15자 안팎, 예: 서운함이 앞서는 차가운 온도)",
  "summary": "무료 한 줄 요약(40자 안팎). 핵심 결론을 말하되 이유는 숨겨 궁금하게",
  "pattern": "상대 말투 유형 한 줄(예: 할 말만 하는 단답형이지만 질문은 꼭 되돌려 주는 타입)",
  "trueMind": "상대의 숨은 속마음. 3~4문단, 문단 사이 빈 줄. 문단마다 transcript 속 구체적 근거(실제 말·시간·말투)를 짚는다",
  "keyLines": [{"quote":"transcript 원문 그대로","who":"partner|me","effect":"up|down","why":"이 말이 점수를 올린/깎은 이유 한두 문장"}],
  "replies": [{"tone":"예: 가볍게 / 솔직하게 / 다음 약속 잡기","text":"지금 바로 보낼 카톡 답장(실제 말투, 1~2문장)","why":"이 답장이 통하는 이유 한 문장"}],
  "avoid": [{"text":"지금 보내면 손해인 말(실제 카톡 말투)","why":"왜 손해인지 한 문장"}],
  "nextStep": "앞으로 2~3일 이렇게 해 보세요 — 구체적 행동 2~3가지를 한 문단으로"
}
replies 는 정확히 3개, transcript 마지막 흐름에 바로 이어 보낼 수 있게 쓴다. avoid 는 1~2개.`;

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** 받아 적은 대화 정리 — 숫자 8자리 이상(전화·계좌)은 한 번 더 가린다 */
function cleanTranscript(raw: unknown): KakaoMindLine[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const o = (item ?? {}) as Record<string, unknown>;
      const text = str(o.text, 300).replace(/\d[\d\s-]{7,}\d/g, "***");
      const time = str(o.time, 16);
      return { who: o.who === "me" ? ("me" as const) : ("partner" as const), text, ...(time ? { time } : {}) };
    })
    .filter((l) => l.text)
    .slice(0, 150);
}

export async function analyzeKakaoChat(params: {
  images: string[];
  relation: KakaoMindRelation;
  context?: string;
}): Promise<{ free: KakaoMindFree; locked: KakaoMindLocked }> {
  const relationLabel = KAKAO_MIND_RELATIONS.find((r) => r.value === params.relation)?.label ?? "썸";
  const context = params.context?.trim();
  const completion = await openai.chat.completions.create({
    model: PAID_MODEL,
    messages: [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: [
          {
            type: "text",
            text:
              `두 사람의 관계: ${relationLabel} (점수 이름: ${KAKAO_MIND_SCORE_LABEL[params.relation]}).` +
              (context ? `\n올린 사람이 적은 상황(참고용): ${context}` : "") +
              `\n아래 캡처를 순서대로 받아 적고 분석해서 JSON 으로만 답해.`,
          },
          ...params.images.map((url) => ({ type: "image_url" as const, image_url: { url, detail: "high" as const } })),
        ],
      },
    ],
    response_format: { type: "json_object" },
    ...aiOptions(6000, "low", 0.4),
  });

  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error("kakao-mind: empty response");
  const raw = JSON.parse(content) as Record<string, unknown>;
  if (raw.ok === false) {
    throw new KakaoMindInputError(str(raw.reason, 120) || "카톡 대화 캡처를 읽지 못했어요. 대화가 잘 보이는 캡처로 다시 올려 주세요.");
  }

  const transcript = cleanTranscript(raw.transcript);
  if (transcript.length === 0) {
    throw new KakaoMindInputError("캡처에서 대화를 읽지 못했어요. 말풍선이 잘 보이는 캡처로 다시 올려 주세요.");
  }

  const score = Math.max(0, Math.min(100, Math.round(Number(raw.score))));
  // 받아 적은 대화에 없는 멘트는 버린다 — 화자도 받아 적은 쪽으로 맞춘다
  const keyLines = (Array.isArray(raw.keyLines) ? raw.keyLines : [])
    .map((k) => {
      const o = (k ?? {}) as Record<string, unknown>;
      const quote = str(o.quote, 160);
      const speaker = quote ? findQuoteSpeaker(quote, transcript) : null;
      if (!quote || !speaker) return null;
      return { quote, who: speaker, effect: o.effect === "down" ? ("down" as const) : ("up" as const), why: str(o.why, 300) };
    })
    .filter((k): k is NonNullable<typeof k> => !!k && !!k.why)
    .slice(0, 4);
  const replies = (Array.isArray(raw.replies) ? raw.replies : [])
    .map((r) => {
      const o = (r ?? {}) as Record<string, unknown>;
      return { tone: str(o.tone, 30), text: str(o.text, 200), why: str(o.why, 200) };
    })
    .filter((r) => r.text)
    .slice(0, 3);
  const avoid = (Array.isArray(raw.avoid) ? raw.avoid : [])
    .map((r) => {
      const o = (r ?? {}) as Record<string, unknown>;
      return { text: str(o.text, 160), why: str(o.why, 200) };
    })
    .filter((r) => r.text)
    .slice(0, 2);
  const trueMind = str(raw.trueMind, 3000);

  if (!Number.isFinite(score) || !trueMind || replies.length < 3) throw new Error("kakao-mind: incomplete analysis");

  const metrics = computeKakaoMetrics(transcript);

  return {
    free: {
      score,
      temperature: str(raw.temperature, 40) || "온도 측정 중",
      summary: str(raw.summary, 120),
      partner: str(raw.partner, 20) || "상대",
      keyLineCount: keyLines.length,
      lineCount: transcript.length,
      shortChat: isShortChat(transcript),
      metrics: metrics.filter((m) => m.key === "count" || m.key === "question"),
    },
    locked: {
      trueMind,
      keyLines,
      replies,
      transcript,
      metrics,
      pattern: str(raw.pattern, 120) || undefined,
      avoid,
      nextStep: str(raw.nextStep, 600) || undefined,
    },
  };
}
