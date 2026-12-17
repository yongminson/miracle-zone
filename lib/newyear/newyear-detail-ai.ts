import OpenAI from "openai";
import type {
  NewYearDetail,
  NewYearDetailArea,
  NewYearDetailInput,
  NewYearDetailMonth,
  NewYearResult,
} from "./newyear-types";
import { isClashMonth, isHarmonyMonth, keyMonthsForPrompt, newYearKeyMonths, type NewYearKeyMonths } from "./newyear-keys";
import { PAID_FAST_MODEL, aiOptions } from "../ai/models";

/**
 * 신년운세 상세 풀이(유료) 작성.
 *
 * 계산 결과(십성·충·합·좋은 달·조심할 달)를 근거로만 쓰게 한다. 무료 결과와
 * 말이 어긋나면 결제한 사람이 믿지 않기 때문이다. 결제 1건당 한 번만 부르고
 * 결과는 DB 에 저장해 다시 볼 때는 부르지 않는다.
 */

// 유료 풀이라 구체성이 중요하다. 4o 는 금지한 뻔한 말을 계속 섞었고(2026-11-12 시험), 4.1 은 2027-01-14 종료라
// 결제 후 바로 보여 주는 풀이라 빠른 모델(lib/ai/models.ts 의 PAID_FAST_MODEL)을 쓴다
const MODEL = PAID_FAST_MODEL;

const AREA_LABELS: Record<NewYearDetailArea["key"], string> = {
  money: "재물",
  love: "연애·관계",
  work: "직장·학업",
  health: "건강",
};

const SYSTEM_PROMPT = `당신은 한국 명리학에 밝은 상담가입니다. 주어진 계산 결과를 바탕으로 2027년(정미년) 신년운세 상세 풀이를 씁니다.

규칙:
1. 계산 결과에 있는 십성·충·합·점수·좋은 달·조심할 달과 어긋나는 말을 하지 않습니다. 좋은 달은 좋게, 조심할 달은 조심스럽게 씁니다.
2. 겁주거나 단정하지 않습니다. "반드시 ~된다", "큰일 난다" 같은 표현을 쓰지 않습니다.
3. 건강은 병명·진단을 말하지 않고 생활 습관 수준으로만 조언합니다. 재물은 특정 종목·상품 투자를 권하지 않습니다.
4. 한자·전문용어(십성 이름, 간지)는 본문에 쓰지 않고 누구나 알아듣는 말로 풉니다.
5. 존댓말로, 읽는 사람을 "님"으로 부르지 말고 자연스럽게 씁니다.
6. 할 일(doThis)과 피할 일(avoid)은 실제로 해 볼 수 있는 구체적인 행동으로 씁니다. "신중하게", "잘 관리하세요" 같은 뻔한 말 대신 무엇을 언제 어떻게 할지 씁니다.
7. 무료 결과(총운·월별 한 줄)를 그대로 되풀이하지 않습니다. 유료 풀이이므로 한 단계 더 깊게, 그 사람의 나이대와 성별에 맞는 현실적인 상황(직장·가정·연애·돈 관리 등)을 예로 들어 풀어 씁니다.
8. 특이 사항(삼재·충·합)이 있으면 총평과 관련 영역·달에서 반드시 짚고, 어떻게 대비할지 알려 줍니다.
9. 영역 풀이에는 그 영역에 특히 좋은 달이나 조심할 달이 있으면 몇 월인지 짚어 줍니다.
10. [핵심 달]은 결제 전 화면에서 "이 달을 알려 드린다"고 약속한 달입니다. 재물(money)에는 "돈이 움직이는 달", 연애·관계(love)에는 "인연·사람 운이 열리는 달", 직장·학업(work)에는 "일·이동 신호가 오는 달"을 반드시 몇 월인지 밝히고, 그 달에 무엇을 하면 좋은지 구체적으로 씁니다. 해당 달의 months 풀이에서도 같은 주제를 짚습니다. "없음"이면 그 영역에서 억지로 달을 만들지 않습니다.
   영역 풀이(summary·doThis)에서 그 주제의 "좋은 시기·기회"로 제시하는 달은 그 영역의 핵심 달만 씁니다. 예) 일·이동 신호가 6·7월이면 이직·승진·평가의 기회를 9월이나 12월로 쓰지 않습니다. 다른 달은 avoid 에서 조심할 달로만 짚을 수 있습니다.
   핵심 달이 "조심할 달과 겹침"이면 그 달을 좋은 기회로만 쓰지 않고, "신호는 오지만 무리하지 말 것"을 한 문장 안에 같이 씁니다. 예) 4월은 일의 신호가 오지만 조심할 달이기도 하니 새 일을 맡더라도 범위를 좁게 잡으세요.
11. 조심할 달은 months 풀이의 avoid 에 "그 달에 하지 말아야 할 일"을 구체적인 행동으로 씁니다.
12. 달마다 [월별 계산]의 십성 뜻을 생활 말로 풀어 그 달 이야기의 근거로 씁니다(십성 이름은 쓰지 않습니다).
   정재=월급·고정 수입·저축, 편재=부수입·거래·큰돈이 들고 남, 식신=재능·먹고사는 일·몸을 쓰는 활동, 상관=말·표현·이직 욕구·윗사람과 부딪힘,
   정관=직장 평가·승진·규칙과 책임, 편관=압박·경쟁·갑작스러운 일, 정인=문서·자격증·도와주는 사람, 편인=혼자 공부·직감·거리 두기,
   비견=동료·독립·내 몫 챙기기, 겁재=경쟁자·돈이 새는 일·지인과의 돈 거래.
   그래서 같은 "좋은 달"이라도 무엇이 좋은지(돈인지, 사람인지, 문서인지)가 달마다 달라야 합니다.
13. 다음 같은 뻔한 말은 쓰지 않습니다: "현명한", "신중하게", "균형", "주의하세요", "잘 관리", "긍정적인 흐름", "기회를 잡으세요", "열린 마음".
   그 대신 실제로 해 볼 수 있는 행동을 씁니다. 예) "새 카드 발급이나 지인 보증 서명은 다음 달로 미루기", "이력서와 포트폴리오를 이 달 안에 고쳐 두기", "오래 연락 못 한 사람에게 먼저 안부 보내기".
14. 투자·대출·특정 상품을 권하지 않습니다. 재물은 "수입을 늘리는 행동"과 "새는 돈을 막는 행동"으로만 씁니다.
15. [대상]의 나이와 성별에 맞는 현실 장면을 영역마다 하나씩 넣되, 결혼·자녀·직업을 단정하지 않고 "~라면" 식으로 씁니다.

반드시 아래 JSON 형식으로만 답합니다.
{
  "overview": "한 해 상세 총평 5~6문장",
  "areas": [
    {"key": "money", "summary": "3~4문장", "doThis": "1문장", "avoid": "1문장"},
    {"key": "love", "summary": "...", "doThis": "...", "avoid": "..."},
    {"key": "work", "summary": "...", "doThis": "...", "avoid": "..."},
    {"key": "health", "summary": "...", "doThis": "...", "avoid": "..."}
  ],
  "months": [
    {"month": 1, "focus": "그 달에 생기기 쉬운 상황과 흐름 3문장", "doThis": "1문장", "avoid": "1문장"}
    ... 1월부터 12월까지 12개
  ],
  "motto": "올해를 위한 한 마디(20자 안팎)"
}`;

function describeInput(input: NewYearDetailInput, result: NewYearResult): string {
  const birthYear = Number(input.birthDate.slice(0, 4));
  const age = Number.isFinite(birthYear) ? 2027 - birthYear + 1 : null;
  const months = result.months
    .map(
      (m) =>
        `${m.month}월: 십성 ${m.tenGod}, 점수 ${m.score}${m.tag === "good" ? " (좋은 달)" : m.tag === "caution" ? " (조심할 달)" : ""}${isHarmonyMonth(m) ? ", 일지와 합" : isClashMonth(m) ? ", 일지와 충" : ""} — ${m.line}`,
    )
    .join("\n");
  const flags = result.flags.length
    ? result.flags.map((f) => `- ${f.title}: ${f.text}`).join("\n")
    : "- 없음";

  return `[대상]
성별: ${input.gender === "female" ? "여성" : "남성"}${age ? `, 2027년 나이 ${age}세(한국 나이)` : ""}, ${result.zodiac}띠
일간: ${result.dayMaster.korean}${result.dayMaster.element}

[2027년 계산 결과]
올해 십성: ${result.tenGod} — "${result.title}" (${result.keyword})
종합 점수: ${result.score}
총운: ${result.summary}
조언: ${result.advice}
좋은 달: ${result.bestMonths.join(", ")}월 / 조심할 달: ${result.cautionMonths.join(", ")}월

[특이 사항]
${flags}

[핵심 달 — 결제한 사람에게 화면에서도 그대로 보여 준다]
${keyMonthsForPrompt(newYearKeyMonths(result, input.gender), result.cautionMonths)}

[월별 계산]
${months}

위 계산 결과를 근거로 상세 풀이를 JSON 으로 작성해 주세요.`;
}

function text(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 600) : fallback;
}

/** AI 답이 형식을 조금 어겨도 화면이 깨지지 않게 12달·4영역을 채워 맞춘다 */
function normalize(raw: unknown, result: NewYearResult): NewYearDetail {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

  const rawAreas = Array.isArray(obj.areas) ? (obj.areas as Record<string, unknown>[]) : [];
  const areas: NewYearDetailArea[] = (Object.keys(AREA_LABELS) as NewYearDetailArea["key"][]).map((key) => {
    const found = rawAreas.find((a) => a && a.key === key) ?? {};
    return {
      key,
      label: AREA_LABELS[key],
      summary: text(found.summary, result.summary),
      doThis: text(found.doThis, result.advice),
      avoid: text(found.avoid, "서두른 결정은 한 번 더 살펴보세요."),
    };
  });

  const rawMonths = Array.isArray(obj.months) ? (obj.months as Record<string, unknown>[]) : [];
  const months: NewYearDetailMonth[] = result.months.map((base) => {
    const found = rawMonths.find((m) => m && Number(m.month) === base.month) ?? {};
    return {
      month: base.month,
      focus: text(found.focus, base.line),
      doThis: text(found.doThis, base.line),
      avoid: text(found.avoid, "무리한 약속과 충동적인 지출은 피하세요."),
    };
  });

  return {
    overview: text(obj.overview, `${result.summary} ${result.advice}`),
    areas,
    months,
    motto: text(obj.motto, result.keyword).slice(0, 60),
  };
}

export async function generateNewYearDetail(
  input: NewYearDetailInput,
  result: NewYearResult,
): Promise<NewYearDetail> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error("OPENAI_API_KEY 없음");

  const openai = new OpenAI({ apiKey });
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: describeInput(input, result) },
  ];

  const keys = newYearKeyMonths(result, input.gender);
  let detail: NewYearDetail | null = null;
  const startedAt = Date.now();
  // 뻔한 말·돈 조언이 섞이거나 영역 풀이가 핵심 달과 다른 달을 말하면 한 번만 고쳐 쓰게 한다(최대 2회 호출)
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const completion = await openai.chat.completions.create({
      model: MODEL,
      messages,
      response_format: { type: "json_object" },
      ...aiOptions(4000, "none"),
    });
    const content = completion.choices[0]?.message?.content ?? "";
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(content);
    } catch {
      if (detail) return detail;
      throw new Error("상세 풀이 형식이 올바르지 않습니다.");
    }
    detail = normalize(parsed, result);
    const found = bannedPhrasesIn(detail);
    const offMonths = offKeyMonthsIn(detail, keys, result.cautionMonths);
    if (attempt === 1 || (found.length === 0 && offMonths.length === 0)) return detail;
    // 뻔한 말만 있고 첫 답이 30초를 넘겼으면 그대로 준다(결제한 사람을 오래 기다리게 하지 않는다).
    // 핵심 달과 어긋난 건 화면의 핵심 달 표와 말이 달라지므로 시간이 걸려도 고친다(12/3 손님 지적).
    if (offMonths.length === 0 && Date.now() - startedAt > 30_000) return detail;
    const asks = [
      found.length ? `다음 표현이 들어갔습니다: ${found.join(", ")}. 이 표현을 모두 빼고, 그 자리를 실제로 해 볼 수 있는 구체적인 행동으로 바꿉니다.` : "",
      ...offMonths,
    ].filter(Boolean);
    messages.push(
      { role: "assistant", content },
      {
        role: "user",
        content: `${asks.join("\n")}\n고친 내용으로 같은 JSON 형식 전체를 다시 써 주세요. 계산 결과와 핵심 달은 그대로 지킵니다.`,
      },
    );
  }
  return detail as NewYearDetail;
}

/**
 * 영역 풀이(재물·연애·직장)가 화면의 핵심 달 표와 다른 달을 "기회"로 말했는지 (12/3).
 * summary·doThis 에 나온 "N월" 이 그 영역 핵심 달도, 조심할 달도 아니면 어긋난 것으로 본다(avoid 는 조심할 달을 짚는 칸이라 보지 않는다).
 */
const AREA_TOPIC: Record<string, keyof NewYearKeyMonths> = { money: "money", love: "love", work: "work" };
const TOPIC_TITLE: Record<keyof NewYearKeyMonths, string> = { money: "돈이 움직이는 달", love: "인연·사람 운이 열리는 달", work: "일·이동 신호가 오는 달" };

function offKeyMonthsIn(detail: NewYearDetail, keys: NewYearKeyMonths, caution: number[]): string[] {
  const asks: string[] = [];
  for (const area of detail.areas) {
    const topic = AREA_TOPIC[area.key];
    if (!topic || keys[topic].length === 0) continue;
    const said = [...`${area.summary} ${area.doThis}`.matchAll(/(?<!\d)(1[0-2]|[1-9])월/g)].map((m) => Number(m[1]));
    const off = [...new Set(said)].filter((n) => !keys[topic].includes(n) && !caution.includes(n));
    if (off.length) {
      asks.push(
        `${area.label} 풀이에 ${off.join("·")}월이 나왔지만, 화면의 핵심 달 표에서 "${TOPIC_TITLE[topic]}"은 ${keys[topic].join("·")}월입니다. ${area.label} 풀이에서 시기는 ${keys[topic].join("·")}월로만 말합니다.`,
      );
    }
  }
  return asks;
}

// 규칙 13·14 — 결제한 사람이 "누구에게나 하는 말"로 느끼는 표현과 금융 조언
const BANNED_PHRASES = [
  "현명한", "현명하게", "신중하게", "신중히", "균형", "주의하세요", "잘 관리", "긍정적인 흐름", "긍정적인 변화",
  "기회를 잡", "기회를 잘 활용", "열린 마음", "투자를", "안전 자산", "대출", "정기예금",
];

function bannedPhrasesIn(detail: NewYearDetail): string[] {
  const all = [
    detail.overview,
    detail.motto,
    ...detail.areas.flatMap((a) => [a.summary, a.doThis, a.avoid]),
    ...detail.months.flatMap((m) => [m.focus, m.doThis, m.avoid]),
  ].join("\n");
  return BANNED_PHRASES.filter((p) => all.includes(p));
}
